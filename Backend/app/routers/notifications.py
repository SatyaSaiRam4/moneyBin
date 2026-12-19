"""Notification Centre endpoints."""

from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from connections import get_db

from ..auth import CurrentUser, current_user
from ..errors import not_found, validation_error
from ..models import NOTIFICATION_TYPES, Notification
from ..schemas_people import NotificationActionIn, PrefsIn
from ..services import notifications, payment_notes, questions, repayments
from .questions import to_answer

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _out(n: Notification) -> dict:
    return {
        "id": str(n.id), "type": n.type, "title_key": n.title_key, "body_key": n.body_key, "params": n.params or {},
        "entity_type": n.entity_type, "entity_id": str(n.entity_id) if n.entity_id else None,
        "action_state": n.action_state, "created_at": n.created_at.isoformat(),
        "read_at": n.read_at.isoformat() if n.read_at else None,
        "resolved_at": n.resolved_at.isoformat() if n.resolved_at else None,
        # reply with Maya: the Maya screen is built separately; the app falls back to a message until then
        "maya_link": f"moneytrack://maya?context={n.id}",
    }


def _get(db: Session, owner: uuid.UUID, nid: uuid.UUID) -> Notification:
    n = db.get(Notification, nid)
    if n is None or n.owner_id != owner:
        raise not_found("notification")
    return n


@router.get("")
def list_notifications(unread: bool = False, type: Optional[str] = None, limit: int = Query(50, ge=1, le=200),
                       offset: int = Query(0, ge=0), user: CurrentUser = Depends(current_user),
                       db: Session = Depends(get_db)):
    if payment_notes.sweep_missing_purpose(db, user.user_id):
        db.commit()  # answered from the phone's notification, Maya or the payment screen: close the item
    stmt = select(Notification).where(Notification.owner_id == user.user_id)
    if unread:
        stmt = stmt.where(Notification.read_at.is_(None))
    if type:
        if type not in NOTIFICATION_TYPES:
            raise validation_error("unknown notification type")
        stmt = stmt.where(Notification.type == type)
    rows = db.execute(stmt.order_by(Notification.created_at.desc(), Notification.id).limit(limit).offset(offset)
                      ).scalars().all()
    return {"items": [_out(n) for n in rows], "unread_count": notifications.unread_count(db, user.user_id),
            "limit": limit, "offset": offset}


@router.get("/unread-count")
def unread_count(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    if payment_notes.sweep_missing_purpose(db, user.user_id):
        db.commit()
    return {"unread_count": notifications.unread_count(db, user.user_id)}


@router.post("/check")
def run_checks(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """The app calls this when it opens: due-date, reminder and tracking checks. Safe to call repeatedly."""
    out = notifications.run_checks(db, user.user_id)
    db.commit()
    return out


@router.post("/read-all")
def read_all(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    n = notifications.mark_all_read(db, user.user_id)
    db.commit()
    return {"marked": n, "unread_count": 0}


@router.get("/preferences")
def get_prefs(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return {"types": notifications.prefs_map(db, user.user_id),
            "purpose_reminder_limit": notifications.reminder_limit(db, user.user_id)}


@router.put("/preferences")
def put_prefs(body: PrefsIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    unknown = [t for t in body.types if t not in NOTIFICATION_TYPES]
    if unknown:
        raise validation_error("unknown notification type", {"types": unknown})
    types = notifications.set_prefs(db, user.user_id, body.types)
    if body.purpose_reminder_limit is not None:
        notifications.set_reminder_limit(db, user.user_id, body.purpose_reminder_limit)
    out = {"types": types, "purpose_reminder_limit": notifications.reminder_limit(db, user.user_id)}
    db.commit()
    return out


@router.get("/{nid}")
def get_one(nid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return _out(_get(db, user.user_id, nid))


@router.post("/{nid}/read")
def read_one(nid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    _get(db, user.user_id, nid)
    n = notifications.mark_read(db, user.user_id, nid)
    db.commit()
    return _out(n)


@router.post("/{nid}/action")
def act(nid: uuid.UUID, body: NotificationActionIn, user: CurrentUser = Depends(current_user),
        db: Session = Depends(get_db)):
    """Finish what a notification asks: answer (pick a person / purpose), skip, confirm or reject a suggestion."""
    owner = user.user_id
    n = _get(db, owner, nid)
    result: dict = {}
    if body.action == "dismiss":
        n.read_at = n.read_at or notifications._now()
    elif n.entity_type == "question" and n.entity_id:
        if body.action == "answer":
            result = questions.answer(db, owner, n.entity_id, to_answer(body),
                                      expect_transaction_id=body.transaction_id)
        elif body.action == "skip":
            result = questions.skip(db, owner, n.entity_id)
        else:
            raise validation_error("use 'answer' or 'skip' for a question")
    elif n.entity_type == "repayment_match" and n.entity_id:
        if body.action == "confirm":
            m = repayments.confirm(db, owner, n.entity_id, body.amount_paise)
        elif body.action == "reject":
            m = repayments.reject(db, owner, n.entity_id)
        else:
            raise validation_error("use 'confirm' or 'reject' for a repayment suggestion")
        result = {"match": repayments.view(db, m)}
    else:
        raise validation_error("this notification has no action")
    db.refresh(n)
    n.read_at = n.read_at or notifications._now()
    db.flush()
    out = {"notification": _out(n), **result}
    db.commit()
    return out
