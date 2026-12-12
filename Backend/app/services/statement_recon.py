"""Statement reconciliation (A09): compare an imported statement with the ledger for the same period.

Each valid statement row is matched against the ledger (successful, non-merged transactions in the
statement's IST date range, limited to the statement account when one was chosen):

1. the transaction this import created for the row,
2. same reference (different amount -> amount mismatch),
3. the transaction the row was flagged a duplicate of,
4. same direction + amount within +/- 1 day (closest first),
5. same direction within +/- 1 day with a similar counterparty but a different amount -> mismatch,
otherwise the row is "missing in app". Ledger transactions left unmatched are "missing in statement".
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..models import Account, Import, Transaction
from . import finance
from .common import tx_out


def iso(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _row_dt(data: dict) -> datetime:
    return datetime.fromisoformat(data["occurred_at"].replace("Z", "+00:00"))


_WORD = re.compile(r"[a-z]{3,}")
_NOISE = {"upi", "imps", "neft", "rtgs", "transfer", "payment", "paid", "from", "the", "and", "via", "ref", "txn"}


def _tokens(text: Optional[str]) -> set[str]:
    return {w for w in _WORD.findall((text or "").lower()) if w not in _NOISE}


def similar(a: Optional[str], b: Optional[str]) -> bool:
    ta, tb = _tokens(a), _tokens(b)
    return bool(ta and tb and ta & tb)


def ledger_for(db: Session, owner: uuid.UUID, imp: Import, start: datetime, end: datetime) -> list[Transaction]:
    stmt = select(Transaction).where(
        Transaction.owner_id == owner, Transaction.merged_into_id.is_(None), Transaction.status == "success",
        Transaction.occurred_at >= start, Transaction.occurred_at < end,
    )
    if imp.account_id is not None:
        stmt = stmt.where(or_(Transaction.account_id == imp.account_id, Transaction.import_id == imp.id))
    else:
        # no statement account chosen: compare with everything except cash / wallet money
        non_bank = select(Account.id).where(Account.owner_id == owner, Account.type.in_(("cash", "wallet")))
        stmt = stmt.where(or_(Transaction.app_source.is_(None), Transaction.app_source != "cash"),
                          or_(Transaction.account_id.is_(None), Transaction.account_id.notin_(non_bank)))
    return list(db.execute(stmt.order_by(Transaction.occurred_at)).unique().scalars())


def reconcile(db: Session, owner: uuid.UUID, imp: Import) -> dict:
    rows = [r for r in imp.rows if r.error is None and r.data.get("occurred_at") and r.data.get("amount_paise")]
    base = {
        "import_id": str(imp.id), "filename": imp.filename, "status": imp.status,
        "account_id": str(imp.account_id) if imp.account_id else None, "created_at": iso(imp.created_at),
    }
    if not rows:
        return base | {
            "period": None,
            "summary": _summary(0, 0, 0, 0, 0, [], []),
            "matched": [], "missing_in_app": [], "missing_in_statement": [], "amount_mismatches": [],
        }
    days = [finance.ist_date(_row_dt(r.data)) for r in rows]
    first, last = min(days), max(days)
    start, end = finance.ist_day_start_utc(first), finance.ist_day_start_utc(last + timedelta(days=1))
    ledger = ledger_for(db, owner, imp, start, end)
    by_id = {t.id: t for t in ledger}
    used: set[uuid.UUID] = set()
    matched: list[dict] = []
    mismatches: list[dict] = []
    missing: list[dict] = []
    pending = []

    def take(row, tx: Transaction) -> None:
        used.add(tx.id)
        if tx.amount_paise == row.data["amount_paise"] and tx.direction == row.data["direction"]:
            matched.append({"row_number": row.row_number, "transaction_id": str(tx.id)})
        else:
            mismatches.append({"row_number": row.row_number, "data": row.data, "transaction": _tx(tx),
                               "difference_paise": row.data["amount_paise"] - tx.amount_paise})

    # passes 1-3: exact links
    by_ref: dict[str, Transaction] = {}
    for t in ledger:
        if t.reference:
            by_ref.setdefault(t.reference, t)
    for r in rows:
        tx = None
        if r.transaction_id and r.transaction_id in by_id and r.transaction_id not in used:
            tx = by_id[r.transaction_id]
        elif r.data.get("reference") and r.data["reference"] in by_ref and by_ref[r.data["reference"]].id not in used:
            tx = by_ref[r.data["reference"]]
        elif r.duplicate_of_id and r.duplicate_of_id in by_id and r.duplicate_of_id not in used \
                and by_id[r.duplicate_of_id].amount_paise == r.data["amount_paise"]:
            tx = by_id[r.duplicate_of_id]
        if tx is not None:
            take(r, tx)
        else:
            pending.append(r)

    # pass 4: amount + direction within a day either side (closest first)
    still = []
    for r in pending:
        when = _row_dt(r.data)
        cands = [t for t in ledger if t.id not in used and t.direction == r.data["direction"]
                 and t.amount_paise == r.data["amount_paise"]
                 and abs((finance.ist_date(t.occurred_at) - finance.ist_date(when)).days) <= 1]
        if cands:
            take(r, min(cands, key=lambda t: abs((t.occurred_at - when).total_seconds())))
        else:
            still.append(r)

    # pass 5: similar counterparty, different amount
    for r in still:
        when = _row_dt(r.data)
        cands = [t for t in ledger if t.id not in used and t.direction == r.data["direction"]
                 and abs((finance.ist_date(t.occurred_at) - finance.ist_date(when)).days) <= 1
                 and similar(r.data.get("counterparty_raw"), t.counterparty_raw or t.note
                             or (t.person.display_name if t.person else None))]
        if cands:
            take(r, min(cands, key=lambda t: abs((t.occurred_at - when).total_seconds())))
        else:
            missing.append({"row_number": r.row_number, "data": r.data})

    extra = [t for t in ledger if t.id not in used]
    st_in = sum(r.data["amount_paise"] for r in rows if r.data["direction"] == "in")
    st_out = sum(r.data["amount_paise"] for r in rows if r.data["direction"] == "out")
    app_in = sum(t.amount_paise for t in ledger if t.direction == "in")
    app_out = sum(t.amount_paise for t in ledger if t.direction == "out")
    matched.sort(key=lambda m: m["row_number"])
    mismatches.sort(key=lambda m: m["row_number"])
    missing.sort(key=lambda m: m["row_number"])
    return base | {
        "period": {"from": first.isoformat(), "to": last.isoformat()},
        "summary": _summary(len(rows), st_in, st_out, app_in, app_out, matched, mismatches)
        | {"missing_in_app": len(missing), "missing_in_statement": len(extra)},
        "matched": matched,
        "missing_in_app": missing,
        "missing_in_statement": [_tx(t) for t in extra],
        "amount_mismatches": mismatches,
    }


def _summary(n: int, st_in: int, st_out: int, app_in: int, app_out: int, matched: list, mismatches: list) -> dict:
    return {
        "statement_rows": n, "matched": len(matched), "missing_in_app": 0, "missing_in_statement": 0,
        "amount_mismatches": len(mismatches),
        "statement_in_paise": st_in, "statement_out_paise": st_out, "app_in_paise": app_in, "app_out_paise": app_out,
    }


def _tx(t: Transaction) -> dict:
    return tx_out(t).model_dump(mode="json")


def gap_count(report: dict) -> int:
    s = report["summary"]
    return s["missing_in_app"] + s["missing_in_statement"] + s["amount_mismatches"]
