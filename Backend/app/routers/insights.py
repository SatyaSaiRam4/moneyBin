"""Budgets, dashboard, reports, safe-to-spend and the review inbox."""

from __future__ import annotations

import calendar
import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import bad_request, validation_error
from ..models import Budget, Category, Obligation, RecurringItem, Refund, SourceEvent, Transaction
from ..services import analytics, finance
from ..services import planning as planning_rules
from ..services import planning_db
from ..services.common import check_owned, get_owned, obligation_outstanding, paginate, parse_bound, tx_out

router = APIRouter()


# ---------------- budgets ----------------
def budget_out(db: Session, b: Budget, today: Optional[date] = None) -> dict:
    carry = planning_db.budget_carry(db, b, today)
    return {
        "id": b.id, "name": b.name, "period": b.period, "category_id": b.category_id,
        "category_name": b.category.name if b.category else None, "limit_paise": b.limit_paise,
        "spent_paise": analytics.budget_spent(db, b, today), "alert_percent": b.alert_percent,
        "rollover": b.rollover, "carried_over_paise": carry, "effective_limit_paise": b.limit_paise + carry,
        "created_at": b.created_at,
    }


@router.get("/budgets", response_model=schemas.Page[schemas.BudgetOut], tags=["budgets"])
def list_budgets(limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
                 user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    items, total = paginate(db, select(Budget).where(Budget.owner_id == user.user_id).order_by(Budget.created_at),
                            limit, offset)
    return {"items": [budget_out(db, b) for b in items], "total": total, "limit": limit, "offset": offset}


@router.post("/budgets", response_model=schemas.BudgetOut, status_code=201, tags=["budgets"])
def create_budget(body: schemas.BudgetIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    check_owned(db, Category, body.category_id, user.user_id, "category")
    b = Budget(owner_id=user.user_id, **body.model_dump())
    db.add(b)
    db.commit()
    db.refresh(b)
    return budget_out(db, b)


@router.patch("/budgets/{bid}", response_model=schemas.BudgetOut, tags=["budgets"])
def patch_budget(bid: uuid.UUID, body: schemas.BudgetPatch, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    b = get_owned(db, Budget, bid, user.user_id, "budget")
    data = body.model_dump(exclude_unset=True)
    check_owned(db, Category, data.get("category_id"), user.user_id, "category")
    for k, v in data.items():
        if v is None and k != "category_id":
            raise validation_error(f"{k} cannot be null")
        setattr(b, k, v)
    db.commit()
    db.refresh(b)
    return budget_out(db, b)


@router.delete("/budgets/{bid}", status_code=204, tags=["budgets"])
def delete_budget(bid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(get_owned(db, Budget, bid, user.user_id, "budget"))
    db.commit()
    return Response(status_code=204)


# ---------------- dashboard ----------------
@router.get("/dashboard", response_model=schemas.DashboardOut, tags=["dashboard"])
def dashboard(month: Optional[str] = Query(None, pattern=r"^\d{4}-\d{2}$"),
              period: Literal["month", "salary_cycle"] = "month",
              user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    try:
        year, mon = finance.parse_month(month)
    except ValueError:
        raise validation_error("month must be YYYY-MM")
    start, end = finance.month_bounds(year, mon)
    first_day, n_days = date(year, mon, 1), calendar.monthrange(year, mon)[1]
    if period == "salary_cycle":  # D05: salary cycle containing today (or the month's salary day)
        settings = planning_db.get_settings(db, owner)
        if not settings.salary_day:
            raise validation_error("set salary_day in planning settings first")
        if month is None:
            c_start, c_end = planning_rules.salary_cycle_bounds(finance.today_ist(), settings.salary_day)
        else:  # the cycle that starts on this month's salary day
            c_start = planning_rules.anchor_day(year, mon, settings.salary_day)
            c_end = planning_rules.add_months(c_start, 1, settings.salary_day)
        start, end = finance.ist_day_start_utc(c_start), finance.ist_day_start_utc(c_end)
        first_day, n_days = c_start, (c_end - c_start).days
    txs = analytics.counting_transactions(db, owner, start, end)
    income = finance.total_income(txs)
    expense = finance.total_expense(txs)

    # categories
    cat_totals: dict[Optional[uuid.UUID], int] = defaultdict(int)
    for t in txs:
        for cid, amt in analytics.expense_by_category(t):
            cat_totals[cid] += amt
    names = {c.id: c.name for c in db.execute(select(Category).where(Category.owner_id == owner)).scalars()}
    top = sorted(((cid, tot) for cid, tot in cat_totals.items() if tot > 0), key=lambda x: -x[1])[:5]

    # budgets for this month (monthly budgets only)
    budgets = list(db.execute(select(Budget).where(Budget.owner_id == owner, Budget.period == "monthly")).unique().scalars())
    overall = [b for b in budgets if b.category_id is None]
    if overall:
        budget_total = sum(b.limit_paise for b in overall)
        budget_spent = max(0, expense)
    elif budgets:
        budget_total = sum(b.limit_paise for b in budgets)
        budget_spent = sum(max(0, analytics.category_spend(txs, b.category_id)) for b in budgets)
    else:
        budget_total, budget_spent = None, max(0, expense)

    receivable, payable = analytics.outstanding_totals(db, owner)

    recent = db.execute(select(Transaction).where(
        Transaction.owner_id == owner, Transaction.merged_into_id.is_(None)
    ).order_by(Transaction.occurred_at.desc(), Transaction.created_at.desc()).limit(8)).unique().scalars().all()
    review_count = db.execute(select(func.count()).select_from(Transaction).where(
        Transaction.owner_id == owner, Transaction.merged_into_id.is_(None), Transaction.needs_review.is_(True)
    )).scalar_one()
    last_sync = db.execute(select(func.max(SourceEvent.created_at)).where(SourceEvent.owner_id == owner)).scalar()

    daily: dict[date, int] = defaultdict(int)
    for t in txs:
        c = finance.expense_contribution(t)
        if c:
            daily[finance.ist_date(t.occurred_at)] += c
    daily_spend = [{"date": first_day + timedelta(days=i), "total_paise": daily.get(first_day + timedelta(days=i), 0)}
                   for i in range(n_days)]

    return {
        "period": {"from_": start, "to": end},
        "income_paise": income,
        "expense_paise": expense,
        "cash_flow_paise": income - expense,
        "budget_total_paise": budget_total,
        "budget_spent_paise": budget_spent,
        "budget_remaining_paise": (budget_total - budget_spent) if budget_total is not None else None,
        "receivable_paise": receivable,
        "payable_paise": payable,
        "top_categories": [{"category_id": cid, "name": names.get(cid, "Uncategorized"), "total_paise": tot}
                           for cid, tot in top],
        "recent": [tx_out(t) for t in recent],
        "review_count": review_count,
        "last_sync_at": last_sync,
        "daily_spend": daily_spend,
    }


# ---------------- reports ----------------
@router.get("/reports", response_model=schemas.ReportOut, tags=["reports"])
def reports(from_: Optional[str] = Query(None, alias="from"), to: Optional[str] = None,
            group_by: Literal["category", "merchant", "day", "week", "month"] = "category",
            user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    start, end = parse_bound(from_), parse_bound(to, end=True)
    if start is None or end is None:
        y, m = finance.parse_month(None)
        ms, me = finance.month_bounds(y, m)
        start, end = start or ms, end or me
    if end <= start:
        raise bad_request("'to' must be after 'from'")
    txs = analytics.counting_transactions(db, owner, start, end)
    names = {c.id: c.name for c in db.execute(select(Category).where(Category.owner_id == owner)).scalars()}
    rows: dict[str, list] = {}

    def add(key: str, label: str, amount: int):
        r = rows.setdefault(key, [label, 0, 0])
        r[1] += amount
        r[2] += 1

    for t in txs:
        if group_by == "category":
            for cid, amt in analytics.expense_by_category(t):
                add(str(cid) if cid else "uncategorized", names.get(cid, "Uncategorized"), amt)
            continue
        amt = finance.expense_contribution(t)
        if amt == 0:
            continue
        d = finance.ist_date(t.occurred_at)
        if group_by == "merchant":
            label = (t.person.display_name if t.person else None) or t.counterparty_raw or "Unknown"
            add(label.strip().lower(), label, amt)
        elif group_by == "day":
            add(d.isoformat(), d.isoformat(), amt)
        elif group_by == "week":
            ws = d - timedelta(days=d.weekday())
            iso = ws.isocalendar()
            add(f"{iso[0]}-W{iso[1]:02d}", f"Week of {ws.isoformat()}", amt)
        else:
            add(d.strftime("%Y-%m"), d.strftime("%b %Y"), amt)

    ordered = sorted(rows.items(), key=lambda kv: kv[0]) if group_by in ("day", "week", "month") \
        else sorted(rows.items(), key=lambda kv: -kv[1][1])
    return {
        "from_": start, "to": end,
        "income_paise": finance.total_income(txs), "expense_paise": finance.total_expense(txs),
        "rows": [{"key": k, "label": v[0], "total_paise": v[1], "count": v[2]} for k, v in ordered],
    }


# ---------------- safe to spend ----------------
@router.get("/safe-to-spend", response_model=schemas.SafeToSpendOut, tags=["safe-to-spend"])
def safe_to_spend(available_paise: int = 0, essentials_paise: int = Query(0, ge=0),
                  savings_paise: int = Query(0, ge=0), buffer_paise: int = Query(0, ge=0),
                  user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    today = finance.today_ist()
    month_start = today.replace(day=1)
    month_end = today.replace(day=calendar.monthrange(today.year, today.month)[1])
    recurring = db.execute(select(RecurringItem).where(
        RecurringItem.owner_id == owner, RecurringItem.active.is_(True),
        RecurringItem.next_due >= month_start, RecurringItem.next_due <= month_end)).scalars().all()
    recurring_total = sum(r.amount_paise for r in recurring)
    payables = db.execute(select(Obligation).where(
        Obligation.owner_id == owner, Obligation.direction == "payable",
        Obligation.state.in_(finance.ACTIVE_OBLIGATION_STATES),
        Obligation.due_date >= month_start, Obligation.due_date <= month_end)).unique().scalars().all()
    payable_total = sum(obligation_outstanding(o) for o in payables)
    obligations_paise = recurring_total + payable_total
    remaining = finance.remaining_days_in_month(today)
    return {
        "available_paise": available_paise,
        "essentials_paise": essentials_paise,
        "obligations_paise": obligations_paise,
        "savings_paise": savings_paise,
        "buffer_paise": buffer_paise,
        "remaining_days": remaining,
        "safe_daily_paise": finance.safe_daily_paise(available_paise, essentials_paise, obligations_paise,
                                                     savings_paise, buffer_paise, remaining),
        "assumptions": [
            "available_paise, essentials_paise, savings_paise and buffer_paise are supplied by you.",
            f"obligations_paise = {len(recurring)} active recurring item(s) with next_due this month "
            f"({recurring_total} paise) + {len(payables)} open payable(s) due this month ({payable_total} paise).",
            "A recurring item counts as unpaid until its next_due is moved past this month.",
            f"remaining_days counts days left in the month in Asia/Kolkata including today ({today.isoformat()}).",
            "safe_daily = max(0, available - essentials - obligations - savings - buffer) / max(1, remaining_days).",
        ],
    }


# ---------------- reconciliation ----------------
@router.get("/reconciliation", response_model=schemas.ReviewInboxOut, tags=["reconciliation"])
def reconciliation(limit: int = Query(50, ge=1, le=200), user: CurrentUser = Depends(current_user),
                   db: Session = Depends(get_db)):
    owner = user.user_id
    base = select(Transaction).where(Transaction.owner_id == owner, Transaction.merged_into_id.is_(None))
    order = (Transaction.occurred_at.desc(),)

    missing = db.execute(base.where(Transaction.kind == "unclassified", Transaction.status == "success")
                         .order_by(*order).limit(limit)).unique().scalars().all()
    uncertain = db.execute(base.where(Transaction.person_id.is_(None), Transaction.needs_review.is_(True),
                                      Transaction.kind.notin_(("self_transfer",)))
                           .order_by(*order).limit(limit)).unique().scalars().all()
    dup_txs = db.execute(base.where(Transaction.duplicate_candidate_of_id.is_not(None),
                                    Transaction.needs_review.is_(True))
                         .order_by(*order).limit(limit)).unique().scalars().all()
    pairs = []
    for b in dup_txs:
        a = db.get(Transaction, b.duplicate_candidate_of_id)
        if a is None or a.merged_into_id is not None:
            continue
        mins = abs((b.occurred_at - a.occurred_at).total_seconds()) / 60
        pairs.append({"a": tx_out(a), "b": tx_out(b),
                      "reason": f"same amount, direction and counterparty within {mins:.0f} min"})
    refunds = db.execute(select(Refund).where(Refund.owner_id == owner, Refund.state.in_(("expected", "partial")))
                         .order_by(Refund.created_at).limit(limit)).scalars().all()
    cutoff = datetime.now(timezone.utc) - timedelta(hours=48)
    pending = db.execute(base.where(Transaction.status == "pending", Transaction.occurred_at < cutoff)
                         .order_by(Transaction.occurred_at).limit(limit)).unique().scalars().all()
    return {
        "missing_purpose": [tx_out(t) for t in missing],
        "uncertain_person": [tx_out(t) for t in uncertain],
        "duplicate_candidates": pairs,
        "unmatched_refunds": refunds,
        "pending_too_long": [tx_out(t) for t in pending],
    }
