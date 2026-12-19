"""Financial Reports (Savings / Where my money went / download). Pure queries on top of
analytics.counting_transactions + finance, so every number matches /dashboard, /reports and Home.
Money is integer paise. Self-transfers, loans and repayments never count (finance.NON_PNL_KINDS)."""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Account, Category, Obligation, Transaction
from . import analytics, finance
from .common import obligation_outstanding, parse_bound

APP_LABELS = {"phonepe": "PhonePe", "gpay": "Google Pay", "paytm": "Paytm", "bank": "Bank message",
              "cash": "Cash", "other": "Other"}
CASH = "cash"


def parse_account(value: Optional[str]) -> Optional[str]:
    """None / '' / 'all' -> all accounts; 'cash' -> cash; otherwise an account UUID (validated)."""
    if value is None or value in ("", "all"):
        return None
    if value == CASH:
        return CASH
    return str(uuid.UUID(value))


def period_bounds(from_: Optional[str], to: Optional[str]) -> tuple[datetime, datetime]:
    start, end = parse_bound(from_), parse_bound(to, end=True)
    if start is None or end is None:
        y, m = finance.parse_month(None)
        ms, me = finance.month_bounds(y, m)
        start, end = start or ms, end or me
    return start, end


def scoped(db: Session, owner: uuid.UUID, start: datetime, end: datetime, account: Optional[str]) -> list[Transaction]:
    txs = analytics.counting_transactions(db, owner, start, end)
    if account is None:
        return txs
    if account == CASH:
        cash_ids = {a.id for a in db.execute(select(Account).where(
            Account.owner_id == owner, Account.type == "cash")).scalars()}
        return [t for t in txs if t.app_source == "cash" or (t.account_id in cash_ids)]
    return [t for t in txs if t.account_id is not None and str(t.account_id) == account]


def account_label(a: Account) -> str:
    base = a.nickname or a.bank_name or a.label
    return f"{base} ••{a.masked_suffix}" if a.masked_suffix else base


def months_back(anchor: date, n: int) -> list[str]:
    out = []
    y, m = anchor.year, anchor.month
    for _ in range(n):
        out.append(f"{y}-{m:02d}")
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return list(reversed(out))


def savings(db: Session, owner: uuid.UUID, from_: Optional[str], to: Optional[str], account: Optional[str]) -> dict:
    start, end = period_bounds(from_, to)
    txs = scoped(db, owner, start, end, account)
    income, expense = finance.total_income(txs), finance.total_expense(txs)
    left = income - expense
    pct = round(left * 100 / income) if income > 0 else None

    last_day = finance.ist_date(end - timedelta(seconds=1))
    keys = months_back(last_day, 6)
    y0, m0 = map(int, keys[0].split("-"))
    w_start = finance.ist_day_start_utc(date(y0, m0, 1))
    w_end = max(end, finance.ist_day_start_utc(last_day + timedelta(days=1)))
    buckets: dict[str, list[Transaction]] = defaultdict(list)
    for t in scoped(db, owner, w_start, w_end, account):
        buckets[finance.ist_date(t.occurred_at).strftime("%Y-%m")].append(t)
    months = [{"month": k, "income_paise": finance.total_income(buckets[k]),
               "expense_paise": finance.total_expense(buckets[k])} for k in keys]

    expected = sum(obligation_outstanding(o) for o in db.execute(select(Obligation).where(
        Obligation.owner_id == owner, Obligation.direction == "receivable",
        Obligation.state.in_(finance.ACTIVE_OBLIGATION_STATES))).unique().scalars())
    banks = [{"account_id": a.id, "label": account_label(a), "balance_paise": a.reported_balance_paise,
              "as_of": a.reported_balance_at}
             for a in db.execute(select(Account).where(
                 Account.owner_id == owner, Account.type == "bank", Account.reported_balance_paise.is_not(None),
                 Account.confirmation_state == "confirmed").order_by(Account.label)).scalars()]
    return {"from_": start, "to": end, "income_paise": income, "expense_paise": expense, "left_over_paise": left,
            "savings_percent": pct, "months": months, "expected_paise": expected, "bank_balances": banks}


def spending(db: Session, owner: uuid.UUID, from_: Optional[str], to: Optional[str], account: Optional[str],
             group_by: str) -> dict:
    start, end = period_bounds(from_, to)
    txs = scoped(db, owner, start, end, account)
    expense = finance.total_expense(txs)
    cats = {c.id: c.name for c in db.execute(select(Category).where(Category.owner_id == owner)).scalars()}
    accts = {a.id: account_label(a) for a in db.execute(select(Account).where(Account.owner_id == owner)).scalars()}
    rows: dict[str, list] = {}

    def add(key: str, label: str, amt: int) -> None:
        r = rows.setdefault(key, [label, 0, 0])
        r[1] += amt
        r[2] += 1

    for t in txs:
        if group_by == "category":
            for cid, amt in analytics.expense_by_category(t):
                add(str(cid) if cid else "none", cats.get(cid, "No type"), amt)
            continue
        amt = finance.expense_contribution(t)
        if amt == 0:
            continue
        if group_by == "person":
            name = (t.person.display_name if t.person else None) or t.counterparty_raw
            add(str(t.person_id) if t.person_id else (name or "none").strip().lower(), name or "Someone else", amt)
        elif group_by == "bank":
            add(str(t.account_id) if t.account_id else "none", accts.get(t.account_id, "No bank account"), amt)
        else:  # app
            k = t.app_source or "other"
            add(k, APP_LABELS.get(k, k.title()), amt)
    pos = [(k, v) for k, v in rows.items() if v[1] > 0]
    pos.sort(key=lambda kv: -kv[1][1])
    denom = sum(v[1] for _, v in pos) or 1
    out_rows = [{"key": k, "label": v[0], "total_paise": v[1], "count": v[2],
                 "percent": round(v[1] * 100 / denom)} for k, v in pos]

    span = end - start
    p_start, p_end = start - span, start
    prev_expense = finance.total_expense(scoped(db, owner, p_start, p_end, account))
    biggest = sorted(((finance.expense_contribution(t), t) for t in txs), key=lambda x: -x[0])
    biggest = [{"id": t.id, "label": (t.person.display_name if t.person else None) or t.counterparty_raw
                or (t.category.name if t.category else None) or "Payment",
                "amount_paise": a, "date": finance.ist_date(t.occurred_at).isoformat()}
               for a, t in biggest[:5] if a > 0]
    return {"from_": start, "to": end, "group_by": group_by, "income_paise": finance.total_income(txs),
            "expense_paise": expense, "rows": out_rows,
            "previous": {"from_": p_start, "to": p_end, "expense_paise": prev_expense}, "biggest": biggest}
