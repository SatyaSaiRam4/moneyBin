"""Schemas for insights & planning endpoints (C05, D04-D18). Field names are the API contract."""

from __future__ import annotations

import uuid
from datetime import date
from typing import Literal, Optional

from pydantic import Field

from .schemas import In, Out, Paise, RecurringType, TransactionOut, UTCDateTime

# ---------------- C05 category learning ----------------


class CategoryRuleOut(Out):
    id: uuid.UUID
    counterparty_key: str
    label: str
    category_id: uuid.UUID
    category_name: Optional[str]
    confirmations: int
    last_confirmed_at: UTCDateTime


class CategorySuggestionOut(Out):
    transaction_id: uuid.UUID
    category_id: Optional[uuid.UUID]
    category_name: Optional[str]
    confidence: float
    confirmations: int
    total_confirmations: int
    counterparty_key: Optional[str]
    basis: Optional[str]


class SuggestedTransaction(Out):
    transaction: TransactionOut
    suggestion: CategorySuggestionOut


class CategorySuggestionsOut(Out):
    items: list[SuggestedTransaction]


# ---------------- D05 settings / salary ----------------


class DateRange(Out):
    from_: date = Field(serialization_alias="from")
    to: date  # exclusive


class SalaryCredit(Out):
    date: date
    amount_paise: int


class DetectedSalary(Out):
    counterparty_key: str
    label: str
    typical_amount_paise: int
    typical_day: int
    months_seen: int
    last_credit_on: date
    confidence: float
    note: str


class PlanningSettingsOut(Out):
    salary_day: Optional[int]
    use_salary_cycle: bool
    income_mode: str
    emergency_months: int
    current_period: DateRange
    period_type: str
    detected_salary: Optional[DetectedSalary]


class PlanningSettingsPatch(In):
    salary_day: Optional[int] = Field(None, ge=1, le=31)
    use_salary_cycle: Optional[bool] = None
    income_mode: Optional[Literal["regular", "irregular"]] = None
    emergency_months: Optional[int] = Field(None, ge=1, le=24)


# ---------------- D07 forecast ----------------


class ForecastDayOut(Out):
    date: date
    balance_paise: int
    spend_paise: int
    scheduled_paise: int
    labels: list[str]


class ScheduledItem(Out):
    date: date
    name: str
    amount_paise: int  # signed: negative = money out
    source: str


class ForecastOut(Out):
    is_estimate: bool = True
    period: DateRange
    period_type: str
    starting_balance_paise: int
    balance_source: str  # user_entered | accounts | none
    needs_balance: bool
    avg_daily_spend_paise: int
    scheduled_out_paise: int
    scheduled: list[ScheduledItem]
    ending_balance_paise: int
    lowest_balance_paise: int
    runout_date: Optional[date]
    lasts_period: bool
    days: list[ForecastDayOut]
    assumptions: list[str]


# ---------------- D09 leaks ----------------


class LeakOut(Out):
    key: str
    merchant: str
    reason: str  # frequent_small | subscription | marked_avoidable
    count: int
    per_month_count: float
    avg_amount_paise: int
    monthly_cost_paise: int
    yearly_cost_paise: int
    last_at: Optional[UTCDateTime]
    verdict: Optional[str]
    note: str


class LeaksOut(Out):
    window_days: int
    items: list[LeakOut]
    avoidable_monthly_paise: int
    avoidable_yearly_paise: int
    potential_monthly_paise: int
    potential_yearly_paise: int
    assumptions: list[str]


class LeakMarkIn(In):
    key: str = Field(min_length=1, max_length=300)
    verdict: Optional[Literal["avoidable", "fine"]] = None


# ---------------- D10 recurring suggestions ----------------


class RecurringSuggestionOut(Out):
    key: str
    name: str
    amount_paise: int
    cadence: str
    type: str
    occurrences: int
    last_paid_on: date
    next_due: date
    confidence: float
    category_id: Optional[uuid.UUID]
    basis: str
    cancellation_tip: str


class RecurringSuggestionsOut(Out):
    items: list[RecurringSuggestionOut]


class SuggestionConfirmIn(In):
    key: str = Field(min_length=1, max_length=300)
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    amount_paise: Optional[Paise] = None
    cadence: Optional[Literal["monthly", "weekly", "yearly"]] = None
    type: Optional[RecurringType] = None
    next_due: Optional[date] = None
    category_id: Optional[uuid.UUID] = None


class SuggestionKeyIn(In):
    key: str = Field(min_length=1, max_length=300)


# ---------------- D12 upcoming dues ----------------


class DueOut(Out):
    source: str  # recurring | obligation
    id: uuid.UUID
    name: str
    type: str  # bill | emi | card_bill | subscription | payable
    amount_paise: int
    due_date: date
    days_left: int
    overdue: bool
    cadence: Optional[str]
    remaining_installments: Optional[int]
    outstanding_estimate_paise: Optional[int]


class UpcomingDuesOut(Out):
    days: int
    items: list[DueOut]
    total_paise: int
    overdue_count: int


# ---------------- D14 compare ----------------


class PeriodTotals(Out):
    from_: date = Field(serialization_alias="from")
    to: date
    income_paise: int
    expense_paise: int


class CompareRow(Out):
    category_id: Optional[uuid.UUID]
    name: str
    current_paise: int
    previous_paise: int
    change_paise: int
    change_percent: Optional[float]
    top_merchant: Optional[str]
    sentence: str


class CompareOut(Out):
    period_type: str
    current: PeriodTotals
    previous: PeriodTotals
    expense_change_paise: int
    expense_change_percent: Optional[float]
    in_progress: bool
    rows: list[CompareRow]
    increases: list[CompareRow]
    decreases: list[CompareRow]
    sentences: list[str]


# ---------------- D15 emergency fund / irregular income ----------------


class MonthAmount(Out):
    month: str
    amount_paise: int


class EmergencyFundOut(Out):
    is_estimate: bool = True
    months: int
    suggested_months: int = 6
    essential_monthly_paise: int
    essential_basis: str  # essential_categories | all_spending | none
    essential_categories: list[str]
    history: list[MonthAmount]
    target_paise: int
    saved_paise: int
    goal_id: Optional[uuid.UUID]
    progress: float
    months_covered: Optional[float]
    assumptions: list[str]


class EmergencyFundIn(In):
    months: Optional[int] = Field(None, ge=1, le=24)
    saved_paise: Optional[int] = Field(None, ge=0)


class CommitmentOut(Out):
    name: str
    monthly_paise: int


class IncomeBaselineOut(Out):
    is_estimate: bool = True
    income_mode: str
    months: list[MonthAmount]
    lowest_income_paise: int
    average_income_paise: int
    commitments_monthly_paise: int
    commitments: list[CommitmentOut]
    suggested_spending_budget_paise: int
    assumptions: list[str]


# ---------------- D17 net worth ----------------


class NetWorthLine(Out):
    label: str
    kind: str
    amount_paise: int
    basis: str  # manual | calculated
    as_of: Optional[date]
    note: Optional[str]
    ref_id: Optional[uuid.UUID]


class NetWorthOut(Out):
    assets: list[NetWorthLine]
    liabilities: list[NetWorthLine]
    total_assets_paise: int
    total_liabilities_paise: int
    net_worth_paise: int
    assumptions: list[str]


class AccountBalanceIn(In):
    current_balance_paise: Optional[int] = None
    balance_as_of: Optional[date] = None


# ---------------- D18 annual ----------------


class NamedTotal(Out):
    id: Optional[uuid.UUID]
    name: str
    total_paise: int
    share: float
    count: int


class PersonFlow(Out):
    person_id: uuid.UUID
    name: str
    sent_paise: int
    received_paise: int
    count: int


class MonthFlow(Out):
    month: str
    income_paise: int
    expense_paise: int


class BiggestExpense(Out):
    transaction_id: uuid.UUID
    label: str
    amount_paise: int
    occurred_at: UTCDateTime


class AnnualSummaryOut(Out):
    year: int
    income_paise: int
    expense_paise: int
    savings_paise: int
    savings_rate: Optional[float]
    transaction_count: int
    top_categories: list[NamedTotal]
    top_merchants: list[NamedTotal]
    top_people: list[PersonFlow]
    months: list[MonthFlow]
    biggest_month: Optional[MonthFlow]
    lowest_month: Optional[MonthFlow]
    biggest_expense: Optional[BiggestExpense]
    highlights: list[str]


# ---------------- D04 budget alerts ----------------


class BudgetAlertOut(Out):
    budget_id: uuid.UUID
    name: str
    period: str
    level: str  # near | exceeded
    spent_paise: int
    limit_paise: int
    percent: int
    alert_percent: int
    message: str


class BudgetAlertsOut(Out):
    items: list[BudgetAlertOut]
