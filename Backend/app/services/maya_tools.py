"""Maya's whitelisted, schema-validated tool registry.

Rules:
- The model can only call the tools named in :data:`REGISTRY`. Arguments are validated with a
  strict pydantic model (unknown fields rejected, types/enums/ranges checked) before anything runs;
  a validation failure is returned to the model as data, never raised.
- The model never runs SQL or code and never computes money: every total is computed here.
- Every query is filtered on the caller's ``owner_id``. The model sees short refs (T1, P1), never ids.
- Mutating tools only PROPOSE: they store a :class:`MayaAction` with the resolved, owner-checked
  payload and return a proposal. Nothing changes until the user taps Yes and the app calls
  ``POST /v1/maya/actions/{id}/confirm`` (see :func:`execute_action`).
- Maya never initiates real payments: there is no payment tool.
"""

from __future__ import annotations

import time
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..errors import AppError
from ..models import Account, Category, MayaAction, Obligation, Person, Transaction
from . import ai_tools, analytics, finance, ledger
from .ai_tools import ToolContext, ToolError, inr, match_category, match_persons, nice_date, tx_view
from .common import audit, find_or_create_person, get_owned, parse_bound, tx_snapshot
from .planning_db import learn_category
from .transactions import create_transaction

PROPOSAL_TTL = timedelta(minutes=30)
MAX_PEOPLE_IN_SPLIT = 50
MAX_RUPEES = 10_000_000  # ₹1 crore: anything bigger is almost certainly a mis-hearing

# Screens the app can open (must match moneybin/src/navigation/routes.ts).
SCREENS = ("Home", "Transactions", "People", "Plan", "Budgets", "Goals", "SafeToSpend", "Recurring", "Reports",
           "Review", "Settings", "SmartCart", "Vault", "Import", "Health", "AiSettings", "UpcomingDues")
Screen = Literal["Home", "Transactions", "People", "Plan", "Budgets", "Goals", "SafeToSpend", "Recurring",
                 "Reports", "Review", "Settings", "SmartCart", "Vault", "Import", "Health", "AiSettings",
                 "UpcomingDues"]
ACTION_KINDS = ("create_cash_transaction", "correct_transaction", "link_person", "create_person", "add_due")


# ---------------- context ----------------
@dataclass
class MayaContext(ToolContext):
    conversation_id: Optional[uuid.UUID] = None
    proposals: list[dict] = field(default_factory=list)
    navigate: Optional[dict] = None
    tool_ms: float = 0.0
    persist: bool = True  # False in pure unit tests: proposals are returned but not stored


# ---------------- argument models ----------------
class Args(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


DateStr = Optional[str]


def _check_date(v: Optional[str]) -> Optional[str]:
    if v in (None, ""):
        return None
    try:
        date.fromisoformat(v)
    except ValueError:
        raise ValueError("date must be YYYY-MM-DD")
    return v


class RangeArgs(Args):
    from_: DateStr = Field(None, alias="from")
    to: DateStr = None

    @field_validator("from_", "to")
    @classmethod
    def _valid_dates(cls, v: Optional[str]) -> Optional[str]:
        return _check_date(v)
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, populate_by_name=True)

    def as_dict(self) -> dict:
        return {"from": self.from_, "to": self.to}


class QueryTxArgs(RangeArgs):
    person: Optional[str] = Field(None, max_length=100)
    account: Optional[str] = Field(None, max_length=100)
    app: Optional[Literal["phonepe", "gpay", "paytm", "bank", "cash", "other"]] = None
    category: Optional[str] = Field(None, max_length=100)
    direction: Optional[Literal["in", "out"]] = None
    needs_review: Optional[bool] = None
    text: Optional[str] = Field(None, max_length=100)
    min_rupees: Optional[float] = Field(None, ge=0, le=MAX_RUPEES)
    max_rupees: Optional[float] = Field(None, ge=0, le=MAX_RUPEES)
    limit: int = Field(10, ge=1, le=20)


class PersonArgs(RangeArgs):
    name: str = Field(min_length=1, max_length=100)


class DuesArgs(Args):
    state: Literal["open", "settled", "written_off", "disputed", "all"] = "open"


class NoArgs(Args):
    pass


class MonthsArgs(Args):
    months: int = Field(6, ge=1, le=12)


class CompareArgs(Args):
    month_a: str = Field(pattern=r"^\d{4}-\d{2}$")
    month_b: str = Field(pattern=r"^\d{4}-\d{2}$")


class CashTxArgs(Args):
    amount_rupees: float = Field(gt=0, le=MAX_RUPEES)
    direction: Literal["in", "out"]
    person_name: Optional[str] = Field(None, max_length=100)
    purpose: Optional[str] = Field(None, max_length=200)
    date: DateStr = None
    kind: Optional[Literal["expense", "income", "loan_given", "loan_taken", "repayment_received",
                           "repayment_made", "gift_given", "gift_received", "purchase", "refund"]] = None
    app: Literal["phonepe", "gpay", "paytm", "bank", "cash", "other"] = "cash"

    @field_validator("date")
    @classmethod
    def _valid_dates(cls, v: Optional[str]) -> Optional[str]:
        return _check_date(v)


class CorrectTxArgs(Args):
    ref: str = Field(pattern=r"^T\d{1,3}$")
    amount_rupees: Optional[float] = Field(None, gt=0, le=MAX_RUPEES)
    direction: Optional[Literal["in", "out"]] = None
    purpose: Optional[str] = Field(None, max_length=200)
    category: Optional[str] = Field(None, max_length=100)
    date: DateStr = None

    @field_validator("date")
    @classmethod
    def _valid_dates(cls, v: Optional[str]) -> Optional[str]:
        return _check_date(v)


class LinkPersonArgs(Args):
    ref: str = Field(pattern=r"^T\d{1,3}$")
    person_name: str = Field(min_length=1, max_length=100)


class CreatePersonArgs(Args):
    name: str = Field(min_length=1, max_length=100)


class DueArgs(Args):
    person_name: str = Field(min_length=1, max_length=100)
    direction: Literal["receivable", "payable"]
    amount_rupees: float = Field(gt=0, le=MAX_RUPEES)
    due_date: DateStr = None
    note: Optional[str] = Field(None, max_length=200)

    @field_validator("due_date")
    @classmethod
    def _valid_dates(cls, v: Optional[str]) -> Optional[str]:
        return _check_date(v)


class SplitArgs(Args):
    total_rupees: float = Field(gt=0, le=MAX_RUPEES)
    people: list[str] = Field(default_factory=list, max_length=MAX_PEOPLE_IN_SPLIT)
    count: Optional[int] = Field(None, ge=1, le=MAX_PEOPLE_IN_SPLIT)
    weights: Optional[list[float]] = Field(None, max_length=MAX_PEOPLE_IN_SPLIT)


class ShopItem(Args):
    name: str = Field(min_length=1, max_length=100)
    price_rupees: float = Field(ge=0, le=MAX_RUPEES)
    quantity: float = Field(1, gt=0, le=1000)


class ShoppingArgs(Args):
    items: list[ShopItem] = Field(min_length=1, max_length=100)


class NavArgs(Args):
    screen: Screen


# ---------------- pure money helpers ----------------
def rupees_to_paise(v: float) -> int:
    return int(round(float(v) * 100))


def split_paise(total_paise: int, weights: list[float]) -> list[int]:
    """Split ``total_paise`` by ``weights`` so the shares add up EXACTLY to the total.

    Largest-remainder method: everyone gets the floor of their exact share, then the leftover paise
    go one each to the largest fractional parts (ties: earlier person first).
    """
    if total_paise < 0:
        raise ValueError("total must not be negative")
    if not weights or any(w < 0 for w in weights) or sum(weights) <= 0:
        raise ValueError("weights must be non-negative and not all zero")
    total_w = sum(weights)
    exact = [total_paise * w / total_w for w in weights]
    floors = [int(x) for x in exact]
    left = total_paise - sum(floors)
    order = sorted(range(len(weights)), key=lambda i: (-(exact[i] - floors[i]), i))
    for i in order[:left]:
        floors[i] += 1
    return floors


# ---------------- read tools ----------------
def _resolve_range(ctx: MayaContext, a: RangeArgs) -> tuple[Optional[datetime], Optional[datetime], str]:
    if not (a.from_ or a.to):
        return None, None, "all time"
    start, end, d_from, d_to = ai_tools._range(ctx, a.as_dict())
    return start, end, f"{nice_date(d_from)} – {nice_date(d_to)}"


def query_transactions(ctx: MayaContext, a: QueryTxArgs) -> dict:
    stmt = select(Transaction).where(Transaction.owner_id == ctx.owner_id, Transaction.merged_into_id.is_(None))
    applied: dict[str, Any] = {}
    if a.person:
        matches = match_persons(ctx, a.person)
        if not matches:
            return {"found": False, "message": f"No person named '{a.person}' in your records."}
        best = matches[0][0]
        top = [p for s, p in matches if best - s < 0.05]
        if len(top) > 1:
            return {"found": False, "ambiguous": True, "message": "Several people match; ask which one.",
                    "candidates": [p.display_name for p in top[:6]]}
        stmt = stmt.where(Transaction.person_id == top[0].id)
        applied["person"] = top[0].display_name
    if a.account:
        accts = list(ctx.db.execute(select(Account).where(Account.owner_id == ctx.owner_id)).scalars())
        q = a.account.lower()
        hit = [x for x in accts if q in x.label.lower() or q == x.type]
        if not hit:
            return {"found": False, "message": f"No account matches '{a.account}'.",
                    "accounts": [x.label for x in accts][:10]}
        stmt = stmt.where(Transaction.account_id.in_([x.id for x in hit]))
        applied["account"] = ", ".join(x.label for x in hit[:3])
    if a.app:
        stmt = stmt.where(Transaction.app_source == a.app)
        applied["app"] = a.app
    if a.category:
        cat = match_category(ai_tools._categories(ctx), a.category)
        if cat is None:
            return {"found": False, "message": f"No category matches '{a.category}'."}
        stmt = stmt.where(Transaction.category_id == cat.id)
        applied["category"] = cat.name
    if a.direction:
        stmt = stmt.where(Transaction.direction == a.direction)
    if a.needs_review is not None:
        stmt = stmt.where(Transaction.needs_review.is_(a.needs_review))
    if a.text:
        like = f"%{a.text}%"
        stmt = stmt.where((Transaction.note.ilike(like)) | (Transaction.counterparty_raw.ilike(like)))
    if a.min_rupees is not None:
        stmt = stmt.where(Transaction.amount_paise >= rupees_to_paise(a.min_rupees))
    if a.max_rupees is not None:
        stmt = stmt.where(Transaction.amount_paise <= rupees_to_paise(a.max_rupees))
    start, end, period = _resolve_range(ctx, a)
    if start is not None:
        stmt = stmt.where(Transaction.occurred_at >= start, Transaction.occurred_at < end)
    rows = list(ctx.db.execute(stmt.order_by(Transaction.occurred_at.desc())).unique().scalars())
    counted = [t for t in rows if finance.counts(t)]
    paid = sum(t.amount_paise for t in counted if t.direction == "out")
    received = sum(t.amount_paise for t in counted if t.direction == "in")
    ctx.evidence.cite(f"query:{period}:{sorted(applied.items())}",
                      {"type": "summary", "label": f"Payments · {period}", "amount_paise": paid or received or None})
    return {
        "period": period, "filters": applied,
        "count": len(rows), "counted_successful": len(counted),
        "total_paid_paise": paid, "total_paid": inr(paid),
        "total_received_paise": received, "total_received": inr(received),
        "transactions": [tx_view(ctx, t) for t in rows[:a.limit]],
        "more": max(0, len(rows) - a.limit),
        "note": "Totals are computed by MoneyTrack over ALL matching successful payments, not only those listed.",
    }


def get_totals(ctx: MayaContext, a: RangeArgs) -> dict:
    return ai_tools.get_period_summary(ctx, a.as_dict())


def person_summary(ctx: MayaContext, a: PersonArgs) -> dict:
    return ai_tools.get_person_summary(ctx, {"name": a.name, **a.as_dict()})


def who_owes(ctx: MayaContext, a: DuesArgs) -> dict:
    return ai_tools.get_obligations(ctx, {"state": a.state})


def budgets(ctx: MayaContext, a: NoArgs) -> dict:
    return ai_tools.get_budgets(ctx, {})


def safe_to_spend(ctx: MayaContext, a: NoArgs) -> dict:
    return ai_tools.get_safe_to_spend(ctx, {})


def recurring(ctx: MayaContext, a: NoArgs) -> dict:
    return ai_tools.get_recurring(ctx, {})


def _month_spend(ctx: MayaContext, y: int, m: int) -> tuple[int, int, dict]:
    start, end = finance.month_bounds(y, m)
    txs = analytics.counting_transactions(ctx.db, ctx.owner_id, start, end)
    cats: dict[Optional[uuid.UUID], int] = defaultdict(int)
    for t in txs:
        for cid, amt in analytics.expense_by_category(t):
            cats[cid] += amt
    return finance.total_expense(txs), finance.total_income(txs), cats


def spend_by_category(ctx: MayaContext, a: RangeArgs) -> dict:
    start, end, d_from, d_to = ai_tools._range(ctx, a.as_dict())
    txs = analytics.counting_transactions(ctx.db, ctx.owner_id, start, end)
    cats: dict[Optional[uuid.UUID], int] = defaultdict(int)
    for t in txs:
        for cid, amt in analytics.expense_by_category(t):
            cats[cid] += amt
    names = {c.id: c.name for c in ai_tools._categories(ctx)}
    rows = sorted(((names.get(cid, "Uncategorized"), v) for cid, v in cats.items() if v > 0), key=lambda x: -x[1])
    total = finance.total_expense(txs)
    label = f"{nice_date(d_from)} – {nice_date(d_to)}"
    ctx.evidence.cite(f"bycat:{label}", {"type": "summary", "label": f"Spending by category · {label}",
                                         "amount_paise": total})
    return {"period": label, "total_spent_paise": total, "total_spent": inr(total),
            "categories": [{"category": n, "spent_paise": v, "spent": inr(v)} for n, v in rows[:12]]}


def spend_by_month(ctx: MayaContext, a: MonthsArgs) -> dict:
    y, m = ctx.today.year, ctx.today.month
    out = []
    for _ in range(a.months):
        spent, income, _c = _month_spend(ctx, y, m)
        out.append({"month": f"{y:04d}-{m:02d}", "label": date(y, m, 1).strftime("%B %Y"),
                    "spent_paise": spent, "spent": inr(spent), "income_paise": income, "income": inr(income)})
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    ctx.evidence.cite("bymonth", {"type": "summary", "label": "Spending by month"})
    return {"months": out, "note": "The current month is only up to today."}


def compare_months(ctx: MayaContext, a: CompareArgs) -> dict:
    res = {}
    for key, val in (("a", a.month_a), ("b", a.month_b)):
        y, m = int(val[:4]), int(val[5:])
        if not 1 <= m <= 12:
            raise ToolError("month must be YYYY-MM")
        spent, income, _c = _month_spend(ctx, y, m)
        res[key] = {"month": val, "label": date(y, m, 1).strftime("%B %Y"), "spent_paise": spent, "spent": inr(spent),
                    "income_paise": income, "income": inr(income)}
    diff = res["a"]["spent_paise"] - res["b"]["spent_paise"]
    pct = round(abs(diff) * 100 / res["b"]["spent_paise"]) if res["b"]["spent_paise"] else None
    ctx.evidence.cite(f"compare:{a.month_a}:{a.month_b}", {"type": "summary", "label": "Compare months"})
    return {"month_a": res["a"], "month_b": res["b"], "difference_paise": abs(diff), "difference": inr(abs(diff)),
            "month_a_spent_more": diff > 0, "percent_change": pct}


# ---------------- calc tools (no data access) ----------------
def split_amount(ctx: MayaContext, a: SplitArgs) -> dict:
    people = [p for p in a.people if p]
    n = len(people) or (a.count or 0)
    if n < 1:
        raise ToolError("give the people or a count")
    if a.weights is not None and len(a.weights) != n:
        raise ToolError("weights must have one number per person")
    total = rupees_to_paise(a.total_rupees)
    try:
        shares = split_paise(total, a.weights or [1.0] * n)
    except ValueError as exc:
        raise ToolError(str(exc))
    names = people or [f"Person {i + 1}" for i in range(n)]
    return {"total_paise": total, "total": inr(total),
            "shares": [{"name": nm, "share_paise": s, "share": inr(s)} for nm, s in zip(names, shares)],
            "check": "shares add up exactly to the total"}


def shopping_total(ctx: MayaContext, a: ShoppingArgs) -> dict:
    lines = []
    total = 0
    for it in a.items:
        line = int(round(rupees_to_paise(it.price_rupees) * it.quantity))
        total += line
        lines.append({"name": it.name, "quantity": it.quantity, "line_total_paise": line, "line_total": inr(line)})
    return {"items": lines, "total_paise": total, "total": inr(total),
            "note": "An estimate only; nothing is recorded as an expense."}


def open_screen(ctx: MayaContext, a: NavArgs) -> dict:
    ctx.navigate = {"screen": a.screen}
    return {"ok": True, "opening": a.screen}


# ---------------- proposals (confirm-before-mutate) ----------------
def _resolve_ref(ctx: MayaContext, ref: str) -> Transaction:
    tid = ctx.evidence.refs.get(ref)
    if tid is None:
        raise ToolError(f"unknown transaction ref {ref}: find it with query_transactions first")
    tx = ctx.db.get(Transaction, tid)
    if tx is None or tx.owner_id != ctx.owner_id:  # refs are per-owner; belt and braces
        raise ToolError(f"unknown transaction ref {ref}")
    return tx


def _person_hint(ctx: MayaContext, name: str) -> dict:
    """Existing person (owner-scoped, fuzzy) or a new one to be created on confirm."""
    matches = match_persons(ctx, name)
    if matches and matches[0][0] >= 0.9:
        p = matches[0][1]
        return {"person_id": str(p.id), "person_name": p.display_name, "new_person": False}
    return {"person_id": None, "person_name": name.strip()[:100], "new_person": True}


def _propose(ctx: MayaContext, kind: str, payload: dict, summary: str) -> dict:
    now = datetime.now(timezone.utc)
    action_id = uuid.uuid4()
    if ctx.persist:
        ctx.db.add(MayaAction(id=action_id, owner_id=ctx.owner_id, conversation_id=ctx.conversation_id, kind=kind,
                              payload=payload, summary=summary, status="proposed", expires_at=now + PROPOSAL_TTL))
        ctx.db.flush()
    proposal = {"id": str(action_id), "kind": kind, "summary": summary, "fields": payload,
                "expires_at": (now + PROPOSAL_TTL).isoformat()}
    ctx.proposals.append(proposal)
    return {"proposed": True, "needs_user_confirmation": True, "summary": summary,
            "instruction": "Nothing is saved yet. Ask the user to confirm with Yes / No / Change on the card."}


def propose_cash_transaction(ctx: MayaContext, a: CashTxArgs) -> dict:
    paise = rupees_to_paise(a.amount_rupees)
    payload: dict[str, Any] = {"amount_paise": paise, "direction": a.direction, "purpose": a.purpose,
                               "date": a.date or ctx.today.isoformat(), "kind": a.kind, "app": a.app}
    if a.person_name:
        payload.update(_person_hint(ctx, a.person_name))
    who = payload.get("person_name")
    verb = "received from" if a.direction == "in" else "paid to"
    summary = f"Record {inr(paise)} as {verb} {who}" if who else \
        f"Record {inr(paise)} as {'money received' if a.direction == 'in' else 'money paid'}"
    if a.purpose:
        summary += f" for {a.purpose}"
    return _propose(ctx, "create_cash_transaction", payload, summary + "?")


def propose_correct_transaction(ctx: MayaContext, a: CorrectTxArgs) -> dict:
    tx = _resolve_ref(ctx, a.ref)
    changes: dict[str, Any] = {}
    if a.amount_rupees is not None:
        changes["amount_paise"] = rupees_to_paise(a.amount_rupees)
    if a.direction:
        changes["direction"] = a.direction
    if a.purpose:
        changes["purpose"] = a.purpose
    if a.date:
        changes["date"] = a.date
    if a.category:
        cat = match_category(ai_tools._categories(ctx), a.category)
        if cat is None:
            raise ToolError(f"no category matches '{a.category}'")
        changes["category_id"], changes["category_name"] = str(cat.id), cat.name
    if not changes:
        raise ToolError("nothing to change")
    payload = {"transaction_id": str(tx.id), "was_amount_paise": tx.amount_paise,
               "was_date": finance.ist_date(tx.occurred_at).isoformat(), **changes}
    parts = []
    if "amount_paise" in changes:
        parts.append(f"amount to {inr(changes['amount_paise'])}")
    if "purpose" in changes:
        parts.append(f"note to “{changes['purpose']}”")
    if "category_name" in changes:
        parts.append(f"category to {changes['category_name']}")
    if "direction" in changes:
        parts.append("to money " + ("received" if changes["direction"] == "in" else "paid"))
    if "date" in changes:
        parts.append(f"date to {changes['date']}")
    summary = f"Change the {inr(tx.amount_paise)} payment on {nice_date(finance.ist_date(tx.occurred_at))}: " \
              + ", ".join(parts) + "?"
    return _propose(ctx, "correct_transaction", payload, summary)


def propose_link_person(ctx: MayaContext, a: LinkPersonArgs) -> dict:
    tx = _resolve_ref(ctx, a.ref)
    payload = {"transaction_id": str(tx.id), "amount_paise": tx.amount_paise, **_person_hint(ctx, a.person_name)}
    summary = f"Link the {inr(tx.amount_paise)} payment on {nice_date(finance.ist_date(tx.occurred_at))} to " \
              f"{payload['person_name']}?"
    return _propose(ctx, "link_person", payload, summary)


def propose_create_person(ctx: MayaContext, a: CreatePersonArgs) -> dict:
    hint = _person_hint(ctx, a.name)
    if not hint["new_person"]:
        return {"proposed": False, "message": f"{hint['person_name']} is already in your people."}
    return _propose(ctx, "create_person", {"person_name": hint["person_name"]}, f"Add {hint['person_name']} to people?")


def propose_money_due(ctx: MayaContext, a: DueArgs) -> dict:
    paise = rupees_to_paise(a.amount_rupees)
    payload = {"amount_paise": paise, "direction": a.direction, "due_date": a.due_date, "note": a.note,
               **_person_hint(ctx, a.person_name)}
    who = payload["person_name"]
    summary = (f"Note that {who} will give you {inr(paise)}" if a.direction == "receivable"
               else f"Note that you will give {who} {inr(paise)}")
    if a.due_date:
        summary += f" by {a.due_date}"
    return _propose(ctx, "add_due", payload, summary + "?")


# ---------------- registry ----------------
@dataclass(frozen=True)
class ToolSpec:
    name: str
    kind: Literal["read", "calc", "propose", "nav"]
    args: type[Args]
    fn: Callable[[MayaContext, Any], dict]
    description: str
    parameters: dict


_D = {"type": "string", "description": "YYYY-MM-DD, Asia/Kolkata"}
_RANGE = {"from": _D, "to": _D}
_APP = {"type": "string", "enum": ["phonepe", "gpay", "paytm", "bank", "cash", "other"]}


def _obj(props: dict, required: Optional[list[str]] = None) -> dict:
    out: dict[str, Any] = {"type": "object", "properties": props}
    if required:
        out["required"] = required
    return out


REGISTRY: dict[str, ToolSpec] = {s.name: s for s in [
    ToolSpec("query_transactions", "read", QueryTxArgs, query_transactions,
             "Find payments with filters (date range, person, account, app, category, direction in/out, "
             "needs_review) and get TOTALS paid/received over all matches. Use for 'how much did I pay X', "
             "'which payments need review', 'GPay payments last week'.",
             _obj({**_RANGE, "person": {"type": "string"}, "account": {"type": "string"}, "app": _APP,
                   "category": {"type": "string"}, "direction": {"type": "string", "enum": ["in", "out"]},
                   "needs_review": {"type": "boolean"}, "text": {"type": "string"},
                   "min_rupees": {"type": "number"}, "max_rupees": {"type": "number"},
                   "limit": {"type": "integer", "description": "1-20"}})),
    ToolSpec("get_totals", "read", RangeArgs, get_totals,
             "Income, spending, net cash flow and top categories for a date range (default this month).",
             _obj(dict(_RANGE))),
    ToolSpec("person_summary", "read", PersonArgs, person_summary,
             "Totals with one person: paid to them, received from them, what they owe / you owe (confirmed "
             "loans only), recent payments. Omit dates for all time.",
             _obj({"name": {"type": "string"}, **_RANGE}, ["name"])),
    ToolSpec("who_owes", "read", DuesArgs, who_owes,
             "Money to receive and money to pay (who owes me, whom I owe) with outstanding totals.",
             _obj({"state": {"type": "string", "enum": ["open", "settled", "written_off", "disputed", "all"]}})),
    ToolSpec("budgets", "read", NoArgs, budgets, "Budgets with limit, spent and remaining.", _obj({})),
    ToolSpec("safe_to_spend", "read", NoArgs, safe_to_spend, "Safe amount to spend per day this month.", _obj({})),
    ToolSpec("recurring", "read", NoArgs, recurring, "Recurring bills and subscriptions.", _obj({})),
    ToolSpec("spend_by_category", "read", RangeArgs, spend_by_category,
             "Spending split by category for a date range (default this month).", _obj(dict(_RANGE))),
    ToolSpec("spend_by_month", "read", MonthsArgs, spend_by_month,
             "Spending and income for each of the last N months (1-12).",
             _obj({"months": {"type": "integer"}})),
    ToolSpec("compare_months", "read", CompareArgs, compare_months,
             "Compare spending of two months (YYYY-MM).",
             _obj({"month_a": {"type": "string"}, "month_b": {"type": "string"}}, ["month_a", "month_b"])),
    ToolSpec("split_amount", "calc", SplitArgs, split_amount,
             "Split a bill between people (equal, or by weights) with exact paise rounding.",
             _obj({"total_rupees": {"type": "number"}, "people": {"type": "array", "items": {"type": "string"}},
                   "count": {"type": "integer"}, "weights": {"type": "array", "items": {"type": "number"}}},
                  ["total_rupees"])),
    ToolSpec("shopping_total", "calc", ShoppingArgs, shopping_total,
             "Add up a shopping list (price x quantity). Estimate only.",
             _obj({"items": {"type": "array", "items": _obj(
                 {"name": {"type": "string"}, "price_rupees": {"type": "number"}, "quantity": {"type": "number"}},
                 ["name", "price_rupees"])}}, ["items"])),
    ToolSpec("open_screen", "nav", NavArgs, open_screen, "Open a screen of the app for the user.",
             _obj({"screen": {"type": "string", "enum": list(SCREENS)}}, ["screen"])),
    ToolSpec("propose_cash_transaction", "propose", CashTxArgs, propose_cash_transaction,
             "PROPOSE recording a cash (or other) payment the user made or received. Does not save; the user "
             "confirms on a card. direction 'in' = user received money, 'out' = user paid.",
             _obj({"amount_rupees": {"type": "number"}, "direction": {"type": "string", "enum": ["in", "out"]},
                   "person_name": {"type": "string"}, "purpose": {"type": "string"}, "date": _D,
                   "kind": {"type": "string", "enum": ["expense", "income", "loan_given", "loan_taken",
                                                       "repayment_received", "repayment_made", "gift_given",
                                                       "gift_received", "purchase", "refund"]},
                   "app": _APP}, ["amount_rupees", "direction"])),
    ToolSpec("propose_correct_transaction", "propose", CorrectTxArgs, propose_correct_transaction,
             "PROPOSE correcting a payment found earlier (ref like T1): amount, direction, purpose note, "
             "category or date. The user confirms on a card.",
             _obj({"ref": {"type": "string"}, "amount_rupees": {"type": "number"},
                   "direction": {"type": "string", "enum": ["in", "out"]}, "purpose": {"type": "string"},
                   "category": {"type": "string"}, "date": _D}, ["ref"])),
    ToolSpec("propose_link_person", "propose", LinkPersonArgs, propose_link_person,
             "PROPOSE linking a payment (ref like T1) to a person (new or existing).",
             _obj({"ref": {"type": "string"}, "person_name": {"type": "string"}}, ["ref", "person_name"])),
    ToolSpec("propose_create_person", "propose", CreatePersonArgs, propose_create_person,
             "PROPOSE adding a new person.", _obj({"name": {"type": "string"}}, ["name"])),
    ToolSpec("propose_money_due", "propose", DueArgs, propose_money_due,
             "PROPOSE noting money to receive (receivable: they will give the user) or to pay (payable).",
             _obj({"person_name": {"type": "string"},
                   "direction": {"type": "string", "enum": ["receivable", "payable"]},
                   "amount_rupees": {"type": "number"}, "due_date": _D, "note": {"type": "string"}},
                  ["person_name", "direction", "amount_rupees"])),
]}


def declarations() -> list[dict]:
    out = []
    for s in REGISTRY.values():
        d: dict[str, Any] = {"name": s.name, "description": s.description}
        if s.parameters.get("properties"):
            d["parameters"] = s.parameters
        out.append(d)
    return out


def validate(name: str, args: Optional[dict]) -> tuple[Optional[ToolSpec], Any, Optional[str]]:
    """(spec, parsed_args, error). Unknown tool or invalid args -> error text for the model."""
    spec = REGISTRY.get(name)
    if spec is None:
        return None, None, f"unknown tool '{name}'"
    if args is not None and not isinstance(args, dict):
        return spec, None, "arguments must be an object"
    try:
        return spec, spec.args.model_validate(dict(args or {})), None
    except ValidationError as exc:
        msgs = "; ".join(f"{'.'.join(str(p) for p in e['loc']) or 'args'}: {e['msg']}" for e in exc.errors()[:5])
        return spec, None, f"invalid arguments: {msgs}"


def run(ctx: MayaContext, name: str, args: Optional[dict]) -> dict:
    """Validate and run one tool. Never raises: errors go back to the model as data."""
    t0 = time.perf_counter()
    spec, parsed, err = validate(name, args)
    try:
        if err:
            return {"error": err}
        if name not in ctx.evidence.tools_used:
            ctx.evidence.tools_used.append(name)
        try:
            result = spec.fn(ctx, parsed)  # type: ignore[union-attr]
        except ToolError as exc:
            result = {"error": str(exc)}
        ctx.evidence.absorb(result)
        return result
    finally:
        ctx.tool_ms += (time.perf_counter() - t0) * 1000


# ---------------- direct proposals (local router, no model) ----------------
DIRECT = {"create_cash_transaction": ("propose_cash_transaction", CashTxArgs),
          "add_due": ("propose_money_due", DueArgs),
          "create_person": ("propose_create_person", CreatePersonArgs)}


# ---------------- execution (after the user taps Yes) ----------------
class ChangeArgs(Args):
    """What the user may change on the card before confirming ("Change")."""
    amount_paise: Optional[int] = Field(None, gt=0, le=MAX_RUPEES * 100)
    direction: Optional[Literal["in", "out"]] = None
    person_name: Optional[str] = Field(None, min_length=1, max_length=100)
    purpose: Optional[str] = Field(None, max_length=200)
    date: DateStr = None
    due_date: DateStr = None

    @field_validator("date", "due_date")
    @classmethod
    def _valid_dates(cls, v: Optional[str]) -> Optional[str]:
        return _check_date(v)


def apply_changes(action: MayaAction, changes: Optional[dict]) -> dict:
    payload = dict(action.payload)
    if not changes:
        return payload
    try:
        c = ChangeArgs.model_validate(changes).model_dump(exclude_none=True)
    except ValidationError as exc:
        raise AppError(422, "validation_error", "invalid changes", {"errors": exc.errors()[:5]})
    allowed = {"create_cash_transaction": {"amount_paise", "direction", "person_name", "purpose", "date"},
               "add_due": {"amount_paise", "direction", "person_name", "due_date"},
               "correct_transaction": {"amount_paise", "purpose", "date", "direction"},
               "link_person": {"person_name"}, "create_person": {"person_name"}}[action.kind]
    bad = set(c) - allowed
    if bad:
        raise AppError(422, "validation_error", f"cannot change {', '.join(sorted(bad))} here")
    if action.kind == "add_due" and "direction" in c:
        c["direction"] = "receivable" if c["direction"] == "in" else "payable"
    if "person_name" in c:
        payload["person_id"] = None  # re-resolved by name on execute
    payload.update(c)
    return payload


def _person_for(db: Session, owner: uuid.UUID, payload: dict) -> Optional[Person]:
    if payload.get("person_id"):
        return get_owned(db, Person, uuid.UUID(payload["person_id"]), owner, "person")
    if payload.get("person_name"):
        return find_or_create_person(db, owner, payload["person_name"])
    return None


def _occurred(d: Optional[str], today: date) -> datetime:
    day = date.fromisoformat(d) if d else today
    start = parse_bound(day.isoformat())
    # mid-day IST so the payment stays on that IST date
    return (start or finance.ist_day_start_utc(day)) + timedelta(hours=12)


def execute_action(db: Session, owner: uuid.UUID, action: MayaAction, payload: dict) -> dict:
    """Write the confirmed change. Runs in the caller's transaction (the caller commits once)."""
    today = finance.today_ist()
    if action.kind == "create_cash_transaction":
        person = _person_for(db, owner, payload)
        kind = payload.get("kind") or ("income" if payload["direction"] == "in" and not person
                                       else "expense" if not person else "unclassified")
        tx = create_transaction(db, owner, amount_paise=int(payload["amount_paise"]), direction=payload["direction"],
                                occurred_at=_occurred(payload.get("date"), today), source="manual", kind=kind,
                                person_id=person.id if person else None, note=payload.get("purpose") or None,
                                app_source=payload.get("app") or "cash")
        tx.client_id = f"maya:{action.id}"
        learn_category(db, tx)
        audit(db, owner, "transaction", tx.id, "create", None, tx_snapshot(tx))
        return {"transaction_id": str(tx.id), "person_id": str(person.id) if person else None}
    if action.kind == "correct_transaction":
        tx = get_owned(db, Transaction, uuid.UUID(payload["transaction_id"]), owner, "transaction")
        before = tx_snapshot(tx)
        if "amount_paise" in payload and payload["amount_paise"] != payload.get("was_amount_paise"):
            if tx.splits:
                raise AppError(422, "validation_error", "this payment is split; change the split first")
            tx.amount_paise = int(payload["amount_paise"])
        if payload.get("direction"):
            tx.direction = payload["direction"]
        if payload.get("purpose"):
            tx.note = payload["purpose"]
        if payload.get("category_id"):
            cat = get_owned(db, Category, uuid.UUID(payload["category_id"]), owner, "category")
            tx.category_id = cat.id
        if payload.get("date") and payload["date"] != payload.get("was_date"):
            tx.occurred_at = _occurred(payload["date"], today)
        tx.needs_review = False if tx.duplicate_candidate_of_id is None else tx.needs_review
        db.flush()
        ledger.sync_transaction(db, tx)
        audit(db, owner, "transaction", tx.id, "update", before, tx_snapshot(tx))
        return {"transaction_id": str(tx.id)}
    if action.kind == "link_person":
        tx = get_owned(db, Transaction, uuid.UUID(payload["transaction_id"]), owner, "transaction")
        before = tx_snapshot(tx)
        person = _person_for(db, owner, payload)
        tx.person_id = person.id  # type: ignore[union-attr]
        if tx.duplicate_candidate_of_id is None:
            tx.needs_review = False
        db.flush()
        ledger.sync_transaction(db, tx)
        audit(db, owner, "transaction", tx.id, "update", before, tx_snapshot(tx))
        return {"transaction_id": str(tx.id), "person_id": str(person.id)}  # type: ignore[union-attr]
    if action.kind == "create_person":
        person = find_or_create_person(db, owner, payload["person_name"])
        return {"person_id": str(person.id)}
    if action.kind == "add_due":
        person = _person_for(db, owner, payload)
        ob = Obligation(owner_id=owner, person_id=person.id, direction=payload["direction"],  # type: ignore[union-attr]
                        principal_paise=int(payload["amount_paise"]),
                        due_date=date.fromisoformat(payload["due_date"]) if payload.get("due_date") else None,
                        note=payload.get("note"), state="open", auto_created=False)
        db.add(ob)
        db.flush()
        return {"obligation_id": str(ob.id), "person_id": str(person.id)}  # type: ignore[union-attr]
    raise AppError(422, "validation_error", f"unknown action kind {action.kind}")


__all__ = ["REGISTRY", "MayaContext", "declarations", "run", "validate", "split_paise", "execute_action",
           "apply_changes", "DIRECT"]
