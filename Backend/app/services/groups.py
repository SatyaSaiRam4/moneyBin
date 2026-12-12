"""Groups: membership/authorization, balances, invites, activity log, and the personal-share hook.

Authorization model: a group is visible only to users with an ACTIVE ``group_members`` row
(``user_id`` = the caller). Anyone else gets 404 (no existence leak). Within a group, role checks
(owner/admin/member) raise 403.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Iterable, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..errors import AppError, not_found
from ..models import (
    Group, GroupActivity, GroupExpense, GroupInvite, GroupMember, GroupSettlement, Profile, User,
)
from . import splits
from .tokens import jwt_secret

INVITE_TTL = timedelta(days=14)
ADMIN_ROLES = ("owner", "admin")


def forbidden(message: str) -> AppError:
    return AppError(403, "forbidden", message)


def now() -> datetime:
    return datetime.now(timezone.utc)


# ---------------- membership / authorization ----------------
def membership(db: Session, group_id: uuid.UUID, user_id: uuid.UUID) -> tuple[Group, GroupMember]:
    """The caller's active membership, or 404 'group not found' for non-members."""
    me = db.execute(select(GroupMember).where(
        GroupMember.group_id == group_id, GroupMember.user_id == user_id, GroupMember.status == "active",
    )).scalar_one_or_none()
    if me is None:
        raise not_found("group")
    return me.group, me


def require_admin(me: GroupMember, action: str = "do this") -> None:
    if me.role not in ADMIN_ROLES:
        raise forbidden(f"only the group owner or an admin can {action}")


def require_open(group: Group) -> None:
    if group.archived_at is not None:
        raise AppError(409, "conflict", "group is archived; unarchive it first")


def member_in_group(group: Group, member_id: uuid.UUID, active_only: bool = True) -> GroupMember:
    for m in group.members:
        if m.id == member_id and (m.status == "active" or not active_only):
            return m
    raise not_found("member")


def user_display_name(db: Session, user_id: uuid.UUID) -> str:
    user = db.get(User, user_id)
    if user is not None and user.name:
        return user.name
    profile = db.execute(select(Profile).where(Profile.owner_id == user_id)).scalar_one_or_none()
    if profile is not None and profile.display_name:
        return profile.display_name
    email = (user.email if user else None) or (profile.email if profile else None)
    if email:
        return email.split("@", 1)[0]
    return "Member"


def my_groups(db: Session, user_id: uuid.UUID) -> list[tuple[Group, GroupMember]]:
    rows = db.execute(select(GroupMember).where(
        GroupMember.user_id == user_id, GroupMember.status == "active")).scalars().all()
    return [(m.group, m) for m in rows]


# ---------------- activity log ----------------
def log(db: Session, group: Group, actor: Optional[GroupMember], action: str, entity_type: str,
        entity_id: Optional[uuid.UUID], summary: str, details: Optional[dict[str, Any]] = None) -> None:
    db.add(GroupActivity(group_id=group.id, actor_member_id=actor.id if actor else None, action=action,
                         entity_type=entity_type, entity_id=entity_id, summary=summary[:500], details=details))


# ---------------- expenses & balances ----------------
def active_expenses(db: Session, group_id: uuid.UUID) -> list[GroupExpense]:
    return list(db.execute(select(GroupExpense).where(
        GroupExpense.group_id == group_id, GroupExpense.deleted_at.is_(None),
    ).order_by(GroupExpense.occurred_at.desc(), GroupExpense.created_at.desc())).scalars())


def active_settlements(db: Session, group_id: uuid.UUID) -> list[GroupSettlement]:
    return list(db.execute(select(GroupSettlement).where(
        GroupSettlement.group_id == group_id, GroupSettlement.deleted_at.is_(None),
    ).order_by(GroupSettlement.occurred_at.desc(), GroupSettlement.created_at.desc())).scalars())


def expense_status(exp: GroupExpense) -> str:
    states = {p.confirmation for p in exp.parts}
    if "disputed" in states:
        return "disputed"
    if "pending" in states:
        return "pending"
    return "confirmed"


@dataclass
class Balances:
    paid: dict[uuid.UUID, int] = field(default_factory=lambda: defaultdict(int))
    owed: dict[uuid.UUID, int] = field(default_factory=lambda: defaultdict(int))
    settled_paid: dict[uuid.UUID, int] = field(default_factory=lambda: defaultdict(int))
    settled_received: dict[uuid.UUID, int] = field(default_factory=lambda: defaultdict(int))
    edges: list[tuple[uuid.UUID, uuid.UUID, int]] = field(default_factory=list)

    def net(self, member_id: uuid.UUID) -> int:
        return (self.paid[member_id] - self.owed[member_id]
                + self.settled_paid[member_id] - self.settled_received[member_id])

    def transfers(self, member_order: list[uuid.UUID], simplify: bool) -> list[tuple[uuid.UUID, uuid.UUID, int]]:
        if simplify:
            nets = {m: self.net(m) for m in set(member_order) | set(self.paid) | set(self.owed)
                    | set(self.settled_paid) | set(self.settled_received)}
            return splits.simplify_debts({m: v for m, v in nets.items() if v}, member_order)
        return splits.pairwise_transfers(self.edges)


def compute_balances(expenses: Iterable[GroupExpense], settlements: Iterable[GroupSettlement]) -> Balances:
    b = Balances()
    for exp in expenses:
        rows = []
        for p in exp.parts:
            b.paid[p.member_id] += p.paid_paise
            b.owed[p.member_id] += p.owed_paise
            rows.append((p.member_id, p.paid_paise, p.owed_paise))
        for (debtor, creditor), amt in splits.expense_edges(rows).items():
            b.edges.append((debtor, creditor, amt))  # type: ignore[arg-type]
    for s in settlements:
        b.settled_paid[s.from_member_id] += s.amount_paise
        b.settled_received[s.to_member_id] += s.amount_paise
        # "from paid to" cancels from's debt to `to`: model it as `to` owing `from`
        b.edges.append((s.to_member_id, s.from_member_id, s.amount_paise))
    return b


# ---------------- E03: personal share of group-linked ledger transactions ----------------
def linked_expenses(db: Session, owner_id: uuid.UUID, transaction_ids: list[uuid.UUID]) -> dict[uuid.UUID, tuple[int, int]]:
    """{transaction_id: (group_expense_amount, owner's owed share)} for the owner's linked transactions."""
    if not transaction_ids:
        return {}
    out: dict[uuid.UUID, tuple[int, int]] = {}
    rows = db.execute(select(GroupExpense, GroupMember).join(
        GroupMember, GroupMember.id == GroupExpense.created_by_member_id,
    ).where(GroupExpense.transaction_id.in_(transaction_ids), GroupExpense.deleted_at.is_(None),
            GroupMember.user_id == owner_id)).all()
    for exp, creator in rows:
        mine = sum(p.owed_paise for p in exp.parts if p.member_id == creator.id)
        out[exp.transaction_id] = (exp.amount_paise, mine)  # type: ignore[index]
    return out


def apply_personal_shares(db: Session, owner_id: uuid.UUID, txs: list) -> None:
    """Annotate transactions with ``personal_share_paise`` so expense totals count only the user's share.

    A transaction of amount T linked to a group expense of amount A (A <= T) where the user owes S
    counts as T - A + S. Unlinked transactions get None (full amount counts).
    """
    links = linked_expenses(db, owner_id, [t.id for t in txs])
    for t in txs:
        link = links.get(t.id)
        t.personal_share_paise = None if link is None else max(0, t.amount_paise - link[0] + link[1])


# ---------------- invites (signed tokens) ----------------
def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _sig(invite_id: uuid.UUID) -> bytes:
    return hmac.new(jwt_secret(), b"group-invite-v1:" + invite_id.bytes, hashlib.sha256).digest()[:18]


def invite_token(invite_id: uuid.UUID) -> str:
    return f"{_b64(invite_id.bytes)}.{_b64(_sig(invite_id))}"


def parse_invite_token(token: str) -> Optional[uuid.UUID]:
    """Invite id if the token's signature is valid, else None."""
    try:
        head, _, sig = token.strip().partition(".")
        invite_id = uuid.UUID(bytes=_unb64(head))
        ok = hmac.compare_digest(_unb64(sig), _sig(invite_id))
    except (ValueError, TypeError):
        return None
    return invite_id if ok else None


def public_base_url() -> str:
    return os.getenv("PUBLIC_BASE_URL", "https://moneybin.onrender.com").strip().rstrip("/")


def invite_links(token: str) -> tuple[str, str]:
    return f"moneytrack://join/{token}", f"{public_base_url()}/j/{token}"


def usable_invite(db: Session, token: str) -> GroupInvite:
    invite_id = parse_invite_token(token)
    invite = db.get(GroupInvite, invite_id) if invite_id else None
    if invite is None or invite.revoked_at is not None:
        raise not_found("invite")
    if invite.expires_at <= now():
        raise AppError(410, "invite_expired", "this invite link has expired; ask for a new one")
    if invite.member_id is not None and invite.accepted_at is not None:
        raise AppError(409, "conflict", "this invite has already been used")
    group = db.get(Group, invite.group_id)
    if group is None or group.archived_at is not None:
        raise not_found("invite")
    return invite
