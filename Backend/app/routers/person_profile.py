"""Person profile pieces added in Phase 2: identities, profile summary, purposes, similar people."""

from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import AppError, not_found
from ..models import Group, GroupExpensePart, GroupMember, PersonIdentity, Transaction
from ..schemas_people import IdentityIn
from ..services import person_identity, repayments
from ..services.common import audit, get_owned, obligation_out
from . import persons as persons_router

router = APIRouter(prefix="/persons", tags=["persons"])


def _ident_out(i: PersonIdentity) -> dict:
    return {"id": str(i.id), "kind": i.kind, "value": i.value, "bank_code": i.bank_code,
            "confirmed_at": i.confirmed_at.isoformat(), "source": i.source}


@router.get("/{pid}/identities")
def list_identities(pid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    persons_router._get(db, pid, user.user_id)
    rows = db.execute(select(PersonIdentity).where(
        PersonIdentity.owner_id == user.user_id, PersonIdentity.person_id == pid
    ).order_by(PersonIdentity.kind, PersonIdentity.created_at)).scalars()
    return {"items": [_ident_out(i) for i in rows]}


@router.post("/{pid}/identities", status_code=201)
def add_identity(pid: uuid.UUID, body: IdentityIn, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    p = persons_router._get(db, pid, user.user_id)
    try:
        ident, created = person_identity.add_identity(db, user.user_id, p, body.kind, body.value,
                                                      bank_code=body.bank_code, source="manual")
    except person_identity.IdentityConflict as c:
        other = db.get(type(p), c.person_id)
        raise AppError(409, "identity_in_use", "this is already confirmed for another person",
                       {"person_id": str(c.person_id), "person_name": other.display_name if other else None})
    if ident is None:
        raise AppError(422, "validation_error", "that value does not look right for this kind")
    if created:
        audit(db, user.user_id, "person", p.id, "add_identity", None, {"kind": body.kind, "value": ident.value})
    out = _ident_out(ident)
    db.commit()
    return out


@router.delete("/{pid}/identities/{iid}", status_code=204)
def remove_identity(pid: uuid.UUID, iid: uuid.UUID, user: CurrentUser = Depends(current_user),
                    db: Session = Depends(get_db)):
    persons_router._get(db, pid, user.user_id)
    i = db.get(PersonIdentity, iid)
    if i is None or i.owner_id != user.user_id or i.person_id != pid:
        raise not_found("identity")
    audit(db, user.user_id, "person", pid, "remove_identity", {"kind": i.kind, "value": i.value}, None)
    db.delete(i)
    db.commit()
    return Response(status_code=204)


@router.get("/{pid}/similar")
def similar(pid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Other people whose name looks alike: a hint that they MIGHT be the same person (merge is explicit)."""
    p = persons_router._get(db, pid, user.user_id)
    items = [s for s in person_identity.similar_persons(db, user.user_id, p.display_name, limit=6, threshold=0.6)
             if s["person_id"] != str(p.id)]
    return {"items": items}


@router.get("/{pid}/profile")
def profile(pid: uuid.UUID, from_: Optional[str] = Query(None, alias="from"), to: Optional[str] = None,
            user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Everything about one person in one call (history stays on ``/persons/{id}/transactions`` with the
    same ``from`` / ``to`` filters)."""
    owner = user.user_id
    p = persons_router._get(db, pid, owner)
    summary = persons_router.person_summary(pid, from_, to, user, db)
    apps = db.execute(select(Transaction.app_source, func.count(), func.max(Transaction.occurred_at)).where(
        Transaction.owner_id == owner, Transaction.person_id == pid, Transaction.merged_into_id.is_(None),
        Transaction.app_source.is_not(None)).group_by(Transaction.app_source)).all()
    purposes = db.execute(select(Transaction.purpose, func.count(), func.sum(Transaction.amount_paise)).where(
        Transaction.owner_id == owner, Transaction.person_id == pid, Transaction.merged_into_id.is_(None),
        Transaction.purpose.is_not(None)).group_by(Transaction.purpose).order_by(func.count().desc())).all()
    identities = list(db.execute(select(PersonIdentity).where(
        PersonIdentity.owner_id == owner, PersonIdentity.person_id == pid).order_by(PersonIdentity.kind)).scalars())
    groups = []
    for g, m in db.execute(select(Group, GroupMember).join(GroupMember, GroupMember.group_id == Group.id).where(
            Group.owner_id == owner, GroupMember.person_id == pid)).all():
        paid, owed, n = db.execute(select(
            func.coalesce(func.sum(GroupExpensePart.paid_paise), 0),
            func.coalesce(func.sum(GroupExpensePart.owed_paise), 0), func.count()).where(
            GroupExpensePart.member_id == m.id)).one()
        groups.append({"group_id": str(g.id), "group_name": g.name, "expense_count": n,
                       "paid_paise": int(paid), "owed_paise": int(owed)})
    repay = []
    for o in summary["obligations"]:
        for h in repayments.history(db, owner, o.id):
            repay.append({**h, "obligation_id": str(o.id)})
    repay.sort(key=lambda r: r["occurred_at"], reverse=True)
    summary = {**summary, "person": schemas.PersonOut.model_validate(p).model_dump(mode="json"),
               "obligations": [o.model_dump(mode="json") for o in summary["obligations"]]}
    return {
        "summary": summary,
        "identities": [_ident_out(i) for i in identities],
        "payment_apps": [{"app_source": a, "count": c, "last_at": t.isoformat() if t else None} for a, c, t in apps],
        "bank_accounts": [_ident_out(i) for i in identities if i.kind == "bank_account"],
        "group_expenses": groups,
        "repayment_history": repay,
        "purposes": [{"purpose": pu, "count": c, "total_paise": int(t or 0)} for pu, c, t in purposes],
    }
