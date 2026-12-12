"""Groups & shared expenses (E01-E07, B12).

Every endpoint resolves the caller's ACTIVE membership first (``svc.membership``); non-members get
404. Role rules: any member views, adds expenses and records settlements they take part in; the
expense creator or an owner/admin edits/deletes an expense; only owner/admin edit the group, add or
remove members and create invites; only the owner changes roles.
"""

from __future__ import annotations

import csv
import html
import io
import uuid
from collections import defaultdict
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import HTMLResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from connections import get_db

from .. import group_schemas as gs
from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import bad_request, conflict, not_found, validation_error
from ..models import (
    Group, GroupActivity, GroupExpense, GroupExpensePart, GroupInvite, GroupMember, GroupSettlement,
    GroupSharedTransaction, Person, Transaction,
)
from ..services import finance, splits
from ..services import groups as svc
from ..services.common import get_owned, parse_bound
from .exports import _rupees, mask_upi

router = APIRouter(prefix="/groups", tags=["groups"])
public_router = APIRouter(tags=["groups"])


# ---------------- serialization ----------------
def _names(group: Group) -> dict[uuid.UUID, str]:
    return {m.id: m.display_name for m in group.members}


def group_out(db: Session, group: Group, me: GroupMember, user_id: uuid.UUID) -> dict:
    expenses = svc.active_expenses(db, group.id)
    settlements = svc.active_settlements(db, group.id)
    bal = svc.compute_balances(expenses, settlements)
    is_creator = group.owner_id == user_id
    pending = sum(1 for e in expenses for p in e.parts if p.member_id == me.id and p.confirmation == "pending")
    members = [
        {
            "id": m.id, "display_name": m.display_name, "role": m.role, "status": m.status,
            "is_registered": m.user_id is not None, "is_me": m.id == me.id,
            "person_id": m.person_id if is_creator else None, "joined_at": m.joined_at,
            "balance_paise": bal.net(m.id),
        }
        for m in group.members if m.status == "active" or bal.net(m.id) != 0
    ]
    return {
        "id": group.id, "name": group.name, "type": group.type, "icon_letter": group.icon_letter,
        "currency": group.currency, "simplify_debts": group.simplify_debts,
        "monthly_budget_paise": group.monthly_budget_paise,
        "person_id": group.person_id if is_creator else None,
        "archived": group.archived_at is not None, "archived_at": group.archived_at,
        "my_member_id": me.id, "my_role": me.role, "my_balance_paise": bal.net(me.id),
        "member_count": sum(1 for m in group.members if m.status == "active"),
        "expense_count": len(expenses), "total_spend_paise": sum(e.amount_paise for e in expenses),
        "pending_confirmation_count": pending, "members": members,
        "created_at": group.created_at, "updated_at": group.updated_at,
    }


def expense_out(group: Group, exp: GroupExpense, me: GroupMember) -> dict:
    names = _names(group)
    mine = next((p for p in exp.parts if p.member_id == me.id), None)
    return {
        "id": exp.id, "group_id": exp.group_id, "description": exp.description,
        "category_name": exp.category_name, "amount_paise": exp.amount_paise, "occurred_at": exp.occurred_at,
        "split_method": exp.split_method, "note": exp.note,
        "transaction_id": exp.transaction_id if exp.created_by_member_id == me.id else None,
        "created_by_member_id": exp.created_by_member_id,
        "created_by_name": names.get(exp.created_by_member_id, "Member"),
        "status": svc.expense_status(exp),
        "my_confirmation": mine.confirmation if mine else None,
        "my_owed_paise": mine.owed_paise if mine else 0, "my_paid_paise": mine.paid_paise if mine else 0,
        "can_edit": exp.deleted_at is None and (exp.created_by_member_id == me.id or me.role in svc.ADMIN_ROLES),
        "deleted": exp.deleted_at is not None,
        "parts": [{"member_id": p.member_id, "member_name": names.get(p.member_id, "Member"),
                   "paid_paise": p.paid_paise, "owed_paise": p.owed_paise, "split_value": p.split_value,
                   "confirmation": p.confirmation, "dispute_reason": p.dispute_reason} for p in exp.parts],
        "created_at": exp.created_at, "updated_at": exp.updated_at,
    }


def settlement_out(group: Group, s: GroupSettlement) -> dict:
    names = _names(group)
    return {"id": s.id, "group_id": s.group_id, "from_member_id": s.from_member_id,
            "from_name": names.get(s.from_member_id, "Member"), "to_member_id": s.to_member_id,
            "to_name": names.get(s.to_member_id, "Member"), "amount_paise": s.amount_paise,
            "occurred_at": s.occurred_at, "note": s.note, "created_by_member_id": s.created_by_member_id,
            "created_at": s.created_at}


def invite_out(group: Group, inv: GroupInvite) -> dict:
    token = svc.invite_token(inv.id)
    url, web_url = svc.invite_links(token)
    return {"id": inv.id, "group_id": group.id, "token": token, "url": url, "web_url": web_url,
            "member_id": inv.member_id, "member_name": _names(group).get(inv.member_id) if inv.member_id else None,
            "role": inv.role, "expires_at": inv.expires_at}


def _rupee_label(paise: int) -> str:
    return f"₹{_rupees(paise)}"


# ---------------- groups ----------------
def _create_group(db: Session, user: CurrentUser, name: str, type_: str, icon_letter: Optional[str],
                  simplify: bool, budget: Optional[int], members: list[gs.MemberIn],
                  person_id: Optional[uuid.UUID] = None) -> tuple[Group, GroupMember]:
    for m in members:
        if m.person_id is not None:
            get_owned(db, Person, m.person_id, user.user_id, "person")
    letter = icon_letter or next((c.upper() for c in name if c.isascii() and c.isalnum()), "G")
    group = Group(owner_id=user.user_id, name=name, type=type_, icon_letter=letter, simplify_debts=simplify,
                  monthly_budget_paise=budget, person_id=person_id)
    me = GroupMember(user_id=user.user_id, display_name=svc.user_display_name(db, user.user_id), role="owner",
                     joined_at=svc.now(), created_at=svc.now())
    group.members.append(me)
    for m in members:
        group.members.append(GroupMember(display_name=m.display_name, person_id=m.person_id, role="member",
                                         created_at=svc.now()))
    db.add(group)
    db.flush()
    svc.log(db, group, me, "group_created", "group", group.id, f"{me.display_name} created {group.name}",
            {"type": type_, "members": [m.display_name for m in members]})
    return group, me


@router.get("", response_model=list[gs.GroupOut])
def list_groups(include_archived: bool = False, user: CurrentUser = Depends(current_user),
                db: Session = Depends(get_db)):
    out = []
    for group, me in svc.my_groups(db, user.user_id):
        if group.archived_at is not None and not include_archived:
            continue
        out.append(group_out(db, group, me, user.user_id))
    out.sort(key=lambda g: (g["archived"], -g["updated_at"].timestamp()))
    return out


@router.post("", response_model=gs.GroupOut, status_code=201)
def create_group(body: gs.GroupIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    group, me = _create_group(db, user, body.name, body.type, body.icon_letter, body.simplify_debts,
                              body.monthly_budget_paise, body.members)
    db.commit()
    return group_out(db, group, me, user.user_id)


@router.post("/shared-ledger", response_model=gs.SharedLedgerOut, status_code=201)
def share_ledger_with_person(body: gs.SharedLedgerIn, user: CurrentUser = Depends(current_user),
                             db: Session = Depends(get_db)):
    """B12: a 2-member group with one of my persons + an invite bound to their placeholder (their consent
    is accepting it). Re-calling returns the existing ledger with a fresh invite."""
    person = get_owned(db, Person, body.person_id, user.user_id, "person")
    group = db.execute(select(Group).where(Group.owner_id == user.user_id, Group.person_id == person.id,
                                           Group.archived_at.is_(None))).scalars().first()
    created = group is None
    if group is None:
        group, me = _create_group(db, user, f"Ledger with {person.display_name}", "other", None, True, None,
                                  [gs.MemberIn(display_name=person.display_name, person_id=person.id)],
                                  person_id=person.id)
    else:
        group, me = svc.membership(db, group.id, user.user_id)
    other = next(m for m in group.members if m.id != me.id)
    if other.user_id is not None:
        raise conflict(f"{person.display_name} has already joined this shared ledger")
    inv = GroupInvite(group_id=group.id, member_id=other.id, role="member", created_by_member_id=me.id,
                      expires_at=svc.now() + svc.INVITE_TTL)
    db.add(inv)
    db.flush()
    svc.log(db, group, me, "invite_created", "invite", inv.id, f"{me.display_name} invited {other.display_name}")
    db.commit()
    return {"group": group_out(db, group, me, user.user_id), "invite": invite_out(group, inv), "created": created}


@router.get("/invites/{token}", response_model=gs.InvitePreviewOut)
def preview_invite(token: str, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    inv = svc.usable_invite(db, token)
    group = db.get(Group, inv.group_id)
    names = _names(group)
    already = any(m.user_id == user.user_id and m.status == "active" for m in group.members)
    return {"group_id": group.id, "group_name": group.name, "group_type": group.type,
            "icon_letter": group.icon_letter, "invited_by": names.get(inv.created_by_member_id, "Member"),
            "member_name": names.get(inv.member_id) if inv.member_id else None,
            "member_count": sum(1 for m in group.members if m.status == "active"),
            "expires_at": inv.expires_at, "already_member": already}


@router.post("/join", response_model=gs.GroupOut)
def join_group(body: gs.JoinIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    inv = svc.usable_invite(db, body.token)
    group = db.get(Group, inv.group_id)
    existing = next((m for m in group.members if m.user_id == user.user_id), None)
    if existing is not None and existing.status == "active":
        return group_out(db, group, existing, user.user_id)  # idempotent
    name = svc.user_display_name(db, user.user_id)
    if inv.member_id is not None:
        member = next((m for m in group.members if m.id == inv.member_id), None)
        if member is None or member.status != "active" or member.user_id is not None:
            raise conflict("the member this invite was for is no longer available")
        if existing is not None:  # previously removed: keep history on the old row, bind the placeholder
            existing.user_id = None
            db.flush()
        member.user_id = user.user_id
        member.role = inv.role
        member.joined_at = svc.now()
        summary = f"{name} joined as {member.display_name}"
    elif existing is not None:
        member = existing
        member.status, member.role, member.joined_at = "active", inv.role, svc.now()
        summary = f"{name} rejoined"
    else:
        member = GroupMember(user_id=user.user_id, display_name=name, role=inv.role, joined_at=svc.now())
        group.members.append(member)
        summary = f"{name} joined"
    inv.accepted_by_user_id, inv.accepted_at = user.user_id, svc.now()
    db.flush()
    svc.log(db, group, member, "member_joined", "member", member.id, summary)
    db.commit()
    return group_out(db, group, member, user.user_id)


@router.get("/{gid}", response_model=gs.GroupOut)
def get_group(gid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    return group_out(db, group, me, user.user_id)


@router.patch("/{gid}", response_model=gs.GroupOut)
def patch_group(gid: uuid.UUID, body: gs.GroupPatch, user: CurrentUser = Depends(current_user),
                db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    svc.require_admin(me, "edit the group")
    data = body.model_dump(exclude_unset=True)
    changes = {}
    if "archived" in data:
        archived = data.pop("archived")
        if archived is None:
            raise validation_error("archived cannot be null")
        if archived != (group.archived_at is not None):
            group.archived_at = svc.now() if archived else None
            svc.log(db, group, me, "group_archived" if archived else "group_unarchived", "group", group.id,
                    f"{me.display_name} {'archived' if archived else 'unarchived'} the group")
    for k, v in data.items():
        if v is None and k != "monthly_budget_paise":
            raise validation_error(f"{k} cannot be null")
        if getattr(group, k) != v:
            changes[k] = {"from": getattr(group, k), "to": v}
            setattr(group, k, v)
    if changes:
        svc.log(db, group, me, "group_updated", "group", group.id,
                f"{me.display_name} changed {', '.join(k.replace('_', ' ') for k in changes)}", changes)
    group.updated_at = svc.now()
    db.commit()
    return group_out(db, group, me, user.user_id)


# ---------------- members ----------------
@router.post("/{gid}/members", response_model=gs.MemberOut, status_code=201)
def add_member(gid: uuid.UUID, body: gs.MemberIn, user: CurrentUser = Depends(current_user),
               db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    svc.require_admin(me, "add members")
    svc.require_open(group)
    if body.person_id is not None:
        get_owned(db, Person, body.person_id, user.user_id, "person")
    m = GroupMember(display_name=body.display_name, person_id=body.person_id, role="member")
    group.members.append(m)
    db.flush()
    svc.log(db, group, me, "member_added", "member", m.id, f"{me.display_name} added {m.display_name}")
    db.commit()
    return {"id": m.id, "display_name": m.display_name, "role": m.role, "status": m.status, "is_registered": False,
            "is_me": False, "person_id": m.person_id if group.owner_id == user.user_id else None,
            "joined_at": None, "balance_paise": 0}


@router.patch("/{gid}/members/{mid}", response_model=gs.GroupOut)
def patch_member(gid: uuid.UUID, mid: uuid.UUID, body: gs.MemberPatch, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    m = svc.member_in_group(group, mid)
    data = body.model_dump(exclude_unset=True)
    if data.get("display_name") is not None and data["display_name"] != m.display_name:
        if m.id != me.id:
            svc.require_admin(me, "rename other members")
        svc.log(db, group, me, "member_renamed", "member", m.id,
                f"{me.display_name} renamed {m.display_name} to {data['display_name']}")
        m.display_name = data["display_name"]
    if data.get("role") is not None and data["role"] != m.role:
        if me.role != "owner":
            raise svc.forbidden("only the group owner can change roles")
        if m.role == "owner":
            raise bad_request("the owner's role cannot be changed")
        if m.user_id is None:
            raise bad_request("only members who joined the app can be admins")
        svc.log(db, group, me, "role_changed", "member", m.id, f"{me.display_name} made {m.display_name} {data['role']}",
                {"from": m.role, "to": data["role"]})
        m.role = data["role"]
    db.commit()
    return group_out(db, group, me, user.user_id)


@router.delete("/{gid}/members/{mid}", response_model=gs.GroupOut)
def remove_member(gid: uuid.UUID, mid: uuid.UUID, user: CurrentUser = Depends(current_user),
                  db: Session = Depends(get_db)):
    """Owner/admin remove a member; any member may leave (remove themselves). The owner cannot be removed.
    A member with a non-zero balance must settle up first (409)."""
    group, me = svc.membership(db, gid, user.user_id)
    m = svc.member_in_group(group, mid)
    if m.id != me.id:
        svc.require_admin(me, "remove members")
    if m.role == "owner":
        raise bad_request("the group owner cannot be removed or leave")
    if m.role == "admin" and me.role != "owner" and m.id != me.id:
        raise svc.forbidden("only the owner can remove an admin")
    bal = svc.compute_balances(svc.active_expenses(db, gid), svc.active_settlements(db, gid))
    if bal.net(m.id) != 0:
        raise conflict(f"{m.display_name} has an unsettled balance; settle up first",
                       {"balance_paise": bal.net(m.id)})
    m.status = "removed"
    db.execute(GroupInvite.__table__.update().where(
        GroupInvite.member_id == m.id, GroupInvite.accepted_at.is_(None)).values(revoked_at=svc.now()))
    left = m.id == me.id
    svc.log(db, group, me, "member_left" if left else "member_removed", "member", m.id,
            f"{m.display_name} left the group" if left else f"{me.display_name} removed {m.display_name}")
    db.commit()
    if left:
        return Response(status_code=204)
    return group_out(db, group, me, user.user_id)


# ---------------- expenses ----------------
def _build_parts(group: Group, me: GroupMember, amount: int, method: str, split_in: Optional[list[gs.SplitIn]],
                 payers_in: Optional[list[gs.PayerIn]]) -> list[GroupExpensePart]:
    active = [m for m in group.members if m.status == "active"]
    order = {m.id: i for i, m in enumerate(group.members)}
    if split_in is None:
        if method != "equal":
            raise validation_error(f"splits are required for a '{method}' split")
        split_in = [gs.SplitIn(member_id=m.id) for m in active]
    if not split_in:
        raise validation_error("at least one member must share the expense")
    ids = [s.member_id for s in split_in]
    if len(set(ids)) != len(ids):
        raise validation_error("a member appears twice in splits")
    for mid in ids:
        svc.member_in_group(group, mid)
    # deterministic: members in group order, so remainder paise always land on the same people
    split_in = sorted(split_in, key=lambda s: order[s.member_id])
    try:
        owed = splits.compute_split(amount, method, [s.value for s in split_in])
    except splits.SplitError as exc:
        raise validation_error(str(exc), {"amount_paise": amount})
    payers_in = payers_in if payers_in is not None else [gs.PayerIn(member_id=me.id, amount_paise=amount)]
    if not payers_in:
        raise validation_error("at least one payer is required")
    paid: dict[uuid.UUID, int] = defaultdict(int)
    for p in payers_in:
        svc.member_in_group(group, p.member_id)
        paid[p.member_id] += p.amount_paise
    if sum(paid.values()) != amount:
        raise validation_error(f"payers add up to {sum(paid.values())} paise, expected {amount}",
                               {"amount_paise": amount})
    parts: dict[uuid.UUID, GroupExpensePart] = {}
    for s, o in zip(split_in, owed):
        parts[s.member_id] = GroupExpensePart(member_id=s.member_id, owed_paise=o, paid_paise=0,
                                              split_value=None if method == "equal" else s.value)
    for mid, amt in paid.items():
        parts.setdefault(mid, GroupExpensePart(member_id=mid, owed_paise=0, paid_paise=0, split_value=None))
        parts[mid].paid_paise = amt
    members = {m.id: m for m in group.members}
    out = sorted(parts.values(), key=lambda p: order[p.member_id])
    for i, p in enumerate(out):
        p.position = i
        registered = members[p.member_id].user_id is not None
        # others' shares need their confirmation; your own and placeholders' do not
        p.confirmation = "pending" if registered and p.member_id != me.id and p.owed_paise > 0 else None
    return out


def _parts_snapshot(exp: GroupExpense, names: dict) -> list[dict]:
    return [{"member": names.get(p.member_id, "Member"), "paid_paise": p.paid_paise, "owed_paise": p.owed_paise}
            for p in exp.parts]


def _get_expense(db: Session, group: Group, eid: uuid.UUID) -> GroupExpense:
    exp = db.get(GroupExpense, eid)
    if exp is None or exp.group_id != group.id:
        raise not_found("expense")
    return exp


@router.get("/{gid}/expenses", response_model=schemas.Page[gs.ExpenseOut])
def list_expenses(gid: uuid.UUID, include_deleted: bool = False, limit: int = Query(50, ge=1, le=200),
                  offset: int = Query(0, ge=0), user: CurrentUser = Depends(current_user),
                  db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    stmt = select(GroupExpense).where(GroupExpense.group_id == gid)
    if not include_deleted:
        stmt = stmt.where(GroupExpense.deleted_at.is_(None))
    rows = list(db.execute(stmt.order_by(GroupExpense.occurred_at.desc(), GroupExpense.created_at.desc())).scalars())
    page = rows[offset:offset + limit]
    return {"items": [expense_out(group, e, me) for e in page], "total": len(rows), "limit": limit, "offset": offset}


@router.post("/{gid}/expenses", response_model=gs.ExpenseOut, status_code=201)
def create_expense(gid: uuid.UUID, body: gs.ExpenseIn, user: CurrentUser = Depends(current_user),
                   db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    svc.require_open(group)
    amount, occurred, payers = body.amount_paise, body.occurred_at, body.payers
    tx: Optional[Transaction] = None
    if body.transaction_id is not None:
        # E03: link one of MY ledger transactions; I paid it, so I am the only payer
        tx = get_owned(db, Transaction, body.transaction_id, user.user_id, "transaction")
        if tx.direction != "out" or tx.merged_into_id is not None:
            raise bad_request("only an outgoing, unmerged transaction can be added to a group")
        if db.execute(select(GroupExpense.id).where(GroupExpense.transaction_id == tx.id)).first():
            raise conflict("this transaction is already in a group")
        amount = amount or tx.amount_paise
        if amount > tx.amount_paise:
            raise validation_error("the group expense cannot exceed the transaction amount")
        occurred = occurred or tx.occurred_at
        if payers is not None and (len(payers) != 1 or payers[0].member_id != me.id):
            raise validation_error("a linked transaction is paid by you; payers cannot be changed")
        payers = None
    if amount is None:
        raise validation_error("amount_paise is required")
    parts = _build_parts(group, me, amount, body.split_method, body.splits, payers)
    exp = GroupExpense(group_id=group.id, created_by_member_id=me.id, description=body.description,
                       category_name=body.category_name or (tx.category.name if tx and tx.category else None),
                       amount_paise=amount, occurred_at=occurred or svc.now(), split_method=body.split_method,
                       note=body.note, transaction_id=tx.id if tx else None, parts=parts)
    db.add(exp)
    group.updated_at = svc.now()
    db.flush()
    svc.log(db, group, me, "expense_added", "expense", exp.id,
            f"{me.display_name} added {exp.description} ({_rupee_label(amount)})",
            {"amount_paise": amount, "split_method": exp.split_method, "linked_transaction": tx is not None,
             "parts": _parts_snapshot(exp, _names(group))})
    db.commit()
    return expense_out(group, exp, me)


@router.get("/{gid}/expenses/{eid}", response_model=gs.ExpenseOut)
def get_expense(gid: uuid.UUID, eid: uuid.UUID, user: CurrentUser = Depends(current_user),
                db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    return expense_out(group, _get_expense(db, group, eid), me)


@router.patch("/{gid}/expenses/{eid}", response_model=gs.ExpenseOut)
def patch_expense(gid: uuid.UUID, eid: uuid.UUID, body: gs.ExpensePatch, user: CurrentUser = Depends(current_user),
                  db: Session = Depends(get_db)):
    """Correction workflow: the creator or an owner/admin edits; other members' confirmations reset to
    pending and the before/after is written to the activity feed."""
    group, me = svc.membership(db, gid, user.user_id)
    svc.require_open(group)
    exp = _get_expense(db, group, eid)
    if exp.deleted_at is not None:
        raise not_found("expense")
    if exp.created_by_member_id != me.id:
        svc.require_admin(me, "edit other members' expenses")
    data = body.model_dump(exclude_unset=True)
    names = _names(group)
    before = {"description": exp.description, "amount_paise": exp.amount_paise, "category_name": exp.category_name,
              "occurred_at": exp.occurred_at.isoformat(), "parts": _parts_snapshot(exp, names)}
    for k in ("description", "occurred_at"):
        if k in data and data[k] is None:
            raise validation_error(f"{k} cannot be null")
    amount = data.get("amount_paise") or exp.amount_paise
    if exp.transaction_id is not None:
        tx = db.get(Transaction, exp.transaction_id)
        if tx is not None and amount > tx.amount_paise:
            raise validation_error("the group expense cannot exceed the linked transaction amount")
        if body.payers is not None:
            raise validation_error("a linked transaction is paid by its owner; payers cannot be changed")
    money_changed = any(k in data for k in ("amount_paise", "split_method", "splits", "payers"))
    if money_changed:
        method = data.get("split_method") or exp.split_method
        split_in = body.splits
        if split_in is None:  # keep the same participants (and values when the method is unchanged)
            keep_values = method == exp.split_method and method != "exact"
            split_in = [gs.SplitIn(member_id=p.member_id, value=p.split_value if keep_values else None)
                        for p in exp.parts if p.owed_paise > 0 or p.split_value]
        payers_in = body.payers if body.payers is not None else [
            gs.PayerIn(member_id=p.member_id, amount_paise=p.paid_paise) for p in exp.parts if p.paid_paise > 0]
        if body.payers is None and amount != exp.amount_paise:
            if len(payers_in) != 1:
                raise validation_error("payers are required when changing the amount of a multi-payer expense")
            payers_in = [gs.PayerIn(member_id=payers_in[0].member_id, amount_paise=amount)]
        new_parts = _build_parts(group, me, amount, method, split_in, payers_in)
        exp.parts.clear()
        db.flush()  # delete old rows before inserting (unique expense_id+member_id)
        exp.parts.extend(new_parts)
        db.flush()
        exp.amount_paise, exp.split_method = amount, method
    for k in ("description", "category_name", "note", "occurred_at"):
        if k in data:
            setattr(exp, k, data[k])
    # a correction needs re-confirmation from every other registered participant who owes a share
    registered = {m.id for m in group.members if m.user_id is not None}
    for p in exp.parts:
        p.confirmation = "pending" if p.member_id in registered and p.member_id != me.id and p.owed_paise > 0 else None
        p.dispute_reason = None
    exp.updated_at = svc.now()
    db.flush()
    after = {"description": exp.description, "amount_paise": exp.amount_paise, "category_name": exp.category_name,
             "occurred_at": exp.occurred_at.isoformat(), "parts": _parts_snapshot(exp, names)}
    svc.log(db, group, me, "expense_updated", "expense", exp.id, f"{me.display_name} edited {exp.description}",
            {"before": before, "after": after})
    db.commit()
    return expense_out(group, exp, me)


@router.delete("/{gid}/expenses/{eid}", status_code=204)
def delete_expense(gid: uuid.UUID, eid: uuid.UUID, user: CurrentUser = Depends(current_user),
                   db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    exp = _get_expense(db, group, eid)
    if exp.deleted_at is not None:
        raise not_found("expense")
    if exp.created_by_member_id != me.id:
        svc.require_admin(me, "delete other members' expenses")
    exp.deleted_at = svc.now()
    exp.transaction_id = None  # the ledger transaction counts in full again
    svc.log(db, group, me, "expense_deleted", "expense", exp.id,
            f"{me.display_name} deleted {exp.description} ({_rupee_label(exp.amount_paise)})")
    db.commit()
    return Response(status_code=204)


def _my_part(exp: GroupExpense, me: GroupMember) -> GroupExpensePart:
    part = next((p for p in exp.parts if p.member_id == me.id), None)
    if part is None or part.confirmation is None:
        raise bad_request("this expense does not need your confirmation")
    return part


@router.post("/{gid}/expenses/{eid}/confirm", response_model=gs.ExpenseOut)
def confirm_expense(gid: uuid.UUID, eid: uuid.UUID, user: CurrentUser = Depends(current_user),
                    db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    exp = _get_expense(db, group, eid)
    part = _my_part(exp, me)
    part.confirmation, part.dispute_reason = "confirmed", None
    svc.log(db, group, me, "expense_confirmed", "expense", exp.id, f"{me.display_name} confirmed {exp.description}")
    db.commit()
    return expense_out(group, exp, me)


@router.post("/{gid}/expenses/{eid}/dispute", response_model=gs.ExpenseOut)
def dispute_expense(gid: uuid.UUID, eid: uuid.UUID, body: gs.DisputeIn, user: CurrentUser = Depends(current_user),
                    db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    exp = _get_expense(db, group, eid)
    part = _my_part(exp, me)
    part.confirmation, part.dispute_reason = "disputed", body.reason
    svc.log(db, group, me, "expense_disputed", "expense", exp.id,
            f"{me.display_name} disputed {exp.description}: {body.reason}", {"reason": body.reason})
    db.commit()
    return expense_out(group, exp, me)


# ---------------- balances & settlements ----------------
@router.get("/{gid}/balances", response_model=gs.BalancesOut)
def balances(gid: uuid.UUID, simplify: Optional[bool] = None, user: CurrentUser = Depends(current_user),
             db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    bal = svc.compute_balances(svc.active_expenses(db, gid), svc.active_settlements(db, gid))
    simplified = group.simplify_debts if simplify is None else simplify
    names = _names(group)
    order = [m.id for m in group.members]
    members = [{"member_id": m.id, "display_name": m.display_name, "is_me": m.id == me.id,
                "paid_paise": bal.paid[m.id], "owed_paise": bal.owed[m.id],
                "settled_paid_paise": bal.settled_paid[m.id], "settled_received_paise": bal.settled_received[m.id],
                "net_paise": bal.net(m.id)}
               for m in group.members if m.status == "active" or bal.net(m.id) != 0]
    transfers = [{"from_member_id": a, "from_name": names.get(a, "Member"), "to_member_id": b,
                  "to_name": names.get(b, "Member"), "amount_paise": amt}
                 for a, b, amt in bal.transfers(order, simplified)]
    return {"group_id": gid, "simplified": simplified, "my_net_paise": bal.net(me.id), "members": members,
            "transfers": transfers}


@router.get("/{gid}/settlements", response_model=list[gs.SettlementOut])
def list_settlements(gid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    group, _ = svc.membership(db, gid, user.user_id)
    return [settlement_out(group, s) for s in svc.active_settlements(db, gid)]


@router.post("/{gid}/settlements", response_model=gs.SettlementOut, status_code=201)
def create_settlement(gid: uuid.UUID, body: gs.SettlementIn, user: CurrentUser = Depends(current_user),
                      db: Session = Depends(get_db)):
    """Record a (partial) payment between two members. Members record payments they are part of;
    owner/admin may record any."""
    group, me = svc.membership(db, gid, user.user_id)
    svc.require_open(group)
    if body.from_member_id == body.to_member_id:
        raise validation_error("payer and receiver must be different members")
    frm = svc.member_in_group(group, body.from_member_id, active_only=False)
    to = svc.member_in_group(group, body.to_member_id, active_only=False)
    if me.id not in (frm.id, to.id):
        svc.require_admin(me, "record payments between other members")
    s = GroupSettlement(group_id=gid, from_member_id=frm.id, to_member_id=to.id, amount_paise=body.amount_paise,
                        occurred_at=body.occurred_at or svc.now(), note=body.note, created_by_member_id=me.id)
    db.add(s)
    group.updated_at = svc.now()
    db.flush()
    svc.log(db, group, me, "settlement_added", "settlement", s.id,
            f"{frm.display_name} paid {to.display_name} {_rupee_label(s.amount_paise)}",
            {"amount_paise": s.amount_paise})
    db.commit()
    return settlement_out(group, s)


@router.delete("/{gid}/settlements/{sid}", status_code=204)
def delete_settlement(gid: uuid.UUID, sid: uuid.UUID, user: CurrentUser = Depends(current_user),
                      db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    s = db.get(GroupSettlement, sid)
    if s is None or s.group_id != gid or s.deleted_at is not None:
        raise not_found("settlement")
    if s.created_by_member_id != me.id:
        svc.require_admin(me, "delete other members' payments")
    s.deleted_at = svc.now()
    names = _names(group)
    svc.log(db, group, me, "settlement_deleted", "settlement", s.id,
            f"{me.display_name} removed the payment {names.get(s.from_member_id)} → {names.get(s.to_member_id)} "
            f"({_rupee_label(s.amount_paise)})")
    db.commit()
    return Response(status_code=204)


# ---------------- invites ----------------
@router.post("/{gid}/invites", response_model=gs.InviteOut, status_code=201)
def create_invite(gid: uuid.UUID, body: gs.InviteIn, user: CurrentUser = Depends(current_user),
                  db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    svc.require_admin(me, "invite people")
    svc.require_open(group)
    if body.role == "admin" and me.role != "owner":
        raise svc.forbidden("only the owner can invite admins")
    if body.member_id is not None:
        target = svc.member_in_group(group, body.member_id)
        if target.user_id is not None:
            raise conflict(f"{target.display_name} has already joined")
    inv = GroupInvite(group_id=gid, member_id=body.member_id, role=body.role, created_by_member_id=me.id,
                      expires_at=svc.now() + svc.INVITE_TTL)
    db.add(inv)
    db.flush()
    who = _names(group).get(body.member_id) if body.member_id else "anyone with the link"
    svc.log(db, group, me, "invite_created", "invite", inv.id, f"{me.display_name} created an invite for {who}")
    db.commit()
    return invite_out(group, inv)


# ---------------- activity, report, export ----------------
@router.get("/{gid}/activity", response_model=schemas.Page[gs.ActivityOut])
def activity(gid: uuid.UUID, limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
             user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    group, _ = svc.membership(db, gid, user.user_id)
    rows = list(db.execute(select(GroupActivity).where(GroupActivity.group_id == gid)
                           .order_by(GroupActivity.created_at.desc())).scalars())
    names = _names(group)
    return {"items": [{"id": a.id, "action": a.action, "entity_type": a.entity_type, "entity_id": a.entity_id,
                       "summary": a.summary, "actor_member_id": a.actor_member_id,
                       "actor_name": names.get(a.actor_member_id) if a.actor_member_id else None,
                       "details": a.details, "created_at": a.created_at} for a in rows[offset:offset + limit]],
            "total": len(rows), "limit": limit, "offset": offset}


def _in_range(dt: datetime, start: Optional[datetime], end: Optional[datetime]) -> bool:
    return (start is None or dt >= start) and (end is None or dt < end)


@router.get("/{gid}/report", response_model=gs.GroupReportOut, response_model_by_alias=True)
def report(gid: uuid.UUID, from_: Optional[str] = Query(None, alias="from"), to: Optional[str] = None,
           user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    group, _ = svc.membership(db, gid, user.user_id)
    start, end = parse_bound(from_), parse_bound(to, end=True)
    expenses = [e for e in svc.active_expenses(db, gid) if _in_range(e.occurred_at, start, end)]
    settlements = [s for s in svc.active_settlements(db, gid) if _in_range(s.occurred_at, start, end)]
    paid: dict[uuid.UUID, int] = defaultdict(int)
    owed: dict[uuid.UUID, int] = defaultdict(int)
    cats: dict[str, list[int]] = {}
    for e in expenses:
        for p in e.parts:
            paid[p.member_id] += p.paid_paise
            owed[p.member_id] += p.owed_paise
        row = cats.setdefault(e.category_name or "Uncategorized", [0, 0])
        row[0] += e.amount_paise
        row[1] += 1
    return {
        "group_id": gid, "from_": start, "to": end,
        "total_spend_paise": sum(e.amount_paise for e in expenses), "expense_count": len(expenses),
        "settlement_paise": sum(s.amount_paise for s in settlements),
        "disputed_count": sum(1 for e in expenses if svc.expense_status(e) == "disputed"),
        "by_member": [{"member_id": m.id, "display_name": m.display_name, "paid_paise": paid[m.id],
                       "owed_paise": owed[m.id]} for m in group.members if paid[m.id] or owed[m.id]
                      or m.status == "active"],
        "by_category": [{"label": k, "total_paise": v[0], "count": v[1]}
                        for k, v in sorted(cats.items(), key=lambda kv: -kv[1][0])],
    }


@router.get("/{gid}/export")
def export_group(gid: uuid.UUID, from_: Optional[str] = Query(None, alias="from"), to: Optional[str] = None,
                 user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """CSV of expenses and payments (chronological) with each member's paid/owed columns, then a summary."""
    group, _ = svc.membership(db, gid, user.user_id)
    start, end = parse_bound(from_), parse_bound(to, end=True)
    members = list(group.members)
    names = _names(group)
    expenses = [e for e in svc.active_expenses(db, gid) if _in_range(e.occurred_at, start, end)]
    settlements = [s for s in svc.active_settlements(db, gid) if _in_range(s.occurred_at, start, end)]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["date", "type", "description", "category", "amount_inr", "amount_paise", "status"]
               + [f"{m.display_name} paid" for m in members] + [f"{m.display_name} share" for m in members])
    rows = [(e.occurred_at, 0, e) for e in expenses] + [(s.occurred_at, 1, s) for s in settlements]
    for when, kind, obj in sorted(rows, key=lambda r: (r[0], r[1])):
        day = when.astimezone(finance.IST).date().isoformat()
        if kind == 0:
            parts = {p.member_id: p for p in obj.parts}
            w.writerow([day, "expense", mask_upi(obj.description), obj.category_name or "", _rupees(obj.amount_paise),
                        obj.amount_paise, svc.expense_status(obj)]
                       + [_rupees(parts[m.id].paid_paise) if m.id in parts else "0.00" for m in members]
                       + [_rupees(parts[m.id].owed_paise) if m.id in parts else "0.00" for m in members])
        else:
            w.writerow([day, "payment", f"{names.get(obj.from_member_id)} paid {names.get(obj.to_member_id)}", "",
                        _rupees(obj.amount_paise), obj.amount_paise, "recorded"] + [""] * (2 * len(members)))
    bal = svc.compute_balances(svc.active_expenses(db, gid), svc.active_settlements(db, gid))
    w.writerow([])
    w.writerow(["summary", "total_spend_inr", _rupees(sum(e.amount_paise for e in expenses))])
    for m in members:
        w.writerow(["balance", m.display_name, _rupees(bal.net(m.id))])
    safe = "".join(c if c.isalnum() else "-" for c in group.name).strip("-") or "group"
    return Response(content=buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="moneytrack-group-{safe}.csv"'})


# ---------------- E06 household ----------------
def _require_family(group: Group) -> None:
    if group.type != "family":
        raise bad_request("household sharing is only available for family groups")


@router.post("/{gid}/shared-transactions", response_model=gs.HouseholdItemOut, status_code=201)
def share_transaction(gid: uuid.UUID, body: gs.ShareTransactionIn, user: CurrentUser = Depends(current_user),
                      db: Session = Depends(get_db)):
    """Share one of MY transactions (read-only summary) with a family group. Transactions are private
    until shared; the note is shared only when include_note is true."""
    group, me = svc.membership(db, gid, user.user_id)
    _require_family(group)
    svc.require_open(group)
    tx = get_owned(db, Transaction, body.transaction_id, user.user_id, "transaction")
    row = db.execute(select(GroupSharedTransaction).where(
        GroupSharedTransaction.group_id == gid, GroupSharedTransaction.transaction_id == tx.id)).scalar_one_or_none()
    if row is None:
        row = GroupSharedTransaction(owner_id=user.user_id, group_id=gid, member_id=me.id, transaction_id=tx.id,
                                     include_note=body.include_note)
        db.add(row)
        db.flush()
        svc.log(db, group, me, "transaction_shared", "shared_transaction", row.id,
                f"{me.display_name} shared {_rupee_label(tx.amount_paise)}"
                f"{' · ' + tx.category.name if tx.category else ''}")
    else:
        row.include_note = body.include_note
    db.commit()
    return _household_item(row, tx, me, _names(group))


@router.delete("/{gid}/shared-transactions/{tid}", status_code=204)
def unshare_transaction(gid: uuid.UUID, tid: uuid.UUID, user: CurrentUser = Depends(current_user),
                        db: Session = Depends(get_db)):
    group, me = svc.membership(db, gid, user.user_id)
    row = db.execute(select(GroupSharedTransaction).where(
        GroupSharedTransaction.group_id == gid, GroupSharedTransaction.transaction_id == tid,
        GroupSharedTransaction.owner_id == user.user_id)).scalar_one_or_none()
    if row is None:
        raise not_found("shared transaction")
    db.delete(row)
    svc.log(db, group, me, "transaction_unshared", "shared_transaction", row.id,
            f"{me.display_name} made a transaction private again")
    db.commit()
    return Response(status_code=204)


def _household_item(row: GroupSharedTransaction, tx: Transaction, me: GroupMember, names: dict) -> dict:
    mine = row.member_id == me.id
    return {"id": row.id, "transaction_id": tx.id if mine else None, "member_id": row.member_id,
            "member_name": names.get(row.member_id, "Member"), "is_mine": mine, "amount_paise": tx.amount_paise,
            "direction": tx.direction, "category_name": tx.category.name if tx.category else None,
            "occurred_at": tx.occurred_at, "note": mask_upi(tx.note) if row.include_note else None}


@router.get("/{gid}/household", response_model=gs.HouseholdOut)
def household(gid: uuid.UUID, month: Optional[str] = Query(None, pattern=r"^\d{4}-\d{2}$"),
              user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Family budget for a month: group expenses + transactions members shared with the household."""
    group, me = svc.membership(db, gid, user.user_id)
    _require_family(group)
    try:
        year, mon = finance.parse_month(month)
    except ValueError:
        raise validation_error("month must be YYYY-MM")
    start, end = finance.month_bounds(year, mon)
    names = _names(group)
    expenses = [e for e in svc.active_expenses(db, gid) if _in_range(e.occurred_at, start, end)]
    linked = {e.transaction_id for e in expenses if e.transaction_id}
    rows = db.execute(select(GroupSharedTransaction, Transaction).join(
        Transaction, Transaction.id == GroupSharedTransaction.transaction_id,
    ).where(GroupSharedTransaction.group_id == gid, Transaction.occurred_at >= start, Transaction.occurred_at < end)
        .order_by(Transaction.occurred_at.desc())).unique().all()
    by_member: dict[uuid.UUID, int] = defaultdict(int)
    for e in expenses:
        for p in e.parts:
            by_member[p.member_id] += p.paid_paise
    shared_total = 0
    items = []
    for row, tx in rows:
        items.append(_household_item(row, tx, me, names))
        if tx.id in linked:
            continue  # already counted through the group expense
        c = finance.expense_contribution(tx, personal=False)
        shared_total += c
        by_member[row.member_id] += c
    group_total = sum(e.amount_paise for e in expenses)
    spent = max(0, group_total + shared_total)
    budget = group.monthly_budget_paise
    return {"group_id": gid, "month": f"{year:04d}-{mon:02d}", "period_from": start, "period_to": end,
            "budget_paise": budget, "spent_paise": spent,
            "remaining_paise": budget - spent if budget is not None else None,
            "group_expense_paise": group_total, "shared_paise": shared_total,
            "by_member": [{"member_id": m.id, "display_name": m.display_name, "total_paise": by_member[m.id]}
                          for m in group.members if m.status == "active" or by_member[m.id]],
            "items": items}


# ---------------- public HTTPS fallback for invite links ----------------
_JOIN_PAGE = """<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Join a group on MoneyTrack</title>
<style>
body{{margin:0;background:#0b0b0d;color:#f3efe6;font-family:-apple-system,Segoe UI,Roboto,sans-serif;
display:flex;min-height:100vh;align-items:center;justify-content:center}}
main{{max-width:420px;padding:32px 24px;text-align:center}}
h1{{font-family:Georgia,'Playfair Display',serif;font-weight:500;font-size:28px;margin:0 0 12px}}
p{{color:#b9b2a3;line-height:1.55;margin:0 0 20px}}
a.btn{{display:block;margin:12px 0;padding:15px 18px;border-radius:14px;text-decoration:none;font-weight:600}}
.primary{{background:#d8b56a;color:#0b0b0d}} .ghost{{border:1px solid #3a3529;color:#f3efe6}}
small{{color:#7d776b}}
</style></head><body><main>
<h1>{title}</h1><p>{body}</p>{buttons}
<small>MoneyTrack never shows your group's details on the web. Open the link in the app to see and accept the invite.</small>
</main></body></html>"""


@public_router.get("/j/{token}", response_class=HTMLResponse, include_in_schema=False)
def join_page(token: str):
    if svc.parse_invite_token(token) is None:
        return HTMLResponse(_JOIN_PAGE.format(
            title="This invite link isn't valid",
            body="The link may be incomplete. Ask the person who invited you to share it again.", buttons=""),
            status_code=404)
    app_url, _ = svc.invite_links(token)
    buttons = (f'<a class="btn primary" href="{html.escape(app_url)}">Open in MoneyTrack</a>'
               '<a class="btn ghost" href="https://play.google.com/store/apps/details?id=com.moneybin">'
               'Get MoneyTrack for Android</a>')
    return HTMLResponse(_JOIN_PAGE.format(
        title="You're invited to a shared group",
        body="Someone invited you to split expenses with them on MoneyTrack. Install the app, sign in, then "
             "tap “Open in MoneyTrack” (or open this link again) to join.", buttons=buttons))

