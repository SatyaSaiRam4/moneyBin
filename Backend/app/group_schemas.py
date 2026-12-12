"""Request/response schemas for groups, shared expenses and household mode (E01-E07, B12)."""

from __future__ import annotations

import uuid
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .schemas import InDateTime, Paise, UTCDateTime

GroupType = Literal["roommates", "trip", "event", "family", "other"]
GroupRole = Literal["owner", "admin", "member"]
SplitMethod = Literal["equal", "exact", "percent", "shares"]
Confirmation = Literal["pending", "confirmed", "disputed"]


class _In(BaseModel):
    model_config = ConfigDict(extra="forbid")


def _strip(v: Optional[str]) -> Optional[str]:
    if v is None:
        return v
    v = v.strip()
    if not v:
        raise ValueError("must not be empty")
    return v


def _icon(v: Optional[str]) -> Optional[str]:
    if v is None:
        return v
    v = v.strip().upper()
    if not (1 <= len(v) <= 2) or not v.isalnum() or not v.isascii():
        raise ValueError("icon_letter must be 1-2 letters or digits")
    return v


# ---------------- groups & members ----------------
class MemberIn(_In):
    display_name: str = Field(min_length=1, max_length=200)
    person_id: Optional[uuid.UUID] = None

    _n = field_validator("display_name")(_strip)


class MemberPatch(_In):
    display_name: Optional[str] = Field(None, min_length=1, max_length=200)
    role: Optional[Literal["admin", "member"]] = None

    _n = field_validator("display_name")(_strip)


class GroupIn(_In):
    name: str = Field(min_length=1, max_length=120)
    type: GroupType = "other"
    icon_letter: Optional[str] = None
    simplify_debts: bool = True
    monthly_budget_paise: Optional[Paise] = None
    members: list[MemberIn] = Field(default_factory=list, max_length=50)

    _n = field_validator("name")(_strip)
    _i = field_validator("icon_letter")(_icon)


class GroupPatch(_In):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    type: Optional[GroupType] = None
    icon_letter: Optional[str] = None
    simplify_debts: Optional[bool] = None
    monthly_budget_paise: Optional[Paise] = None
    archived: Optional[bool] = None

    _n = field_validator("name")(_strip)
    _i = field_validator("icon_letter")(_icon)


class MemberOut(BaseModel):
    id: uuid.UUID
    display_name: str
    role: GroupRole
    status: Literal["active", "removed"]
    is_registered: bool
    is_me: bool
    person_id: Optional[uuid.UUID] = None  # only shown to the group creator (it is their Person)
    joined_at: Optional[UTCDateTime] = None
    balance_paise: int = 0


class GroupOut(BaseModel):
    id: uuid.UUID
    name: str
    type: GroupType
    icon_letter: str
    currency: str
    simplify_debts: bool
    monthly_budget_paise: Optional[int]
    person_id: Optional[uuid.UUID] = None
    archived: bool
    archived_at: Optional[UTCDateTime]
    my_member_id: uuid.UUID
    my_role: GroupRole
    my_balance_paise: int
    member_count: int
    expense_count: int
    total_spend_paise: int
    pending_confirmation_count: int
    members: list[MemberOut]
    created_at: UTCDateTime
    updated_at: UTCDateTime


# ---------------- expenses ----------------
class SplitIn(_In):
    member_id: uuid.UUID
    # exact: paise; percent: basis points (100% = 10000); shares: share count; equal: ignored
    value: Optional[int] = Field(None, ge=0)


class PayerIn(_In):
    member_id: uuid.UUID
    amount_paise: Paise


class ExpenseIn(_In):
    description: str = Field(min_length=1, max_length=200)
    amount_paise: Optional[Paise] = None  # defaults to the linked transaction's amount
    occurred_at: Optional[InDateTime] = None
    category_name: Optional[str] = Field(None, max_length=100)
    note: Optional[str] = Field(None, max_length=2000)
    split_method: SplitMethod = "equal"
    splits: Optional[list[SplitIn]] = Field(None, max_length=50)  # default: every active member, equally
    payers: Optional[list[PayerIn]] = Field(None, max_length=50)  # default: you paid everything
    transaction_id: Optional[uuid.UUID] = None

    _n = field_validator("description")(_strip)


class ExpensePatch(_In):
    description: Optional[str] = Field(None, min_length=1, max_length=200)
    amount_paise: Optional[Paise] = None
    occurred_at: Optional[InDateTime] = None
    category_name: Optional[str] = Field(None, max_length=100)
    note: Optional[str] = Field(None, max_length=2000)
    split_method: Optional[SplitMethod] = None
    splits: Optional[list[SplitIn]] = Field(None, max_length=50)
    payers: Optional[list[PayerIn]] = Field(None, max_length=50)

    _n = field_validator("description")(_strip)


class DisputeIn(_In):
    reason: str = Field(min_length=1, max_length=500)

    _n = field_validator("reason")(_strip)


class ExpensePartOut(BaseModel):
    member_id: uuid.UUID
    member_name: str
    paid_paise: int
    owed_paise: int
    split_value: Optional[int]
    confirmation: Optional[Confirmation]
    dispute_reason: Optional[str]


class ExpenseOut(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    description: str
    category_name: Optional[str]
    amount_paise: int
    currency: str = "INR"
    occurred_at: UTCDateTime
    split_method: SplitMethod
    note: Optional[str]
    transaction_id: Optional[uuid.UUID]  # only shown to the expense creator (their ledger row)
    created_by_member_id: uuid.UUID
    created_by_name: str
    status: Confirmation
    my_confirmation: Optional[Confirmation]
    my_owed_paise: int
    my_paid_paise: int
    can_edit: bool
    deleted: bool
    parts: list[ExpensePartOut]
    created_at: UTCDateTime
    updated_at: UTCDateTime


# ---------------- settlements & balances ----------------
class SettlementIn(_In):
    from_member_id: uuid.UUID
    to_member_id: uuid.UUID
    amount_paise: Paise
    occurred_at: Optional[InDateTime] = None
    note: Optional[str] = Field(None, max_length=500)


class SettlementOut(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    from_member_id: uuid.UUID
    from_name: str
    to_member_id: uuid.UUID
    to_name: str
    amount_paise: int
    occurred_at: UTCDateTime
    note: Optional[str]
    created_by_member_id: uuid.UUID
    created_at: UTCDateTime


class MemberBalanceOut(BaseModel):
    member_id: uuid.UUID
    display_name: str
    is_me: bool
    paid_paise: int
    owed_paise: int
    settled_paid_paise: int
    settled_received_paise: int
    net_paise: int  # > 0: is owed money; < 0: owes money


class TransferOut(BaseModel):
    from_member_id: uuid.UUID
    from_name: str
    to_member_id: uuid.UUID
    to_name: str
    amount_paise: int


class BalancesOut(BaseModel):
    group_id: uuid.UUID
    simplified: bool
    my_net_paise: int
    members: list[MemberBalanceOut]
    transfers: list[TransferOut]


# ---------------- invites ----------------
class InviteIn(_In):
    member_id: Optional[uuid.UUID] = None  # bind the invite to this placeholder member
    role: Literal["admin", "member"] = "member"


class InviteOut(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    token: str
    url: str  # moneytrack://join/{token}
    web_url: str  # https fallback page
    member_id: Optional[uuid.UUID]
    member_name: Optional[str]
    role: Literal["admin", "member"]
    expires_at: UTCDateTime


class InvitePreviewOut(BaseModel):
    group_id: uuid.UUID
    group_name: str
    group_type: GroupType
    icon_letter: str
    invited_by: str
    member_name: Optional[str]
    member_count: int
    expires_at: UTCDateTime
    already_member: bool


class JoinIn(_In):
    token: str = Field(min_length=10, max_length=200)


# ---------------- activity, report, household ----------------
class ActivityOut(BaseModel):
    id: uuid.UUID
    action: str
    entity_type: str
    entity_id: Optional[uuid.UUID]
    summary: str
    actor_member_id: Optional[uuid.UUID]
    actor_name: Optional[str]
    details: Optional[dict[str, Any]]
    created_at: UTCDateTime


class ReportMemberRow(BaseModel):
    member_id: uuid.UUID
    display_name: str
    paid_paise: int
    owed_paise: int


class ReportCategoryRow(BaseModel):
    label: str
    total_paise: int
    count: int


class GroupReportOut(BaseModel):
    group_id: uuid.UUID
    from_: Optional[UTCDateTime] = Field(None, serialization_alias="from")
    to: Optional[UTCDateTime]
    total_spend_paise: int
    expense_count: int
    settlement_paise: int
    disputed_count: int
    by_member: list[ReportMemberRow]
    by_category: list[ReportCategoryRow]


class ShareTransactionIn(_In):
    transaction_id: uuid.UUID
    include_note: bool = False


class HouseholdItemOut(BaseModel):
    id: uuid.UUID
    transaction_id: Optional[uuid.UUID]  # only for your own shared rows
    member_id: uuid.UUID
    member_name: str
    is_mine: bool
    amount_paise: int
    direction: Literal["out", "in"]
    category_name: Optional[str]
    occurred_at: UTCDateTime
    note: Optional[str]  # only when the sharer chose to include it


class HouseholdMemberRow(BaseModel):
    member_id: uuid.UUID
    display_name: str
    total_paise: int


class HouseholdOut(BaseModel):
    group_id: uuid.UUID
    month: str
    period_from: UTCDateTime
    period_to: UTCDateTime
    budget_paise: Optional[int]
    spent_paise: int
    remaining_paise: Optional[int]
    group_expense_paise: int
    shared_paise: int
    by_member: list[HouseholdMemberRow]
    items: list[HouseholdItemOut]


class SharedLedgerIn(_In):
    person_id: uuid.UUID


class SharedLedgerOut(BaseModel):
    group: GroupOut
    invite: InviteOut
    created: bool


