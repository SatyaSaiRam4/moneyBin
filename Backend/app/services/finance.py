"""Pure financial rules. No database access here: everything takes plain values.

All money is integer paise. All "period" maths is done in Asia/Kolkata and
converted to UTC for storage/querying.
"""

from __future__ import annotations

import calendar
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from typing import Iterable, Optional, Protocol, Sequence
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")

# kinds (by direction) that count as spending
EXPENSE_KINDS = frozenset({"expense", "purchase", "shared_expense", "gift_given", "fee", "unclassified"})
# kinds that never count as spending or income
NON_PNL_KINDS = frozenset({
    "self_transfer", "loan_given", "loan_taken", "repayment_received", "repayment_made",
    "investment", "card_payment",
})
INCOME_KINDS = frozenset({"income", "gift_received", "unclassified"})
OBLIGATION_KINDS = {"loan_given": "receivable", "loan_taken": "payable"}
REPAYMENT_KINDS = {"repayment_received": "receivable", "repayment_made": "payable"}
ACTIVE_OBLIGATION_STATES = frozenset({"open", "disputed"})


class TxLike(Protocol):
    amount_paise: int
    direction: str
    kind: str
    status: str
    merged_into_id: object


def counts(tx: TxLike) -> bool:
    """Only successful, non-merged transactions count in any total."""
    return tx.status == "success" and tx.merged_into_id is None


def expense_contribution(tx: TxLike, personal: bool = True) -> int:
    """Signed contribution of a transaction to "expense" (refunds reduce it).

    E03: a transaction linked to a group expense carries ``personal_share_paise`` (set by
    analytics.counting_transactions); with ``personal=True`` only that share counts, so money
    fronted for friends is not reported as the user's own spending.
    """
    if not counts(tx):
        return 0
    if tx.direction == "out" and tx.kind in EXPENSE_KINDS:
        share = getattr(tx, "personal_share_paise", None) if personal else None
        return tx.amount_paise if share is None else share
    if tx.direction == "in" and tx.kind == "refund":
        return -tx.amount_paise
    return 0


def income_contribution(tx: TxLike) -> int:
    if not counts(tx):
        return 0
    if tx.direction == "in" and tx.kind in INCOME_KINDS:
        return tx.amount_paise
    return 0


def total_expense(txs: Iterable[TxLike]) -> int:
    return sum(expense_contribution(t) for t in txs)


def total_income(txs: Iterable[TxLike]) -> int:
    return sum(income_contribution(t) for t in txs)


@dataclass
class PersonTotals:
    total_sent_paise: int = 0
    total_received_paise: int = 0
    transaction_count: int = 0
    unclassified_count: int = 0
    unclassified_paise: int = 0
    by_kind: dict[tuple[str, str], list[int]] = field(default_factory=dict)

    @property
    def net_outgoing_paise(self) -> int:
        # sent - received. This is NOT debt.
        return self.total_sent_paise - self.total_received_paise

    def by_kind_rows(self) -> list[dict]:
        return [
            {"kind": k, "direction": d, "total_paise": v[0], "count": v[1]}
            for (k, d), v in sorted(self.by_kind.items())
        ]


def person_totals(txs: Iterable[TxLike]) -> PersonTotals:
    t = PersonTotals()
    for tx in txs:
        if not counts(tx):
            continue
        t.transaction_count += 1
        if tx.direction == "out":
            t.total_sent_paise += tx.amount_paise
        else:
            t.total_received_paise += tx.amount_paise
        if tx.kind == "unclassified":
            t.unclassified_count += 1
            t.unclassified_paise += tx.amount_paise
        row = t.by_kind.setdefault((tx.kind, tx.direction), [0, 0])
        row[0] += tx.amount_paise
        row[1] += 1
    return t


def obligation_outstanding(principal_paise: int, allocated_paise: int, written_off_paise: int = 0) -> int:
    return max(0, principal_paise - allocated_paise - written_off_paise)


def next_obligation_state(current: str, outstanding: int) -> str:
    """State after a balance change. written_off is sticky; open/disputed settle at 0."""
    if current == "written_off":
        return current
    if outstanding == 0:
        return "settled"
    if current == "settled":
        return "open"
    return current


def fifo_allocate(open_outstanding: Sequence[tuple[object, int]], amount_paise: int) -> list[tuple[object, int]]:
    """Allocate ``amount_paise`` to obligations given oldest-first as (id, outstanding).

    Returns [(id, allocated)]; any excess is left unallocated.
    """
    remaining = amount_paise
    out: list[tuple[object, int]] = []
    for ob_id, outstanding in open_outstanding:
        if remaining <= 0:
            break
        take = min(outstanding, remaining)
        if take > 0:
            out.append((ob_id, take))
            remaining -= take
    return out


def safe_daily_paise(
    available_paise: int, essentials_paise: int, obligations_paise: int, savings_paise: int,
    buffer_paise: int, remaining_days: int,
) -> int:
    spendable = max(0, available_paise - essentials_paise - obligations_paise - savings_paise - buffer_paise)
    return spendable // max(1, remaining_days)


# ---------------- dates (Asia/Kolkata) ----------------

def today_ist(now: Optional[datetime] = None) -> date:
    now = now or datetime.now(timezone.utc)
    return now.astimezone(IST).date()


def remaining_days_in_month(today: date) -> int:
    """Days left in the month including today."""
    last = calendar.monthrange(today.year, today.month)[1]
    return last - today.day + 1


def ist_day_start_utc(d: date) -> datetime:
    return datetime.combine(d, time.min, tzinfo=IST).astimezone(timezone.utc)


def month_bounds(year: int, month: int) -> tuple[datetime, datetime]:
    """[from, to) of an IST calendar month, in UTC."""
    start = date(year, month, 1)
    end = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    return ist_day_start_utc(start), ist_day_start_utc(end)


def parse_month(value: Optional[str], now: Optional[datetime] = None) -> tuple[int, int]:
    if not value:
        t = today_ist(now)
        return t.year, t.month
    y, m = value.split("-")
    year, month = int(y), int(m)
    if not 1 <= month <= 12:
        raise ValueError("month out of range")
    return year, month


def week_bounds(d: date) -> tuple[datetime, datetime]:
    """[from, to) of the IST week (Mon-Sun) containing d, in UTC."""
    start = d - timedelta(days=d.weekday())
    return ist_day_start_utc(start), ist_day_start_utc(start + timedelta(days=7))


def ist_date(dt: datetime) -> date:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(IST).date()
