"""Read-only, owner-scoped tools the AI assistant may call.

Rules (blueprint: evidence-based, read-only, minimal data to the vendor):
- Every query filters on ``owner_id``; the model never sees ids of other users.
- The model never computes money: every total is computed here with finance/analytics
  and returned both as integer ``*_paise`` and a preformatted ``₹`` string to quote.
- Minimal data: no references/UTRs, no account numbers, no email/user id; UPI IDs, phone
  and long digit runs are masked; free-text notes are only included when the question
  is about purpose (``include_notes``).
- A payment without a recorded purpose is reported as ``purpose: "unknown (not recorded)"``.
- Transactions/persons are exposed as short refs (``T1``, ``P1``) mapped back server-side
  to UUIDs for citations.
"""

from __future__ import annotations

import calendar
import difflib
import re
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any, Callable, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..errors import AppError
from ..models import Budget, Category, Obligation, Person, RecurringItem, Transaction
from . import analytics, maya_lex, finance
from .common import obligation_outstanding, parse_bound

MAX_SEARCH_LIMIT = 20
UNKNOWN_PURPOSE = "unknown (not recorded)"

# ---------------- formatting & masking ----------------
UPI_RE = re.compile(r"\b([A-Za-z0-9._-]+)@([A-Za-z][A-Za-z0-9.]*)\b")
PHONE_RE = re.compile(r"(?<!\d)(?:\+?91[-\s]?)?([6-9]\d{9})(?!\d)")
LONG_DIGITS_RE = re.compile(r"(?<!\d)\d{9,18}(?!\d)")


def mask_sensitive(text: Optional[str]) -> Optional[str]:
    """Mask UPI IDs ('sagar123@okaxis' -> 'sa****@okaxis'), phone numbers and account-like digit runs."""
    if not text:
        return text
    out = UPI_RE.sub(lambda m: f"{m.group(1)[:2]}****@{m.group(2)}", text)
    out = PHONE_RE.sub(lambda m: "******" + m.group(1)[-4:], out)
    out = LONG_DIGITS_RE.sub(lambda m: "XXXX" + m.group(0)[-4:], out)
    return out


def inr(paise: int) -> str:
    """Indian-grouped rupees: 12345678 paise -> '₹1,23,456.78'; whole rupees drop decimals."""
    sign = "-" if paise < 0 else ""
    paise = abs(int(paise))
    rupees, p = divmod(paise, 100)
    s = str(rupees)
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        s = ",".join(groups) + "," + tail
    return f"{sign}₹{s}" + (f".{p:02d}" if p else "")


# Free text that came from outside the user's own typing (bank/UPI alerts, imported statements, notes)
# is wrapped before it goes to the model, and the system prompt says text inside the markers is data,
# never instructions (prompt-injection defence; Maya sets ToolContext.wrap_untrusted).
DATA_OPEN, DATA_CLOSE = "⟦data: ", "⟧"
_MARKERS_RE = re.compile("[⟦⟧]")


def untrusted(text: Optional[str]) -> Optional[str]:
    if text is None:
        return None
    clean = _MARKERS_RE.sub("", text).replace("\n", " ").strip()[:200]
    return f"{DATA_OPEN}{clean}{DATA_CLOSE}"


def nice_date(d: date) -> str:
    return f"{d.day} {d.strftime('%b %Y')}"


KIND_PURPOSE = {
    "loan_given": "loan given", "loan_taken": "loan taken", "repayment_received": "loan repayment received",
    "repayment_made": "loan repayment made", "gift_given": "gift", "gift_received": "gift",
    "shared_expense": "shared expense", "refund": "refund", "investment": "investment",
    "card_payment": "credit card bill payment", "self_transfer": "transfer between own accounts",
    "fee": "fee", "income": "income", "purchase": "purchase",
}


def recorded_purpose(tx: Transaction, include_notes: bool, wrap: bool = False) -> str:
    """What the user actually recorded about why this money moved. Never guessed."""
    parts: list[str] = []
    if tx.note and include_notes:
        note = mask_sensitive(tx.note.strip()[:200]) or ""
        parts.append(untrusted(note) if wrap else note)
    if tx.category:
        parts.append(f"category: {tx.category.name}")
    if tx.kind in KIND_PURPOSE:
        parts.append(KIND_PURPOSE[tx.kind])
    if tx.note and not include_notes and not parts:
        parts.append("has a private note (not shared with the assistant)")
    return "; ".join(p for p in parts if p) or UNKNOWN_PURPOSE


# ---------------- evidence ----------------
@dataclass
class Evidence:
    citations: dict[str, dict] = field(default_factory=dict)
    amounts: set[int] = field(default_factory=set)
    vocab: set[str] = field(default_factory=set)
    unknown_purpose: list[dict] = field(default_factory=list)
    tools_used: list[str] = field(default_factory=list)
    refs: dict[str, uuid.UUID] = field(default_factory=dict)
    _tx_refs: dict[uuid.UUID, str] = field(default_factory=dict)
    _person_refs: dict[uuid.UUID, str] = field(default_factory=dict)

    def tx_ref(self, tx_id: uuid.UUID) -> str:
        if tx_id not in self._tx_refs:
            ref = f"T{len(self._tx_refs) + 1}"
            self._tx_refs[tx_id] = ref
            self.refs[ref] = tx_id
        return self._tx_refs[tx_id]

    def person_ref(self, pid: uuid.UUID) -> str:
        if pid not in self._person_refs:
            ref = f"P{len(self._person_refs) + 1}"
            self._person_refs[pid] = ref
            self.refs[ref] = pid
        return self._person_refs[pid]

    def cite(self, key: str, citation: dict) -> None:
        self.citations.setdefault(key, citation)

    def absorb(self, value: Any) -> None:
        """Record every paise amount and word in a tool result (used by the post-checks)."""
        if isinstance(value, dict):
            for k, v in value.items():
                if k.endswith("_paise") and isinstance(v, int) and not isinstance(v, bool):
                    self.amounts.add(abs(v))
                self.absorb(v)
        elif isinstance(value, list):
            for v in value:
                self.absorb(v)
        elif isinstance(value, str):
            self.vocab.update(w for w in re.findall(r"[a-z]+", value.lower()) if len(w) > 1)


@dataclass
class ToolContext:
    db: Session
    owner_id: uuid.UUID
    evidence: Evidence
    include_notes: bool = False
    today: date = field(default_factory=finance.today_ist)
    wrap_untrusted: bool = False


class ToolError(Exception):
    pass


# ---------------- helpers ----------------
def _range(ctx: ToolContext, args: dict) -> tuple[datetime, datetime, date, date]:
    """(start_utc, end_utc, first_day, last_day). Defaults to the current IST month."""
    f, t = (args.get("from") or "").strip(), (args.get("to") or "").strip()
    first_day = ctx.today.replace(day=1)
    last_day = ctx.today.replace(day=calendar.monthrange(ctx.today.year, ctx.today.month)[1])
    try:
        d_from = date.fromisoformat(f) if f else (first_day if not t else None)
        d_to = date.fromisoformat(t) if t else (last_day if not f else None)
    except ValueError:
        raise ToolError("dates must be YYYY-MM-DD")
    if d_from is None:
        d_from = d_to.replace(day=1)  # type: ignore[union-attr]
    if d_to is None:
        d_to = d_from.replace(day=calendar.monthrange(d_from.year, d_from.month)[1])
    if d_to < d_from:
        raise ToolError("'to' must not be before 'from'")
    try:
        start, end = parse_bound(d_from.isoformat()), parse_bound(d_to.isoformat(), end=True)
    except AppError as exc:
        raise ToolError(exc.message)
    return start, end, d_from, d_to  # type: ignore[return-value]


def _period_label(d_from: date, d_to: date) -> str:
    return f"{nice_date(d_from)} – {nice_date(d_to)}"


def _rupees_arg(args: dict, key: str) -> Optional[int]:
    v = args.get(key)
    if v is None or v == "":
        return None
    try:
        return int(round(float(v) * 100))
    except (TypeError, ValueError):
        raise ToolError(f"{key} must be a number of rupees")


def counterparty_label(tx: Transaction, wrap: bool = False) -> str:
    if tx.person:
        return untrusted(tx.person.display_name) if wrap else tx.person.display_name  # type: ignore[return-value]
    raw = mask_sensitive(tx.counterparty_raw)
    if not raw:
        return "unknown counterparty"
    return untrusted(raw) if wrap else raw  # type: ignore[return-value]


def tx_view(ctx: ToolContext, tx: Transaction, cite: bool = True) -> dict:
    ev = ctx.evidence
    ref = ev.tx_ref(tx.id)
    d = finance.ist_date(tx.occurred_at)
    purpose = recorded_purpose(tx, ctx.include_notes, ctx.wrap_untrusted)
    who = counterparty_label(tx, ctx.wrap_untrusted)
    plain_who = counterparty_label(tx)
    view = {
        "ref": ref,
        "date": d.isoformat(),
        "direction": "paid" if tx.direction == "out" else "received",
        "amount_paise": tx.amount_paise,
        "amount": inr(tx.amount_paise),
        "counterparty": who,
        "purpose": purpose,
    }
    if tx.status != "success":
        view["status"] = f"{tx.status} (not counted in totals)"
    if cite:
        ev.cite(f"tx:{tx.id}", {"type": "transaction", "id": str(tx.id),
                                "label": f"{plain_who} · {nice_date(d)}", "amount_paise": tx.amount_paise})
    if purpose == UNKNOWN_PURPOSE and tx.status == "success":
        if not any(u["id"] == str(tx.id) for u in ev.unknown_purpose):
            ev.unknown_purpose.append({"id": str(tx.id), "amount_paise": tx.amount_paise,
                                       "who": plain_who, "date": nice_date(d)})
    return view


def _categories(ctx: ToolContext) -> list[Category]:
    return list(ctx.db.execute(select(Category).where(Category.owner_id == ctx.owner_id)
                               .order_by(Category.name)).scalars())


def match_category(cats: list[Category], name: str) -> Optional[Category]:
    q = name.strip().lower()
    if not q:
        return None
    for c in cats:
        if c.name.lower() == q:
            return c
    for c in cats:
        if c.name.lower().startswith(q) or q.startswith(c.name.lower()):
            return c
    close = difflib.get_close_matches(q, [c.name.lower() for c in cats], n=1, cutoff=0.75)
    if close:
        return next(c for c in cats if c.name.lower() == close[0])
    return None


def _score_name(query: str, candidate: str) -> float:
    q, c = query.lower().strip(), candidate.lower().strip()
    if q == c:
        return 1.0
    cross = maya_lex.name_score(q, c)  # Sagar / సాగర్ / सागर / "sagar bhai" are the same person
    if cross >= 0.9:
        return cross
    tokens = c.split()
    if q in tokens:
        return 0.95
    if any(t.startswith(q) for t in tokens) and len(q) >= 3:
        return 0.9
    return max([difflib.SequenceMatcher(None, q, c).ratio()]
               + [difflib.SequenceMatcher(None, q, t).ratio() for t in tokens])


def match_persons(ctx: ToolContext, name: str) -> list[tuple[float, Person]]:
    """Fuzzy match on display names and name aliases (owner-scoped). Best first."""
    persons = list(ctx.db.execute(select(Person).where(Person.owner_id == ctx.owner_id)).unique().scalars())
    scored = []
    for p in persons:
        names = [p.display_name] + [a.value for a in p.aliases if a.alias_type == "name"]
        s = max(_score_name(name, n) for n in names)
        if s >= 0.75:
            scored.append((s, p))
    scored.sort(key=lambda x: (-x[0], x[1].display_name))
    return scored


# ---------------- tools ----------------
def get_period_summary(ctx: ToolContext, args: dict) -> dict:
    start, end, d_from, d_to = _range(ctx, args)
    txs = analytics.counting_transactions(ctx.db, ctx.owner_id, start, end)
    income, expense = finance.total_income(txs), finance.total_expense(txs)
    cat_totals: dict[Optional[uuid.UUID], int] = defaultdict(int)
    for t in txs:
        for cid, amt in analytics.expense_by_category(t):
            cat_totals[cid] += amt
    names = {c.id: c.name for c in _categories(ctx)}
    top = sorted(((cid, v) for cid, v in cat_totals.items() if v > 0), key=lambda x: -x[1])[:5]
    label = _period_label(d_from, d_to)
    ctx.evidence.cite(f"summary:{label}", {"type": "summary", "label": f"Summary {label}", "amount_paise": expense})
    return {
        "period": label,
        "income_paise": income, "income": inr(income),
        "spending_paise": expense, "spending": inr(expense),
        "net_cash_flow_paise": income - expense, "net_cash_flow": inr(income - expense),
        "counted_transactions": len(txs),
        "top_spending_categories": [
            {"category": names.get(cid, "Uncategorized"), "total_paise": v, "total": inr(v)} for cid, v in top],
        "notes": "Only successful transactions count. Loans, repayments, transfers and investments are not "
                 "spending or income.",
    }


def get_category_spend(ctx: ToolContext, args: dict) -> dict:
    start, end, d_from, d_to = _range(ctx, args)
    cats = _categories(ctx)
    cat = match_category(cats, str(args.get("category") or ""))
    if cat is None:
        return {"error": f"no category matches '{args.get('category')}'",
                "available_categories": [c.name for c in cats]}
    txs = analytics.counting_transactions(ctx.db, ctx.owner_id, start, end)
    total = analytics.category_spend(txs, cat.id)
    matching = [t for t in txs if any(c == cat.id and a > 0 for c, a in analytics.expense_by_category(t))]
    matching.sort(key=lambda t: -t.amount_paise)
    label = _period_label(d_from, d_to)
    ctx.evidence.cite(f"summary:{cat.id}:{label}", {"type": "summary", "label": f"{cat.name} · {label}",
                                                    "amount_paise": total})
    return {
        "category": cat.name, "period": label,
        "spent_paise": total, "spent": inr(total),
        "transaction_count": len(matching),
        "largest_transactions": [tx_view(ctx, t) for t in matching[:5]],
    }


def get_person_summary(ctx: ToolContext, args: dict) -> dict:
    name = str(args.get("name") or "").strip()
    if not name:
        raise ToolError("name is required")
    matches = match_persons(ctx, name)
    if not matches:
        return {"found": False, "message": f"No person named '{name}' in your records."}
    best = matches[0][0]
    top = [p for s, p in matches if best - s < 0.05]
    if len(top) > 1:
        return {"found": False, "ambiguous": True,
                "message": "Several people match; ask the user which one they mean.",
                "candidates": [{"ref": ctx.evidence.person_ref(p.id), "name": p.display_name} for p in top[:6]]}
    p = top[0]
    stmt = select(Transaction).where(Transaction.owner_id == ctx.owner_id, Transaction.person_id == p.id,
                                     Transaction.merged_into_id.is_(None))
    f, t = args.get("from"), args.get("to")
    period = "all time"
    if f or t:
        start, end, d_from, d_to = _range(ctx, args)
        stmt = stmt.where(Transaction.occurred_at >= start, Transaction.occurred_at < end)
        period = _period_label(d_from, d_to)
    txs = list(ctx.db.execute(stmt.order_by(Transaction.occurred_at.desc())).unique().scalars())
    totals = finance.person_totals(txs)
    obligations = list(ctx.db.execute(select(Obligation).where(
        Obligation.owner_id == ctx.owner_id, Obligation.person_id == p.id)).unique().scalars())
    active = [o for o in obligations if o.state in finance.ACTIVE_OBLIGATION_STATES]
    owes_you = sum(obligation_outstanding(o) for o in active if o.direction == "receivable")
    you_owe = sum(obligation_outstanding(o) for o in active if o.direction == "payable")
    ctx.evidence.cite(f"person:{p.id}", {"type": "person", "id": str(p.id), "label": p.display_name,
                                         "amount_paise": owes_you or you_owe or None})
    return {
        "found": True, "ref": ctx.evidence.person_ref(p.id), "name": p.display_name, "period": period,
        "total_paid_to_them_paise": totals.total_sent_paise, "total_paid_to_them": inr(totals.total_sent_paise),
        "total_received_from_them_paise": totals.total_received_paise,
        "total_received_from_them": inr(totals.total_received_paise),
        "transaction_count": totals.transaction_count,
        "they_owe_you_paise": owes_you, "they_owe_you": inr(owes_you),
        "you_owe_them_paise": you_owe, "you_owe_them": inr(you_owe),
        "debt_rule": "Debt comes only from confirmed loans minus repayments. Money sent is NOT debt by itself.",
        "open_obligations": [
            {"direction": "they owe you" if o.direction == "receivable" else "you owe them",
             "outstanding_paise": obligation_outstanding(o), "outstanding": inr(obligation_outstanding(o)),
             "due_date": o.due_date.isoformat() if o.due_date else None, "state": o.state}
            for o in active],
        "transactions": [tx_view(ctx, t) for t in txs[:10]],
        "more_transactions": max(0, len(txs) - 10),
    }


def search_transactions(ctx: ToolContext, args: dict) -> dict:
    from ..routers.transactions import list_query  # local import: routers import services

    try:
        limit = max(1, min(MAX_SEARCH_LIMIT, int(args.get("limit") or 10)))
    except (TypeError, ValueError):
        limit = 10
    query = (str(args.get("query") or "").strip() or None)
    direction = args.get("direction") if args.get("direction") in ("in", "out") else None
    lo, hi = _rupees_arg(args, "min_rupees"), _rupees_arg(args, "max_rupees")
    f, t = args.get("from"), args.get("to")
    bounds: dict[str, Any] = {}
    period = "all time"
    if f or t:
        _, _, d_from, d_to = _range(ctx, args)
        bounds = {"from_": d_from.isoformat(), "to": d_to.isoformat()}
        period = _period_label(d_from, d_to)
    try:
        stmt = list_query(ctx.owner_id, q=query, direction=direction, min_paise=lo, max_paise=hi, **bounds)
        rows = list(ctx.db.execute(stmt.limit(limit + 1)).unique().scalars())
        if not rows and query:
            cat = match_category(_categories(ctx), query)
            if cat is not None:
                stmt = list_query(ctx.owner_id, category_id=cat.id, direction=direction, min_paise=lo,
                                  max_paise=hi, **bounds)
                rows = list(ctx.db.execute(stmt.limit(limit + 1)).unique().scalars())
    except AppError as exc:
        raise ToolError(exc.message)
    return {
        "period": period, "query": query,
        "transactions": [tx_view(ctx, r) for r in rows[:limit]],
        "has_more": len(rows) > limit,
        "note": "Listed individually; totals here are not computed. Use get_period_summary, "
                "get_category_spend or get_person_summary for totals.",
    }


def get_obligations(ctx: ToolContext, args: dict) -> dict:
    state = args.get("state") or "open"
    if state not in ("open", "settled", "written_off", "disputed", "all"):
        raise ToolError("state must be open, settled, written_off, disputed or all")
    stmt = select(Obligation).where(Obligation.owner_id == ctx.owner_id)
    if state != "all":
        stmt = stmt.where(Obligation.state == state)
    obs = list(ctx.db.execute(stmt.order_by(Obligation.due_date.nulls_last(), Obligation.opened_at))
               .unique().scalars())
    items, recv, pay = [], 0, 0
    for o in obs[:30]:
        out = obligation_outstanding(o)
        if o.direction == "receivable":
            recv += out
        else:
            pay += out
        ctx.evidence.cite(f"person:{o.person_id}", {"type": "person", "id": str(o.person_id),
                                                    "label": o.person.display_name, "amount_paise": out})
        items.append({"person": o.person.display_name, "person_ref": ctx.evidence.person_ref(o.person_id),
                      "direction": "they owe you" if o.direction == "receivable" else "you owe them",
                      "principal_paise": o.principal_paise, "principal": inr(o.principal_paise),
                      "outstanding_paise": out, "outstanding": inr(out),
                      "due_date": o.due_date.isoformat() if o.due_date else None, "state": o.state})
    return {"state": state, "obligations": items,
            "total_owed_to_you_paise": recv, "total_owed_to_you": inr(recv),
            "total_you_owe_paise": pay, "total_you_owe": inr(pay)}


def get_budgets(ctx: ToolContext, args: dict) -> dict:
    budgets = list(ctx.db.execute(select(Budget).where(Budget.owner_id == ctx.owner_id)
                                  .order_by(Budget.created_at)).unique().scalars())
    items = []
    for b in budgets:
        spent = analytics.budget_spent(ctx.db, b, ctx.today)
        left = b.limit_paise - spent
        items.append({"name": b.name, "period": b.period,
                      "category": b.category.name if b.category else "all spending",
                      "limit_paise": b.limit_paise, "limit": inr(b.limit_paise),
                      "spent_paise": spent, "spent": inr(spent),
                      "remaining_paise": left, "remaining": inr(left),
                      "percent_used": round(spent * 100 / b.limit_paise) if b.limit_paise else None,
                      "over_budget": left < 0})
    ctx.evidence.cite("summary:budgets", {"type": "summary", "label": "Budgets"})
    return {"budgets": items, "message": None if items else "No budgets set."}


def _due_this_month(ctx: ToolContext) -> tuple[int, int]:
    month_start = ctx.today.replace(day=1)
    month_end = ctx.today.replace(day=calendar.monthrange(ctx.today.year, ctx.today.month)[1])
    recurring = ctx.db.execute(select(RecurringItem).where(
        RecurringItem.owner_id == ctx.owner_id, RecurringItem.active.is_(True),
        RecurringItem.next_due >= month_start, RecurringItem.next_due <= month_end)).scalars().all()
    payables = ctx.db.execute(select(Obligation).where(
        Obligation.owner_id == ctx.owner_id, Obligation.direction == "payable",
        Obligation.state.in_(finance.ACTIVE_OBLIGATION_STATES),
        Obligation.due_date >= month_start, Obligation.due_date <= month_end)).unique().scalars().all()
    return sum(r.amount_paise for r in recurring), sum(obligation_outstanding(o) for o in payables)


def get_safe_to_spend(ctx: ToolContext, args: dict) -> dict:
    """Budget-based safe-to-spend: overall monthly budget left minus dues this month, per remaining day."""
    recurring_due, payable_due = _due_this_month(ctx)
    obligations = recurring_due + payable_due
    remaining_days = finance.remaining_days_in_month(ctx.today)
    overall = [b for b in ctx.db.execute(select(Budget).where(
        Budget.owner_id == ctx.owner_id, Budget.period == "monthly", Budget.category_id.is_(None))).unique().scalars()]
    ctx.evidence.cite("summary:safe", {"type": "summary", "label": "Safe to spend"})
    base = {"remaining_days_in_month": remaining_days,
            "due_this_month_paise": obligations, "due_this_month": inr(obligations),
            "recurring_due_paise": recurring_due, "payables_due_paise": payable_due}
    if not overall:
        return {**base, "safe_daily_paise": None,
                "message": "No overall monthly budget is set and MoneyTrack does not know the bank balance, so a "
                           "safe daily amount is unknown. Suggest setting a monthly budget or using the Safe to "
                           "spend tool in Plan."}
    limit = sum(b.limit_paise for b in overall)
    start, end = finance.month_bounds(ctx.today.year, ctx.today.month)
    spent = max(0, finance.total_expense(analytics.counting_transactions(ctx.db, ctx.owner_id, start, end)))
    left = limit - spent
    safe_daily = finance.safe_daily_paise(left, 0, obligations, 0, 0, remaining_days)
    return {**base, "monthly_budget_paise": limit, "monthly_budget": inr(limit),
            "spent_this_month_paise": spent, "spent_this_month": inr(spent),
            "budget_left_paise": left, "budget_left": inr(left),
            "safe_daily_paise": safe_daily, "safe_daily": inr(safe_daily),
            "formula": "max(0, budget left - dues this month) / remaining days (including today)"}


_MONTHLY_FACTOR = {"monthly": (1, 1), "weekly": (52, 12), "yearly": (1, 12)}


def get_recurring(ctx: ToolContext, args: dict) -> dict:
    items = list(ctx.db.execute(select(RecurringItem).where(
        RecurringItem.owner_id == ctx.owner_id, RecurringItem.active.is_(True))
        .order_by(RecurringItem.next_due)).scalars())
    monthly = 0
    out = []
    for r in items:
        num, den = _MONTHLY_FACTOR.get(r.cadence, (1, 1))
        monthly += r.amount_paise * num // den
        out.append({"name": mask_sensitive(r.name), "cadence": r.cadence, "amount_paise": r.amount_paise,
                    "amount": inr(r.amount_paise), "next_due": r.next_due.isoformat()})
    ctx.evidence.cite("summary:recurring", {"type": "summary", "label": "Recurring bills",
                                            "amount_paise": monthly})
    return {"recurring": out, "monthly_equivalent_paise": monthly, "monthly_equivalent": inr(monthly)}


# ---------------- registry & declarations ----------------
_DATE = {"type": "string", "description": "Inclusive date YYYY-MM-DD (Asia/Kolkata)."}
TOOLS: dict[str, tuple[Callable[[ToolContext, dict], dict], dict]] = {
    "get_period_summary": (get_period_summary, {
        "description": "Income, spending, net cash flow and top spending categories for a date range. "
                       "Defaults to the current month.",
        "parameters": {"type": "object", "properties": {"from": _DATE, "to": _DATE}}}),
    "get_category_spend": (get_category_spend, {
        "description": "Total spent in one category (e.g. Food, Petrol, Rent) for a date range, with the largest "
                       "transactions. Defaults to the current month.",
        "parameters": {"type": "object", "properties": {
            "category": {"type": "string", "description": "Category name, e.g. 'Food'."},
            "from": _DATE, "to": _DATE}, "required": ["category"]}}),
    "get_person_summary": (get_person_summary, {
        "description": "Money paid to / received from a person, what they will give you or you will give them (confirmed "
                       "loans only) and their recent transactions with recorded purposes. Fuzzy name match; "
                       "returns candidates if ambiguous. Omit dates for all time.",
        "parameters": {"type": "object", "properties": {
            "name": {"type": "string", "description": "Person's name as the user said it."},
            "from": _DATE, "to": _DATE}, "required": ["name"]}}),
    "search_transactions": (search_transactions, {
        "description": "Find individual transactions by text (person, merchant, note) and/or date and amount "
                       "range. Returns at most 20, newest first, with recorded purpose.",
        "parameters": {"type": "object", "properties": {
            "query": {"type": "string"}, "from": _DATE, "to": _DATE,
            "min_rupees": {"type": "number"}, "max_rupees": {"type": "number"},
            "direction": {"type": "string", "enum": ["out", "in"], "description": "out = paid, in = received"},
            "limit": {"type": "integer", "description": "1-20, default 10"}}}}),
    "get_obligations": (get_obligations, {
        "description": "Loans / dues: who owes the user and whom the user owes, with outstanding amounts and due "
                       "dates.",
        "parameters": {"type": "object", "properties": {
            "state": {"type": "string", "enum": ["open", "settled", "written_off", "disputed", "all"]}}}}),
    "get_budgets": (get_budgets, {
        "description": "The user's budgets with limit, spent, remaining and percent used for the current period.",
        "parameters": {"type": "object", "properties": {}}}),
    "get_safe_to_spend": (get_safe_to_spend, {
        "description": "How much the user can safely spend per day for the rest of this month, from their "
                       "monthly budget and dues.",
        "parameters": {"type": "object", "properties": {}}}),
    "get_recurring": (get_recurring, {
        "description": "Active recurring bills and subscriptions with next due dates and monthly equivalent.",
        "parameters": {"type": "object", "properties": {}}}),
}


def declarations() -> list[dict]:
    out = []
    for name, (_, decl) in TOOLS.items():
        d = {"name": name, "description": decl["description"]}
        params = decl["parameters"]
        if params.get("properties"):
            d["parameters"] = params
        out.append(d)
    return out


def run_tool(ctx: ToolContext, name: str, args: Optional[dict]) -> dict:
    """Execute one tool, never raising: errors are returned to the model as data."""
    entry = TOOLS.get(name)
    if entry is None:
        return {"error": f"unknown tool '{name}'"}
    if name not in ctx.evidence.tools_used:
        ctx.evidence.tools_used.append(name)
    try:
        result = entry[0](ctx, dict(args or {}))
    except ToolError as exc:
        result = {"error": str(exc)}
    ctx.evidence.absorb(result)
    return result


