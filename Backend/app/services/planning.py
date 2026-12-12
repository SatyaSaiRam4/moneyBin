"""Pure rules for insights & planning (no database access; plain values in, plain values out).

Money is integer paise. Dates are Asia/Kolkata calendar dates. Everything here that
projects the future is an *estimate* and callers must label it so.
"""

from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from datetime import date, timedelta
from statistics import median
from typing import Iterable, Optional, Sequence

# ---------------- formatting ----------------


def group_indian(n: int) -> str:
    s = str(n)
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts) + "," + tail


def format_inr(paise: int) -> str:
    """₹1,23,456 (paise shown only when non-zero). Sign is the caller's job; abs() is used."""
    p = abs(int(paise))
    rupees, rem = divmod(p, 100)
    out = "₹" + group_indian(rupees)
    if rem:
        out += f".{rem:02d}"
    return out


# ---------------- counterparty keys ----------------
_NON_ALNUM = re.compile(r"[^a-z0-9]+")


def normalize_counterparty(raw: Optional[str]) -> Optional[str]:
    """Stable merchant key: lowercase, UPI handle dropped, punctuation and long number tokens removed."""
    if not raw or not raw.strip():
        return None
    s = raw.strip().lower()
    if "@" in s and " " not in s:
        s = s.split("@", 1)[0]
    s = _NON_ALNUM.sub(" ", s)
    tokens = [t for t in s.split() if not (t.isdigit() and len(t) >= 4)]
    key = " ".join(tokens).strip()
    return key[:300] or None


def counterparty_key(counterparty_raw: Optional[str], person_id: object = None) -> Optional[str]:
    """Key used by category learning, leak and subscription detection.

    A linked person is the strongest identity; otherwise the normalized raw counterparty.
    """
    if person_id:
        return f"person:{person_id}"
    return normalize_counterparty(counterparty_raw)


def matches_recurring(key: Optional[str], amount_paise: int, items: Sequence[tuple[Optional[str], int]]) -> bool:
    """Does a counterparty key belong to an existing recurring item (key, amount)?

    Exact key match, or same first word with an amount within ±10% (e.g. "netflix com" ~ item "Netflix").
    """
    if not key:
        return False
    first = key.split()[0]
    for k, amt in items:
        if not k:
            continue
        if k == key:
            return True
        if k.split()[0] == first and abs(amount_paise - amt) <= amt * 0.10:
            return True
    return False


# ---------------- category learning ----------------


def suggestion_confidence(top_confirmations: int, total_confirmations: int) -> float:
    """share of confirmations for the top category, damped for small samples: share * n/(n+1)."""
    if total_confirmations <= 0 or top_confirmations <= 0:
        return 0.0
    share = top_confirmations / total_confirmations
    return round(share * total_confirmations / (total_confirmations + 1), 2)


# ---------------- dates / cycles ----------------


def anchor_day(year: int, month: int, day: int) -> date:
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))


def add_months(d: date, n: int, day: Optional[int] = None) -> date:
    m = d.month - 1 + n
    y = d.year + m // 12
    return anchor_day(y, m % 12 + 1, day or d.day)


def salary_cycle_bounds(today: date, salary_day: int) -> tuple[date, date]:
    """[start, end) of the salary cycle containing ``today`` (cycle starts on salary day, clamped to month end)."""
    this = anchor_day(today.year, today.month, salary_day)
    start = this if this <= today else add_months(this, -1, salary_day)
    return start, add_months(start, 1, salary_day)


def month_bounds_dates(today: date) -> tuple[date, date]:
    start = today.replace(day=1)
    return start, add_months(start, 1, 1)


def previous_period(start: date, end: date, salary_day: Optional[int] = None) -> tuple[date, date]:
    """The period immediately before [start, end): same calendar shape for months/cycles, else same length."""
    if salary_day is not None:
        return add_months(start, -1, salary_day), start
    if start.day == 1 and end == add_months(start, 1, 1):
        return add_months(start, -1, 1), start
    length = end - start
    return start - length, start


CADENCE_DAYS = {"weekly": 7, "monthly": 30, "yearly": 365}


def next_occurrence(d: date, cadence: str, day: Optional[int] = None) -> date:
    if cadence == "weekly":
        return d + timedelta(days=7)
    if cadence == "yearly":
        return add_months(d, 12, day)
    return add_months(d, 1, day)


def occurrences_between(next_due: date, cadence: str, start: date, end: date,
                        last_date: Optional[date] = None, limit: int = 400) -> list[date]:
    """Due dates of a recurring item within [start, end] (inclusive), stepping from next_due."""
    out: list[date] = []
    d = next_due
    day = next_due.day
    n = 0
    while d <= end and n < limit:
        if last_date and d > last_date:
            break
        if d >= start:
            out.append(d)
        d = next_occurrence(d, cadence, day)
        n += 1
    return out


def monthly_equivalent(amount_paise: int, cadence: str) -> int:
    if cadence == "weekly":
        return amount_paise * 52 // 12
    if cadence == "yearly":
        return amount_paise // 12
    return amount_paise


def emi_last_date(start_date: Optional[date], tenure_months: Optional[int]) -> Optional[date]:
    if not start_date or not tenure_months:
        return None
    return add_months(start_date, tenure_months - 1, start_date.day)


def emi_remaining_installments(start_date: Optional[date], tenure_months: Optional[int], today: date) -> Optional[int]:
    """Installments due after today (estimate: assumes every past installment was paid on time)."""
    if not start_date or not tenure_months:
        return None
    paid = 0
    d = start_date
    while d <= today and paid < tenure_months:
        paid += 1
        d = add_months(start_date, paid, start_date.day)
    return max(0, tenure_months - paid)


# ---------------- recurring series detection ----------------
@dataclass
class Series:
    cadence: str
    amount_paise: int
    occurrences: int
    last_date: date
    next_due: date
    confidence: float
    interval_days: float


_TOLERANCE = {"weekly": 2, "monthly": 5, "yearly": 15}


def cadence_for_interval(days: float) -> Optional[str]:
    if 5 <= days <= 9:
        return "weekly"
    if 25 <= days <= 35:
        return "monthly"
    if 340 <= days <= 390:
        return "yearly"
    return None


def detect_series(points: Sequence[tuple[date, int]], today: date, min_occurrences: int = 3,
                  amount_tolerance: float = 0.10) -> Optional[Series]:
    """Detect a weekly/monthly/yearly series: same counterparty, amount within ±10% of the median, ≥3 times."""
    if len(points) < min_occurrences:
        return None
    med = median(a for _, a in points)
    kept = sorted((d, a) for d, a in points if abs(a - med) <= med * amount_tolerance)
    # one per day
    dedup: list[tuple[date, int]] = []
    for d, a in kept:
        if dedup and dedup[-1][0] == d:
            continue
        dedup.append((d, a))
    if len(dedup) < min_occurrences:
        return None
    intervals = [(dedup[i][0] - dedup[i - 1][0]).days for i in range(1, len(dedup))]
    med_int = median(intervals)
    cadence = cadence_for_interval(med_int)
    if cadence is None:
        return None
    tol = _TOLERANCE[cadence]
    expected = {"weekly": 7, "monthly": med_int, "yearly": 365}[cadence]
    regular = sum(1 for i in intervals if abs(i - expected) <= tol) / len(intervals)
    if regular < 0.6:
        return None
    last = dedup[-1][0]
    day = last.day if cadence != "weekly" else None
    nxt = next_occurrence(last, cadence, day)
    while nxt < today:
        nxt = next_occurrence(nxt, cadence, day)
    # stale series (missed two cycles) are not suggested
    if (today - last).days > 2 * {"weekly": 7, "monthly": 31, "yearly": 366}[cadence] + tol:
        return None
    amount = int(median(a for _, a in dedup))
    confidence = round(min(1.0, len(dedup) / 6) * regular, 2)
    return Series(cadence=cadence, amount_paise=amount, occurrences=len(dedup), last_date=last,
                  next_due=nxt, confidence=confidence, interval_days=float(med_int))


_SUBSCRIPTION_WORDS = ("netflix", "spotify", "prime", "hotstar", "youtube", "apple", "google", "zee5",
                       "sonyliv", "jiocinema", "audible", "icloud", "gym", "cult", "linkedin", "microsoft")
_EMI_WORDS = ("emi", "loan", "bajaj", "finance", "finserv", "nach", "home credit", "capital first")
_CARD_WORDS = ("credit card", "card bill", "cc bill", "cred", "amex", "sbi card")
_BILL_WORDS = ("electric", "bescom", "tneb", "msedcl", "airtel", "jio", "vodafone", " vi ", "broadband",
               "water", "gas", "rent", "act fibernet", "tata play", "dth", "insurance", "lic", "school", "society")


def guess_recurring_type(label: str, kind: Optional[str], cadence: str, amount_paise: int) -> str:
    s = f" {label.lower()} "
    if kind == "card_payment" or any(w in s for w in _CARD_WORDS):
        return "card_bill"
    if any(w in s for w in _EMI_WORDS):
        return "emi"
    if any(w in s for w in _SUBSCRIPTION_WORDS):
        return "subscription"
    if any(w in s for w in _BILL_WORDS):
        return "bill"
    return "subscription" if amount_paise <= 200000 else "bill"


CANCELLATION_TIPS = {
    "subscription": "To cancel: open the app or website you subscribed on → Account / Subscriptions → Cancel. "
                    "For UPI AutoPay mandates, also revoke the mandate in your UPI app (Profile → AutoPay).",
    "bill": "Bills usually stop only when you close or change the service with the provider. "
            "If it is paid by AutoPay or standing instruction, update that in your UPI or bank app.",
    "emi": "EMIs end with the loan. To stop early, ask the lender about foreclosure/prepayment charges "
           "before cancelling the NACH mandate — skipping an EMI can hurt your credit score.",
    "card_bill": "Card bills stop when the card balance is zero. Pay the full statement amount to avoid interest.",
}


# ---------------- salary detection ----------------
@dataclass
class SalaryGuess:
    key: str
    label: str
    typical_amount_paise: int
    typical_day: int
    months_seen: int
    last_date: date
    confidence: float


def detect_salary(credits: Iterable[tuple[str, str, date, int, str]], today: date) -> Optional[SalaryGuess]:
    """credits: (key, label, date, amount_paise, kind). Largest monthly-recurring credit over the last ~6 months.

    Per counterparty, the largest credit of each month is taken; needs ≥2 distinct months with amounts
    within ±20% of their median.
    """
    since = add_months(today, -6, today.day)
    groups: dict[str, dict] = {}
    for key, label, d, amount, kind in credits:
        if d < since or not key:
            continue
        g = groups.setdefault(key, {"label": label, "months": {}, "kinds": set()})
        mk = (d.year, d.month)
        cur = g["months"].get(mk)
        if cur is None or amount > cur[1]:
            g["months"][mk] = (d, amount)
        g["kinds"].add(kind)
    best: Optional[SalaryGuess] = None
    for key, g in groups.items():
        rows = sorted(g["months"].values())
        if len(rows) < 2:
            continue
        med = median(a for _, a in rows)
        rows = [(d, a) for d, a in rows if abs(a - med) <= 0.2 * med]
        if len(rows) < 2:
            continue
        amount = int(median(a for _, a in rows))
        conf = min(1.0, len(rows) / 4) * (1.0 if g["kinds"] == {"income"} else 0.7)
        guess = SalaryGuess(key=key, label=g["label"], typical_amount_paise=amount,
                            typical_day=int(median(d.day for d, _ in rows)), months_seen=len(rows),
                            last_date=rows[-1][0], confidence=round(conf, 2))
        if best is None or guess.typical_amount_paise > best.typical_amount_paise:
            best = guess
    return best


# ---------------- forecast ----------------
@dataclass
class ForecastDay:
    date: date
    balance_paise: int
    spend_paise: int
    scheduled_paise: int
    labels: list[str]


def project_balance(start_balance: int, start: date, end_inclusive: date, daily_spend: int,
                    events: Sequence[tuple[date, int, str]]) -> tuple[list[ForecastDay], Optional[date]]:
    """Walk day by day: subtract the average daily spend and apply scheduled events (signed: +in / -out)."""
    by_day: dict[date, list[tuple[int, str]]] = {}
    for d, amt, label in events:
        by_day.setdefault(d, []).append((amt, label))
    days: list[ForecastDay] = []
    bal = start_balance
    runout: Optional[date] = None
    d = start
    while d <= end_inclusive:
        sched = by_day.get(d, [])
        net_sched = sum(a for a, _ in sched)
        bal = bal - daily_spend + net_sched
        days.append(ForecastDay(d, bal, daily_spend, net_sched, [lab for _, lab in sched]))
        if runout is None and bal < 0:
            runout = d
        d += timedelta(days=1)
    return days, runout


# ---------------- compare ----------------


def pct_change(current: int, previous: int) -> Optional[float]:
    if previous == 0:
        return None
    return round((current - previous) * 100 / previous, 1)


def change_sentence(name: str, current: int, previous: int, top_merchant: Optional[str] = None) -> str:
    diff = current - previous
    pct = pct_change(current, previous)
    if previous == 0:
        s = f"{name}: new spending of {format_inr(current)} (nothing in the previous period)"
    elif current == 0:
        s = f"{name}: no spending this period (was {format_inr(previous)})"
    else:
        word = "up" if diff > 0 else "down"
        s = f"{name} {word} {format_inr(diff)} ({'+' if diff > 0 else '−'}{abs(pct):.0f}%)"
    if top_merchant:
        s += f", mainly {top_merchant}"
    return s + "."


# ---------------- budgets ----------------


def budget_alert_level(spent: int, limit: int, alert_percent: int) -> Optional[str]:
    if limit <= 0:
        return None
    if spent > limit:
        return "exceeded"
    if spent * 100 >= limit * alert_percent:
        return "near"
    return None


def savings_rate(income: int, expense: int) -> Optional[float]:
    if income <= 0:
        return None
    return round((income - expense) * 100 / income, 1)
