"""Creating transactions (shared by manual entry, events and CSV import)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import PersonAlias, PersonIdentity, Transaction, TransactionSource
from . import ledger


def match_person_by_alias(db: Session, owner_id: uuid.UUID, counterparty_raw: Optional[str]) -> Optional[uuid.UUID]:
    """Auto-match only via a *confirmed* alias whose value equals counterparty_raw."""
    if not counterparty_raw or not counterparty_raw.strip():
        return None
    value = counterparty_raw.strip().lower()
    # Phase 2: CONFIRMED identities (UPI id or exact name) come first
    ident = db.execute(
        select(PersonIdentity.person_id).where(
            PersonIdentity.owner_id == owner_id, PersonIdentity.kind.in_(("upi_id", "name_alias")),
            PersonIdentity.value.in_((value.replace(" ", ""), " ".join(value.split()))),
        ).order_by(PersonIdentity.kind, PersonIdentity.created_at)
    ).first()
    if ident:
        return ident[0]
    row = db.execute(
        select(PersonAlias.person_id).where(
            PersonAlias.owner_id == owner_id,
            PersonAlias.confirmed.is_(True),
            func.lower(func.trim(PersonAlias.value)) == value,
        ).order_by(PersonAlias.created_at)
    ).first()
    return row[0] if row else None


def create_transaction(
    db: Session,
    owner_id: uuid.UUID,
    *,
    amount_paise: int,
    direction: str,
    occurred_at: datetime,
    source: str,
    kind: str = "unclassified",
    status: str = "success",
    account_id: Optional[uuid.UUID] = None,
    person_id: Optional[uuid.UUID] = None,
    category_id: Optional[uuid.UUID] = None,
    note: Optional[str] = None,
    tags: Optional[list[str]] = None,
    reference: Optional[str] = None,
    counterparty_raw: Optional[str] = None,
    app_source: Optional[str] = None,
    source_memo: Optional[str] = None,
    needs_review: bool = False,
    duplicate_candidate_of_id: Optional[uuid.UUID] = None,
    import_id: Optional[uuid.UUID] = None,
    source_event_id: Optional[uuid.UUID] = None,
    import_row_id: Optional[uuid.UUID] = None,
) -> Transaction:
    tx = Transaction(
        id=uuid.uuid4(),
        owner_id=owner_id,
        amount_paise=amount_paise,
        direction=direction,
        occurred_at=occurred_at,
        source=source,
        kind=kind,
        status=status,
        account_id=account_id,
        person_id=person_id,
        category_id=category_id,
        note=note,
        tags=[t.strip() for t in (tags or []) if t and t.strip()],
        reference=(reference or None) and reference.strip() or None,
        counterparty_raw=counterparty_raw,
        app_source=app_source,
        source_memo=source_memo,
        needs_review=needs_review,
        duplicate_candidate_of_id=duplicate_candidate_of_id,
        import_id=import_id,
    )
    db.add(tx)
    db.flush()
    add_source(db, tx, source=source, app_source=app_source, reference=tx.reference,
               source_event_id=source_event_id, import_row_id=import_row_id)
    ledger.sync_transaction(db, tx)
    return tx


def add_source(db: Session, tx: Transaction, *, source: str, app_source: Optional[str] = None,
               reference: Optional[str] = None, source_event_id: Optional[uuid.UUID] = None,
               import_row_id: Optional[uuid.UUID] = None) -> TransactionSource:
    src = TransactionSource(
        owner_id=tx.owner_id, transaction_id=tx.id, original_transaction_id=tx.id, source=source,
        app_source=app_source, reference=reference, source_event_id=source_event_id, import_row_id=import_row_id,
    )
    db.add(src)
    db.flush()
    return src
