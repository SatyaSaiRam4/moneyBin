"""One merged payment history with one person, across every app and bank.

Rules (same as the Reports): only successful, non-merged payments count; self-transfers never count.
A payment belongs to the person when it is linked to them, or when it is still unlinked but carries a
identity the user CONFIRMED for them (UPI id or exact name). Money is integer paise; months are IST.
"""

from __future__ import annotations

import base64
import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from ..models import Account, PersonIdentity, Transaction, TransactionSource
from .common import parse_bound

APP_LABEL = {"phonepe": "PhonePe", "gpay": "Google Pay", "paytm": "Paytm", "bank": "Bank SMS", "cash": "Cash",
             "other": "Other"}
SOURCE_LABEL = {"csv_import": "Import", "pdf_import": "Statement", "manual": "Added by you"}


def _belongs(owner: uuid.UUID, person_id: uuid.UUID, db: Session):
    upis = select(PersonIdentity.value).where(
        PersonIdentity.owner_id == owner, PersonIdentity.person_id == person_id, PersonIdentity.kind == "upi_id")
    names = select(PersonIdentity.value).where(
        PersonIdentity.owner_id == owner, PersonIdentity.person_id == person_id,
        PersonIdentity.kind == "name_alias")
    return or_(
        Transaction.person_id == person_id,
        and_(Transaction.person_id.is_(None), or_(
            func.lower(Transaction.upi_id).in_(upis),
            func.lower(func.regexp_replace(func.trim(Transaction.counterparty_raw), r"\s+", " ", "g")).in_(names))),
    )


def base_query(db: Session, owner: uuid.UUID, person_id: uuid.UUID, from_: Optional[str], to: Optional[str]):
    stmt = select(Transaction).where(
        Transaction.owner_id == owner, _belongs(owner, person_id, db),
        Transaction.status == "success", Transaction.merged_into_id.is_(None),
        Transaction.kind != "self_transfer")
    start, end = parse_bound(from_), parse_bound(to, end=True)
    if start:
        stmt = stmt.where(Transaction.occurred_at >= start)
    if end:
        stmt = stmt.where(Transaction.occurred_at < end)
    return stmt


def totals_and_months(db: Session, stmt) -> tuple[dict, list[dict]]:
    sub = stmt.order_by(None).with_only_columns(
        Transaction.id, Transaction.direction, Transaction.amount_paise,
        func.to_char(func.timezone("Asia/Kolkata", Transaction.occurred_at), "YYYY-MM").label("m")).subquery()
    rows = db.execute(select(
        sub.c.m,
        func.coalesce(func.sum(sub.c.amount_paise).filter(sub.c.direction == "in"), 0),
        func.coalesce(func.sum(sub.c.amount_paise).filter(sub.c.direction == "out"), 0),
        func.count()).group_by(sub.c.m).order_by(sub.c.m.desc())).all()
    months = [{"month": m, "got_paise": int(g), "paid_paise": int(p), "count": int(c)} for m, g, p, c in rows]
    got = sum(m["got_paise"] for m in months)
    paid = sum(m["paid_paise"] for m in months)
    return ({"got_paise": got, "paid_paise": paid, "net_paise": got - paid,
             "count": sum(m["count"] for m in months)}, months)


def apply_row_filters(stmt, direction: Optional[str], q: Optional[str]):
    if direction in ("in", "out"):
        stmt = stmt.where(Transaction.direction == direction)
    if q and q.strip():
        like = f"%{q.strip()}%"
        digits = "".join(ch for ch in q.split(".")[0] if ch.isdigit())
        conds = [Transaction.note.ilike(like), Transaction.purpose.ilike(like), Transaction.reference.ilike(like)]
        if digits:
            # "500" means rupees: matches ₹500 and ₹500.50; a typed "₹1,200" works too
            rupees = int(digits[:12])
            conds.append(and_(Transaction.amount_paise >= rupees * 100, Transaction.amount_paise < rupees * 100 + 100))
        stmt = stmt.where(or_(*conds))
    return stmt


def encode_cursor(tx: Transaction) -> str:
    return base64.urlsafe_b64encode(f"{tx.occurred_at.isoformat()}|{tx.id}".encode()).decode()


def decode_cursor(cursor: str) -> Optional[tuple[datetime, uuid.UUID]]:
    try:
        at, tid = base64.urlsafe_b64decode(cursor.encode()).decode().split("|")
        return datetime.fromisoformat(at), uuid.UUID(tid)
    except Exception:  # noqa: BLE001
        return None


def source_labels(db: Session, txs: list[Transaction]) -> dict[uuid.UUID, list[dict]]:
    """Every app/bank/channel that reported each payment (a merged payment lists all of them once)."""
    if not txs:
        return {}
    ids = [t.id for t in txs]
    out: dict[uuid.UUID, list[dict]] = {i: [] for i in ids}
    for s in db.execute(select(TransactionSource).where(TransactionSource.transaction_id.in_(ids))
                        .order_by(TransactionSource.created_at)).scalars():
        out[s.transaction_id].append({"app_source": s.app_source, "source": s.source})
    for t in txs:
        if not out[t.id]:
            out[t.id].append({"app_source": t.app_source, "source": t.source})
    for i, lst in out.items():
        seen, uniq = set(), []
        for s in lst:
            key = (s["app_source"], s["source"])
            if key not in seen:
                seen.add(key)
                uniq.append(s)
        out[i] = uniq
    return out


def label_of(app_source: Optional[str], source: Optional[str]) -> Optional[str]:
    if app_source in APP_LABEL and not (app_source == "other" and source in SOURCE_LABEL):
        return APP_LABEL[app_source]
    return SOURCE_LABEL.get(source or "", None)


def account_labels(db: Session, owner: uuid.UUID, txs: list[Transaction]) -> dict[uuid.UUID, str]:
    ids = {t.account_id for t in txs if t.account_id}
    if not ids:
        return {}
    out = {}
    for a in db.execute(select(Account).where(Account.owner_id == owner, Account.id.in_(ids))).scalars():
        name = a.nickname or a.bank_name or a.label
        out[a.id] = f"{name} ••{a.masked_suffix}" if a.masked_suffix else name
    return out



