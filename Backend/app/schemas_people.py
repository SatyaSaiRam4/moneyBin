"""Request schemas for Phase 2 (questions, notifications, identities, money lists)."""

from __future__ import annotations

import uuid
from typing import Literal, Optional

from pydantic import BaseModel, Field

from .schemas import In, Paise

IdentityKind = Literal["upi_id", "bank_account", "phone", "name_alias"]


class BankAccountIn(In):
    bank_code: Optional[str] = Field(None, max_length=20)
    suffix: str = Field(min_length=3, max_length=12)


class AnswerIn(In):
    person_id: Optional[uuid.UUID] = None
    new_person_name: Optional[str] = Field(None, max_length=200)
    purpose: Optional[str] = Field(None, max_length=100)
    direction: Optional[Literal["in", "out"]] = None
    bank_account: Optional[BankAccountIn] = None
    # guard against a stale list: the answer is refused unless the question belongs to this payment
    transaction_id: Optional[uuid.UUID] = None


class AnswerItemIn(AnswerIn):
    question_id: uuid.UUID
    skip: bool = False


class AnswerManyIn(In):
    items: list[AnswerItemIn] = Field(max_length=100)


class IdentityIn(In):
    kind: IdentityKind
    value: str = Field(min_length=1, max_length=300)
    bank_code: Optional[str] = Field(None, max_length=20)


class NotificationActionIn(AnswerIn):
    action: Literal["confirm", "reject", "answer", "skip", "dismiss"]
    amount_paise: Optional[Paise] = None


class PrefsIn(In):
    types: dict[str, bool] = {}
    purpose_reminder_limit: Optional[int] = Field(None, ge=0, le=30)


class ConfirmMatchIn(In):
    amount_paise: Optional[Paise] = None
