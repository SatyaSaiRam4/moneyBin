from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import DateTime, cast, func, select
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import AppError, conflict, not_found
from ..models import SourceEvent, Transaction
from ..services import capture, notifications, payment_notes, questions
from ..services import coverage as coverage_svc
from ..services.banks import bank_name
from ..services.common import audit, get_owned, tx_out
from .devices import DEVICE_HEADER, check_event_device

router = APIRouter(prefix="/events", tags=["events"])


@router.post("/note")
def payment_note(body: schemas.PaymentNoteIn, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    """Save "what was it for?" on a captured payment WITHOUT the app UI (the phone's notification reply).
    Idempotent: sending the same words again changes nothing. 404 while the payment has not been uploaded yet
    (the phone keeps the note and sends it with the event)."""
    owner = user.user_id
    if body.transaction_id is not None:
        tx = get_owned(db, Transaction, body.transaction_id, owner, "payment")
    else:
        tx = payment_notes.find_by_event(db, owner, body.event_key or "")
    out = payment_notes.apply_note(db, owner, tx, body.text)
    db.commit()
    return out


@router.post("/name")
def payment_name(body: schemas.PaymentNameIn, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    """Save "who was it?" on a captured payment WITHOUT the app UI (notification Name / Contact). Idempotent.
    404 while the payment has not been uploaded yet (the phone keeps the name and sends it with the event)."""
    owner = user.user_id
    if body.transaction_id is not None:
        tx = get_owned(db, Transaction, body.transaction_id, owner, "payment")
    else:
        tx = payment_notes.find_by_event(db, owner, body.event_key or "")
    # "I paid to Munawar for books" -> the person is "Munawar" (a sentence is never stored as a name; the phone sends
    # the purpose through /events/note). A contact-picked name (phone given) is kept as it is.
    # "Is it Gangadhar?" -> Yes (person_id): the name is the one printed on the alert, kept as it is.
    name = body.name if (body.phone or body.person_id) else payment_notes.split_name_purpose(body.name)[0]
    out = questions.give_name(db, owner, tx, name, body.phone, person_id=body.person_id)
    db.commit()
    return out


@router.get("/watermark")
def watermark(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Where this profile's captured data ends, so a phone knows how far back to read its SMS inbox.

    ``last_event_at`` = the newest message time among the profile's captured events (message time, not upload
    time: a payment uploaded late must not hide older, still-unread messages); ``null`` when the profile has no
    captured events (a brand-new profile starts fresh from sign-in). Cheap: one aggregate on the owner's rows.
    """
    occurred = func.coalesce(cast(SourceEvent.payload["occurred_at"].astext, DateTime(timezone=True)),
                             SourceEvent.created_at)
    last, count = db.execute(select(func.max(occurred), func.count(SourceEvent.id))
                             .where(SourceEvent.owner_id == user.user_id)).one()
    tx_count = db.execute(select(func.count(Transaction.id)).where(Transaction.owner_id == user.user_id)).scalar_one()
    return {"last_event_at": last.isoformat() if last else None, "event_count": int(count or 0),
            "transaction_count": int(tx_count or 0)}


@router.get("/coverage")
def tracking_coverage(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Per capture source (sms, notification, email, receipt, statement, manual): how many payments, the last
    capture time, and the smallest incoming / outgoing amount SEEN so far (paise). "Smallest seen" is what this
    profile's own data shows; it is never a bank's SMS-alert limit."""
    return coverage_svc.coverage(db, user.user_id)


@router.post("/batch", response_model=schemas.EventsBatchOut)
def ingest_batch(body: schemas.EventsBatchIn, request: Request, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    owner = user.user_id
    # Capture ownership (Phase 1B): queued events are tagged with the profile they were captured for and
    # are never accepted under another account; the phone must be an authorized phone of this profile.
    if body.capture_owner_id is not None and body.capture_owner_id != owner:
        raise AppError(403, "capture_owner_mismatch",
                       "these payments were captured for a different account on this phone")
    check_event_device(db, owner, (request.headers.get(DEVICE_HEADER) or body.device_install_id or "").strip()
                       or None)
    counts = {"accepted": 0, "duplicates": 0, "needs_review": 0, "skipped": 0, "new_accounts": 0}
    out: list[Transaction] = []
    seen: set = set()
    created_txs: list[Transaction] = []
    unsure_events: list[SourceEvent] = []
    review_items: list[SourceEvent] = []
    auto_accounts: list = []

    def emit(tx):
        if tx is not None and tx.id not in seen:
            seen.add(tx.id)
            out.append(tx)

    for ev in body.events:
        existing = db.execute(select(SourceEvent).where(
            SourceEvent.owner_id == owner, SourceEvent.event_key == ev.event_key)).scalar_one_or_none()
        if existing is not None:
            counts["duplicates"] += 1
            if existing.transaction_id:
                emit(db.get(Transaction, existing.transaction_id))
            continue
        se = SourceEvent(owner_id=owner, event_key=ev.event_key, source=ev.source, app_source=ev.app_source,
                         package_name=ev.package_name, parser_version=ev.parser_version,
                         # parsed fields only (never the alert's raw text); empty fields are not stored
                         payload=ev.model_dump(mode="json", exclude_none=True))
        db.add(se)
        db.flush()
        res = capture.ingest(db, owner, ev, se)
        counts["new_accounts"] += int(res.new_account)
        if res.auto_account is not None:
            auto_accounts.append(res.auto_account)
        if res.skipped:
            counts["skipped"] += 1
        elif res.review_item:
            counts["needs_review"] += 1
            review_items.append(se)
        elif res.unsure:
            counts["needs_review"] += 1
            unsure_events.append(se)
        elif res.merged:
            counts["duplicates"] += 1
        elif res.created:
            counts["accepted"] += 1
            created_txs.append(res.tx)
            counts["needs_review"] += int(res.review)
        emit(res.tx)
        for extra in res.extra:
            emit(extra)

    # Phase 2: alerts + "who was this?" questions + repayment suggestions (best effort, deduplicated)
    notifications.on_ingest(db, owner, created_txs, unsure_events, counts["new_accounts"], auto_accounts,
                            review_items)
    db.commit()
    for tx in out:
        db.refresh(tx)
    return {**counts, "transactions": [tx_out(t) for t in out]}


def _unsure(db: Session, owner: uuid.UUID, eid: uuid.UUID) -> SourceEvent:
    se = db.get(SourceEvent, eid)
    if se is None or se.owner_id != owner:
        raise not_found("event")
    if se.state != "unsure":
        raise conflict("this message was already handled")
    return se


@router.get("/unsure")
def list_unsure(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.execute(select(SourceEvent).where(
        SourceEvent.owner_id == user.user_id, SourceEvent.state == "unsure",
    ).order_by(SourceEvent.created_at.desc()).limit(200)).scalars()
    items = []
    for se in rows:
        p = se.payload or {}
        items.append(schemas.UnsureEventOut(
            id=se.id, occurred_at=p.get("occurred_at"), amount_paise=p.get("amount_paise"),
            bank_name=bank_name(se.bank_code, p.get("bank_name")), account_suffix=se.account_suffix,
            counterparty_raw=p.get("counterparty_raw"), reference=p.get("reference"),
            sender_header=p.get("sender_header"), created_at=se.created_at,
        ).model_dump(mode="json"))
    return {"items": items}


@router.post("/unsure/{eid}/resolve", response_model=schemas.TransactionOut)
def resolve_unsure(eid: uuid.UUID, body: schemas.UnsureResolveIn, user: CurrentUser = Depends(current_user),
                   db: Session = Depends(get_db)):
    se = _unsure(db, user.user_id, eid)
    ev = capture.resolution_event(se, body.direction)
    res = capture.ingest(db, user.user_id, ev, se)
    if res.tx is None:
        raise conflict("this account is not tracked")
    audit(db, user.user_id, "source_event", se.id, "resolve_direction", None, {"direction": body.direction})
    db.commit()
    db.refresh(res.tx)
    return tx_out(res.tx)


@router.post("/unsure/{eid}/ignore", status_code=204)
def ignore_unsure(eid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    se = _unsure(db, user.user_id, eid)
    se.state = "ignored"
    db.commit()
    return Response(status_code=204)
