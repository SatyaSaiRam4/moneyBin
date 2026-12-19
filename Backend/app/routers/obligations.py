from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import conflict, validation_error
from ..models import Obligation, Person, SettlementAllocation, Transaction
from ..services import finance
from ..services.common import audit, check_owned, get_owned, obligation_out, obligation_outstanding, paginate
from ..services.ledger import refresh_states

router = APIRouter(prefix="/obligations", tags=["obligations"])

_STATE_ACTIONS = {"write_off": "written_off", "dispute": "disputed", "reopen": "open"}


@router.get("", response_model=schemas.Page[schemas.ObligationOut])
def list_obligations(person_id: Optional[uuid.UUID] = None, state: Optional[schemas.ObligationState] = None,
                     direction: Optional[schemas.ObligationDirection] = None,
                     limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
                     user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    stmt = select(Obligation).where(Obligation.owner_id == user.user_id)
    if person_id:
        stmt = stmt.where(Obligation.person_id == person_id)
    if state:
        stmt = stmt.where(Obligation.state == state)
    if direction:
        stmt = stmt.where(Obligation.direction == direction)
    items, total = paginate(db, stmt.order_by(Obligation.opened_at.desc(), Obligation.created_at.desc()), limit, offset)
    return {"items": [obligation_out(o) for o in items], "total": total, "limit": limit, "offset": offset}


@router.post("", response_model=schemas.ObligationOut, status_code=201)
def create_obligation(body: schemas.ObligationIn, user: CurrentUser = Depends(current_user),
                      db: Session = Depends(get_db)):
    check_owned(db, Person, body.person_id, user.user_id, "person")
    opened_at = None
    if body.origin_transaction_id:
        origin = get_owned(db, Transaction, body.origin_transaction_id, user.user_id, "transaction")
        opened_at = origin.occurred_at
    ob = Obligation(owner_id=user.user_id, person_id=body.person_id, direction=body.direction,
                    principal_paise=body.principal_paise, due_date=body.due_date, note=body.note,
                    origin_transaction_id=body.origin_transaction_id, state="open", auto_created=False,
                    category=body.category)
    if opened_at:
        ob.opened_at = opened_at
    db.add(ob)
    db.commit()
    db.refresh(ob)
    return obligation_out(ob)


@router.get("/{oid}", response_model=schemas.ObligationOut)
def get_obligation(oid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return obligation_out(get_owned(db, Obligation, oid, user.user_id, "obligation"))


@router.patch("/{oid}", response_model=schemas.ObligationOut)
def patch_obligation(oid: uuid.UUID, body: schemas.ObligationPatch, user: CurrentUser = Depends(current_user),
                     db: Session = Depends(get_db)):
    ob = get_owned(db, Obligation, oid, user.user_id, "obligation")
    data = body.model_dump(exclude_unset=True)
    before = obligation_out(ob).model_dump(mode="json")
    if "due_date" in data:
        ob.due_date = data["due_date"]
    if "note" in data:
        ob.note = data["note"]
    if "category" in data:
        ob.category = data["category"]
    if data.get("state"):
        target = _STATE_ACTIONS.get(data["state"], data["state"])
        if target == "written_off":
            if ob.state == "settled":
                raise conflict("obligation already settled")
            ob.written_off_paise = obligation_outstanding(ob) + ob.written_off_paise
            ob.state = "written_off"
        elif target == "disputed":
            if ob.state in ("settled", "written_off"):
                raise conflict(f"cannot dispute a {ob.state} obligation")
            ob.state = "disputed"
        elif target == "open":
            ob.written_off_paise = 0
            ob.state = "open"
            db.flush()
            refresh_states(db, [ob])
    audit(db, user.user_id, "obligation", ob.id, "update", before, None)
    db.commit()
    db.refresh(ob)
    return obligation_out(ob)


@router.post("/{oid}/settlements", response_model=schemas.ObligationOut, status_code=201)
def add_settlement(oid: uuid.UUID, body: schemas.SettlementIn, user: CurrentUser = Depends(current_user),
                   db: Session = Depends(get_db)):
    ob = get_owned(db, Obligation, oid, user.user_id, "obligation")
    tx = get_owned(db, Transaction, body.transaction_id, user.user_id, "transaction")
    if ob.state not in finance.ACTIVE_OBLIGATION_STATES:
        raise conflict(f"obligation is {ob.state}")
    if not finance.counts(tx):
        raise validation_error("only successful, non-merged transactions can settle an obligation")
    expected_dir = "in" if ob.direction == "receivable" else "out"
    if tx.direction != expected_dir:
        raise validation_error(f"a {ob.direction} obligation is settled by direction={expected_dir} transactions")
    outstanding = obligation_outstanding(ob)
    used = db.execute(select(func.coalesce(func.sum(SettlementAllocation.amount_paise), 0)).where(
        SettlementAllocation.owner_id == user.user_id, SettlementAllocation.transaction_id == tx.id)).scalar_one()
    tx_remaining = tx.amount_paise - int(used)
    if body.amount_paise > outstanding:
        raise validation_error("amount exceeds obligation outstanding", {"outstanding_paise": outstanding})
    if body.amount_paise > tx_remaining:
        raise validation_error("amount exceeds transaction amount remaining", {"remaining_paise": tx_remaining})
    db.add(SettlementAllocation(owner_id=user.user_id, obligation_id=ob.id, transaction_id=tx.id,
                                amount_paise=body.amount_paise, manual=True))
    db.flush()
    refresh_states(db, [ob])
    audit(db, user.user_id, "obligation", ob.id, "settlement", None,
          {"transaction_id": str(tx.id), "amount_paise": body.amount_paise})
    db.commit()
    db.refresh(ob)
    return obligation_out(ob)
