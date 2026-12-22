"""Tracking coverage numbers from the profile's OWN transactions (never from other profiles, never thresholds).

``smallest seen`` (min_in / min_out) is only what has been captured so far: it is NOT a bank's SMS-alert limit.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import Transaction, TransactionSource

SOURCE_KINDS = ("sms", "notification", "email", "receipt", "statement", "manual")
_GROUP = {"csv_import": "statement", "pdf_import": "statement", "statement": "statement"}


def source_group(source: Optional[str]) -> str:
    s = (source or "").lower()
    return _GROUP.get(s, s) if (_GROUP.get(s, s) in SOURCE_KINDS) else "other"


def coverage(db: Session, owner: uuid.UUID) -> dict:
    rows = db.execute(
        select(TransactionSource.source, Transaction.direction, func.count(Transaction.id),
               func.min(Transaction.amount_paise), func.max(TransactionSource.created_at))
        .join(Transaction, Transaction.id == TransactionSource.transaction_id)
        .where(TransactionSource.owner_id == owner, Transaction.owner_id == owner,
               Transaction.merged_into_id.is_(None), Transaction.status == "success")
        .group_by(TransactionSource.source, Transaction.direction)).all()
    by: dict[str, dict] = {k: {"count": 0, "last_capture_at": None, "min_in_paise": None, "min_out_paise": None}
                           for k in SOURCE_KINDS}
    for src, direction, n, mn, last in rows:
        g = source_group(src)
        if g == "other":
            continue
        e = by[g]
        e["count"] += int(n)
        if last is not None and (e["last_capture_at"] is None or last > e["last_capture_at"]):
            e["last_capture_at"] = last
        key = "min_in_paise" if direction == "in" else "min_out_paise"
        if mn is not None and (e[key] is None or int(mn) < e[key]):
            e[key] = int(mn)

    def _iso(d: Optional[datetime]) -> Optional[str]:
        return d.isoformat() if d else None

    auto = [by[k] for k in SOURCE_KINDS if k != "manual"]
    lasts = [e["last_capture_at"] for e in auto if e["last_capture_at"]]
    mins_in = [e["min_in_paise"] for e in by.values() if e["min_in_paise"] is not None]
    mins_out = [e["min_out_paise"] for e in by.values() if e["min_out_paise"] is not None]
    out_by = {k: {**v, "last_capture_at": _iso(v["last_capture_at"])} for k, v in by.items()}
    return {"last_capture_at": _iso(max(lasts)) if lasts else None,
            "min_in_paise": min(mins_in) if mins_in else None,
            "min_out_paise": min(mins_out) if mins_out else None,
            "by_source": out_by,
            "note": "smallest_seen_is_not_a_bank_limit"}
