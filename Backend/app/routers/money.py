"""Money to receive / Money to pay (two plain lists over ``obligations``) and repayment suggestions."""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from connections import get_db

from ..auth import CurrentUser, current_user
from ..models import Obligation, RecurringItem, Refund, Transaction
from ..schemas_people import ConfirmMatchIn
from ..services import finance, repayments
from ..services.common import get_owned, obligation_out, obligation_outstanding, tx_out

router = APIRouter(tags=["money"])


def _list(db: Session, owner: uuid.UUID, direction: str, category: Optional[str], status: str) -> dict:
    stmt = select(Obligation).where(Obligation.owner_id == owner, Obligation.direction == direction)
    if category:
        stmt = stmt.where(Obligation.category == category)
    obs = list(db.execute(stmt.order_by(Obligation.due_date.asc().nulls_last(), Obligation.opened_at.desc())
                          ).unique().scalars())
    items = []
    total = overdue_total = 0
    for ob in obs:
        o = obligation_out(ob)
        active = ob.state in finance.ACTIVE_OBLIGATION_STATES
        if status == "active" and not active:
            continue
        if status == "completed" and ob.state != "settled":
            continue
        items.append({**o.model_dump(mode="json"), "reason": ob.note, "expected_date": ob.due_date.isoformat()
                      if ob.due_date else None, "received_paise": o.allocated_paise, "remaining_paise": o.outstanding_paise,
                      "status": "completed" if ob.state == "settled" else "overdue" if o.is_overdue else ob.state,
                      "repayment_count": len(ob.allocations)})
        if active:
            total += o.outstanding_paise
            if o.is_overdue:
                overdue_total += o.outstanding_paise
    return {"items": items, "total_outstanding_paise": total, "overdue_paise": overdue_total, "count": len(items)}


@router.get("/money/receive")
def money_to_receive(category: Optional[str] = None, status: Literal["active", "completed", "all"] = "active",
                     user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    out = _list(db, user.user_id, "receivable", category, status)
    refunds = []
    for r in db.execute(select(Refund).where(Refund.owner_id == user.user_id,
                                             Refund.state.in_(("expected", "partial"))).order_by(Refund.created_at)
                        ).scalars():
        orig = db.get(Transaction, r.original_transaction_id)
        refunds.append({"id": str(r.id), "expected_paise": r.expected_paise, "state": r.state, "note": r.note,
                        "original_transaction_id": str(r.original_transaction_id),
                        "merchant": orig.counterparty_raw if orig else None})
    return {**out, "refunds": refunds}


@router.get("/money/pay")
def money_to_pay(category: Optional[str] = None, status: Literal["active", "completed", "all"] = "active",
                 user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    out = _list(db, user.user_id, "payable", category, status)
    today = finance.today_ist()
    regular = [r for r in db.execute(select(RecurringItem).where(
        RecurringItem.owner_id == user.user_id, RecurringItem.active.is_(True),
        RecurringItem.next_due <= today + timedelta(days=30)).order_by(RecurringItem.next_due)).scalars()]
    return {**out, "regular_due_soon": [
        {"id": str(r.id), "name": r.name, "type": r.type, "amount_paise": r.amount_paise,
         "next_due": r.next_due.isoformat(), "overdue": r.next_due < today} for r in regular],
        "regular_due_soon_paise": sum(r.amount_paise for r in regular)}


@router.get("/obligations/{oid}/repayments")
def obligation_repayments(oid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    ob = get_owned(db, Obligation, oid, user.user_id, "obligation")
    return {"obligation": obligation_out(ob).model_dump(mode="json"),
            "items": repayments.history(db, user.user_id, ob.id), "remaining_paise": obligation_outstanding(ob)}


@router.get("/repayments/suggestions")
def list_suggestions(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    rows = repayments.list_suggestions(db, user.user_id)
    return {"items": [repayments.view(db, m) for m in rows]}


@router.post("/repayments/{mid}/confirm")
def confirm_match(mid: uuid.UUID, body: Optional[ConfirmMatchIn] = None, user: CurrentUser = Depends(current_user),
                  db: Session = Depends(get_db)):
    m = repayments.confirm(db, user.user_id, mid, body.amount_paise if body else None)
    out = repayments.view(db, m)
    db.commit()
    return out


@router.post("/repayments/{mid}/reject")
def reject_match(mid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    m = repayments.reject(db, user.user_id, mid)
    out = repayments.view(db, m)
    db.commit()
    return out


@router.post("/repayments/{mid}/undo")
def undo_match(mid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    m = repayments.undo(db, user.user_id, mid)
    out = repayments.view(db, m)
    db.commit()
    return out
