"""Keeps obligations / settlement allocations consistent with transactions."""

from __future__ import annotations

import uuid
from typing import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Obligation, SettlementAllocation, Transaction
from . import finance
from .common import obligation_outstanding


def refresh_states(db: Session, obligations: Iterable[Obligation]) -> None:
    for ob in obligations:
        db.refresh(ob, ["allocations"])
        ob.state = finance.next_obligation_state(ob.state, obligation_outstanding(ob))


def _allocations_of(db: Session, tx: Transaction) -> list[SettlementAllocation]:
    return list(db.execute(
        select(SettlementAllocation).where(
            SettlementAllocation.transaction_id == tx.id, SettlementAllocation.owner_id == tx.owner_id
        )
    ).scalars())


def sync_transaction(db: Session, tx: Transaction, reallocate: bool = True) -> None:
    """Derive obligations/allocations from a transaction after create/update/merge.

    - loan_given / loan_taken (counting, with a person) -> one auto obligation.
    - repayment_received / repayment_made -> FIFO allocation to the person's oldest
      open obligation of the matching direction; excess stays unallocated.
    - transactions that no longer count lose their auto obligation and allocations.
    """
    touched: dict[uuid.UUID, Obligation] = {}
    counting = finance.counts(tx)

    # 1. obligation originating from this transaction
    auto_obs = list(db.execute(
        select(Obligation).where(
            Obligation.owner_id == tx.owner_id,
            Obligation.origin_transaction_id == tx.id,
            Obligation.auto_created.is_(True),
        ).order_by(Obligation.created_at)
    ).unique().scalars())
    if counting and tx.kind in finance.OBLIGATION_KINDS and tx.person_id is not None:
        direction = finance.OBLIGATION_KINDS[tx.kind]
        if auto_obs:
            ob = auto_obs.pop(0)
            ob.principal_paise = tx.amount_paise
            ob.person_id = tx.person_id
            ob.direction = direction
            ob.opened_at = tx.occurred_at
        else:
            ob = Obligation(
                owner_id=tx.owner_id, person_id=tx.person_id, direction=direction,
                principal_paise=tx.amount_paise, state="open", origin_transaction_id=tx.id,
                auto_created=True, opened_at=tx.occurred_at,
            )
            db.add(ob)
        db.flush()
        touched[ob.id] = ob
    for stale in auto_obs:
        db.delete(stale)
    db.flush()

    # 2. allocations paid by this transaction
    if reallocate or not counting:
        for alloc in _allocations_of(db, tx):
            ob = db.get(Obligation, alloc.obligation_id)
            if ob is not None:
                touched[ob.id] = ob
            db.delete(alloc)
        db.flush()

        if counting and tx.kind in finance.REPAYMENT_KINDS and tx.person_id is not None:
            direction = finance.REPAYMENT_KINDS[tx.kind]
            candidates = list(db.execute(
                select(Obligation).where(
                    Obligation.owner_id == tx.owner_id,
                    Obligation.person_id == tx.person_id,
                    Obligation.direction == direction,
                    Obligation.state == "open",
                ).order_by(Obligation.opened_at, Obligation.created_at)
            ).unique().scalars())
            for ob in candidates:
                db.refresh(ob, ["allocations"])
            plan = finance.fifo_allocate([(ob, obligation_outstanding(ob)) for ob in candidates], tx.amount_paise)
            for ob, amount in plan:
                db.add(SettlementAllocation(
                    owner_id=tx.owner_id, obligation_id=ob.id, transaction_id=tx.id, amount_paise=amount
                ))
                touched[ob.id] = ob
            db.flush()

    refresh_states(db, touched.values())
    db.flush()


def detach_transaction(db: Session, tx: Transaction) -> None:
    """Before deleting a transaction: drop its auto obligations and its allocations."""
    touched: dict[uuid.UUID, Obligation] = {}
    for ob in db.execute(
        select(Obligation).where(
            Obligation.owner_id == tx.owner_id, Obligation.origin_transaction_id == tx.id,
            Obligation.auto_created.is_(True),
        )
    ).unique().scalars():
        db.delete(ob)
    db.flush()
    for alloc in _allocations_of(db, tx):
        ob = db.get(Obligation, alloc.obligation_id)
        if ob is not None:
            touched[ob.id] = ob
        db.delete(alloc)
    db.flush()
    refresh_states(db, [o for o in touched.values() if o in db])
    db.flush()
