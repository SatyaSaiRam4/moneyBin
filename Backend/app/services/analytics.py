"""DB-backed aggregations built on the pure rules in finance.py."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Iterator, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Budget, Obligation, Transaction
from . import finance, groups
from .common import obligation_outstanding


def counting_transactions(db: Session, owner_id: uuid.UUID, start: Optional[datetime], end: Optional[datetime]) -> list[Transaction]:
    stmt = select(Transaction).where(
        Transaction.owner_id == owner_id, Transaction.status == "success", Transaction.merged_into_id.is_(None))
    if start:
        stmt = stmt.where(Transaction.occurred_at >= start)
    if end:
        stmt = stmt.where(Transaction.occurred_at < end)
    txs = list(db.execute(stmt.order_by(Transaction.occurred_at)).unique().scalars())
    groups.apply_personal_shares(db, owner_id, txs)  # E03: count only the user's share of group expenses
    return txs


def expense_by_category(tx: Transaction) -> Iterator[tuple[Optional[uuid.UUID], int]]:
    """Yield (category_id, signed expense paise); splits (if any) attribute spending."""
    amount = finance.expense_contribution(tx)
    if amount == 0:
        return
    if amount > 0 and amount == tx.amount_paise and tx.splits and sum(s.amount_paise for s in tx.splits) == tx.amount_paise:
        for s in tx.splits:
            yield s.category_id, s.amount_paise
    else:
        yield tx.category_id, amount


def category_spend(txs: list[Transaction], category_id: Optional[uuid.UUID]) -> int:
    if category_id is None:
        return finance.total_expense(txs)
    return sum(a for t in txs for c, a in expense_by_category(t) if c == category_id)


def budget_bounds(budget: Budget, today: date) -> tuple[datetime, datetime]:
    if budget.period == "weekly":
        return finance.week_bounds(today)
    return finance.month_bounds(today.year, today.month)


def budget_spent(db: Session, budget: Budget, today: Optional[date] = None) -> int:
    today = today or finance.today_ist()
    start, end = budget_bounds(budget, today)
    return max(0, category_spend(counting_transactions(db, budget.owner_id, start, end), budget.category_id))


def outstanding_totals(db: Session, owner_id: uuid.UUID) -> tuple[int, int]:
    receivable = payable = 0
    for ob in db.execute(select(Obligation).where(
            Obligation.owner_id == owner_id, Obligation.state.in_(finance.ACTIVE_OBLIGATION_STATES))).unique().scalars():
        if ob.direction == "receivable":
            receivable += obligation_outstanding(ob)
        else:
            payable += obligation_outstanding(ob)
    return receivable, payable
