"""Insights & planning: category learning (C05), salary cycle (D05), forecast (D07), money leaks (D09),
recurring detection (D10), upcoming dues (D12), compare periods (D14), emergency fund / irregular income (D15),
net worth (D17), annual summary (D18) and budget alerts (D04).

Financial rules: only status=success & non-merged transactions count; expenses exclude self transfers,
loans/repayments, investments and card payments (see services/finance.py). Anything projected or inferred is
labelled as an estimate and comes with its assumptions.
"""

from __future__ import annotations

import uuid
from collections import Counter, defaultdict
from datetime import date, timedelta
from statistics import median
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas_planning as sp
from ..auth import CurrentUser, current_user
from ..errors import not_found, validation_error
from ..models import (
    Account, Budget, Category, CategoryRule, Goal, Obligation, RecurringItem, Transaction,
)
from ..services import analytics, finance, planning
from ..services import planning_db as pdb
from ..schemas import AccountOut, Page, RecurringOut
from ..services.common import check_owned, get_owned, obligation_outstanding, paginate, tx_out

router = APIRouter()


def _today() -> date:
    return finance.today_ist()


# =====================================================================
# C05 category learning
# =====================================================================


@router.get("/category-rules", response_model=Page[sp.CategoryRuleOut], tags=["category-learning"])
def list_category_rules(limit: int = Query(200, ge=1, le=500), offset: int = Query(0, ge=0),
                        user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    stmt = select(CategoryRule).where(CategoryRule.owner_id == user.user_id).order_by(
        CategoryRule.confirmations.desc(), CategoryRule.label)
    items, total = paginate(db, stmt, limit, offset)
    return {"items": [{**{c: getattr(r, c) for c in ("id", "counterparty_key", "label", "category_id",
                                                       "confirmations", "last_confirmed_at")},
                       "category_name": r.category.name if r.category else None} for r in items],
            "total": total, "limit": limit, "offset": offset}


@router.delete("/category-rules/{rid}", status_code=204, tags=["category-learning"])
def delete_category_rule(rid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(get_owned(db, CategoryRule, rid, user.user_id, "category rule"))
    db.commit()
    return Response(status_code=204)


@router.get("/transactions/{tx_id}/category-suggestion", response_model=sp.CategorySuggestionOut,
            tags=["category-learning"])
def category_suggestion(tx_id: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    tx = get_owned(db, Transaction, tx_id, user.user_id, "transaction")
    return pdb.suggest_category(db, tx)


@router.get("/category-suggestions", response_model=sp.CategorySuggestionsOut, tags=["category-learning"])
def category_suggestions(limit: int = Query(50, ge=1, le=200), user: CurrentUser = Depends(current_user),
                         db: Session = Depends(get_db)):
    """Uncategorized money-out transactions that have a learned suggestion (for one-tap accept)."""
    rules = pdb.rules_by_key(db, user.user_id)
    if not rules:
        return {"items": []}
    txs = db.execute(select(Transaction).where(
        Transaction.owner_id == user.user_id, Transaction.merged_into_id.is_(None),
        Transaction.category_id.is_(None), Transaction.status.in_(("success", "pending")),
    ).order_by(Transaction.occurred_at.desc()).limit(500)).unique().scalars().all()
    items = []
    for t in txs:
        s = pdb.suggest_category(db, t, rules)
        if s["category_id"] is not None:
            items.append({"transaction": tx_out(t), "suggestion": s})
            if len(items) >= limit:
                break
    return {"items": items}


# =====================================================================
# D05 salary & planning settings
# =====================================================================
def _detected_salary(db: Session, owner: uuid.UUID, today: date) -> Optional[dict]:
    since = planning.add_months(today, -7, today.day)
    txs = pdb.counted(db, owner, since, today + timedelta(days=1))
    credits = [(pdb.tx_key(t), pdb.tx_label(t), finance.ist_date(t.occurred_at), t.amount_paise, t.kind)
               for t in txs if t.direction == "in" and t.kind in ("income", "unclassified")]
    g = planning.detect_salary(credits, today)
    if g is None:
        return None
    return {"counterparty_key": g.key, "label": g.label, "typical_amount_paise": g.typical_amount_paise,
            "typical_day": g.typical_day, "months_seen": g.months_seen, "last_credit_on": g.last_date,
            "confidence": g.confidence,
            "note": f"Looks like salary: about {planning.format_inr(g.typical_amount_paise)} from {g.label} "
                    f"around day {g.typical_day}, seen in {g.months_seen} months. Detected, not confirmed."}


def _settings_out(db: Session, owner: uuid.UUID) -> dict:
    s = pdb.get_settings(db, owner)
    today = _today()
    start, end, ptype = pdb.current_period(db, owner, today)
    return {"salary_day": s.salary_day, "use_salary_cycle": s.use_salary_cycle, "income_mode": s.income_mode,
            "emergency_months": s.emergency_months, "current_period": {"from_": start, "to": end},
            "period_type": ptype, "detected_salary": _detected_salary(db, owner, today)}


@router.get("/planning/settings", response_model=sp.PlanningSettingsOut, tags=["planning"])
def get_planning_settings(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return _settings_out(db, user.user_id)


@router.patch("/planning/settings", response_model=sp.PlanningSettingsOut, tags=["planning"])
def patch_planning_settings(body: sp.PlanningSettingsPatch, user: CurrentUser = Depends(current_user),
                            db: Session = Depends(get_db)):
    s = pdb.get_settings(db, user.user_id, create=True)
    data = body.model_dump(exclude_unset=True)
    for k, v in data.items():
        if v is None and k != "salary_day":
            raise validation_error(f"{k} cannot be null")
        setattr(s, k, v)
    if s.use_salary_cycle and not s.salary_day:
        raise validation_error("set salary_day before turning on the salary cycle")
    db.commit()
    return _settings_out(db, user.user_id)


# =====================================================================
# shared: recurring occurrences / dues
# =====================================================================
def _active_recurring(db: Session, owner: uuid.UUID) -> list[RecurringItem]:
    return list(db.execute(select(RecurringItem).where(
        RecurringItem.owner_id == owner, RecurringItem.active.is_(True))).scalars())


def _dues(db: Session, owner: uuid.UUID, start: date, end: date, include_overdue: bool = True) -> list[dict]:
    today = _today()
    out = []
    for r in _active_recurring(db, owner):
        last = planning.emi_last_date(r.start_date, r.tenure_months) if r.type == "emi" else None
        dates = planning.occurrences_between(r.next_due, r.cadence, start, end, last)
        if include_overdue and r.next_due < start:
            dates = [r.next_due] + dates
        remaining = planning.emi_remaining_installments(r.start_date, r.tenure_months, today) \
            if r.type == "emi" else None
        for d in dates:
            out.append({"source": "recurring", "id": r.id, "name": r.name, "type": r.type,
                        "amount_paise": r.amount_paise, "due_date": d, "days_left": (d - today).days,
                        "overdue": d < today, "cadence": r.cadence, "remaining_installments": remaining,
                        "outstanding_estimate_paise": remaining * r.amount_paise if remaining is not None else None})
    for o in db.execute(select(Obligation).where(
            Obligation.owner_id == owner, Obligation.direction == "payable",
            Obligation.state.in_(finance.ACTIVE_OBLIGATION_STATES), Obligation.due_date.is_not(None),
            Obligation.due_date <= end)).unique().scalars():
        if o.due_date < start and not include_overdue:
            continue
        amt = obligation_outstanding(o)
        if amt <= 0:
            continue
        name = f"Pay back {o.person.display_name}" if o.person else "Payable"
        out.append({"source": "obligation", "id": o.id, "name": name, "type": "payable", "amount_paise": amt,
                    "due_date": o.due_date, "days_left": (o.due_date - today).days, "overdue": o.due_date < today,
                    "cadence": None, "remaining_installments": None, "outstanding_estimate_paise": amt})
    out.sort(key=lambda x: (x["due_date"], x["name"]))
    return out


@router.get("/upcoming-dues", response_model=sp.UpcomingDuesOut, tags=["planning"])
def upcoming_dues(days: int = Query(30, ge=1, le=366), user: CurrentUser = Depends(current_user),
                  db: Session = Depends(get_db)):
    today = _today()
    items = _dues(db, user.user_id, today, today + timedelta(days=days))
    return {"days": days, "items": items, "total_paise": sum(i["amount_paise"] for i in items),
            "overdue_count": sum(1 for i in items if i["overdue"])}


# =====================================================================
# D07 cash-flow forecast
# =====================================================================
@router.get("/forecast", response_model=sp.ForecastOut, tags=["planning"])
def forecast(available_paise: Optional[int] = None, period: Optional[Literal["month", "salary_cycle"]] = None,
             user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    today = _today()
    start, end, ptype = pdb.current_period(db, owner, today,
                                           None if period is None else period == "salary_cycle")
    last_day = end - timedelta(days=1)

    # starting balance
    accounts = list(db.execute(select(Account).where(Account.owner_id == owner, Account.confirmation_state == "confirmed")).scalars())
    flows = pdb.account_flows(db, owner)
    if available_paise is not None:
        balance, source = available_paise, "user_entered"
        bal_note = "Starting balance is the amount you entered."
    else:
        cash = [a for a in accounts if a.type != "credit_card"]
        if cash:
            parts = [pdb.account_balance(a, flows) for a in cash]
            balance, source = sum(p[0] for p in parts), "accounts"
            manual = sum(1 for p in parts if p[1] == "manual")
            bal_note = (f"Starting balance = {len(cash)} account(s): {manual} balance(s) you entered, "
                        f"{len(cash) - manual} calculated as opening balance + recorded payments on that account.")
        else:
            balance, source = 0, "none"
            bal_note = "No accounts or available amount given, so the projection starts from ₹0. Enter your balance."

    # average daily discretionary spend over the last 60 days (excludes recurring items' counterparties)
    rec_items = _recurring_signatures(db, owner, active_only=True)
    hist = pdb.counted(db, owner, today - timedelta(days=60), today)
    discretionary = sum(finance.expense_contribution(t) for t in hist
                        if not planning.matches_recurring(pdb.tx_key(t), t.amount_paise, rec_items))
    daily = max(0, discretionary // 60)

    # scheduled outflows: recurring dues + payables in [today, end of period]
    dues = _dues(db, owner, today, last_day, include_overdue=False)
    events = [(d["due_date"], -d["amount_paise"], d["name"]) for d in dues]
    days, runout = planning.project_balance(balance, today, last_day, daily, events)
    lowest = min((d.balance_paise for d in days), default=balance)
    label = "salary cycle" if ptype == "salary_cycle" else "month"
    return {
        "is_estimate": True,
        "period": {"from_": start, "to": end}, "period_type": ptype,
        "starting_balance_paise": balance, "balance_source": source, "needs_balance": source == "none",
        "avg_daily_spend_paise": daily,
        "scheduled_out_paise": sum(d["amount_paise"] for d in dues),
        "scheduled": [{"date": d["due_date"], "name": d["name"], "amount_paise": -d["amount_paise"],
                       "source": d["source"]} for d in dues],
        "ending_balance_paise": days[-1].balance_paise if days else balance,
        "lowest_balance_paise": lowest,
        "runout_date": runout, "lasts_period": runout is None,
        "days": [d.__dict__ for d in days],
        "assumptions": [
            "This is an estimate, not a prediction of your bank balance.",
            bal_note,
            f"Daily spend = your average everyday spending over the last 60 days "
            f"({planning.format_inr(discretionary)} / 60 days), excluding payments to your recurring bills.",
            f"Scheduled: {len(dues)} recurring bill(s)/EMI(s) and payable(s) due before the {label} ends "
            f"({last_day.isoformat()}).",
            "Income (salary, repayments owed to you) is not added until it actually arrives.",
            "Self transfers, loans, investments and card payments are not counted as spending.",
        ],
    }


# =====================================================================
# D09 money leaks
# =====================================================================
SMALL_SPEND_PAISE = 50_000  # ₹500


@router.get("/leaks", response_model=sp.LeaksOut, tags=["insights"])
def leaks(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    today = _today()
    window = 90
    since = today - timedelta(days=window - 1)
    txs = pdb.counted(db, owner, since, today + timedelta(days=1))
    verdicts = pdb.marks(db, owner, "leak")
    groups: dict[str, dict] = {}
    for t in txs:
        amt = finance.expense_contribution(t)
        if amt <= 0 or t.direction != "out":
            continue
        key = pdb.tx_key(t)
        if not key:
            continue
        g = groups.setdefault(key, {"label": pdb.merchant_label(t), "amounts": [], "buckets": [0, 0, 0],
                                    "last": t.occurred_at})
        g["amounts"].append(amt)
        age = (today - finance.ist_date(t.occurred_at)).days
        g["buckets"][min(2, age // 30)] += 1
        g["last"] = max(g["last"], t.occurred_at)

    items = []
    for key, g in groups.items():
        med = median(g["amounts"])
        frequent = max(g["buckets"]) >= 4 and med <= SMALL_SPEND_PAISE
        verdict = verdicts.get(key)
        if not frequent and verdict != "avoidable":
            continue
        total = sum(g["amounts"])
        monthly = total // 3
        n = len(g["amounts"])
        items.append({
            "key": key, "merchant": g["label"], "reason": "frequent_small" if frequent else "marked_avoidable",
            "count": n, "per_month_count": round(n / 3, 1), "avg_amount_paise": total // n,
            "monthly_cost_paise": monthly, "yearly_cost_paise": monthly * 12, "last_at": g["last"],
            "verdict": verdict,
            "note": f"{n} small payments in the last {window} days (≈{n / 3:.1f} a month, about "
                    f"{planning.format_inr(total // n)} each)." if frequent else
                    "You marked this as avoidable.",
        })
    for r in _active_recurring(db, owner):
        if r.type != "subscription":
            continue
        key = f"recurring:{r.id}"
        monthly = planning.monthly_equivalent(r.amount_paise, r.cadence)
        items.append({
            "key": key, "merchant": r.name, "reason": "subscription", "count": 0,
            "per_month_count": 0.0, "avg_amount_paise": r.amount_paise, "monthly_cost_paise": monthly,
            "yearly_cost_paise": monthly * 12, "last_at": None, "verdict": verdicts.get(key),
            "note": "Subscription. We can't tell whether you still use it — worth a check.",
        })
    items.sort(key=lambda i: (i["verdict"] == "fine", -i["yearly_cost_paise"]))
    avoid = sum(i["monthly_cost_paise"] for i in items if i["verdict"] == "avoidable")
    potential = sum(i["monthly_cost_paise"] for i in items if i["verdict"] != "fine")
    return {
        "window_days": window, "items": items,
        "avoidable_monthly_paise": avoid, "avoidable_yearly_paise": avoid * 12,
        "potential_monthly_paise": potential, "potential_yearly_paise": potential * 12,
        "assumptions": [
            f"Frequent small spends: the same merchant 4+ times in a 30-day stretch, typical amount ≤ "
            f"{planning.format_inr(SMALL_SPEND_PAISE)}, over the last {window} days.",
            "Monthly cost = last 90 days ÷ 3; yearly = monthly × 12 (an estimate if habits continue).",
            "Only you can decide what is avoidable — mark each item 'avoidable' or 'fine'.",
        ],
    }


@router.post("/leaks/mark", status_code=204, tags=["insights"])
def mark_leak(body: sp.LeakMarkIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    pdb.set_mark(db, user.user_id, "leak", body.key, body.verdict)
    db.commit()
    return Response(status_code=204)


# =====================================================================
# D10 recurring / subscription detection
# =====================================================================
DETECT_EXCLUDED_KINDS = {"self_transfer", "loan_given", "investment"}


def _suggestions(db: Session, owner: uuid.UUID) -> list[dict]:
    today = _today()
    txs = pdb.counted(db, owner, today - timedelta(days=400), today + timedelta(days=1))
    existing = _recurring_signatures(db, owner)
    dismissed = pdb.marks(db, owner, "subscription")
    groups: dict[str, list[Transaction]] = defaultdict(list)
    for t in txs:
        if t.direction != "out" or t.kind in DETECT_EXCLUDED_KINDS:
            continue
        key = pdb.tx_key(t)
        if key and key not in dismissed and not planning.matches_recurring(key, t.amount_paise, existing):
            groups[key].append(t)
    out = []
    for key, ts in groups.items():
        s = planning.detect_series([(finance.ist_date(t.occurred_at), t.amount_paise) for t in ts], today)
        if s is None:
            continue
        latest = max(ts, key=lambda t: t.occurred_at)
        name = pdb.merchant_label(latest)
        kinds = Counter(t.kind for t in ts)
        rtype = planning.guess_recurring_type(name, kinds.most_common(1)[0][0], s.cadence, s.amount_paise)
        cats = Counter(t.category_id for t in ts if t.category_id)
        out.append({
            "key": key, "name": name, "amount_paise": s.amount_paise, "cadence": s.cadence, "type": rtype,
            "occurrences": s.occurrences, "last_paid_on": s.last_date, "next_due": s.next_due,
            "confidence": s.confidence, "category_id": cats.most_common(1)[0][0] if cats else None,
            "basis": f"Paid {s.occurrences} times, about {s.cadence}, around {planning.format_inr(s.amount_paise)}; "
                     f"last on {s.last_date.strftime('%d %b %Y')}. Detected — please confirm.",
            "cancellation_tip": planning.CANCELLATION_TIPS[rtype],
        })
    out.sort(key=lambda x: (-x["confidence"], x["next_due"]))
    return out


def _recurring_signatures(db: Session, owner: uuid.UUID, active_only: bool = False
                          ) -> list[tuple[Optional[str], int]]:
    """(key, amount) pairs of recurring items: their linked counterparty key and their normalized name."""
    stmt = select(RecurringItem).where(RecurringItem.owner_id == owner)
    if active_only:
        stmt = stmt.where(RecurringItem.active.is_(True))
    out: list[tuple[Optional[str], int]] = []
    for r in db.execute(stmt).scalars():
        if r.counterparty_key:
            out.append((r.counterparty_key, r.amount_paise))
        out.append((planning.normalize_counterparty(r.name), r.amount_paise))
    return out


@router.get("/recurring-suggestions", response_model=sp.RecurringSuggestionsOut, tags=["recurring"])
def recurring_suggestions(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return {"items": _suggestions(db, user.user_id)}




@router.post("/recurring-suggestions/confirm", response_model=RecurringOut, status_code=201, tags=["recurring"])
def confirm_suggestion(body: sp.SuggestionConfirmIn, user: CurrentUser = Depends(current_user),
                       db: Session = Depends(get_db)):
    owner = user.user_id
    sug = next((s for s in _suggestions(db, owner) if s["key"] == body.key), None)
    if sug is None and (body.name is None or body.amount_paise is None or body.next_due is None):
        raise not_found("suggestion")
    sug = sug or {}
    check_owned(db, Category, body.category_id, owner, "category")
    r = RecurringItem(
        owner_id=owner, name=body.name or sug["name"], amount_paise=body.amount_paise or sug["amount_paise"],
        cadence=body.cadence or sug.get("cadence", "monthly"), next_due=body.next_due or sug["next_due"],
        category_id=body.category_id or sug.get("category_id"), active=True,
        type=body.type or sug.get("type", "bill"), counterparty_key=body.key,
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return r


@router.post("/recurring-suggestions/dismiss", status_code=204, tags=["recurring"])
def dismiss_suggestion(body: sp.SuggestionKeyIn, user: CurrentUser = Depends(current_user),
                       db: Session = Depends(get_db)):
    pdb.set_mark(db, user.user_id, "subscription", body.key, "dismissed")
    db.commit()
    return Response(status_code=204)


# =====================================================================
# D14 compare periods
# =====================================================================
def _category_merchant_totals(txs: list[Transaction]) -> tuple[dict, dict]:
    cats: dict[Optional[uuid.UUID], int] = defaultdict(int)
    merch: dict[tuple[Optional[uuid.UUID], str], int] = defaultdict(int)
    for t in txs:
        for cid, amt in analytics.expense_by_category(t):
            cats[cid] += amt
            merch[(cid, pdb.merchant_label(t))] += amt
    return cats, merch


@router.get("/compare", response_model=sp.CompareOut, tags=["reports"])
def compare(period: Literal["month", "salary_cycle", "custom"] = "month",
            month: Optional[str] = Query(None, pattern=r"^\d{4}-\d{2}$"),
            from_: Optional[date] = Query(None, alias="from"), to: Optional[date] = None,
            user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Compare [from, to) with the period right before it. ``to`` is exclusive for custom ranges."""
    owner = user.user_id
    today = _today()
    salary_day = None
    if period == "custom":
        if from_ is None or to is None or to <= from_:
            raise validation_error("custom period needs from < to (YYYY-MM-DD, to exclusive)")
        start, end = from_, to
    elif period == "salary_cycle":
        s = pdb.get_settings(db, owner)
        if not s.salary_day:
            raise validation_error("set salary_day in planning settings first")
        salary_day = s.salary_day
        start, end = planning.salary_cycle_bounds(today, salary_day)
    else:
        try:
            y, m = finance.parse_month(month)
        except ValueError:
            raise validation_error("month must be YYYY-MM")
        start = date(y, m, 1)
        end = planning.add_months(start, 1, 1)
    pstart, pend = planning.previous_period(start, end, salary_day)
    cur_txs = pdb.counted(db, owner, start, end)
    prev_txs = pdb.counted(db, owner, pstart, pend)
    cur_c, cur_m = _category_merchant_totals(cur_txs)
    prev_c, prev_m = _category_merchant_totals(prev_txs)
    names = pdb.category_names(db, owner)
    rows = []
    for cid in set(cur_c) | set(prev_c):
        c, p = cur_c.get(cid, 0), prev_c.get(cid, 0)
        if c == 0 and p == 0:
            continue
        diff = c - p
        top = None
        if diff != 0:
            deltas = defaultdict(int)
            for (mc, label), v in cur_m.items():
                if mc == cid:
                    deltas[label] += v
            for (mc, label), v in prev_m.items():
                if mc == cid:
                    deltas[label] -= v
            if deltas:
                best = max(deltas.items(), key=lambda kv: kv[1] if diff > 0 else -kv[1])
                if (best[1] > 0) == (diff > 0) and best[1] != 0:
                    top = best[0]
        name = names.get(cid, "Uncategorized")
        rows.append({"category_id": cid, "name": name, "current_paise": c, "previous_paise": p,
                     "change_paise": diff, "change_percent": planning.pct_change(c, p), "top_merchant": top,
                     "sentence": planning.change_sentence(name, c, p, top)})
    rows.sort(key=lambda r: -abs(r["change_paise"]))
    increases = sorted([r for r in rows if r["change_paise"] > 0], key=lambda r: -r["change_paise"])[:3]
    decreases = sorted([r for r in rows if r["change_paise"] < 0], key=lambda r: r["change_paise"])[:3]
    ce, pe = finance.total_expense(cur_txs), finance.total_expense(prev_txs)
    in_progress = start <= today < end
    diff = ce - pe
    if pe == 0:
        overall = f"You spent {planning.format_inr(ce)} this period; nothing was recorded in the previous one."
    else:
        word = "more" if diff > 0 else "less"
        overall = (f"You spent {planning.format_inr(ce)} this period — {planning.format_inr(diff)} {word} than "
                   f"the previous period ({'+' if diff >= 0 else '−'}{abs(planning.pct_change(ce, pe) or 0):.0f}%).")
    sentences = [overall] + [r["sentence"] for r in increases] + [r["sentence"] for r in decreases]
    if in_progress:
        sentences.append(f"This period is still running ({(today - start).days + 1} of {(end - start).days} days), "
                         "so it is being compared with a complete previous period.")
    return {
        "period_type": period,
        "current": {"from_": start, "to": end, "income_paise": finance.total_income(cur_txs), "expense_paise": ce},
        "previous": {"from_": pstart, "to": pend, "income_paise": finance.total_income(prev_txs),
                     "expense_paise": pe},
        "expense_change_paise": diff, "expense_change_percent": planning.pct_change(ce, pe),
        "in_progress": in_progress, "rows": rows, "increases": increases, "decreases": decreases,
        "sentences": sentences,
    }


# =====================================================================
# D15 emergency fund & irregular income
# =====================================================================
def _full_months(today: date, n: int) -> list[tuple[date, date]]:
    first = today.replace(day=1)
    out = []
    for i in range(n, 0, -1):
        s = planning.add_months(first, -i, 1)
        out.append((s, planning.add_months(s, 1, 1)))
    return out


def _emergency(db: Session, owner: uuid.UUID) -> dict:
    s = pdb.get_settings(db, owner)
    today = _today()
    names = pdb.category_names(db, owner)
    essential_ids = {cid for cid, n in names.items() if pdb.is_essential(n)}
    history, total_hist = [], []
    for ms, me in _full_months(today, 3):
        txs = pdb.counted(db, owner, ms, me)
        ess = sum(a for t in txs for cid, a in analytics.expense_by_category(t) if cid in essential_ids)
        history.append({"month": ms.strftime("%Y-%m"), "amount_paise": max(0, ess)})
        total_hist.append(max(0, finance.total_expense(txs)))
    essential = sum(h["amount_paise"] for h in history) // 3
    basis = "essential_categories"
    if essential == 0:
        essential = sum(total_hist) // 3
        basis = "all_spending" if essential else "none"
    goal = db.execute(select(Goal).where(Goal.owner_id == owner, Goal.goal_type == "emergency")
                      .order_by(Goal.created_at)).scalars().first()
    target = essential * s.emergency_months
    if goal is not None and target == 0:
        target = goal.target_paise
    saved = goal.saved_paise if goal else 0
    return {
        "is_estimate": True, "months": s.emergency_months, "suggested_months": 6,
        "essential_monthly_paise": essential, "essential_basis": basis,
        "essential_categories": sorted(n for cid, n in names.items() if cid in essential_ids),
        "history": history, "target_paise": target, "saved_paise": saved,
        "goal_id": goal.id if goal else None,
        "progress": round(min(1.0, saved / target), 3) if target else 0.0,
        "months_covered": round(saved / essential, 1) if essential else None,
        "assumptions": [
            f"Essential spending = average of the last 3 full months in essential categories "
            f"({', '.join(sorted(n for cid, n in names.items() if cid in essential_ids)) or 'none found'})."
            if basis == "essential_categories" else
            "No essential-category spending found, so all spending is used as an upper estimate."
            if basis == "all_spending" else "Not enough history yet — record a few months of spending.",
            f"Target = {s.emergency_months} months × essential spending (6 months is a common rule of thumb).",
            "Saved amount comes from your Emergency fund goal; update it when you move money aside.",
        ],
    }


@router.get("/emergency-fund", response_model=sp.EmergencyFundOut, tags=["planning"])
def get_emergency_fund(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return _emergency(db, user.user_id)


@router.post("/emergency-fund", response_model=sp.EmergencyFundOut, tags=["planning"])
def set_emergency_fund(body: sp.EmergencyFundIn, user: CurrentUser = Depends(current_user),
                       db: Session = Depends(get_db)):
    """Create/refresh the Emergency fund goal (target = months × essential spending)."""
    owner = user.user_id
    s = pdb.get_settings(db, owner, create=True)
    if body.months is not None:
        s.emergency_months = body.months
    db.flush()
    info = _emergency(db, owner)
    target = info["target_paise"] or 1
    goal = db.execute(select(Goal).where(Goal.owner_id == owner, Goal.goal_type == "emergency")
                      .order_by(Goal.created_at)).scalars().first()
    if goal is None:
        goal = Goal(owner_id=owner, name="Emergency fund", target_paise=max(1, target), saved_paise=0,
                    goal_type="emergency")
        db.add(goal)
    elif info["target_paise"]:
        goal.target_paise = info["target_paise"]
    if body.saved_paise is not None:
        goal.saved_paise = body.saved_paise
    db.commit()
    return _emergency(db, owner)


@router.get("/income-baseline", response_model=sp.IncomeBaselineOut, tags=["planning"])
def income_baseline(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    s = pdb.get_settings(db, owner)
    months = []
    for ms, me in _full_months(_today(), 3):
        months.append({"month": ms.strftime("%Y-%m"),
                       "amount_paise": finance.total_income(pdb.counted(db, owner, ms, me))})
    lowest = min(m["amount_paise"] for m in months)
    commitments = [{"name": r.name, "monthly_paise": planning.monthly_equivalent(r.amount_paise, r.cadence)}
                   for r in _active_recurring(db, owner)]
    commit_total = sum(c["monthly_paise"] for c in commitments)
    return {
        "is_estimate": True, "income_mode": s.income_mode, "months": months, "lowest_income_paise": lowest,
        "average_income_paise": sum(m["amount_paise"] for m in months) // 3,
        "commitments_monthly_paise": commit_total, "commitments": commitments,
        "suggested_spending_budget_paise": max(0, lowest - commit_total),
        "assumptions": [
            "Irregular-income mode budgets on your lowest month of the last 3 full months, not the average.",
            "Income = money in marked income, gifts received or not yet classified (loans/repayments excluded).",
            "Suggested spending budget = lowest month's income − recurring bills/EMIs (monthly equivalent).",
        ],
    }


# =====================================================================
# D17 net worth
# =====================================================================
@router.put("/accounts/{aid}/balance", response_model=AccountOut, tags=["accounts"])
def set_account_balance(aid: uuid.UUID, body: sp.AccountBalanceIn, user: CurrentUser = Depends(current_user),
                        db: Session = Depends(get_db)):
    """Set (or clear with null) a user-entered balance. Credit cards: the amount you currently owe."""
    acc = get_owned(db, Account, aid, user.user_id, "account")
    acc.current_balance_paise = body.current_balance_paise
    acc.balance_as_of = (body.balance_as_of or _today()) if body.current_balance_paise is not None else None
    db.commit()
    db.refresh(acc)
    return acc


@router.get("/net-worth", response_model=sp.NetWorthOut, tags=["planning"])
def net_worth(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    today = _today()
    flows = pdb.account_flows(db, owner)
    assets, liabilities = [], []
    for a in db.execute(select(Account).where(Account.owner_id == owner, Account.confirmation_state == "confirmed").order_by(Account.created_at)).scalars():
        bal, basis, as_of = pdb.account_balance(a, flows)
        note = None if basis == "manual" else "Opening balance + payments recorded on this account."
        if a.type == "credit_card":
            if bal > 0:
                liabilities.append({"label": a.label, "kind": "credit_card", "amount_paise": bal, "basis": basis,
                                    "as_of": as_of, "note": note, "ref_id": a.id})
        else:
            assets.append({"label": a.label, "kind": "account", "amount_paise": bal, "basis": basis,
                           "as_of": as_of, "note": note, "ref_id": a.id})
    for g in db.execute(select(Goal).where(Goal.owner_id == owner, Goal.saved_paise > 0)).scalars():
        assets.append({"label": g.name, "kind": "goal", "amount_paise": g.saved_paise, "basis": "manual",
                       "as_of": None, "note": "Goal savings (may overlap with an account balance).", "ref_id": g.id})
    receivable, payable = analytics.outstanding_totals(db, owner)
    if receivable:
        assets.append({"label": "Money owed to you", "kind": "receivable", "amount_paise": receivable,
                       "basis": "calculated", "as_of": None, "note": "Open loans you gave, minus repayments.",
                       "ref_id": None})
    if payable:
        liabilities.append({"label": "Money you owe people", "kind": "payable", "amount_paise": payable,
                            "basis": "calculated", "as_of": None, "note": "Open loans you took, minus repayments.",
                            "ref_id": None})
    for r in _active_recurring(db, owner):
        if r.type != "emi":
            continue
        remaining = planning.emi_remaining_installments(r.start_date, r.tenure_months, today)
        if remaining is not None:
            if remaining > 0:
                liabilities.append({"label": r.name, "kind": "emi", "amount_paise": remaining * r.amount_paise,
                                    "basis": "calculated", "as_of": None, "ref_id": r.id,
                                    "note": f"{remaining} EMI(s) left × {planning.format_inr(r.amount_paise)} "
                                            "(includes interest; an estimate)."})
        elif r.principal_paise:
            liabilities.append({"label": r.name, "kind": "emi", "amount_paise": r.principal_paise,
                                "basis": "manual", "as_of": None, "ref_id": r.id,
                                "note": "Loan principal you entered (add start date + tenure for a better figure)."})
    ta = sum(x["amount_paise"] for x in assets)
    tl = sum(x["amount_paise"] for x in liabilities)
    return {
        "assets": assets, "liabilities": liabilities, "total_assets_paise": ta, "total_liabilities_paise": tl,
        "net_worth_paise": ta - tl,
        "assumptions": [
            "No live bank balances: 'manual' figures are what you entered; 'calculated' figures come from "
            "your opening balances and recorded payments.",
            "Investments, property and other assets are not included unless you add them as accounts or goals.",
            "EMI outstanding = remaining instalments × EMI amount, so it includes future interest.",
        ],
    }


# =====================================================================
# D18 annual summary
# =====================================================================
@router.get("/annual-summary", response_model=sp.AnnualSummaryOut, tags=["reports"])
def annual_summary(year: Optional[int] = Query(None, ge=2000, le=2100), user: CurrentUser = Depends(current_user),
                   db: Session = Depends(get_db)):
    owner = user.user_id
    year = year or _today().year
    txs = pdb.counted(db, owner, date(year, 1, 1), date(year + 1, 1, 1))
    income, expense = finance.total_income(txs), finance.total_expense(txs)
    names = pdb.category_names(db, owner)
    cats: dict = defaultdict(lambda: [0, 0])
    merch: dict = defaultdict(lambda: [0, 0])
    people: dict = {}
    months = {f"{year}-{m:02d}": [0, 0] for m in range(1, 13)}
    biggest: Optional[Transaction] = None
    for t in txs:
        mk = finance.ist_date(t.occurred_at).strftime("%Y-%m")
        months[mk][0] += finance.income_contribution(t)
        e = finance.expense_contribution(t)
        months[mk][1] += e
        for cid, amt in analytics.expense_by_category(t):
            cats[cid][0] += amt
            cats[cid][1] += 1
        if e:
            merch[pdb.merchant_label(t)][0] += e
            merch[pdb.merchant_label(t)][1] += 1
            if e > 0 and (biggest is None or t.amount_paise > biggest.amount_paise):
                biggest = t
        if t.person_id and t.person is not None:
            p = people.setdefault(t.person_id, {"person_id": t.person_id, "name": t.person.display_name,
                                                "sent_paise": 0, "received_paise": 0, "count": 0})
            p["sent_paise" if t.direction == "out" else "received_paise"] += t.amount_paise
            p["count"] += 1

    def top(d: dict, with_id: bool) -> list[dict]:
        rows = sorted(((k, v) for k, v in d.items() if v[0] > 0), key=lambda kv: -kv[1][0])[:5]
        return [{"id": k if with_id else None, "name": names.get(k, "Uncategorized") if with_id else k,
                 "total_paise": v[0], "share": round(v[0] / expense, 3) if expense > 0 else 0.0, "count": v[1]}
                for k, v in rows]

    month_rows = [{"month": k, "income_paise": v[0], "expense_paise": v[1]} for k, v in months.items()]
    active = [m for m in month_rows if m["expense_paise"] > 0]
    big = max(active, key=lambda m: m["expense_paise"]) if active else None
    low = min(active, key=lambda m: m["expense_paise"]) if len(active) > 1 else None
    rate = planning.savings_rate(income, expense)
    top_cats = top(cats, True)
    top_people = sorted(people.values(), key=lambda p: -(p["sent_paise"] + p["received_paise"]))[:5]
    highlights = []
    if txs:
        highlights.append(f"You recorded {len(txs)} payments in {year}.")
    if rate is not None:
        highlights.append(f"You kept {rate:.0f}% of what came in." if rate >= 0 else
                          f"You spent {abs(rate):.0f}% more than came in.")
    if top_cats:
        highlights.append(f"{top_cats[0]['name']} was your biggest category at "
                          f"{planning.format_inr(top_cats[0]['total_paise'])} ({top_cats[0]['share'] * 100:.0f}%).")
    if big:
        highlights.append(f"Your biggest spending month was {date.fromisoformat(big['month'] + '-01'):%B} "
                          f"({planning.format_inr(big['expense_paise'])}).")
    if top_people:
        highlights.append(f"You moved money most often with {top_people[0]['name']} ({top_people[0]['count']} payments).")
    return {
        "year": year, "income_paise": income, "expense_paise": expense, "savings_paise": income - expense,
        "savings_rate": rate, "transaction_count": len(txs), "top_categories": top_cats,
        "top_merchants": top(merch, False), "top_people": top_people, "months": month_rows,
        "biggest_month": big, "lowest_month": low,
        "biggest_expense": {"transaction_id": biggest.id, "label": pdb.merchant_label(biggest),
                            "amount_paise": biggest.amount_paise, "occurred_at": biggest.occurred_at}
        if biggest else None,
        "highlights": highlights,
    }


# =====================================================================
# D04 budget alerts
# =====================================================================
@router.get("/budgets/alerts", response_model=sp.BudgetAlertsOut, tags=["budgets"])
def budget_alerts(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    today = _today()
    items = []
    for b in db.execute(select(Budget).where(Budget.owner_id == user.user_id)
                        .order_by(Budget.created_at)).unique().scalars():
        spent = analytics.budget_spent(db, b, today)
        limit = b.limit_paise + pdb.budget_carry(db, b, today)
        level = planning.budget_alert_level(spent, limit, b.alert_percent)
        if level is None:
            continue
        pct = int(spent * 100 // limit)
        period = "this week" if b.period == "weekly" else "this month"
        msg = (f"{b.name}: over budget by {planning.format_inr(spent - limit)} {period}."
               if level == "exceeded" else
               f"{b.name}: {pct}% used {period} ({planning.format_inr(spent)} of {planning.format_inr(limit)}).")
        items.append({"budget_id": b.id, "name": b.name, "period": b.period, "level": level, "spent_paise": spent,
                      "limit_paise": limit, "percent": pct, "alert_percent": b.alert_percent, "message": msg})
    items.sort(key=lambda i: (i["level"] != "exceeded", -i["percent"]))
    return {"items": items}
