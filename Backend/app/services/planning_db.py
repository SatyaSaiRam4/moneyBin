"""DB-backed helpers for insights & planning, built on the pure rules in planning.py / finance.py."""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import (
    Account, Budget, Category, CategoryRule, InsightMark, PlanningSettings, Transaction,
)
from . import analytics, finance, planning

# ---------------- settings ----------------


def get_settings(db: Session, owner: uuid.UUID, create: bool = False) -> PlanningSettings:
    s = db.execute(select(PlanningSettings).where(PlanningSettings.owner_id == owner)).scalar_one_or_none()
    if s is None:
        s = PlanningSettings(owner_id=owner, salary_day=None, use_salary_cycle=False, income_mode="regular",
                             emergency_months=6)
        if create:
            db.add(s)
            db.flush()
    return s


def current_period(db: Session, owner: uuid.UUID, today: date, prefer_cycle: Optional[bool] = None
                   ) -> tuple[date, date, str]:
    """[start, end) of the planning period: salary cycle if enabled (or requested) and salary_day set, else month."""
    s = get_settings(db, owner)
    use_cycle = s.use_salary_cycle if prefer_cycle is None else prefer_cycle
    if use_cycle and s.salary_day:
        start, end = planning.salary_cycle_bounds(today, s.salary_day)
        return start, end, "salary_cycle"
    start, end = planning.month_bounds_dates(today)
    return start, end, "month"


def utc_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    return finance.ist_day_start_utc(start), finance.ist_day_start_utc(end)


def counted(db: Session, owner: uuid.UUID, start: date, end: date) -> list[Transaction]:
    s, e = utc_bounds(start, end)
    return analytics.counting_transactions(db, owner, s, e)


def tx_key(t: Transaction) -> Optional[str]:
    return planning.counterparty_key(t.counterparty_raw, t.person_id)


def tx_label(t: Transaction) -> str:
    if t.person is not None:
        return t.person.display_name
    return (t.counterparty_raw or "Unknown").strip() or "Unknown"


def merchant_label(t: Transaction) -> str:
    """Merchant-ish display label (UPI handle shortened)."""
    label = tx_label(t)
    if "@" in label and " " not in label:
        label = label.split("@", 1)[0]
    return label[:80]


def category_names(db: Session, owner: uuid.UUID) -> dict[Optional[uuid.UUID], str]:
    return {c.id: c.name for c in db.execute(select(Category).where(Category.owner_id == owner)).scalars()}


# ---------------- category learning ----------------


def learn_category(db: Session, tx: Transaction) -> Optional[CategoryRule]:
    """Remember counterparty -> category after the user sets a category (one confirmation)."""
    if tx.category_id is None:
        return None
    key = tx_key(tx)
    if not key:
        return None
    rule = db.execute(select(CategoryRule).where(
        CategoryRule.owner_id == tx.owner_id, CategoryRule.counterparty_key == key,
        CategoryRule.category_id == tx.category_id)).unique().scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if rule is None:
        rule = CategoryRule(owner_id=tx.owner_id, counterparty_key=key, label=tx_label(tx)[:300],
                            category_id=tx.category_id, confirmations=1, last_confirmed_at=now)
        db.add(rule)
    else:
        rule.confirmations += 1
        rule.last_confirmed_at = now
        rule.label = tx_label(tx)[:300]
    db.flush()
    return rule


def suggest_category(db: Session, tx: Transaction, rules_by_key: Optional[dict[str, list[CategoryRule]]] = None
                     ) -> dict:
    key = tx_key(tx)
    empty = {"transaction_id": tx.id, "category_id": None, "category_name": None, "confidence": 0.0,
             "confirmations": 0, "total_confirmations": 0, "counterparty_key": key, "basis": None}
    if not key:
        return empty
    if rules_by_key is not None:
        rules = rules_by_key.get(key, [])
    else:
        rules = list(db.execute(select(CategoryRule).where(
            CategoryRule.owner_id == tx.owner_id, CategoryRule.counterparty_key == key)).unique().scalars())
    if not rules:
        return empty
    total = sum(r.confirmations for r in rules)
    top = max(rules, key=lambda r: (r.confirmations, r.last_confirmed_at))
    n = top.confirmations
    return {
        "transaction_id": tx.id, "category_id": top.category_id,
        "category_name": top.category.name if top.category else None,
        "confidence": planning.suggestion_confidence(n, total), "confirmations": n,
        "total_confirmations": total, "counterparty_key": key,
        "basis": f"Based on {n} past confirmation{'s' if n != 1 else ''} for {top.label}"
                 + (f" ({total - n} other)" if total > n else ""),
    }


def rules_by_key(db: Session, owner: uuid.UUID) -> dict[str, list[CategoryRule]]:
    out: dict[str, list[CategoryRule]] = defaultdict(list)
    for r in db.execute(select(CategoryRule).where(CategoryRule.owner_id == owner)).unique().scalars():
        out[r.counterparty_key].append(r)
    return out


# ---------------- budgets ----------------


def previous_budget_bounds(b: Budget, today: date) -> tuple[datetime, datetime]:
    if b.period == "weekly":
        return finance.week_bounds(today - timedelta(days=7))
    prev = planning.add_months(today.replace(day=1), -1, 1)
    return finance.month_bounds(prev.year, prev.month)


def budget_carry(db: Session, b: Budget, today: Optional[date] = None) -> int:
    """Rollover: unused amount of the previous period (never negative; overspend does not carry)."""
    if not getattr(b, "rollover", False):
        return 0
    today = today or finance.today_ist()
    start, end = previous_budget_bounds(b, today)
    created = b.created_at
    if created is not None and created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    if created is not None and created >= end:
        return 0  # budget did not exist last period
    spent = max(0, analytics.category_spend(analytics.counting_transactions(db, b.owner_id, start, end),
                                            b.category_id))
    return max(0, b.limit_paise - spent)


# ---------------- accounts ----------------


def account_flows(db: Session, owner: uuid.UUID) -> dict[uuid.UUID, tuple[int, int]]:
    """account_id -> (money in, money out) over all counted transactions linked to it."""
    rows = db.execute(select(Transaction.account_id, Transaction.direction, func.sum(Transaction.amount_paise))
                      .where(Transaction.owner_id == owner, Transaction.account_id.is_not(None),
                             Transaction.status == "success", Transaction.merged_into_id.is_(None))
                      .group_by(Transaction.account_id, Transaction.direction)).all()
    out: dict[uuid.UUID, list[int]] = defaultdict(lambda: [0, 0])
    for aid, direction, total in rows:
        out[aid][0 if direction == "in" else 1] += int(total or 0)
    return {k: (v[0], v[1]) for k, v in out.items()}


def account_balance(acc: Account, flows: dict[uuid.UUID, tuple[int, int]]) -> tuple[int, str, Optional[date]]:
    """(balance, basis, as_of). Credit cards return the amount owed (positive = you owe)."""
    if acc.current_balance_paise is not None:
        return acc.current_balance_paise, "manual", acc.balance_as_of
    inflow, outflow = flows.get(acc.id, (0, 0))
    if acc.type == "credit_card":
        return acc.opening_balance_paise + outflow - inflow, "calculated", None
    return acc.opening_balance_paise + inflow - outflow, "calculated", None


# ---------------- marks ----------------


def marks(db: Session, owner: uuid.UUID, kind: str) -> dict[str, str]:
    return {m.key: m.verdict for m in db.execute(select(InsightMark).where(
        InsightMark.owner_id == owner, InsightMark.kind == kind)).scalars()}


def set_mark(db: Session, owner: uuid.UUID, kind: str, key: str, verdict: Optional[str]) -> None:
    m = db.execute(select(InsightMark).where(InsightMark.owner_id == owner, InsightMark.kind == kind,
                                             InsightMark.key == key)).scalar_one_or_none()
    if verdict is None:
        if m is not None:
            db.delete(m)
        return
    if m is None:
        db.add(InsightMark(owner_id=owner, kind=kind, key=key, verdict=verdict))
    else:
        m.verdict = verdict


ESSENTIAL_WORDS = ("rent", "grocer", "bill", "utilit", "health", "medic", "education", "school", "petrol", "fuel",
                   "loan", "emi", "insurance")


def is_essential(name: Optional[str]) -> bool:
    n = (name or "").lower()
    return any(w in n for w in ESSENTIAL_WORDS)
