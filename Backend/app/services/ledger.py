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


def _inr(paise: int) -> str:
    return f"\u20b9{paise // 100:,}" + (f".{paise % 100:02d}" if paise % 100 else "")


def _manual_invalid_reason(tx: Transaction, ob, alloc: SettlementAllocation, used: int, counting: bool):
    if ob is None:
        return "its obligation no longer exists"
    if not counting:
        return "the payment is no longer successful"
    expected = "in" if ob.direction == "receivable" else "out"
    if tx.direction != expected:
        return f"a {ob.direction} is settled by {'money in' if expected == 'in' else 'money out'}"
    if used + alloc.amount_paise > tx.amount_paise:
        return "it is more than the payment amount"
    return None


def sync_transaction(db: Session, tx: Transaction, reallocate: bool = True) -> list[str]:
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

    # 2. allocations paid by this transaction. Manual settlements (made explicitly by the
    #    user) are kept while still valid; only automatic FIFO allocations are recomputed.
    warnings: list[str] = []
    if reallocate or not counting:
        manual_total = 0
        allocs = sorted(_allocations_of(db, tx), key=lambda a: (a.created_at is None, a.created_at))
        for alloc in allocs:
            ob = db.get(Obligation, alloc.obligation_id)
            if ob is not None:
                touched[ob.id] = ob
            if alloc.manual:
                reason = _manual_invalid_reason(tx, ob, alloc, manual_total, counting)
                if reason is None:
                    manual_total += alloc.amount_paise
                    continue
                warnings.append(
                    f"A manual settlement of {_inr(alloc.amount_paise)}"
                    f"{' to ' + ob.person.display_name if ob is not None and ob.person else ''}"
                    f" was removed: {reason}."
                )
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
            plan = finance.fifo_allocate([(ob, obligation_outstanding(ob)) for ob in candidates],
                                         tx.amount_paise - manual_total)
            for ob, amount in plan:
                db.add(SettlementAllocation(
                    owner_id=tx.owner_id, obligation_id=ob.id, transaction_id=tx.id, amount_paise=amount
                ))
                touched[ob.id] = ob
            db.flush()

    refresh_states(db, touched.values())
    db.flush()
    return warnings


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
