from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import AppError
from ..models import SourceEvent, Transaction, TransactionSource
from ..services import ledger
from ..services.common import tx_out
from ..services.transactions import add_source, create_transaction, match_person_by_alias
from .devices import DEVICE_HEADER, check_event_device

router = APIRouter(prefix="/events", tags=["events"])

DUPLICATE_WINDOW = timedelta(minutes=10)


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
    accepted = duplicates = 0
    out: list[Transaction] = []
    seen: set = set()

    def emit(tx):
        if tx is not None and tx.id not in seen:
            seen.add(tx.id)
            out.append(tx)

    for ev in body.events:
        existing = db.execute(select(SourceEvent).where(
            SourceEvent.owner_id == owner, SourceEvent.event_key == ev.event_key)).scalar_one_or_none()
        if existing is not None:
            duplicates += 1
            if existing.transaction_id:
                emit(db.get(Transaction, existing.transaction_id))
            continue

        se = SourceEvent(owner_id=owner, event_key=ev.event_key, source=ev.source, app_source=ev.app_source,
                         package_name=ev.package_name, parser_version=ev.parser_version,
                         payload=ev.model_dump(mode="json"))
        db.add(se)
        db.flush()

        reference = ev.reference.strip() if ev.reference and ev.reference.strip() else None
        same_ref = None
        if reference:
            same_ref = db.execute(select(Transaction).where(
                Transaction.owner_id == owner, Transaction.reference == reference,
            ).order_by(Transaction.merged_into_id.is_not(None), Transaction.created_at)).unique().scalars().first()
            if same_ref is not None and same_ref.merged_into_id is not None:
                same_ref = db.get(Transaction, same_ref.merged_into_id) or same_ref
        if same_ref is not None:
            add_source(db, same_ref, source=ev.source, app_source=ev.app_source, reference=reference,
                       source_event_id=se.id)
            if same_ref.status == "pending" and ev.status != "pending":
                same_ref.status = ev.status
                db.flush()
                ledger.sync_transaction(db, same_ref)
            se.transaction_id = same_ref.id
            duplicates += 1
            emit(same_ref)
            continue

        candidate_stmt = select(Transaction).where(
            Transaction.owner_id == owner,
            Transaction.merged_into_id.is_(None),
            Transaction.amount_paise == ev.amount_paise,
            Transaction.direction == ev.direction,
            Transaction.occurred_at >= ev.occurred_at - DUPLICATE_WINDOW,
            Transaction.occurred_at <= ev.occurred_at + DUPLICATE_WINDOW,
        )
        if ev.counterparty_raw:
            candidate_stmt = candidate_stmt.where(Transaction.counterparty_raw == ev.counterparty_raw)
        else:
            candidate_stmt = candidate_stmt.where(Transaction.counterparty_raw.is_(None))
        candidate = db.execute(candidate_stmt.order_by(Transaction.occurred_at)).unique().scalars().first()

        person_id = match_person_by_alias(db, owner, ev.counterparty_raw)
        tx = create_transaction(
            db, owner, amount_paise=ev.amount_paise, direction=ev.direction, occurred_at=ev.occurred_at,
            source=ev.source, kind="unclassified", status=ev.status, person_id=person_id,
            reference=reference, counterparty_raw=ev.counterparty_raw, app_source=ev.app_source,
            needs_review=person_id is None or candidate is not None,
            duplicate_candidate_of_id=candidate.id if candidate else None,
            source_event_id=se.id,
        )
        se.transaction_id = tx.id
        accepted += 1
        emit(tx)

    db.commit()
    for tx in out:
        db.refresh(tx)
    return {"accepted": accepted, "duplicates": duplicates, "transactions": [tx_out(t) for t in out]}
