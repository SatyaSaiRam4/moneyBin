"""Bank SMS-alert policies and the banks a profile uses (Bank Tracking Coverage).

The policy set is global and versioned (``bank_policy_sets``); the app keeps a copy and a bundled fallback.
The selected banks are per profile. A bank's threshold only explains whether the bank is *expected* to send an
SMS: it never rejects or hides a transaction.
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from connections import get_db

from ..auth import CurrentUser, current_user
from ..errors import validation_error
from ..models import UserBank
from ..services import bank_policy as bp
from ..services import finance
from ..services.common import audit

router = APIRouter(tags=["banks"])
MAX_SELECTED = 40


class MyBanksIn(BaseModel):
    bank_ids: list[str] = Field(default_factory=list, max_length=MAX_SELECTED)


def _pack(db: Session, rows: list[dict]) -> list[dict]:
    today = finance.today_ist()
    return [bp.to_out(r, today) for r in rows]


@router.get("/banks")
def list_banks(q: Optional[str] = Query(None, max_length=60), user: CurrentUser = Depends(current_user),
               db: Session = Depends(get_db)):
    """Banks with their SMS-alert limits; ``q`` searches names and abbreviations."""
    version = bp.ensure_seeded(db)
    return {"version": version, "banks": _pack(db, bp.search(bp.policies(db, version), q))}


@router.get("/banks/policy")
def policy_set(since_version: int = Query(0, ge=0), user: CurrentUser = Depends(current_user),
               db: Session = Depends(get_db)):
    """The whole policy set when it is newer than ``since_version``; otherwise ``changed: false`` and no rows.
    Lets verified policy updates reach phones without a new app release."""
    version = bp.ensure_seeded(db)
    if since_version >= version:
        return {"version": version, "changed": False, "banks": []}
    return {"version": version, "changed": True, "banks": _pack(db, bp.policies(db, version))}


def _mine(db: Session, owner) -> dict:
    version = bp.ensure_seeded(db)
    sel = {r.bank_id: r.selected_at for r in db.execute(
        select(UserBank).where(UserBank.owner_id == owner)).scalars()}
    out = []
    for r in _pack(db, bp.policies(db, version)):
        if r["id"] in sel:
            out.append({**r, "selected_at": sel[r["id"]].isoformat()})
    return {"version": version, "banks": sorted(out, key=lambda r: r["name"])}


@router.get("/me/banks")
def my_banks(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return _mine(db, user.user_id)


@router.put("/me/banks")
def set_my_banks(body: MyBanksIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Replace the profile's selected banks (an empty list = none). Unknown bank ids are rejected."""
    owner = user.user_id
    version = bp.ensure_seeded(db)
    known = {r["bank_id"] for r in bp.policies(db, version)}
    ids = list(dict.fromkeys(i.strip().upper() for i in body.bank_ids if i and i.strip()))
    bad = [i for i in ids if i not in known]
    if bad:
        raise validation_error("unknown bank", {"unknown": bad})
    have = {r.bank_id for r in db.execute(select(UserBank).where(UserBank.owner_id == owner)).scalars()}
    drop = have - set(ids)
    if drop:
        db.execute(delete(UserBank).where(UserBank.owner_id == owner, UserBank.bank_id.in_(drop)))
    for i in ids:
        if i not in have:
            db.add(UserBank(owner_id=owner, bank_id=i))
    if drop or set(ids) - have:
        audit(db, owner, "user_banks", owner, "set", {"bank_ids": sorted(have)}, {"bank_ids": sorted(ids)})
    db.commit()
    return _mine(db, owner)
