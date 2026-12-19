"""Repayment matching: SUGGEST that a payment settles an open obligation; allocate only when confirmed.

A payment from/to a person who has an open obligation in that direction produces one suggestion. Nothing is
assumed: until the user confirms, no allocation exists and totals are unchanged. Confirming uses the existing
settlement allocation (no second transaction) and turns the payment into a repayment so it is not also
counted as income / spending. Undo removes the allocation and restores the previous kind.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..errors import conflict, not_found, validation_error
from ..models import Obligation, RepaymentMatch, SettlementAllocation, Transaction
from . import finance, notifications
from .common import audit, obligation_outstanding


def _free_paise(db: Session, tx: Transaction) -> int:
    used = db.execute(select(func.coalesce(func.sum(SettlementAllocation.amount_paise), 0)).where(
        SettlementAllocation.owner_id == tx.owner_id, SettlementAllocation.transaction_id == tx.id)).scalar_one()
    return tx.amount_paise - int(used)


def suggest_for_transaction(db: Session, tx: Transaction) -> Optional[RepaymentMatch]:
    """One suggestion for the person's oldest open obligation in the matching direction, or None."""
    if tx.person_id is None or not finance.counts(tx):
        return None
    if tx.kind in finance.REPAYMENT_KINDS or tx.kind in finance.OBLIGATION_KINDS:
        return None  # already classified; the ledger handles these
    direction = "receivable" if tx.direction == "in" else "payable"
    free = _free_paise(db, tx)
    if free <= 0:
        return None
    obs = db.execute(select(Obligation).where(
        Obligation.owner_id == tx.owner_id, Obligation.person_id == tx.person_id,
        Obligation.direction == direction, Obligation.state == "open",
    ).order_by(Obligation.opened_at, Obligation.created_at)).unique().scalars()
    for ob in obs:
        if ob.origin_transaction_id == tx.id:
            continue
        left = obligation_outstanding(ob)
        if left <= 0:
            continue
        if db.execute(select(RepaymentMatch.id).where(
                RepaymentMatch.transaction_id == tx.id, RepaymentMatch.obligation_id == ob.id)).first():
            continue  # already suggested / decided: never ask twice
        m = RepaymentMatch(owner_id=tx.owner_id, transaction_id=tx.id, obligation_id=ob.id,
                           amount_paise=min(free, left), state="suggested")
        db.add(m)
        db.flush()
        return m
    return None


def get_match(db: Session, owner: uuid.UUID, mid: uuid.UUID) -> RepaymentMatch:
    m = db.get(RepaymentMatch, mid)
    if m is None or m.owner_id != owner:
        raise not_found("repayment suggestion")
    return m


def view(db: Session, m: RepaymentMatch) -> dict:
    from .common import obligation_out, tx_out
    tx = db.get(Transaction, m.transaction_id)
    ob = db.get(Obligation, m.obligation_id)
    return {
        "id": str(m.id), "state": m.state, "amount_paise": m.amount_paise, "created_at": m.created_at.isoformat(),
        "resolved_at": m.resolved_at.isoformat() if m.resolved_at else None,
        "transaction": tx_out(tx).model_dump(mode="json", exclude={"splits", "warnings"}) if tx else None,
        "obligation": obligation_out(ob).model_dump(mode="json") if ob else None,
        "person_name": ob.person.display_name if ob and ob.person else None,
    }


def list_suggestions(db: Session, owner: uuid.UUID, state: str = "suggested") -> list[RepaymentMatch]:
    return list(db.execute(select(RepaymentMatch).where(
        RepaymentMatch.owner_id == owner, RepaymentMatch.state == state
    ).order_by(RepaymentMatch.created_at.desc()).limit(200)).scalars())


def confirm(db: Session, owner: uuid.UUID, mid: uuid.UUID, amount_paise: Optional[int] = None) -> RepaymentMatch:
    m = get_match(db, owner, mid)
    if m.state == "confirmed":
        return m  # idempotent
    if m.state != "suggested":
        raise conflict(f"this suggestion was {m.state}")
    tx = db.get(Transaction, m.transaction_id)
    ob = db.get(Obligation, m.obligation_id)
    if tx is None or ob is None or not finance.counts(tx):
        raise conflict("the payment or the amount owed no longer exists")
    if ob.state not in finance.ACTIVE_OBLIGATION_STATES:
        raise conflict(f"this amount is already {ob.state}")
    db.refresh(ob, ["allocations"])
    amount = amount_paise if amount_paise is not None else m.amount_paise
    outstanding, free = obligation_outstanding(ob), _free_paise(db, tx)
    if amount <= 0:
        raise validation_error("amount must be more than zero")
    if amount > outstanding:
        raise validation_error("amount exceeds what is still owed", {"outstanding_paise": outstanding})
    if amount > free:
        raise validation_error("amount exceeds what is left of the payment", {"remaining_paise": free})
    alloc = SettlementAllocation(owner_id=owner, obligation_id=ob.id, transaction_id=tx.id,
                                 amount_paise=amount, manual=True)
    db.add(alloc)
    db.flush()
    if m.prev_kind is None:
        earlier = db.execute(select(RepaymentMatch.prev_kind).where(
            RepaymentMatch.transaction_id == tx.id, RepaymentMatch.state == "confirmed",
            RepaymentMatch.prev_kind.is_not(None))).scalars().first()
        m.prev_kind = earlier or tx.kind
    # a repayment is neither income nor spending: stop it being counted twice
    if tx.kind not in finance.REPAYMENT_KINDS:
        tx.kind = "repayment_received" if tx.direction == "in" else "repayment_made"
    m.amount_paise, m.state, m.allocation_id = amount, "confirmed", alloc.id
    m.resolved_at = datetime.now(timezone.utc)
    db.flush()
    ob.state = finance.next_obligation_state(ob.state, obligation_outstanding_after(db, ob))
    audit(db, owner, "obligation", ob.id, "repayment_confirmed", None,
          {"transaction_id": str(tx.id), "amount_paise": amount, "match_id": str(m.id)})
    notifications.resolve_for_entity(db, owner, "repayment_match", m.id)
    db.flush()
    return m


def obligation_outstanding_after(db: Session, ob: Obligation) -> int:
    db.refresh(ob, ["allocations"])
    return obligation_outstanding(ob)


def reject(db: Session, owner: uuid.UUID, mid: uuid.UUID) -> RepaymentMatch:
    m = get_match(db, owner, mid)
    if m.state == "rejected":
        return m
    if m.state != "suggested":
        raise conflict(f"this suggestion was {m.state}")
    m.state, m.resolved_at = "rejected", datetime.now(timezone.utc)
    notifications.resolve_for_entity(db, owner, "repayment_match", m.id, state="rejected")
    db.flush()
    return m


def undo(db: Session, owner: uuid.UUID, mid: uuid.UUID) -> RepaymentMatch:
    """Take back a wrongly confirmed match: the allocation goes, the amount owed comes back."""
    m = get_match(db, owner, mid)
    if m.state == "undone":
        return m
    if m.state != "confirmed":
        raise conflict("only a confirmed match can be undone")
    tx = db.get(Transaction, m.transaction_id)
    ob = db.get(Obligation, m.obligation_id)
    if m.allocation_id:
        alloc = db.get(SettlementAllocation, m.allocation_id)
        if alloc is not None:
            db.delete(alloc)
    db.flush()
    if ob is not None:
        ob.state = finance.next_obligation_state(ob.state, obligation_outstanding_after(db, ob))
    m.state, m.allocation_id, m.resolved_at = "undone", None, datetime.now(timezone.utc)
    if tx is not None and m.prev_kind:
        other = db.execute(select(RepaymentMatch.id).where(
            RepaymentMatch.transaction_id == tx.id, RepaymentMatch.state == "confirmed",
            RepaymentMatch.id != m.id)).first()
        if other is None and tx.kind in finance.REPAYMENT_KINDS:
            tx.kind = m.prev_kind
    audit(db, owner, "obligation", m.obligation_id, "repayment_undone", {"match_id": str(m.id)}, None)
    db.flush()
    return m


def history(db: Session, owner: uuid.UUID, obligation_id: uuid.UUID) -> list[dict]:
    """Every payment applied to an obligation (matched, manual and automatic), newest first."""
    rows = db.execute(select(SettlementAllocation, Transaction).join(
        Transaction, Transaction.id == SettlementAllocation.transaction_id).where(
        SettlementAllocation.owner_id == owner, SettlementAllocation.obligation_id == obligation_id
    ).order_by(Transaction.occurred_at.desc())).all()
    match_by_alloc = {m.allocation_id: m for m in db.execute(select(RepaymentMatch).where(
        RepaymentMatch.owner_id == owner, RepaymentMatch.obligation_id == obligation_id,
        RepaymentMatch.state == "confirmed")).scalars()}
    return [{"allocation_id": str(a.id), "transaction_id": str(t.id), "amount_paise": a.amount_paise,
             "occurred_at": t.occurred_at.isoformat(), "direction": t.direction,
             "match_id": str(match_by_alloc[a.id].id) if a.id in match_by_alloc else None,
             "manual": a.manual} for a, t in rows]
