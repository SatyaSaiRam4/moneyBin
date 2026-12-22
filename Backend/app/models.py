"""SQLAlchemy models. Every user-owned table carries ``owner_id`` (= ``users.id``; legacy Supabase ids also work)."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from typing import Any, Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, deferred, mapped_column, relationship

from connections import Base

# ---- enum values (stored as text, enforced with CHECK constraints) ----
DIRECTIONS = ("out", "in")
STATUSES = ("pending", "success", "failed", "reversed", "refunded")
KINDS = (
    "expense", "income", "self_transfer", "loan_given", "loan_taken",
    "repayment_received", "repayment_made", "gift_given", "gift_received",
    "shared_expense", "purchase", "refund", "investment", "card_payment",
    "fee", "unclassified",
)
SOURCES = ("manual", "notification", "csv_import", "pdf_import", "sms", "email", "receipt")
APP_SOURCES = ("phonepe", "gpay", "paytm", "bank", "cash", "other")
ACCOUNT_TYPES = ("bank", "wallet", "cash", "credit_card")
ACCOUNT_CONFIRMATION_STATES = ("confirmed", "pending", "rejected")
ACCOUNT_PROMPT_STATES = ("new", "later")
SOURCE_EVENT_STATES = ("unsure", "skipped", "ignored", "review")
OBLIGATION_DIRECTIONS = ("receivable", "payable")
OBLIGATION_STATES = ("open", "settled", "written_off", "disputed")
OBLIGATION_CATEGORIES = (
    "friend", "family", "business", "refund", "personal_loan", "shared_expense", "rent", "emi", "subscription",
    "card_bill", "electricity", "internet", "group_expense", "other",
)
IDENTITY_KINDS = ("upi_id", "bank_account", "phone", "name_alias")
QUESTION_KINDS = ("who", "purpose", "direction")
QUESTION_STATES = ("pending", "answered", "skipped")
MATCH_STATES = ("suggested", "confirmed", "rejected", "undone")
NOTIFICATION_TYPES = (
    "incoming_transaction", "outgoing_transaction", "unknown_counterparty", "missing_purpose", "new_bank_account",
    "possible_repayment", "collection_reminder", "upcoming_payment", "overdue_payment", "emi_reminder",
    "subscription_reminder", "bill_reminder", "group_suggestion", "group_repayment", "budget_alert",
    "goal_update", "tracking_problem", "sync_problem", "security_alert",
)
BUDGET_PERIODS = ("monthly", "weekly")
ALIAS_TYPES = ("upi_id", "name", "phone", "account")
CADENCES = ("monthly", "weekly", "yearly")
REFUND_STATES = ("expected", "received", "partial", "lost")
IMPORT_STATUSES = ("preview", "confirmed", "failed")
CONSENT_SCOPES = ("notification_capture", "analytics", "ai")
SUPPORT_TYPES = ("missing_payment", "bug", "feedback", "other")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _in(col: str, values: tuple[str, ...], name: str) -> CheckConstraint:
    vals = ", ".join(f"'{v}'" for v in values)
    return CheckConstraint(f"{col} IN ({vals})", name=name)


def _pk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def _owner() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), nullable=False, index=True)


def _created() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, server_default=text("now()"))


def _updated() -> Mapped[datetime]:
    return mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow, server_default=text("now()")
    )


class Profile(Base):
    __tablename__ = "profiles"
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, unique=True)
    email: Mapped[Optional[str]] = mapped_column(String(320))
    display_name: Mapped[Optional[str]] = mapped_column(String(200))
    locale: Mapped[str] = mapped_column(String(20), nullable=False, default="en-IN", server_default="en-IN")
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="Asia/Kolkata", server_default="Asia/Kolkata")
    preferences: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb"))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class Account(Base):
    __tablename__ = "accounts"
    __table_args__ = (
        _in("type", ACCOUNT_TYPES, "ck_accounts_type"),
        _in("confirmation_state", ACCOUNT_CONFIRMATION_STATES, "ck_accounts_confirmation_state"),
        CheckConstraint("prompt_state IS NULL OR prompt_state IN ('new', 'later')", name="ck_accounts_prompt_state"),
        Index("ix_accounts_owner_bank_suffix", "owner_id", "bank_code", "masked_suffix"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    type: Mapped[str] = mapped_column(String(20), nullable=False)
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    masked_number: Mapped[Optional[str]] = mapped_column(String(50))
    # Phase 1A: bank SMS capture. (bank_code, masked_suffix) is the matching key; the last digits alone
    # are never assumed unique. Detected accounts start "pending" until the user decides.
    bank_code: Mapped[Optional[str]] = mapped_column(String(20))
    masked_suffix: Mapped[Optional[str]] = mapped_column(String(6))
    nickname: Mapped[Optional[str]] = mapped_column(String(100))
    tracking_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=text("true"))
    last_txn_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    # balance as reported in the latest bank SMS (never a live balance)
    reported_balance_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    reported_balance_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    confirmation_state: Mapped[str] = mapped_column(String(20), nullable=False, default="confirmed",
                                                    server_default="confirmed")
    prompt_state: Mapped[Optional[str]] = mapped_column(String(10))
    source_device: Mapped[Optional[str]] = mapped_column(String(200))
    detected_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))

    @property
    def bank_name(self) -> Optional[str]:
        from .services.banks import bank_name
        return bank_name(self.bank_code) if self.bank_code else None
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="INR", server_default="INR")
    opening_balance_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0, server_default="0")
    # user-entered balance (net worth / forecast); credit_card = amount owed
    current_balance_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    balance_as_of: Mapped[Optional[date]] = mapped_column(Date)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class Category(Base):
    __tablename__ = "categories"
    __table_args__ = (UniqueConstraint("owner_id", "name", name="uq_categories_owner_name"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    icon: Mapped[Optional[str]] = mapped_column(String(100))
    color: Mapped[Optional[str]] = mapped_column(String(20))
    is_system: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class Person(Base):
    __tablename__ = "persons"
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    contact_ref: Mapped[Optional[str]] = mapped_column(String(200))
    note: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()

    aliases: Mapped[list["PersonAlias"]] = relationship(
        back_populates="person", cascade="all, delete-orphan", order_by="PersonAlias.created_at"
    )


class PersonAlias(Base):
    __tablename__ = "person_aliases"
    __table_args__ = (
        _in("alias_type", ALIAS_TYPES, "ck_person_aliases_type"),
        Index("ix_person_aliases_owner_value", "owner_id", "value"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    person_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("persons.id", ondelete="CASCADE"), nullable=False, index=True)
    alias_type: Mapped[str] = mapped_column(String(20), nullable=False)
    value: Mapped[str] = mapped_column(String(300), nullable=False)
    confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = _created()

    person: Mapped[Person] = relationship(back_populates="aliases")


class Import(Base):
    __tablename__ = "imports"
    __table_args__ = (_in("status", IMPORT_STATUSES, "ck_imports_status"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    filename: Mapped[str] = mapped_column(String(300), nullable=False)
    file_sha256: Mapped[Optional[str]] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="preview")
    row_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duplicate_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    mapping: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    # accuracy additions: failed-parse message, statement kind (csv|pdf), statement account
    error_message: Mapped[Optional[str]] = mapped_column(Text)
    source_type: Mapped[str] = mapped_column(String(10), nullable=False, default="csv", server_default="csv")
    account_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("accounts.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()

    rows: Mapped[list["ImportRow"]] = relationship(
        back_populates="import_", cascade="all, delete-orphan", order_by="ImportRow.row_number"
    )


class ImportRow(Base):
    __tablename__ = "import_rows"
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    import_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("imports.id", ondelete="CASCADE"), nullable=False, index=True)
    row_number: Mapped[int] = mapped_column(Integer, nullable=False)
    data: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    raw: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    error: Mapped[Optional[str]] = mapped_column(Text)
    duplicate_of_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("transactions.id", ondelete="SET NULL"))
    transaction_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("transactions.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = _created()

    import_: Mapped[Import] = relationship(back_populates="rows")


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_transactions_amount_positive"),
        _in("direction", DIRECTIONS, "ck_transactions_direction"),
        _in("status", STATUSES, "ck_transactions_status"),
        _in("kind", KINDS, "ck_transactions_kind"),
        _in("source", SOURCES, "ck_transactions_source"),
        CheckConstraint(
            "app_source IS NULL OR app_source IN ('phonepe', 'gpay', 'paytm', 'bank', 'cash', 'other')",
            name="ck_transactions_app_source",
        ),
        Index("ix_transactions_owner_occurred", "owner_id", "occurred_at"),
        Index("ix_transactions_owner_person_occurred", "owner_id", "person_id", "occurred_at"),
        Index("ix_transactions_owner_reference", "owner_id", "reference"),
        Index("uq_transactions_owner_client_id", "owner_id", "client_id", unique=True,
              postgresql_where=text("client_id IS NOT NULL")),
        # cross-device duplicate guard for captured payments: "<direction>:<normalized reference>"
        Index("uq_transactions_owner_ref_key", "owner_id", "ref_key", unique=True,
              postgresql_where=text("ref_key IS NOT NULL")),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    account_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("accounts.id", ondelete="SET NULL"))
    person_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("persons.id", ondelete="SET NULL"))
    category_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("categories.id", ondelete="SET NULL"))
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="INR", server_default="INR")
    direction: Mapped[str] = mapped_column(String(3), nullable=False)
    kind: Mapped[str] = mapped_column(String(30), nullable=False, default="unclassified")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="success")
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reference: Mapped[Optional[str]] = mapped_column(String(200))
    counterparty_raw: Mapped[Optional[str]] = mapped_column(String(500))
    note: Mapped[Optional[str]] = mapped_column(Text)
    source_memo: Mapped[Optional[str]] = mapped_column(Text)
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list, server_default=text("'{}'::text[]"))
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="manual")
    app_source: Mapped[Optional[str]] = mapped_column(String(20))
    needs_review: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    merged_into_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), index=True
    )
    duplicate_candidate_of_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL")
    )
    import_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("imports.id", ondelete="SET NULL"))
    # offline idempotency key (unique per owner when set) and self-transfer suggestion review state
    client_id: Mapped[Optional[str]] = mapped_column(String(100))
    transfer_review: Mapped[Optional[str]] = mapped_column(String(20))
    # Phase 1A capture details
    upi_id: Mapped[Optional[str]] = mapped_column(String(200))
    channel: Mapped[Optional[str]] = mapped_column(String(20))
    ref_key: Mapped[Optional[str]] = mapped_column(String(250))
    # the other leg of an automatically detected self-transfer
    transfer_peer_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("transactions.id", ondelete="SET NULL"))
    # Phase 2: what the payment was for (quick-pick or free text, asked as a "missing purpose" question)
    purpose: Mapped[Optional[str]] = mapped_column(String(100))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()

    person: Mapped[Optional[Person]] = relationship(foreign_keys=[person_id], lazy="joined")
    category: Mapped[Optional[Category]] = relationship(foreign_keys=[category_id], lazy="joined")
    splits: Mapped[list["TransactionSplit"]] = relationship(
        back_populates="transaction", cascade="all, delete-orphan", lazy="selectin", order_by="TransactionSplit.created_at"
    )
    sources: Mapped[list["TransactionSource"]] = relationship(
        back_populates="transaction", foreign_keys="TransactionSource.transaction_id",
        cascade="all, delete-orphan", passive_deletes=True,
    )


class SourceEvent(Base):
    __tablename__ = "source_events"
    __table_args__ = (
        UniqueConstraint("owner_id", "event_key", name="uq_source_events_owner_event_key"),
        CheckConstraint("state IS NULL OR state IN ('unsure', 'skipped', 'ignored', 'review')", name="ck_source_events_state"),
        Index("ix_source_events_owner_bank_suffix", "owner_id", "bank_code", "account_suffix"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    event_key: Mapped[str] = mapped_column(String(300), nullable=False)
    source: Mapped[str] = mapped_column(String(20), nullable=False)
    app_source: Mapped[Optional[str]] = mapped_column(String(20))
    package_name: Mapped[Optional[str]] = mapped_column(String(200))
    parser_version: Mapped[Optional[str]] = mapped_column(String(50))
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    transaction_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("transactions.id", ondelete="SET NULL"))
    # Phase 1A: account evidence for later assignment; state = why no transaction is linked
    # (unsure = direction unknown, skipped = account rejected / tracking off, ignored = user dismissed,
    # review = an alert about a transaction with no amount: a review item only)
    bank_code: Mapped[Optional[str]] = mapped_column(String(20))
    account_suffix: Mapped[Optional[str]] = mapped_column(String(6))
    state: Mapped[Optional[str]] = mapped_column(String(20))
    created_at: Mapped[datetime] = _created()


class TransactionSource(Base):
    __tablename__ = "transaction_sources"
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # the transaction this source was first attached to (used by unmerge)
    original_transaction_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL")
    )
    source: Mapped[str] = mapped_column(String(20), nullable=False)
    app_source: Mapped[Optional[str]] = mapped_column(String(20))
    reference: Mapped[Optional[str]] = mapped_column(String(200))
    source_event_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("source_events.id", ondelete="SET NULL"))
    import_row_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("import_rows.id", ondelete="SET NULL"))
    package_name: Mapped[Optional[str]] = mapped_column(String(200))
    sender_header: Mapped[Optional[str]] = mapped_column(String(50))
    # fields this source filled on the transaction (so "these are different" can undo them)
    enriched_fields: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = _created()

    transaction: Mapped[Transaction] = relationship(back_populates="sources", foreign_keys=[transaction_id])


class TransactionSplit(Base):
    __tablename__ = "transaction_splits"
    __table_args__ = (CheckConstraint("amount_paise > 0", name="ck_transaction_splits_amount_positive"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    category_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("categories.id", ondelete="SET NULL"))
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    note: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = _created()

    transaction: Mapped[Transaction] = relationship(back_populates="splits")


class Obligation(Base):
    __tablename__ = "obligations"
    __table_args__ = (
        CheckConstraint("principal_paise > 0", name="ck_obligations_principal_positive"),
        CheckConstraint("written_off_paise >= 0", name="ck_obligations_written_off_nonneg"),
        _in("direction", OBLIGATION_DIRECTIONS, "ck_obligations_direction"),
        _in("state", OBLIGATION_STATES, "ck_obligations_state"),
        CheckConstraint(
            "category IS NULL OR category IN (" + ", ".join(f"'{c}'" for c in OBLIGATION_CATEGORIES) + ")",
            name="ck_obligations_category"),
        Index("ix_obligations_owner_person", "owner_id", "person_id"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    person_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("persons.id", ondelete="CASCADE"), nullable=False)
    direction: Mapped[str] = mapped_column(String(20), nullable=False)
    principal_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    written_off_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0, server_default="0")
    due_date: Mapped[Optional[date]] = mapped_column(Date)
    state: Mapped[str] = mapped_column(String(20), nullable=False, default="open")
    note: Mapped[Optional[str]] = mapped_column(Text)
    origin_transaction_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), index=True
    )
    auto_created: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    # Phase 2: plain-word group shown on Money to receive / Money to pay (null = other)
    category: Mapped[Optional[str]] = mapped_column(String(30))
    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    # the other person's answer via a settlement share link: confirmed | disputed
    counterparty_status: Mapped[Optional[str]] = mapped_column(String(20))
    counterparty_note: Mapped[Optional[str]] = mapped_column(Text)
    counterparty_responded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()

    person: Mapped[Person] = relationship(lazy="joined")
    allocations: Mapped[list["SettlementAllocation"]] = relationship(
        back_populates="obligation", cascade="all, delete-orphan", lazy="selectin"
    )


class SettlementAllocation(Base):
    __tablename__ = "settlement_allocations"
    __table_args__ = (CheckConstraint("amount_paise > 0", name="ck_settlement_allocations_amount_positive"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    obligation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("obligations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # true when created explicitly via POST /obligations/{id}/settlements (kept across edits)
    manual: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = _created()

    obligation: Mapped[Obligation] = relationship(back_populates="allocations")


class Budget(Base):
    __tablename__ = "budgets"
    __table_args__ = (
        _in("period", BUDGET_PERIODS, "ck_budgets_period"),
        CheckConstraint("limit_paise > 0", name="ck_budgets_limit_positive"),
        CheckConstraint("alert_percent BETWEEN 1 AND 100", name="ck_budgets_alert_percent"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    period: Mapped[str] = mapped_column(String(20), nullable=False, default="monthly")
    category_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"))
    limit_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    alert_percent: Mapped[int] = mapped_column(Integer, nullable=False, default=80, server_default="80")
    rollover: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()

    category: Mapped[Optional[Category]] = relationship(lazy="joined")


class Goal(Base):
    __tablename__ = "goals"
    __table_args__ = (
        CheckConstraint("target_paise > 0", name="ck_goals_target_positive"),
        _in("goal_type", ("savings", "emergency", "sinking_fund"), "ck_goals_goal_type"),
        CheckConstraint("saved_paise >= 0", name="ck_goals_saved_nonneg"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    target_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    saved_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0, server_default="0")
    target_date: Mapped[Optional[date]] = mapped_column(Date)
    goal_type: Mapped[str] = mapped_column(String(20), nullable=False, default="savings", server_default="savings")
    monthly_contribution_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class RecurringItem(Base):
    __tablename__ = "recurring_items"
    __table_args__ = (
        _in("cadence", CADENCES, "ck_recurring_items_cadence"),
        _in("type", ("bill", "emi", "card_bill", "subscription"), "ck_recurring_items_type"),
        CheckConstraint("amount_paise > 0", name="ck_recurring_items_amount_positive"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    cadence: Mapped[str] = mapped_column(String(20), nullable=False, default="monthly")
    next_due: Mapped[date] = mapped_column(Date, nullable=False)
    category_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("categories.id", ondelete="SET NULL"))
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=text("true"))
    type: Mapped[str] = mapped_column(String(20), nullable=False, default="bill", server_default="bill")
    principal_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    tenure_months: Mapped[Optional[int]] = mapped_column(Integer)
    start_date: Mapped[Optional[date]] = mapped_column(Date)
    counterparty_key: Mapped[Optional[str]] = mapped_column(String(300))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class Refund(Base):
    __tablename__ = "refunds"
    __table_args__ = (
        _in("state", REFUND_STATES, "ck_refunds_state"),
        CheckConstraint("expected_paise > 0", name="ck_refunds_expected_positive"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    original_transaction_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False
    )
    expected_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    matched_transaction_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL")
    )
    state: Mapped[str] = mapped_column(String(20), nullable=False, default="expected")
    note: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class Consent(Base):
    __tablename__ = "consents"
    __table_args__ = (_in("scope", CONSENT_SCOPES, "ck_consents_scope"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    scope: Mapped[str] = mapped_column(String(40), nullable=False)
    granted: Mapped[bool] = mapped_column(Boolean, nullable=False)
    version: Mapped[str] = mapped_column(String(50), nullable=False)
    created_at: Mapped[datetime] = _created()


class DeviceToken(Base):
    """A phone signed in to a profile ("Your phones"), plus its optional push token.

    ``install_id`` is a random UUID made on the phone and kept in its secure store. One row per
    (profile, install). Capture (payment-notification upload) is bound to at most ONE profile per install
    (partial unique index on ``install_id`` where ``capture_enabled``). Rows are never deleted on revoke:
    ``revoked_at`` is set and ``authorized`` / ``capture_enabled`` turn off.
    """

    __tablename__ = "device_tokens"
    __table_args__ = (
        UniqueConstraint("owner_id", "token", name="uq_device_tokens_owner_token"),
        UniqueConstraint("owner_id", "install_id", name="uq_device_tokens_owner_install"),
        Index("uq_device_tokens_capture_install", "install_id", unique=True,
              postgresql_where=text("capture_enabled")),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    token: Mapped[Optional[str]] = mapped_column(String(500))  # push token (legacy rows always have one)
    platform: Mapped[str] = mapped_column(String(20), nullable=False)
    install_id: Mapped[Optional[str]] = mapped_column(String(64))
    model: Mapped[Optional[str]] = mapped_column(String(120))
    name: Mapped[Optional[str]] = mapped_column(String(80))
    first_seen_at: Mapped[datetime] = _created()
    last_seen_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    authorized: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=text("true"))
    capture_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False,
                                                  server_default=text("false"))
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class AuditEvent(Base):
    __tablename__ = "audit_events"
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    entity_type: Mapped[str] = mapped_column(String(50), nullable=False)
    entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    action: Mapped[str] = mapped_column(String(50), nullable=False)
    before: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    after: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = _created()


class SupportTicket(Base):
    __tablename__ = "support_tickets"
    __table_args__ = (_in("type", SUPPORT_TYPES, "ck_support_tickets_type"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    type: Mapped[str] = mapped_column(String(30), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    transaction_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("transactions.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="open", server_default="open")
    created_at: Mapped[datetime] = _created()


class DeletionRequest(Base):
    __tablename__ = "deletion_requests"
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="scheduled", server_default="scheduled")
    scheduled_for: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = _created()


# ---------------- authentication (backend-owned) ----------------
AUTH_CODE_PURPOSES = ("verify_email", "reset_password", "phone_login", "link_email", "link_phone", "reauth",
                      "phone_second_factor")
IDENTITY_PROVIDERS = ("google",)  # legacy user_identities (kept, read-only since Phase 1B)
AUTH_IDENTITY_PROVIDERS = ("google", "email", "phone")


class User(Base):
    """The primary profile. ``users.id`` is the ``owner_id`` used by every user-owned table.

    ``email`` is the primary email (NULL for a phone-only profile). Every way to sign in lives in
    ``auth_identities``; ``email`` mirrors the primary verified email identity.
    """

    __tablename__ = "users"
    __table_args__ = (CheckConstraint("email = lower(email)", name="ck_users_email_lower"),
                      CheckConstraint("plan IN ('free', 'premium')", name="ck_users_plan"))
    id: Mapped[uuid.UUID] = _pk()
    email: Mapped[Optional[str]] = mapped_column(String(320), unique=True)
    name: Mapped[Optional[str]] = mapped_column(String(200))
    password_hash: Mapped[Optional[str]] = mapped_column(String(255))
    plan: Mapped[str] = mapped_column(String(20), nullable=False, default="free", server_default=text("'free'"))
    email_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    avatar_url: Mapped[Optional[str]] = mapped_column(String(1000))
    failed_login_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    locked_until: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    legacy_identities: Mapped[list["UserIdentity"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", lazy="selectin")
    identities: Mapped[list["AuthIdentity"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", lazy="selectin",
        order_by="AuthIdentity.created_at")


class AuthIdentity(Base):
    """One way to sign in to a profile: a Google account (``sub``), an email or an E.164 phone number.

    (provider, subject) is globally unique, so an identity can never belong to two profiles.
    """

    __tablename__ = "auth_identities"
    __table_args__ = (
        UniqueConstraint("provider", "subject", name="uq_auth_identities_provider_subject"),
        _in("provider", AUTH_IDENTITY_PROVIDERS, "ck_auth_identities_provider"),
        Index("uq_auth_identities_primary", "user_id", "provider", unique=True,
              postgresql_where=text("is_primary")),
    )
    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String(20), nullable=False)
    subject: Mapped[str] = mapped_column(String(320), nullable=False)  # google sub / lower-case email / E.164
    email: Mapped[Optional[str]] = mapped_column(String(320))  # the Google account's email (display only)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = _created()  # "added_at"
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    # phone-only recovery of a profile that has other verified identities (cooling-off clock)
    recovery_requested_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    user: Mapped[User] = relationship(back_populates="identities")


class UserIdentity(Base):
    """Legacy (pre-1B) Google links. Backfilled into ``auth_identities``; no longer written."""

    __tablename__ = "user_identities"
    __table_args__ = (
        UniqueConstraint("provider", "provider_subject", name="uq_user_identities_provider_subject"),
        _in("provider", IDENTITY_PROVIDERS, "ck_user_identities_provider"),
    )
    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String(20), nullable=False)
    provider_subject: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()
    user: Mapped[User] = relationship(back_populates="legacy_identities")


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"
    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    family_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    replaced_by_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = _created()
    user_agent: Mapped[Optional[str]] = mapped_column(String(500))
    device_install_id: Mapped[Optional[str]] = mapped_column(String(64), index=True)


class AuthCode(Base):
    """One-time 6-digit codes (stored hashed). ``email`` holds the target: an email or an E.164 phone."""

    __tablename__ = "auth_codes"
    __table_args__ = (
        _in("purpose", AUTH_CODE_PURPOSES, "ck_auth_codes_purpose"),
        Index("ix_auth_codes_email_purpose_created", "email", "purpose", "created_at"),
    )
    id: Mapped[uuid.UUID] = _pk()
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    purpose: Mapped[str] = mapped_column(String(30), nullable=False)
    code_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    consumed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


# ---------------- AI assistant (F12 / C08) ----------------
AI_ROLES = ("user", "assistant")


class AiMessage(Base):
    """Short, user-deletable AI conversation history (no tool payloads are stored)."""

    __tablename__ = "ai_messages"
    __table_args__ = (
        _in("role", AI_ROLES, "ck_ai_messages_role"),
        Index("ix_ai_messages_owner_created", "owner_id", "created_at"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    conversation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    citations: Mapped[list[Any]] = mapped_column(JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb"))
    tools_used: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list,
                                                  server_default=text("'{}'::text[]"))
    meta: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict,
                                                 server_default=text("'{}'::jsonb"))
    created_at: Mapped[datetime] = _created()


class AiUsage(Base):
    """Per-user daily request counter for the AI cap. Holds counts only, never prompt text."""

    __tablename__ = "ai_usage"
    __table_args__ = (UniqueConstraint("owner_id", "day", name="uq_ai_usage_owner_day"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    day: Mapped[date] = mapped_column(Date, nullable=False)
    request_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    # Maya: tokens reported by the model (usageMetadata), summed per IST day. Counts only.
    prompt_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    output_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    updated_at: Mapped[datetime] = _updated()


MAYA_ACTION_STATUSES = ("proposed", "done", "cancelled", "failed")


class MayaAction(Base):
    """A change Maya proposed (confirm-before-mutate). Nothing is written to the user's money data until
    the user taps Yes and the app calls ``POST /v1/maya/actions/{id}/confirm`` with an idempotency key."""

    __tablename__ = "maya_actions"
    __table_args__ = (
        _in("status", MAYA_ACTION_STATUSES, "ck_maya_actions_status"),
        UniqueConstraint("owner_id", "idempotency_key", name="uq_maya_actions_owner_idem"),
        Index("ix_maya_actions_owner_created", "owner_id", "created_at"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    conversation_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))
    kind: Mapped[str] = mapped_column(String(40), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="proposed", server_default="proposed")
    idempotency_key: Mapped[Optional[str]] = mapped_column(String(100))
    result: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    decided_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


# ---------------- groups / shared expenses / household (E01-E07, B12) ----------------
# A group is visible only to its active members (group_members.user_id). ``groups.owner_id`` is the
# creator (kept for per-owner cleanup); authorization always goes through group_members.
GROUP_TYPES = ("roommates", "trip", "event", "family", "other")
GROUP_ROLES = ("owner", "admin", "member")
GROUP_MEMBER_STATUSES = ("active", "removed")
SPLIT_METHODS = ("equal", "exact", "percent", "shares")
CONFIRMATION_STATES = ("pending", "confirmed", "disputed")


class Group(Base):
    __tablename__ = "groups"
    __table_args__ = (
        _in("type", GROUP_TYPES, "ck_groups_type"),
        CheckConstraint("monthly_budget_paise IS NULL OR monthly_budget_paise > 0", name="ck_groups_budget_positive"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    type: Mapped[str] = mapped_column(String(20), nullable=False, default="other")
    icon_letter: Mapped[str] = mapped_column(String(2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="INR", server_default="INR")
    simplify_debts: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=text("true"))
    monthly_budget_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    # B12: a 2-member "shared ledger" created from one of the owner's persons
    person_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("persons.id", ondelete="SET NULL"))
    archived_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()

    members: Mapped[list["GroupMember"]] = relationship(
        back_populates="group", cascade="all, delete-orphan", lazy="selectin",
        order_by="GroupMember.created_at")


class GroupMember(Base):
    __tablename__ = "group_members"
    __table_args__ = (
        _in("role", GROUP_ROLES, "ck_group_members_role"),
        _in("status", GROUP_MEMBER_STATUSES, "ck_group_members_status"),
        Index("ix_group_members_user", "user_id"),
        Index("uq_group_members_group_user", "group_id", "user_id", unique=True,
              postgresql_where=text("user_id IS NOT NULL")),
    )
    id: Mapped[uuid.UUID] = _pk()
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))  # null = placeholder member
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    # the group creator's Person this placeholder stands for (only meaningful to that creator)
    person_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("persons.id", ondelete="SET NULL"))
    role: Mapped[str] = mapped_column(String(10), nullable=False, default="member")
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="active", server_default="active")
    joined_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()

    group: Mapped[Group] = relationship(back_populates="members")


class GroupExpense(Base):
    __tablename__ = "group_expenses"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_group_expenses_amount_positive"),
        _in("split_method", SPLIT_METHODS, "ck_group_expenses_split_method"),
        Index("ix_group_expenses_group_occurred", "group_id", "occurred_at"),
        UniqueConstraint("transaction_id", name="uq_group_expenses_transaction"),
    )
    id: Mapped[uuid.UUID] = _pk()
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), nullable=False)
    created_by_member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("group_members.id", ondelete="CASCADE"), nullable=False)
    description: Mapped[str] = mapped_column(String(200), nullable=False)
    category_name: Mapped[Optional[str]] = mapped_column(String(100))
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    split_method: Mapped[str] = mapped_column(String(10), nullable=False, default="equal")
    note: Mapped[Optional[str]] = mapped_column(Text)
    # E03: the creator's own ledger transaction this expense came from (creator paid it)
    transaction_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("transactions.id", ondelete="SET NULL"))
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()

    parts: Mapped[list["GroupExpensePart"]] = relationship(
        back_populates="expense", cascade="all, delete-orphan", lazy="selectin",
        order_by="GroupExpensePart.position")


class GroupExpensePart(Base):
    """One row per involved member: what they paid and what they owe for an expense."""

    __tablename__ = "group_expense_parts"
    __table_args__ = (
        CheckConstraint("paid_paise >= 0 AND owed_paise >= 0", name="ck_group_expense_parts_nonneg"),
        CheckConstraint("confirmation IS NULL OR confirmation IN ('pending', 'confirmed', 'disputed')",
                        name="ck_group_expense_parts_confirmation"),
        UniqueConstraint("expense_id", "member_id", name="uq_group_expense_parts_expense_member"),
    )
    id: Mapped[uuid.UUID] = _pk()
    expense_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("group_expenses.id", ondelete="CASCADE"), nullable=False, index=True)
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("group_members.id", ondelete="CASCADE"), nullable=False, index=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    paid_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    owed_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    # input for the split: exact paise, percent in basis points, or share count (null for equal)
    split_value: Mapped[Optional[int]] = mapped_column(BigInteger)
    # null = no confirmation needed (creator or placeholder member)
    confirmation: Mapped[Optional[str]] = mapped_column(String(10))
    dispute_reason: Mapped[Optional[str]] = mapped_column(Text)

    expense: Mapped[GroupExpense] = relationship(back_populates="parts")


class GroupSettlement(Base):
    __tablename__ = "group_settlements"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_group_settlements_amount_positive"),
        CheckConstraint("from_member_id <> to_member_id", name="ck_group_settlements_distinct"),
    )
    id: Mapped[uuid.UUID] = _pk()
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True)
    from_member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("group_members.id", ondelete="CASCADE"), nullable=False)
    to_member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("group_members.id", ondelete="CASCADE"), nullable=False)
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    note: Mapped[Optional[str]] = mapped_column(Text)
    created_by_member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("group_members.id", ondelete="CASCADE"), nullable=False)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class GroupInvite(Base):
    __tablename__ = "group_invites"
    __table_args__ = (_in("role", GROUP_ROLES[1:], "ck_group_invites_role"),)
    id: Mapped[uuid.UUID] = _pk()
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True)
    member_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("group_members.id", ondelete="CASCADE"))
    role: Mapped[str] = mapped_column(String(10), nullable=False, default="member")
    created_by_member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("group_members.id", ondelete="CASCADE"), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    accepted_by_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))
    accepted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class GroupActivity(Base):
    """Append-only audit trail per group (shown as the activity feed)."""

    __tablename__ = "group_activity"
    __table_args__ = (Index("ix_group_activity_group_created", "group_id", "created_at"),)
    id: Mapped[uuid.UUID] = _pk()
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), nullable=False)
    actor_member_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("group_members.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(30), nullable=False)
    entity_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))
    summary: Mapped[str] = mapped_column(String(500), nullable=False)
    details: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = _created()


class GroupSharedTransaction(Base):
    """E06: a member's personal transaction shared read-only with a household (family) group."""

    __tablename__ = "group_shared_transactions"
    __table_args__ = (UniqueConstraint("group_id", "transaction_id", name="uq_group_shared_transactions"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()  # the sharing user (= transaction owner)
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True)
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("group_members.id", ondelete="CASCADE"), nullable=False)
    transaction_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False)
    include_note: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = _created()


# ---------------- insights & planning ----------------
INCOME_MODES = ("regular", "irregular")
INSIGHT_MARK_KINDS = ("leak", "subscription")
INSIGHT_VERDICTS = ("avoidable", "fine", "dismissed")


class CategoryRule(Base):
    """Learned counterparty -> category mapping (one row per key+category, counts confirmations)."""

    __tablename__ = "category_rules"
    __table_args__ = (
        UniqueConstraint("owner_id", "counterparty_key", "category_id", name="uq_category_rules_owner_key_category"),
        CheckConstraint("confirmations >= 1", name="ck_category_rules_confirmations_positive"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    counterparty_key: Mapped[str] = mapped_column(String(300), nullable=False)
    label: Mapped[str] = mapped_column(String(300), nullable=False)
    category_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"), nullable=False)
    confirmations: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default=text("1"))
    last_confirmed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()

    category: Mapped[Category] = relationship(lazy="joined")


class PlanningSettings(Base):
    __tablename__ = "planning_settings"
    __table_args__ = (
        CheckConstraint("salary_day IS NULL OR salary_day BETWEEN 1 AND 31", name="ck_planning_settings_salary_day"),
        CheckConstraint("emergency_months BETWEEN 1 AND 24", name="ck_planning_settings_emergency_months"),
        _in("income_mode", INCOME_MODES, "ck_planning_settings_income_mode"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, unique=True)
    salary_day: Mapped[Optional[int]] = mapped_column(Integer)
    use_salary_cycle: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    income_mode: Mapped[str] = mapped_column(String(20), nullable=False, default="regular", server_default="regular")
    emergency_months: Mapped[int] = mapped_column(Integer, nullable=False, default=6, server_default=text("6"))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class InsightMark(Base):
    """User verdicts on insights: money leaks (avoidable/fine) and dismissed subscription suggestions."""

    __tablename__ = "insight_marks"
    __table_args__ = (
        UniqueConstraint("owner_id", "kind", "key", name="uq_insight_marks_owner_kind_key"),
        _in("kind", INSIGHT_MARK_KINDS, "ck_insight_marks_kind"),
        _in("verdict", INSIGHT_VERDICTS, "ck_insight_marks_verdict"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    key: Mapped[str] = mapped_column(String(300), nullable=False)
    verdict: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


# ---------------- accuracy / privacy ----------------
class PersonMerge(Base):
    """A person merge, recorded so it can be undone (B05)."""

    __tablename__ = "person_merges"
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    kept_person_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), nullable=False, index=True)
    merged_person_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    # {display_name, contact_ref, note, created_at, aliases:[{alias_type, value, confirmed}]}
    merged_person: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    moved_transaction_ids: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    moved_obligation_ids: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    added_alias_ids: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    kept_fields: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    undone_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class ShareLink(Base):
    """Read-only settlement summary link for one person (B11). Only the token hash is stored."""

    __tablename__ = "share_links"
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    person_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("persons.id", ondelete="CASCADE"), nullable=False,
                                                 index=True)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    response: Mapped[Optional[str]] = mapped_column(String(20))
    response_note: Mapped[Optional[str]] = mapped_column(Text)
    responded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


# ---------------- receipts & voice notes (A16 / C06 / F14) ----------------
ATTACHMENT_KINDS = ("receipt", "voice")


class Attachment(Base):
    """An encrypted receipt photo or voice note. ``ciphertext`` is AES-256-GCM (see services/attachments);
    it is deferred so metadata queries never load the blob."""

    __tablename__ = "attachments"
    __table_args__ = (
        _in("kind", ATTACHMENT_KINDS, "ck_attachments_kind"),
        CheckConstraint("size_bytes > 0", name="ck_attachments_size_positive"),
        Index("ix_attachments_owner_created", "owner_id", "created_at"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    transaction_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), index=True)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(40), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)  # plaintext size (counts toward quota)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)  # of the plaintext
    key_version: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    nonce: Mapped[bytes] = deferred(mapped_column(LargeBinary, nullable=False))
    ciphertext: Mapped[bytes] = deferred(mapped_column(LargeBinary, nullable=False))
    # 320 px JPEG thumbnail for receipts (same key, AAD "<owner>:<id>:thumb"); NULL for voice notes and old rows
    thumb_nonce: Mapped[Optional[bytes]] = deferred(mapped_column(LargeBinary))
    thumb_ciphertext: Mapped[Optional[bytes]] = deferred(mapped_column(LargeBinary))
    ocr_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    transcript: Mapped[Optional[str]] = mapped_column(Text)
    duration_ms: Mapped[Optional[int]] = mapped_column(Integer)
    retention_months: Mapped[Optional[int]] = mapped_column(SmallInteger)
    retention_until: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), index=True)
    created_at: Mapped[datetime] = _created()


# ---------------- Smart Cart (feature REMOVED 19 Dec 2026; these tables/models are kept so old rows survive) ----------------
# A cart is an ESTIMATE, never an expense: carts/items live in their own tables and are never read by any
# spending total. Only the payment a completed cart is linked to (a normal transaction) counts.
CART_STATUSES = ("active", "completed", "cancelled")
CART_UNITS = ("pc", "kg", "l")
CART_PRICE_SOURCES = ("manual", "mrp_scan", "shelf_scan", "last_price", "receipt", "store", "offer")
CART_ENTRY_MODES = ("classic", "calculator", "voice", "scan", "bill")
BARCODE_FORMATS = ("ean_13", "ean_8", "upc_a", "upc_e", "code_128", "qr", "unknown")


class Cart(Base):
    """A shopping session. ``id`` is generated on the phone (offline-first, idempotent PUT)."""

    __tablename__ = "carts"
    __table_args__ = (
        _in("status", CART_STATUSES, "ck_carts_status"),
        CheckConstraint("entry_mode IS NULL OR entry_mode IN ('classic', 'calculator', 'voice', 'scan', 'bill')",
                        name="ck_carts_entry_mode"),
        CheckConstraint("budget_paise IS NULL OR budget_paise > 0", name="ck_carts_budget_positive"),
        CheckConstraint("warn_percent BETWEEN 50 AND 100", name="ck_carts_warn_percent"),
        Index("ix_carts_owner_status_started", "owner_id", "status", "started_at"),
        # a payment can settle at most one cart (no double counting across carts)
        Index("uq_carts_transaction", "transaction_id", unique=True,
              postgresql_where=text("transaction_id IS NOT NULL")),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    store_name: Mapped[Optional[str]] = mapped_column(String(200))
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="INR", server_default="INR")
    budget_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    warn_percent: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=80, server_default="80")
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="active", server_default="active")
    note: Mapped[Optional[str]] = mapped_column(Text)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    # server-computed from the live items (the Smart Cart code was removed 19 Dec 2026; these tables are kept)
    estimated_total_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0, server_default="0")
    item_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    transaction_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("transactions.id", ondelete="SET NULL"))
    # bill reconciliation (receipt OCR on the phone; the photo lives in the attachments vault)
    bill_total_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    bill_attachment_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("attachments.id", ondelete="SET NULL"))
    # Smart Shopping upgrade: how the cart was started, bill-level offers, and what the scanned bill said
    entry_mode: Mapped[Optional[str]] = mapped_column(String(12))
    bill_offers: Mapped[Optional[list[Any]]] = mapped_column(JSONB)
    bill_date: Mapped[Optional[date]] = mapped_column(Date)
    bill_tax_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    bill_discount_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    # offline sync: last-writer-wins on the phone's clock; version bumps on every applied change
    client_updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()

    items: Mapped[list["CartItem"]] = relationship(
        back_populates="cart", cascade="all, delete-orphan", passive_deletes=True,
        order_by=lambda: [CartItem.position, CartItem.created_at])


class CartItem(Base):
    __tablename__ = "cart_items"
    __table_args__ = (
        _in("unit", CART_UNITS, "ck_cart_items_unit"),
        CheckConstraint("qty_milli > 0 AND qty_milli <= 1000000", name="ck_cart_items_qty"),
        CheckConstraint("unit <> 'pc' OR qty_milli % 1000 = 0", name="ck_cart_items_whole_pieces"),
        CheckConstraint("unit_price_paise IS NULL OR unit_price_paise >= 0", name="ck_cart_items_price"),
        CheckConstraint("discount_paise IS NULL OR discount_bps IS NULL", name="ck_cart_items_one_discount"),
        CheckConstraint("gst_bps BETWEEN 0 AND 2800", name="ck_cart_items_gst"),
        CheckConstraint("receipt_total_paise IS NULL OR receipt_total_paise >= 0", name="ck_cart_items_receipt"),
        CheckConstraint(
            "price_source IS NULL OR price_source IN ('manual', 'mrp_scan', 'shelf_scan', 'last_price', 'receipt', "
            "'store', 'offer')",
            name="ck_cart_items_price_source"),
        Index("ix_cart_items_cart_position", "cart_id", "position"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    cart_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("carts.id", ondelete="CASCADE"), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    barcode: Mapped[Optional[str]] = mapped_column(String(64))
    barcode_format: Mapped[Optional[str]] = mapped_column(String(12))
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    brand: Mapped[Optional[str]] = mapped_column(String(200))
    unit: Mapped[str] = mapped_column(String(3), nullable=False, default="pc", server_default="pc")
    qty_milli: Mapped[int] = mapped_column(Integer, nullable=False, default=1000, server_default="1000")
    unit_price_paise: Mapped[Optional[int]] = mapped_column(BigInteger)  # NULL = price not known yet
    mrp_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    discount_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    discount_bps: Mapped[Optional[int]] = mapped_column(Integer)
    tax_inclusive: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=text("true"))
    gst_bps: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0, server_default="0")
    price_source: Mapped[Optional[str]] = mapped_column(String(12))
    # Smart Shopping upgrade: the line as printed on the bill (wins over every other price) and one offer
    receipt_total_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    offer: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    line_total_paise: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0, server_default="0")
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))  # soft delete (undo)
    client_updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()

    cart: Mapped[Cart] = relationship(back_populates="items")


class Product(Base):
    """Shared cache of public product metadata from Open Food Facts (no user data, so no owner_id).

    Holds name / brand / pack size / image only, never a price. ``found = false`` rows cache misses.
    """

    __tablename__ = "products"
    barcode: Mapped[str] = mapped_column(String(14), primary_key=True)  # normalised GTIN-13 / EAN-8
    found: Mapped[bool] = mapped_column(Boolean, nullable=False)
    name: Mapped[Optional[str]] = mapped_column(String(200))
    brand: Mapped[Optional[str]] = mapped_column(String(200))
    quantity_text: Mapped[Optional[str]] = mapped_column(String(60))
    image_url: Mapped[Optional[str]] = mapped_column(String(500))
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="openfoodfacts")
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)


class UserProduct(Base):
    """A product this user confirmed in a cart: their own name, unit and last price (pre-fills rescans)."""

    __tablename__ = "user_products"
    __table_args__ = (
        UniqueConstraint("owner_id", "product_key", name="uq_user_products_owner_key"),
        _in("unit", CART_UNITS, "ck_user_products_unit"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    product_key: Mapped[str] = mapped_column(String(220), nullable=False)  # "b:<barcode>" or "n:<name>"
    barcode: Mapped[Optional[str]] = mapped_column(String(64))
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    brand: Mapped[Optional[str]] = mapped_column(String(200))
    unit: Mapped[str] = mapped_column(String(3), nullable=False, default="pc", server_default="pc")
    last_price_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    last_mrp_paise: Mapped[Optional[int]] = mapped_column(BigInteger)
    last_store: Mapped[Optional[str]] = mapped_column(String(200))
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class PriceHistory(Base):
    """One row per priced item of a completed cart: what this user paid, where and when."""

    __tablename__ = "price_history"
    __table_args__ = (
        Index("ix_price_history_owner_key_observed", "owner_id", "product_key", "observed_at"),
        _in("unit", CART_UNITS, "ck_price_history_unit"),
        CheckConstraint("unit_price_paise >= 0", name="ck_price_history_price"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    product_key: Mapped[str] = mapped_column(String(220), nullable=False)
    barcode: Mapped[Optional[str]] = mapped_column(String(64))
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    store_name: Mapped[Optional[str]] = mapped_column(String(200))
    unit: Mapped[str] = mapped_column(String(3), nullable=False)
    unit_price_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    qty_milli: Mapped[int] = mapped_column(Integer, nullable=False)
    cart_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("carts.id", ondelete="SET NULL"), index=True)
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = _created()


# ---------------- Phase 2: identities, questions, repayment matches, notifications ----------------
class PersonIdentity(Base):
    """A payment identity the user CONFIRMED belongs to one person. One identity -> exactly one person."""

    __tablename__ = "person_identities"
    __table_args__ = (
        _in("kind", IDENTITY_KINDS, "ck_person_identities_kind"),
        UniqueConstraint("owner_id", "kind", "value", name="uq_person_identities_owner_kind_value"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    person_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    value: Mapped[str] = mapped_column(String(300), nullable=False)  # normalised
    bank_code: Mapped[Optional[str]] = mapped_column(String(20))
    confirmed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    source: Mapped[str] = mapped_column(String(30), nullable=False, default="manual")  # manual | answer | migrated
    created_at: Mapped[datetime] = _created()


class PendingQuestion(Base):
    """"Needs your answer": who sent/received a payment, what it was for, or which way it went."""

    __tablename__ = "pending_questions"
    __table_args__ = (
        _in("kind", QUESTION_KINDS, "ck_pending_questions_kind"),
        _in("state", QUESTION_STATES, "ck_pending_questions_state"),
        Index("uq_pending_questions_tx_kind", "owner_id", "transaction_id", "kind", unique=True,
              postgresql_where=text("transaction_id IS NOT NULL")),
        Index("uq_pending_questions_event_kind", "owner_id", "source_event_id", "kind", unique=True,
              postgresql_where=text("source_event_id IS NOT NULL")),
        Index("ix_pending_questions_owner_state", "owner_id", "state", "created_at"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    transaction_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("transactions.id", ondelete="CASCADE"))
    source_event_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("source_events.id", ondelete="CASCADE"))
    state: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    reminders_sent: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    last_reminded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    answer: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    answered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class RepaymentMatch(Base):
    """A suggested (then confirmed / rejected / undone) link between a payment and an open obligation."""

    __tablename__ = "repayment_matches"
    __table_args__ = (
        _in("state", MATCH_STATES, "ck_repayment_matches_state"),
        CheckConstraint("amount_paise > 0", name="ck_repayment_matches_amount_positive"),
        UniqueConstraint("transaction_id", "obligation_id", name="uq_repayment_matches_tx_obligation"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False, index=True)
    obligation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("obligations.id", ondelete="CASCADE"), nullable=False, index=True)
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    state: Mapped[str] = mapped_column(String(20), nullable=False, default="suggested")
    allocation_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("settlement_allocations.id", ondelete="SET NULL"))
    # the transaction's kind before the match turned it into a repayment (restored on undo)
    prev_kind: Mapped[Optional[str]] = mapped_column(String(30))
    created_at: Mapped[datetime] = _created()
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (
        _in("type", NOTIFICATION_TYPES, "ck_notifications_type"),
        UniqueConstraint("owner_id", "dedupe_key", name="uq_notifications_owner_dedupe"),
        Index("ix_notifications_owner_created", "owner_id", "created_at"),
    )
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    type: Mapped[str] = mapped_column(String(30), nullable=False)
    title_key: Mapped[str] = mapped_column(String(80), nullable=False)
    body_key: Mapped[str] = mapped_column(String(80), nullable=False)
    params: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    entity_type: Mapped[Optional[str]] = mapped_column(String(30))
    entity_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))
    dedupe_key: Mapped[str] = mapped_column(String(200), nullable=False)
    # none | needed | done | rejected  (needed = waiting for an answer / confirmation)
    action_state: Mapped[str] = mapped_column(String(10), nullable=False, default="none", server_default="none")
    created_at: Mapped[datetime] = _created()
    read_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class NotificationPref(Base):
    __tablename__ = "notification_prefs"
    __table_args__ = (UniqueConstraint("owner_id", "type", name="uq_notification_prefs_owner_type"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    type: Mapped[str] = mapped_column(String(30), nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=text("true"))


class NotificationSettings(Base):
    __tablename__ = "notification_settings"
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, unique=True)
    purpose_reminder_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=3, server_default="3")
    updated_at: Mapped[datetime] = _updated()


# ---- Bank SMS-alert policies (versioned, global) and the banks a profile uses ----
BANK_POLICY_STATUSES = ("verified", "rbi_fallback", "unconfirmed")


class BankPolicySet(Base):
    """One published version of the whole policy set. The newest version is the current one."""
    __tablename__ = "bank_policy_sets"
    version: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    published_at: Mapped[datetime] = _created()
    note: Mapped[Optional[str]] = mapped_column(String(300))


class BankPolicy(Base):
    """A bank's SMS-alert limits in one policy-set version. Money is integer paise; "above" = strictly greater."""
    __tablename__ = "bank_policies"
    __table_args__ = (
        UniqueConstraint("policy_set_version", "bank_id", name="uq_bank_policies_version_bank"),
        _in("status", BANK_POLICY_STATUSES, "ck_bank_policies_status"),
        CheckConstraint("out_threshold_paise >= 0 AND in_threshold_paise >= 0", name="ck_bank_policies_thresholds"),
    )
    id: Mapped[uuid.UUID] = _pk()
    policy_set_version: Mapped[int] = mapped_column(
        Integer, ForeignKey("bank_policy_sets.version", ondelete="CASCADE"), nullable=False, index=True)
    bank_id: Mapped[str] = mapped_column(String(30), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    short_names: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list,
                                                   server_default=text("'{}'::text[]"))
    kind: Mapped[str] = mapped_column(String(30), nullable=False, default="other", server_default="other")
    products: Mapped[list[Any]] = mapped_column(JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb"))
    out_threshold_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    in_threshold_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    effective_date: Mapped[Optional[date]] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(15), nullable=False)
    source_note: Mapped[Optional[str]] = mapped_column(Text)


class UserBank(Base):
    __tablename__ = "user_banks"
    __table_args__ = (UniqueConstraint("owner_id", "bank_id", name="uq_user_banks_owner_bank"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = _owner()
    bank_id: Mapped[str] = mapped_column(String(30), nullable=False)
    selected_at: Mapped[datetime] = _created()


# ---------------- performance indexes (docs/OPTIMISATION.md) ----------------
# Kept together here (bound to the columns, so each lands in its table's metadata) to stay clear of the
# model classes other work edits. Partial "IS NOT NULL" indexes cost almost nothing for mostly-NULL columns.
# Foreign keys without an index make every parent delete (a transaction, a person, an event) scan the child.
Index("ix_source_events_transaction", SourceEvent.transaction_id,
      postgresql_where=SourceEvent.transaction_id.is_not(None))
Index("ix_transaction_sources_source_event", TransactionSource.source_event_id,
      postgresql_where=TransactionSource.source_event_id.is_not(None))
Index("ix_transaction_sources_original_tx", TransactionSource.original_transaction_id,
      postgresql_where=TransactionSource.original_transaction_id.is_not(None))
Index("ix_pending_questions_transaction", PendingQuestion.transaction_id,
      postgresql_where=PendingQuestion.transaction_id.is_not(None))
Index("ix_pending_questions_source_event", PendingQuestion.source_event_id,
      postgresql_where=PendingQuestion.source_event_id.is_not(None))
Index("ix_transactions_person", Transaction.person_id, postgresql_where=Transaction.person_id.is_not(None))
Index("ix_transactions_duplicate_of", Transaction.duplicate_candidate_of_id,
      postgresql_where=Transaction.duplicate_candidate_of_id.is_not(None))
Index("ix_transactions_transfer_peer", Transaction.transfer_peer_id,
      postgresql_where=Transaction.transfer_peer_id.is_not(None))
# find-or-create person by name (services/common.py person_by_name): lower(collapsed-spaces(trim(name)))
Index("ix_persons_owner_norm_name", Person.owner_id,
      func.lower(func.regexp_replace(func.btrim(Person.display_name), r"\s+", " ", "g")))
# open / unread notifications (badge count, "needs your answer" sweeps) without reading resolved history
Index("ix_notifications_owner_open", Notification.owner_id, Notification.created_at,
      postgresql_where=Notification.resolved_at.is_(None))
Index("ix_notifications_owner_unread", Notification.owner_id, postgresql_where=Notification.read_at.is_(None))
# TTL clean-up of Maya proposals that were never answered (services/maintenance.py)
Index("ix_maya_actions_expires", MayaAction.expires_at)
