"""Pydantic v2 request/response schemas (field names are the API contract)."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from typing import Annotated, Any, Generic, Literal, Optional, TypeVar

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, PlainSerializer, model_validator


def _to_utc(d: datetime) -> datetime:
    if d.tzinfo is None:
        return d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc)


def _ser_utc(d: datetime) -> str:
    return _to_utc(d).isoformat().replace("+00:00", "Z")


# Output timestamps are always ISO-8601 UTC with a trailing Z.
UTCDateTime = Annotated[datetime, PlainSerializer(_ser_utc, return_type=str)]
# Input timestamps: naive values are treated as UTC.
InDateTime = Annotated[datetime, AfterValidator(_to_utc)]

Direction = Literal["out", "in"]
Status = Literal["pending", "success", "failed", "reversed", "refunded"]
Kind = Literal[
    "expense", "income", "self_transfer", "loan_given", "loan_taken", "repayment_received",
    "repayment_made", "gift_given", "gift_received", "shared_expense", "purchase", "refund",
    "investment", "card_payment", "fee", "unclassified",
]
Source = Literal["manual", "notification", "csv_import", "pdf_import", "sms", "email", "receipt"]
AppSource = Literal["phonepe", "gpay", "paytm", "bank", "cash", "other"]
AccountType = Literal["bank", "wallet", "cash", "credit_card"]
ObligationDirection = Literal["receivable", "payable"]
ObligationState = Literal["open", "settled", "written_off", "disputed"]
ObligationCategory = Literal[
    "friend", "family", "business", "refund", "personal_loan", "shared_expense", "rent", "emi", "subscription",
    "card_bill", "electricity", "internet", "group_expense", "other",
]
AliasType = Literal["upi_id", "name", "phone", "account"]
Paise = Annotated[int, Field(gt=0)]
RecurringType = Literal["bill", "emi", "card_bill", "subscription"]
GoalType = Literal["savings", "emergency", "sinking_fund"]

T = TypeVar("T")


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class In(BaseModel):
    model_config = ConfigDict(extra="ignore")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    limit: int
    offset: int


# ---------------- me ----------------
class ProfileOut(Out):
    locale: str
    timezone: str
    display_name: Optional[str]
    preferences: dict[str, Any]


class MeOut(Out):
    user_id: uuid.UUID
    email: Optional[str]
    name: Optional[str] = None
    profile: ProfileOut


class MePatch(In):
    locale: Optional[str] = Field(None, max_length=20)
    timezone: Optional[str] = Field(None, max_length=64)
    display_name: Optional[str] = Field(None, max_length=200)
    preferences: Optional[dict[str, Any]] = None


# ---------------- accounts / categories ----------------
class AccountOut(Out):
    id: uuid.UUID
    type: str
    label: str
    masked_number: Optional[str]
    currency: str
    opening_balance_paise: int
    current_balance_paise: Optional[int] = None
    balance_as_of: Optional[date] = None
    created_at: UTCDateTime
    # Phase 1A bank SMS fields
    bank_code: Optional[str] = None
    bank_name: Optional[str] = None
    masked_suffix: Optional[str] = None
    nickname: Optional[str] = None
    tracking_enabled: bool = True
    last_txn_at: Optional[UTCDateTime] = None
    reported_balance_paise: Optional[int] = None
    reported_balance_at: Optional[UTCDateTime] = None
    confirmation_state: str = "confirmed"
    prompt_state: Optional[str] = None
    source_device: Optional[str] = None
    detected_at: Optional[UTCDateTime] = None


class AccountIn(In):
    type: AccountType
    label: str = Field(min_length=1, max_length=200)
    masked_number: Optional[str] = Field(None, max_length=50)
    opening_balance_paise: int = 0
    bank_code: Optional[str] = Field(None, max_length=20)
    masked_suffix: Optional[str] = Field(None, pattern=r"^\d{3,6}$")
    nickname: Optional[str] = Field(None, max_length=100)


class AccountPatch(In):
    type: Optional[AccountType] = None
    label: Optional[str] = Field(None, min_length=1, max_length=200)
    masked_number: Optional[str] = Field(None, max_length=50)
    opening_balance_paise: Optional[int] = None
    current_balance_paise: Optional[int] = None
    balance_as_of: Optional[date] = None
    bank_code: Optional[str] = Field(None, max_length=20)
    masked_suffix: Optional[str] = Field(None, pattern=r"^\d{3,6}$")
    nickname: Optional[str] = Field(None, max_length=100)
    tracking_enabled: Optional[bool] = None


class AccountDecisionIn(In):
    decision: Literal["confirm", "reject", "later"]
    nickname: Optional[str] = Field(None, max_length=100)


class CategoryOut(Out):
    id: uuid.UUID
    name: str
    icon: Optional[str]
    color: Optional[str]
    is_system: bool


class CategoryIn(In):
    name: str = Field(min_length=1, max_length=100)
    icon: Optional[str] = Field(None, max_length=100)
    color: Optional[str] = Field(None, max_length=20)


# ---------------- persons ----------------
class AliasOut(Out):
    id: uuid.UUID
    alias_type: str
    value: str
    confirmed: bool


class AliasIn(In):
    alias_type: AliasType
    value: str = Field(min_length=1, max_length=300)
    confirmed: bool = False


class PersonOut(Out):
    id: uuid.UUID
    display_name: str
    contact_ref: Optional[str]
    note: Optional[str]
    aliases: list[AliasOut]
    created_at: UTCDateTime


class PersonIn(In):
    display_name: str = Field(min_length=1, max_length=200)
    contact_ref: Optional[str] = Field(None, max_length=200)
    note: Optional[str] = None
    aliases: list[AliasIn] = []


class PersonPatch(In):
    display_name: Optional[str] = Field(None, min_length=1, max_length=200)
    contact_ref: Optional[str] = Field(None, max_length=200)
    note: Optional[str] = None


class PersonMergeIn(In):
    other_id: uuid.UUID


# ---------------- transactions ----------------
class SplitOut(Out):
    id: uuid.UUID
    category_id: Optional[uuid.UUID]
    amount_paise: int
    note: Optional[str]


class SplitIn(In):
    category_id: Optional[uuid.UUID] = None
    amount_paise: Paise
    note: Optional[str] = None


class TxSourceOut(Out):
    id: uuid.UUID
    source: str
    app_source: Optional[str] = None
    reference: Optional[str] = None
    package_name: Optional[str] = None
    sender_header: Optional[str] = None
    created_at: UTCDateTime


class TransactionOut(Out):
    id: uuid.UUID
    account_id: Optional[uuid.UUID]
    person_id: Optional[uuid.UUID]
    person_name: Optional[str]
    amount_paise: int
    currency: str
    direction: str
    kind: str
    status: str
    occurred_at: UTCDateTime
    reference: Optional[str]
    counterparty_raw: Optional[str]
    note: Optional[str]
    source_memo: Optional[str]
    category_id: Optional[uuid.UUID]
    category_name: Optional[str]
    tags: list[str]
    source: str
    app_source: Optional[str]
    needs_review: bool
    merged_into_id: Optional[uuid.UUID]
    splits: list[SplitOut]
    created_at: UTCDateTime
    updated_at: UTCDateTime
    client_id: Optional[str] = None
    upi_id: Optional[str] = None
    channel: Optional[str] = None
    purpose: Optional[str] = None
    # capture sources (filled on GET /transactions/{id} only)
    sources: list["TxSourceOut"] = []
    # non-fatal notes from the last edit (e.g. a manual settlement that had to be removed)
    warnings: list[str] = []


class TransactionIn(In):
    amount_paise: Paise
    direction: Direction
    kind: Kind = "unclassified"
    status: Status = "success"
    occurred_at: InDateTime
    account_id: Optional[uuid.UUID] = None
    person_id: Optional[uuid.UUID] = None
    person_name: Optional[str] = Field(None, max_length=200)
    note: Optional[str] = None
    category_id: Optional[uuid.UUID] = None
    tags: list[str] = []
    reference: Optional[str] = Field(None, max_length=200)
    app_source: Optional[AppSource] = None
    counterparty_raw: Optional[str] = Field(None, max_length=500)
    # offline idempotency key: a retried POST with the same client_id returns the original
    client_id: Optional[str] = Field(None, min_length=8, max_length=100)


class TransactionPatch(In):
    amount_paise: Optional[Paise] = None
    direction: Optional[Direction] = None
    kind: Optional[Kind] = None
    status: Optional[Status] = None
    occurred_at: Optional[InDateTime] = None
    account_id: Optional[uuid.UUID] = None
    person_id: Optional[uuid.UUID] = None
    person_name: Optional[str] = Field(None, max_length=200)
    note: Optional[str] = None
    category_id: Optional[uuid.UUID] = None
    tags: Optional[list[str]] = None
    reference: Optional[str] = Field(None, max_length=200)
    app_source: Optional[AppSource] = None
    counterparty_raw: Optional[str] = Field(None, max_length=500)
    needs_review: Optional[bool] = None
    purpose: Optional[str] = Field(None, max_length=100)


class MergeIn(In):
    keep_id: uuid.UUID
    merge_id: uuid.UUID


# ---------------- events ----------------
def _blank_none(v):
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return v


OptStr = Annotated[Optional[str], AfterValidator(_blank_none)]


def _last4(v):
    """Last 4 digits of an account suffix (None / non-digits pass through unchanged for the pattern check)."""
    if isinstance(v, str) and v.isdigit() and len(v) > 4:
        return v[-4:]
    return v


class EventIn(In):
    event_key: str = Field(min_length=1, max_length=300)
    # notification = payment / bank app alert; sms = bank SMS; email = bank transaction e-mail shown as a notification;
    # receipt = text the user shared to the app
    source: Literal["notification", "sms", "email", "receipt"] = "notification"
    app_source: Optional[AppSource] = None
    package_name: Optional[str] = Field(None, max_length=200)
    # None only for a review item (``review_only``): an alert that was clearly about a transaction but had no amount
    amount_paise: Optional[Paise] = None
    # "unknown": a bank SMS whose direction could not be read -> kept for the user to decide
    direction: Literal["out", "in", "unknown"]
    counterparty_raw: Optional[str] = Field(None, max_length=500)
    reference: Optional[str] = Field(None, max_length=200)
    occurred_at: InDateTime
    status: Status = "success"
    parser_version: Optional[str] = Field(None, max_length=50)
    # Phase 1A (all optional, never invented by the device)
    sender_header: OptStr = Field(None, max_length=50)
    upi_id: OptStr = Field(None, max_length=200)
    bank_code: OptStr = Field(None, max_length=20)
    bank_name: OptStr = Field(None, max_length=100)
    # banks print the account number with different padding ("8266", "08266", "XXXXXXX8266"): the last 4
    # digits are the matching key, so one account is never created twice
    account_suffix: Annotated[Optional[str], BeforeValidator(_last4)] = Field(None, pattern=r"^\d{3,6}$")
    balance_paise: Optional[int] = None
    txn_at: Optional[InDateTime] = None
    channel: OptStr = Field(None, max_length=20)
    kind_hint: OptStr = Field(None, max_length=30)
    device: OptStr = Field(None, max_length=200)
    # "What was it for?" typed or spoken on the phone before this event was uploaded (notification reply)
    purpose: OptStr = Field(None, max_length=100)
    # "Who was it?" given on the phone (notification Name / Contact / Maya) before this event was uploaded
    person_name: OptStr = Field(None, max_length=100)
    person_phone: OptStr = Field(None, max_length=30)
    # A minimal review item: source, bank (if known) and time; never a transaction until the user completes it.
    review_only: bool = False

    @model_validator(mode="after")
    def _amount_unless_review(self):
        if self.amount_paise is None and not self.review_only:
            raise ValueError("amount_paise is required")
        if self.review_only and self.direction != "unknown":
            raise ValueError("a review item has an unknown direction")
        return self


class PaymentNameIn(In):
    """Who a payment was with, given on the phone: ONE payment (captured event key or transaction id)."""
    event_key: Optional[str] = Field(None, min_length=1, max_length=300)
    transaction_id: Optional[uuid.UUID] = None
    name: str = Field(min_length=1, max_length=100)
    phone: OptStr = Field(None, max_length=30)
    # "Is it Gangadhar?" -> Yes: that existing person (owner-scoped; another user's person is 404)
    person_id: Optional[uuid.UUID] = None

    @model_validator(mode="after")
    def _one_target(self):
        if not self.event_key and not self.transaction_id:
            raise ValueError("event_key or transaction_id is required")
        return self


class PaymentNoteIn(In):
    """"What was it for?" for ONE payment, named by its captured event key or its transaction id."""
    event_key: Optional[str] = Field(None, min_length=1, max_length=300)
    transaction_id: Optional[uuid.UUID] = None
    text: str = Field(min_length=1, max_length=300)
    lang: Optional[Literal["en", "te", "hi"]] = None
    # "purpose": what it was for (default). "name": who it was ("Munawar" / "Munawar for food") - Maya card only.
    kind: Literal["purpose", "name"] = "purpose"

    @model_validator(mode="after")
    def _one_target(self):
        if not self.event_key and not self.transaction_id:
            raise ValueError("event_key or transaction_id is required")
        return self


class EventsBatchIn(In):
    events: list[EventIn] = Field(max_length=500)
    # Phase 1B capture ownership: the phone (also accepted as the X-Device-Install-Id header) and the
    # profile the queued events were captured for. Both optional for older app versions.
    device_install_id: Optional[str] = Field(None, max_length=64)
    capture_owner_id: Optional[uuid.UUID] = None


class EventsBatchOut(Out):
    accepted: int
    duplicates: int
    transactions: list[TransactionOut]
    needs_review: int = 0
    skipped: int = 0
    new_accounts: int = 0


class UnsureEventOut(Out):
    id: uuid.UUID
    occurred_at: Optional[str] = None
    amount_paise: Optional[int] = None
    bank_name: Optional[str] = None
    account_suffix: Optional[str] = None
    counterparty_raw: Optional[str] = None
    reference: Optional[str] = None
    sender_header: Optional[str] = None
    created_at: UTCDateTime


class UnsureResolveIn(In):
    direction: Direction


class SourceSplitOut(Out):
    kept: TransactionOut
    created: TransactionOut


# ---------------- obligations ----------------
class ObligationOut(Out):
    id: uuid.UUID
    person_id: uuid.UUID
    person_name: Optional[str]
    direction: str
    principal_paise: int
    allocated_paise: int
    outstanding_paise: int
    due_date: Optional[date]
    state: str
    note: Optional[str]
    origin_transaction_id: Optional[uuid.UUID]
    created_at: UTCDateTime
    counterparty_status: Optional[str] = None
    counterparty_note: Optional[str] = None
    category: Optional[str] = None
    is_overdue: bool = False


class ObligationIn(In):
    person_id: uuid.UUID
    direction: ObligationDirection
    principal_paise: Paise
    due_date: Optional[date] = None
    note: Optional[str] = None
    category: Optional[ObligationCategory] = None
    origin_transaction_id: Optional[uuid.UUID] = None


class ObligationPatch(In):
    # accepts the target state, or the actions "write_off" / "dispute" / "reopen"
    state: Optional[Literal["open", "written_off", "disputed", "write_off", "dispute", "reopen"]] = None
    due_date: Optional[date] = None
    note: Optional[str] = None
    category: Optional[ObligationCategory] = None


class SettlementIn(In):
    transaction_id: uuid.UUID
    amount_paise: Paise


class ByKindRow(Out):
    kind: str
    direction: str
    total_paise: int
    count: int


class PersonSummaryOut(Out):
    person: PersonOut
    total_sent_paise: int
    total_received_paise: int
    net_outgoing_paise: int
    transaction_count: int
    receivable_outstanding_paise: int
    payable_outstanding_paise: int
    unclassified_count: int
    unclassified_paise: int
    by_kind: list[ByKindRow]
    obligations: list[ObligationOut]


# ---------------- budgets / goals / recurring / refunds ----------------
class BudgetOut(Out):
    id: uuid.UUID
    name: str
    period: str
    category_id: Optional[uuid.UUID]
    category_name: Optional[str]
    limit_paise: int
    spent_paise: int
    alert_percent: int
    rollover: bool = False
    carried_over_paise: int = 0
    effective_limit_paise: int = 0
    created_at: UTCDateTime


class BudgetIn(In):
    name: str = Field(min_length=1, max_length=200)
    period: Literal["monthly", "weekly"] = "monthly"
    category_id: Optional[uuid.UUID] = None
    limit_paise: Paise
    alert_percent: int = Field(80, ge=1, le=100)
    rollover: bool = False


class BudgetPatch(In):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    period: Optional[Literal["monthly", "weekly"]] = None
    category_id: Optional[uuid.UUID] = None
    limit_paise: Optional[Paise] = None
    alert_percent: Optional[int] = Field(None, ge=1, le=100)
    rollover: Optional[bool] = None


class GoalOut(Out):
    id: uuid.UUID
    name: str
    target_paise: int
    saved_paise: int
    target_date: Optional[date]
    goal_type: str = "savings"
    monthly_contribution_paise: Optional[int] = None
    created_at: UTCDateTime


class GoalIn(In):
    name: str = Field(min_length=1, max_length=200)
    target_paise: Paise
    saved_paise: int = Field(0, ge=0)
    target_date: Optional[date] = None
    goal_type: GoalType = "savings"
    monthly_contribution_paise: Optional[Paise] = None


class GoalPatch(In):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    target_paise: Optional[Paise] = None
    saved_paise: Optional[int] = Field(None, ge=0)
    target_date: Optional[date] = None
    goal_type: Optional[GoalType] = None
    monthly_contribution_paise: Optional[Paise] = None


class ContributeIn(In):
    amount_paise: Paise


class RecurringOut(Out):
    id: uuid.UUID
    name: str
    amount_paise: int
    cadence: str
    next_due: date
    category_id: Optional[uuid.UUID]
    active: bool
    type: str = "bill"
    principal_paise: Optional[int] = None
    tenure_months: Optional[int] = None
    start_date: Optional[date] = None
    counterparty_key: Optional[str] = None


class RecurringIn(In):
    name: str = Field(min_length=1, max_length=200)
    amount_paise: Paise
    cadence: Literal["monthly", "weekly", "yearly"] = "monthly"
    next_due: date
    category_id: Optional[uuid.UUID] = None
    active: bool = True
    type: RecurringType = "bill"
    principal_paise: Optional[Paise] = None
    tenure_months: Optional[int] = Field(None, ge=1, le=600)
    start_date: Optional[date] = None


class RecurringPatch(In):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    amount_paise: Optional[Paise] = None
    cadence: Optional[Literal["monthly", "weekly", "yearly"]] = None
    next_due: Optional[date] = None
    category_id: Optional[uuid.UUID] = None
    active: Optional[bool] = None
    type: Optional[RecurringType] = None
    principal_paise: Optional[Paise] = None
    tenure_months: Optional[int] = Field(None, ge=1, le=600)
    start_date: Optional[date] = None


class RefundOut(Out):
    id: uuid.UUID
    original_transaction_id: uuid.UUID
    expected_paise: int
    matched_transaction_id: Optional[uuid.UUID]
    state: str
    note: Optional[str]


class RefundIn(In):
    original_transaction_id: uuid.UUID
    expected_paise: Paise
    matched_transaction_id: Optional[uuid.UUID] = None
    note: Optional[str] = None


class RefundPatch(In):
    expected_paise: Optional[Paise] = None
    matched_transaction_id: Optional[uuid.UUID] = None
    state: Optional[Literal["expected", "received", "partial", "lost"]] = None
    note: Optional[str] = None


# ---------------- dashboard / reports / safe-to-spend ----------------
class Period(Out):
    from_: UTCDateTime = Field(serialization_alias="from")
    to: UTCDateTime


class TopCategory(Out):
    category_id: Optional[uuid.UUID]
    name: str
    total_paise: int


class DailySpend(Out):
    date: date
    total_paise: int


class DashboardOut(Out):
    period: Period
    income_paise: int
    expense_paise: int
    cash_flow_paise: int
    budget_total_paise: Optional[int]
    budget_spent_paise: int
    budget_remaining_paise: Optional[int]
    receivable_paise: int
    payable_paise: int
    top_categories: list[TopCategory]
    recent: list[TransactionOut]
    review_count: int
    last_sync_at: Optional[UTCDateTime]
    daily_spend: list[DailySpend]


class ReportRow(Out):
    key: str
    label: str
    total_paise: int
    count: int


class ReportOut(Out):
    from_: UTCDateTime = Field(serialization_alias="from")
    to: UTCDateTime
    income_paise: int
    expense_paise: int
    rows: list[ReportRow]


class SafeToSpendOut(Out):
    available_paise: int
    essentials_paise: int
    obligations_paise: int
    savings_paise: int
    buffer_paise: int
    remaining_days: int
    safe_daily_paise: int
    assumptions: list[str]


# ---------------- reconciliation ----------------
class DuplicatePair(Out):
    a: TransactionOut
    b: TransactionOut
    reason: str


class ReviewInboxOut(Out):
    missing_purpose: list[TransactionOut]
    uncertain_person: list[TransactionOut]
    duplicate_candidates: list[DuplicatePair]
    unmatched_refunds: list[RefundOut]
    pending_too_long: list[TransactionOut]


# ---------------- imports ----------------
class ImportRowData(Out):
    occurred_at: Optional[str] = None
    amount_paise: Optional[int] = None
    direction: Optional[str] = None
    counterparty_raw: Optional[str] = None
    reference: Optional[str] = None
    note: Optional[str] = None


class ImportRowOut(Out):
    row_number: int
    data: ImportRowData
    error: Optional[str]
    duplicate_of_id: Optional[uuid.UUID]


class ImportOut(Out):
    id: uuid.UUID
    filename: str
    status: str
    row_count: int
    error_count: int
    duplicate_count: int
    created_at: UTCDateTime
    rows: list[ImportRowOut]
    created_count: int = 0
    error_message: Optional[str] = None
    source_type: str = "csv"
    account_id: Optional[uuid.UUID] = None


class ImportConfirmIn(In):
    skip_rows: list[int] = []


# ---------------- exports / misc ----------------
class ExportIn(In):
    type: Literal["person", "transactions", "all"]
    person_id: Optional[uuid.UUID] = None
    from_: Optional[str] = Field(None, alias="from")
    to: Optional[str] = None
    format: Literal["csv", "pdf", "json"] = "csv"
    # pdf / json options (see "Accuracy & privacy" in API_CONTRACT.md)
    hide_notes: bool = False
    hide_gift_amounts: bool = False
    delivery: Literal["inline", "link"] = "inline"


class ConsentIn(In):
    scope: Literal["notification_capture", "analytics", "ai"]
    granted: bool
    version: str = Field(min_length=1, max_length=50)


class ConsentOut(Out):
    id: uuid.UUID
    scope: str
    granted: bool
    version: str
    created_at: UTCDateTime


InstallId = Annotated[str, Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$")]


class DeviceIn(In):
    """Register this phone. ``install_id`` (random UUID kept in the phone's secure store) is the 1B way;
    a bare push ``token`` (pre-1B clients) still works."""

    token: Optional[str] = Field(None, min_length=1, max_length=500)
    platform: str = Field(min_length=1, max_length=20)
    install_id: Optional[InstallId] = None
    model: Optional[str] = Field(None, max_length=120)
    name: Optional[str] = Field(None, max_length=80)


class DeviceOut(Out):
    id: uuid.UUID
    token: Optional[str] = None
    platform: str
    install_id: Optional[str] = None
    model: Optional[str] = None
    name: Optional[str] = None
    first_seen_at: Optional[UTCDateTime] = None
    last_seen_at: Optional[UTCDateTime] = None
    authorized: bool = True
    capture_enabled: bool = False
    revoked_at: Optional[UTCDateTime] = None
    created_at: UTCDateTime
    this_device: bool = False
    # who owns payment capture on this phone: "this_profile", "other_profile" or "none"
    capture_owner: str = "none"


class DevicePatch(In):
    name: Optional[str] = Field(None, max_length=80)


class DeviceCaptureIn(In):
    enabled: bool
    # moving capture away from another profile on this phone needs an explicit yes (and a fresh re-check)
    confirm_switch: bool = False
    # how many waiting payments the phone re-tagged to this profile with the move (audit only)
    moved_waiting: Optional[int] = Field(None, ge=0, le=100000)


class SupportIn(In):
    type: Literal["missing_payment", "bug", "feedback", "other"]
    message: str = Field(min_length=1, max_length=5000)
    transaction_id: Optional[uuid.UUID] = None


class SupportOut(Out):
    id: uuid.UUID
    type: str
    message: str
    transaction_id: Optional[uuid.UUID]
    status: str
    created_at: UTCDateTime


# ---------------- auth ----------------
import re as _re  # noqa: E402

_EMAIL_RE = _re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _norm_email(v: str) -> str:
    v = v.strip().lower()
    if not _EMAIL_RE.match(v) or len(v) > 320:
        raise ValueError("invalid email address")
    return v


Email = Annotated[str, AfterValidator(_norm_email)]
Password = Annotated[str, Field(max_length=256)]
Code = Annotated[str, Field(min_length=1, max_length=12)]


class AuthConfigOut(BaseModel):
    google_web_client_id: Optional[str]
    email_enabled: bool
    password_min_length: int
    phone_enabled: bool = False
    phone_default_country: str = "+91"


class SignupIn(In):
    email: Email
    password: Password
    name: Optional[str] = Field(None, max_length=200)


class SignupOut(BaseModel):
    status: str
    email: str


class EmailCodeIn(In):
    email: Email
    code: Code


class ResendCodeIn(In):
    email: Email
    purpose: Literal["verify_email", "reset_password"]


Phone = Annotated[str, Field(min_length=3, max_length=32)]


class PhoneStartIn(In):
    phone: Phone


class PhoneVerifyIn(In):
    phone: Phone
    code: Code


class PhoneCodeSentOut(BaseModel):
    status: str
    phone: str
    phone_masked: str


class SecondFactorIn(In):
    """Finish a phone sign-in on a profile that also has a Google account / email: prove one of them."""

    challenge: str = Field(min_length=10, max_length=2048)
    password: Optional[Password] = None
    code: Optional[Code] = None  # the code emailed by /phone/second-factor/send-code
    google_id_token: Optional[str] = Field(None, min_length=10, max_length=8192)


class ChallengeIn(In):
    challenge: str = Field(min_length=10, max_length=2048)


class RecoveryOut(BaseModel):
    status: str
    available_at: UTCDateTime


class CodeSentOut(BaseModel):
    status: str
    channel: str  # "email" | "sms"
    hint: str


class ReauthSendIn(In):
    identity_id: Optional[uuid.UUID] = None


class ReauthIn(In):
    password: Optional[Password] = None
    code: Optional[Code] = None
    identity_id: Optional[uuid.UUID] = None  # which email/phone the code went to (default: as sent)
    google_id_token: Optional[str] = Field(None, min_length=10, max_length=8192)


class ReauthOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    recent_auth_expires_in: int


class IdentityOut(BaseModel):
    id: uuid.UUID
    provider: str  # google | email | phone
    display: str
    email: Optional[str]
    phone: Optional[str]
    verified: bool
    verified_at: Optional[UTCDateTime]
    is_primary: bool
    added_at: UTCDateTime
    last_used_at: Optional[UTCDateTime]
    can_remove: bool
    # the profile's first verified way to sign in (shown as "Primary"); the others are "Linked"
    is_first: bool = False


class IdentitiesOut(BaseModel):
    items: list[IdentityOut]
    has_password: bool
    phone_enabled: bool


class LinkEmailStartIn(In):
    email: Email


class LinkEmailVerifyIn(In):
    email: Email
    code: Code


class LoginIn(In):
    email: Email
    password: Password


class GoogleIn(In):
    id_token: str = Field(min_length=10, max_length=8192)


class ForgotIn(In):
    email: Email


class ResetIn(In):
    email: Email
    code: Code
    new_password: Password


class RefreshIn(In):
    refresh_token: str = Field(min_length=1, max_length=512)


class AuthMePatch(In):
    name: Optional[str] = Field(None, max_length=200)


class PasswordChangeIn(In):
    current_password: Optional[Password] = None
    new_password: Password


class StatusOut(BaseModel):
    status: str


class AuthUserOut(BaseModel):
    id: uuid.UUID
    email: Optional[str]  # NULL for a phone-only profile
    name: Optional[str]
    email_verified: bool
    providers: list[str]
    avatar_url: Optional[str]
    phone: Optional[str] = None


class TokenPairOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: AuthUserOut
    new_profile: bool = False


class PersonTimelineRow(TransactionOut):
    source_labels: list[str] = []
    account_label: Optional[str] = None


class PersonMonthOut(BaseModel):
    month: str
    got_paise: int
    paid_paise: int
    count: int


class PersonTimelineTotals(BaseModel):
    got_paise: int
    paid_paise: int
    net_paise: int
    count: int


class PersonTimelineOut(BaseModel):
    items: list[PersonTimelineRow]
    total: int
    limit: int
    offset: int
    next_cursor: Optional[str] = None
    totals: PersonTimelineTotals
    months: list[PersonMonthOut]
