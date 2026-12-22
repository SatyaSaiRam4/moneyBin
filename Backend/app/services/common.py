"""Shared helpers: owner-scoped lookups, serialization, date-range parsing."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional, Type, TypeVar

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..errors import bad_request, not_found
from ..models import AuditEvent, Obligation, Person, Transaction
from .. import schemas
from . import finance

M = TypeVar("M")


def get_owned(db: Session, model: Type[M], obj_id: uuid.UUID, owner_id: uuid.UUID, what: str = "resource") -> M:
    obj = db.execute(select(model).where(model.id == obj_id, model.owner_id == owner_id)).unique().scalar_one_or_none()
    if obj is None:
        raise not_found(what)
    return obj


def check_owned(db: Session, model: Type[Any], obj_id: Optional[uuid.UUID], owner_id: uuid.UUID, what: str) -> None:
    if obj_id is None:
        return
    found = db.execute(select(model.id).where(model.id == obj_id, model.owner_id == owner_id)).first()
    if not found:
        raise not_found(what)


def paginate(db: Session, stmt, limit: int, offset: int) -> tuple[list, int]:
    total = db.execute(select(func.count()).select_from(stmt.order_by(None).subquery())).scalar_one()
    items = db.execute(stmt.limit(limit).offset(offset)).unique().scalars().all()
    return list(items), total


def tx_out(tx: Transaction) -> schemas.TransactionOut:
    return schemas.TransactionOut(
        id=tx.id,
        account_id=tx.account_id,
        person_id=tx.person_id,
        person_name=tx.person.display_name if tx.person else None,
        amount_paise=tx.amount_paise,
        currency=tx.currency,
        direction=tx.direction,
        kind=tx.kind,
        status=tx.status,
        occurred_at=tx.occurred_at,
        reference=tx.reference,
        counterparty_raw=tx.counterparty_raw,
        note=tx.note,
        source_memo=tx.source_memo,
        category_id=tx.category_id,
        category_name=tx.category.name if tx.category else None,
        tags=list(tx.tags or []),
        source=tx.source,
        app_source=tx.app_source,
        needs_review=tx.needs_review,
        merged_into_id=tx.merged_into_id,
        splits=[schemas.SplitOut.model_validate(s) for s in tx.splits],
        created_at=tx.created_at,
        updated_at=tx.updated_at,
        client_id=tx.client_id,
        upi_id=tx.upi_id,
        channel=tx.channel,
        purpose=tx.purpose,
    )


def tx_snapshot(tx: Transaction) -> dict:
    return tx_out(tx).model_dump(mode="json", exclude={"splits", "person_name", "category_name", "warnings"})


def obligation_allocated(ob: Obligation) -> int:
    return sum(a.amount_paise for a in ob.allocations)


def obligation_outstanding(ob: Obligation) -> int:
    return finance.obligation_outstanding(ob.principal_paise, obligation_allocated(ob), ob.written_off_paise)


def obligation_out(ob: Obligation) -> schemas.ObligationOut:
    allocated = obligation_allocated(ob)
    return schemas.ObligationOut(
        id=ob.id,
        person_id=ob.person_id,
        person_name=ob.person.display_name if ob.person else None,
        direction=ob.direction,
        principal_paise=ob.principal_paise,
        allocated_paise=allocated,
        outstanding_paise=finance.obligation_outstanding(ob.principal_paise, allocated, ob.written_off_paise),
        due_date=ob.due_date,
        state=ob.state,
        note=ob.note,
        origin_transaction_id=ob.origin_transaction_id,
        created_at=ob.created_at,
        counterparty_status=ob.counterparty_status,
        counterparty_note=ob.counterparty_note,
        category=ob.category,
        is_overdue=bool(ob.due_date and ob.state in finance.ACTIVE_OBLIGATION_STATES
                        and ob.due_date < finance.today_ist() and obligation_outstanding(ob) > 0),
    )


def audit(db: Session, owner_id: uuid.UUID, entity_type: str, entity_id: uuid.UUID, action: str,
          before: Optional[dict] = None, after: Optional[dict] = None) -> None:
    db.add(AuditEvent(owner_id=owner_id, entity_type=entity_type, entity_id=entity_id,
                      action=action, before=before, after=after))


def parse_bound(value: Optional[str], end: bool = False) -> Optional[datetime]:
    """Parse a ``from``/``to`` query value.

    ``YYYY-MM-DD`` means an Asia/Kolkata calendar day: ``from`` = start of the day,
    ``to`` = start of the next day (exclusive). Full ISO datetimes are used as given
    (naive = UTC).
    """
    if value is None or value == "":
        return None
    v = value.strip()
    try:
        if len(v) == 10:
            d = date.fromisoformat(v)
            return finance.ist_day_start_utc(d + timedelta(days=1) if end else d)
        dt = datetime.fromisoformat(v.replace("Z", "+00:00"))
    except ValueError:
        raise bad_request(f"invalid date/datetime: {value}")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def find_or_create_person(db: Session, owner_id: uuid.UUID, name: str) -> Person:
    """The owner's person with this name, matched ignoring letter case and repeated spaces ("munawar", "Munawar ",
    "MUNAWAR  K" never make a second row); a new person only when nobody matches."""
    import re as _re
    name = _re.sub(r"\s+", " ", (name or "").strip())
    if not name:
        raise bad_request("person_name must not be empty")
    person = db.execute(
        select(Person).where(
            Person.owner_id == owner_id,
            func.lower(func.regexp_replace(func.trim(Person.display_name), r"\s+", " ", "g")) == name.lower(),
        ).order_by(Person.created_at)
    ).scalars().first()
    if person is None:
        person = Person(owner_id=owner_id, display_name=name)
        db.add(person)
        db.flush()
    return person
