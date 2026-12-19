"""Accuracy & data integrity: statement reconciliation (A09), transfer detection (A17), transaction health (A18),
account balance history (A15) and person unmerge (B05)."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select, update as sa_update
from sqlalchemy.orm import Session

from connections import get_db

from ..auth import CurrentUser, current_user
from ..errors import bad_request, conflict, validation_error
from ..models import (
    Account, Import, Obligation, Person, PersonAlias, PersonIdentity, PersonMerge, Refund, Transaction, TransactionSplit,
)
from ..services import finance, ledger, statement_recon, transfers
from ..services.common import audit, get_owned, tx_out, tx_snapshot
from ..services.statement_recon import iso
from ..services.transactions import create_transaction, match_person_by_alias

router = APIRouter(tags=["accuracy"])


class RowsIn(BaseModel):
    row_numbers: list[int] = Field(default_factory=list, max_length=5000)


class TxIdsIn(BaseModel):
    transaction_ids: list[uuid.UUID] = Field(min_length=1, max_length=50)


class ConfirmTransferIn(TxIdsIn):
    kind: Literal["self_transfer", "card_payment"] = "self_transfer"


class UnmergeIn(BaseModel):
    merge_id: uuid.UUID


# ---------------- A09 statement reconciliation ----------------
@router.get("/reconciliation/statements")
def list_statement_reconciliations(limit: int = Query(10, ge=1, le=50), user: CurrentUser = Depends(current_user),
                                   db: Session = Depends(get_db)):
    """Recent confirmed imports with their reconciliation summary (Review inbox "Statement gaps")."""
    imps = db.execute(select(Import).where(Import.owner_id == user.user_id, Import.status == "confirmed")
                      .order_by(Import.created_at.desc()).limit(limit)).scalars().all()
    items = []
    for imp in imps:
        rep = statement_recon.reconcile(db, user.user_id, imp)
        items.append({k: rep[k] for k in ("import_id", "filename", "status", "account_id", "created_at", "period",
                                          "summary")} | {"gap_count": statement_recon.gap_count(rep)})
    return {"items": items}


@router.get("/reconciliation/statement/{import_id}")
def statement_reconciliation(import_id: uuid.UUID, user: CurrentUser = Depends(current_user),
                             db: Session = Depends(get_db)):
    imp = get_owned(db, Import, import_id, user.user_id, "import")
    return statement_recon.reconcile(db, user.user_id, imp)


@router.post("/reconciliation/statement/{import_id}/add")
def add_missing_rows(import_id: uuid.UUID, body: RowsIn, user: CurrentUser = Depends(current_user),
                     db: Session = Depends(get_db)):
    """One-tap add: create transactions for statement rows that are missing in the app."""
    owner = user.user_id
    imp = get_owned(db, Import, import_id, owner, "import")
    if imp.status != "confirmed":
        raise conflict("confirm the import before reconciling it")
    report = statement_recon.reconcile(db, owner, imp)
    missing = {m["row_number"] for m in report["missing_in_app"]}
    wanted = set(body.row_numbers) or missing
    bad = sorted(wanted - missing)
    if bad:
        raise validation_error("rows are not missing in the app", {"row_numbers": bad})
    created = 0
    for r in imp.rows:
        if r.row_number not in wanted:
            continue
        d = r.data
        tx = create_transaction(
            db, owner, amount_paise=d["amount_paise"], direction=d["direction"],
            occurred_at=datetime.fromisoformat(d["occurred_at"].replace("Z", "+00:00")),
            source="pdf_import" if imp.source_type == "pdf" else "csv_import", kind="unclassified",
            person_id=match_person_by_alias(db, owner, d.get("counterparty_raw")), account_id=imp.account_id,
            reference=d.get("reference"), counterparty_raw=d.get("counterparty_raw"), note=d.get("note"),
            app_source="bank", import_id=imp.id, import_row_id=r.id,
        )
        r.transaction_id = tx.id
        audit(db, owner, "transaction", tx.id, "create", None, tx_snapshot(tx) | {"via": "reconciliation"})
        created += 1
    db.commit()
    db.expire_all()
    imp = get_owned(db, Import, import_id, owner, "import")
    return statement_recon.reconcile(db, owner, imp) | {"created_count": created}


@router.post("/reconciliation/flag")
def flag_for_review(body: TxIdsIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Flag app transactions that a statement does not contain (they show up in the review inbox)."""
    n = 0
    for tid in body.transaction_ids:
        tx = get_owned(db, Transaction, tid, user.user_id, "transaction")
        if not tx.needs_review:
            tx.needs_review = True
            n += 1
    db.commit()
    return {"flagged": n}


# ---------------- A17 transfer detection ----------------
@router.get("/transfers/suggestions")
def transfer_suggestions(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    items = transfers.suggestions(db, user.user_id)
    return {"items": items, "total": len(items)}


@router.post("/transfers/suggestions/confirm")
def confirm_transfer(body: ConfirmTransferIn, user: CurrentUser = Depends(current_user),
                     db: Session = Depends(get_db)):
    out = []
    for tid in dict.fromkeys(body.transaction_ids):
        tx = get_owned(db, Transaction, tid, user.user_id, "transaction")
        before = tx_snapshot(tx)
        changed = tx.kind != body.kind
        tx.kind = body.kind
        tx.transfer_review = "confirmed"
        if tx.person_id is None:
            tx.needs_review = tx.duplicate_candidate_of_id is not None
        db.flush()
        if changed:
            ledger.sync_transaction(db, tx)
        audit(db, user.user_id, "transaction", tx.id, "transfer_confirm", before, tx_snapshot(tx))
        out.append(tx)
    db.commit()
    return {"transactions": [tx_out(t).model_dump(mode="json") for t in out]}


@router.post("/transfers/suggestions/dismiss")
def dismiss_transfer(body: TxIdsIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    for tid in body.transaction_ids:
        get_owned(db, Transaction, tid, user.user_id, "transaction").transfer_review = "dismissed"
    db.commit()
    return {"dismissed": len(body.transaction_ids)}


# ---------------- A18 transaction health ----------------
PERSON_KINDS = ("loan_given", "loan_taken", "repayment_received", "repayment_made", "gift_given", "gift_received",
                "shared_expense")


def _count(db: Session, stmt) -> int:
    return int(db.execute(select(func.count()).select_from(stmt.subquery())).scalar_one())


@router.get("/accuracy/health")
def transaction_health(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    base = select(Transaction.id).where(Transaction.owner_id == owner, Transaction.merged_into_id.is_(None))
    counting = base.where(Transaction.status == "success")
    total = _count(db, counting)
    has_split = select(TransactionSplit.transaction_id).where(TransactionSplit.owner_id == owner)
    duplicates = _count(db, base.where(Transaction.duplicate_candidate_of_id.is_not(None),
                                       Transaction.needs_review.is_(True)))
    missing_notes = _count(db, counting.where(or_(Transaction.note.is_(None), func.trim(Transaction.note) == ""),
                                              Transaction.category_id.is_(None),
                                              Transaction.kind.notin_(("self_transfer", "card_payment"))))
    uncategorized = _count(db, counting.where(Transaction.direction == "out", Transaction.category_id.is_(None),
                                              Transaction.kind.in_(tuple(finance.EXPENSE_KINDS)),
                                              Transaction.id.notin_(has_split)))
    unknown_person = _count(db, counting.where(Transaction.person_id.is_(None), or_(
        Transaction.kind.in_(PERSON_KINDS),
        (Transaction.needs_review.is_(True)) & (Transaction.duplicate_candidate_of_id.is_(None)))))
    refunds = int(db.execute(select(func.count()).select_from(Refund).where(
        Refund.owner_id == owner, Refund.state.in_(("expected", "partial")))).scalar_one())
    gaps = 0
    for imp in db.execute(select(Import).where(Import.owner_id == owner, Import.status == "confirmed")
                          .order_by(Import.created_at.desc()).limit(5)).scalars():
        gaps += statement_recon.gap_count(statement_recon.reconcile(db, owner, imp))
    suggestions = len(transfers.suggestions(db, owner))
    cutoff = datetime.now(timezone.utc) - timedelta(hours=48)
    pending = _count(db, base.where(Transaction.status == "pending", Transaction.occurred_at < cutoff))

    ratio = lambda n: n / max(total, 1)  # noqa: E731
    specs = [
        # key, label, count, penalty, description, link
        ("duplicates", "Possible duplicates", duplicates, min(20.0, duplicates * 4.0),
         "The same payment may be counted twice, inflating totals.", {"screen": "Review", "tab": "duplicates"}),
        ("reconciliation_gaps", "Statement gaps", gaps, min(20.0, gaps * 2.0),
         "Rows in your bank statements that don’t line up with the app.", {"screen": "Review", "tab": "statements"}),
        ("unknown_person", "Unknown person", unknown_person, min(15.0, unknown_person * 2.0),
         "Loans, repayments and gifts without a person can’t be settled.", {"screen": "Review", "tab": "person"}),
        ("uncategorized", "Uncategorised spending", uncategorized, round(20.0 * ratio(uncategorized), 1),
         "Spending without a category is missing from budgets and reports.",
         {"screen": "Review", "tab": "missing"}),
        ("missing_notes", "No note or category", missing_notes, round(10.0 * ratio(missing_notes), 1),
         "Payments with no note or category are hard to recognise later.", {"screen": "Review", "tab": "missing"}),
        ("unmatched_refunds", "Unmatched refunds", refunds, min(10.0, refunds * 3.0),
         "Refunds you’re expecting haven’t been matched to money in yet.", {"screen": "Review", "tab": "refunds"}),
        ("transfer_suggestions", "Possible self-transfers", suggestions, min(10.0, suggestions * 2.0),
         "Moving money between your own accounts isn’t spending or income.",
         {"screen": "Review", "tab": "transfers"}),
        ("pending_too_long", "Pending over 48 h", pending, min(10.0, pending * 2.0),
         "Pending payments should be marked successful or failed.", {"screen": "Review", "tab": "pending"}),
    ]
    items = [{"key": k, "label": label, "count": c, "penalty": round(p, 1), "description": d, "link": link}
             for k, label, c, p, d, link in specs]
    score = max(0, min(100, round(100 - sum(i["penalty"] for i in items))))
    grade = "excellent" if score >= 90 else "good" if score >= 75 else "fair" if score >= 50 else "needs_attention"
    explanation = [f"Starts at 100 for {total} counted payment{'s' if total != 1 else ''}."]
    for i in sorted(items, key=lambda i: -i["penalty"]):
        if i["penalty"] > 0:
            explanation.append(f"−{i['penalty']:g}: {i['count']} × {i['label'].lower()}.")
    if len(explanation) == 1:
        explanation.append("Nothing to fix — your records look complete.")
    return {"score": score, "grade": grade, "total_transactions": total, "items": items,
            "explanation": explanation, "generated_at": iso(datetime.now(timezone.utc))}


# ---------------- A15 balance history ----------------
@router.get("/accounts/{aid}/balance-history")
def balance_history(aid: uuid.UUID, from_: Optional[str] = Query(None, alias="from"), to: Optional[str] = None,
                    user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Daily closing balance = opening balance + confirmed (successful, non-merged) flows on the account."""
    acc = get_owned(db, Account, aid, user.user_id, "account")
    today = finance.today_ist()
    try:
        end_d = date.fromisoformat(to) if to else today
        start_d = date.fromisoformat(from_) if from_ else end_d - timedelta(days=89)
    except ValueError:
        raise bad_request("from/to must be YYYY-MM-DD")
    if start_d > end_d:
        raise bad_request("from must be on or before to")
    if (end_d - start_d).days > 730:
        raise bad_request("range too long (max 2 years)")
    flows = db.execute(select(Transaction.occurred_at, Transaction.direction, Transaction.amount_paise).where(
        Transaction.owner_id == user.user_id, Transaction.account_id == acc.id, Transaction.status == "success",
        Transaction.merged_into_id.is_(None),
        Transaction.occurred_at < finance.ist_day_start_utc(end_d + timedelta(days=1)),
    ).order_by(Transaction.occurred_at)).all()
    # credit-card accounts track what is owed: spending (out) raises it, payments (in) lower it
    sign = -1 if acc.type == "credit_card" else 1
    balance = acc.opening_balance_paise
    per_day: dict[date, list[int]] = {}
    for occurred, direction, amount in flows:
        d = finance.ist_date(occurred)
        delta = amount if direction == "in" else -amount
        if d < start_d:
            balance += delta * sign
            continue
        row = per_day.setdefault(d, [0, 0])
        row[0 if direction == "in" else 1] += amount
    start_balance = balance
    points = []
    d = start_d
    while d <= end_d:
        in_p, out_p = per_day.get(d, [0, 0])
        balance += (in_p - out_p) * sign
        points.append({"date": d.isoformat(), "balance_paise": balance, "in_paise": in_p, "out_paise": out_p})
        d += timedelta(days=1)
    return {
        "account_id": str(acc.id), "label": acc.label, "type": acc.type,
        "opening_balance_paise": acc.opening_balance_paise, "start_balance_paise": start_balance,
        "current_balance_paise": balance, "from": start_d.isoformat(), "to": end_d.isoformat(),
        "points": points,
        "note": "Opening balance plus successful payments linked to this account. "
                "Payments without an account are not included.",
    }


# ---------------- B05 person merges / unmerge ----------------
def _merge_out(m: PersonMerge) -> dict:
    return {
        "id": str(m.id), "kept_person_id": str(m.kept_person_id), "merged_person_id": str(m.merged_person_id),
        "merged_name": (m.merged_person or {}).get("display_name"),
        "moved_transaction_count": len(m.moved_transaction_ids or []),
        "moved_obligation_count": len(m.moved_obligation_ids or []),
        "alias_count": len((m.merged_person or {}).get("aliases") or []),
        "created_at": iso(m.created_at), "undone_at": iso(m.undone_at), "can_undo": m.undone_at is None,
    }


@router.get("/persons/{pid}/merges")
def list_merges(pid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    get_owned(db, Person, pid, user.user_id, "person")
    rows = db.execute(select(PersonMerge).where(PersonMerge.owner_id == user.user_id, PersonMerge.kept_person_id == pid,
                                                PersonMerge.undone_at.is_(None))
                      .order_by(PersonMerge.created_at.desc())).scalars().all()
    return {"items": [_merge_out(m) for m in rows]}


@router.post("/persons/{pid}/unmerge")
def unmerge_person(pid: uuid.UUID, body: UnmergeIn, user: CurrentUser = Depends(current_user),
                   db: Session = Depends(get_db)):
    owner = user.user_id
    keep = get_owned(db, Person, pid, owner, "person")
    m = db.execute(select(PersonMerge).where(PersonMerge.id == body.merge_id, PersonMerge.owner_id == owner)
                   .with_for_update()).scalar_one_or_none()
    if m is None or m.kept_person_id != keep.id:
        raise bad_request("merge not found for this person")
    if m.undone_at is not None:
        raise conflict("merge already undone")
    if db.get(Person, m.merged_person_id) is not None:
        raise conflict("the merged person already exists again")
    snap = m.merged_person or {}
    restored = Person(id=m.merged_person_id, owner_id=owner, display_name=snap.get("display_name") or "Restored",
                      contact_ref=snap.get("contact_ref"), note=snap.get("note"))
    if snap.get("created_at"):
        restored.created_at = datetime.fromisoformat(snap["created_at"])
    for a in snap.get("aliases") or []:
        restored.aliases.append(PersonAlias(owner_id=owner, alias_type=a["alias_type"], value=a["value"],
                                            confirmed=bool(a.get("confirmed"))))
    db.add(restored)
    db.flush()
    tx_ids = [uuid.UUID(i) for i in m.moved_transaction_ids or []]
    ob_ids = [uuid.UUID(i) for i in m.moved_obligation_ids or []]
    moved_back = 0
    if tx_ids:  # only those still pointing at the kept person (later edits win)
        moved_back = db.execute(sa_update(Transaction).where(
            Transaction.owner_id == owner, Transaction.id.in_(tx_ids), Transaction.person_id == keep.id)
            .values(person_id=restored.id)).rowcount
    if ob_ids:
        db.execute(sa_update(Obligation).where(
            Obligation.owner_id == owner, Obligation.id.in_(ob_ids), Obligation.person_id == keep.id)
            .values(person_id=restored.id))
    ident_ids = [uuid.UUID(i) for i in snap.get("identity_ids") or []]
    if ident_ids:  # Phase 2: confirmed identities that came from the merged person go back to them
        db.execute(sa_update(PersonIdentity).where(
            PersonIdentity.owner_id == owner, PersonIdentity.id.in_(ident_ids), PersonIdentity.person_id == keep.id)
            .values(person_id=restored.id))
    alias_ids = [uuid.UUID(i) for i in m.added_alias_ids or []]
    for a in list(keep.aliases):
        if a.id in alias_ids:
            keep.aliases.remove(a)
    for field_name, old in (m.kept_fields or {}).items():
        if getattr(keep, field_name) == snap.get(field_name):
            setattr(keep, field_name, old)
    m.undone_at = datetime.now(timezone.utc)
    db.flush()
    db.expire_all()
    # repayments may now belong to the other person: recompute their automatic allocations
    for tx in db.execute(select(Transaction).where(Transaction.owner_id == owner, Transaction.id.in_(tx_ids),
                                                   Transaction.kind.in_(tuple(finance.REPAYMENT_KINDS)
                                                                        + tuple(finance.OBLIGATION_KINDS)))
                         ).unique().scalars():
        ledger.sync_transaction(db, tx)
    audit(db, owner, "person", keep.id, "unmerge", {"merge_id": str(m.id)}, {"restored_person_id": str(restored.id)})
    db.commit()
    return {"kept_person_id": str(keep.id), "restored_person_id": str(restored.id),
            "moved_back_transactions": moved_back}
