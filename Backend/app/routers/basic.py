"""Small CRUD resources: me, accounts, categories, goals, recurring, refunds, consents, devices, support."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import AppError, conflict, validation_error
from ..models import (
    Account, Category, Consent, DeletionRequest, DeviceToken, Goal, Profile, RecurringItem, Refund,
    SupportTicket, Transaction, User,
)
from ..services import capture
from ..services.banks import normalize_code
from ..services.common import audit, check_owned, get_owned, paginate

router = APIRouter()


def _page(db, stmt, limit, offset):
    items, total = paginate(db, stmt, limit, offset)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


Limit = Query(50, ge=1, le=200)
Offset = Query(0, ge=0)


# ---------------- readiness ----------------
@router.get("/ready", tags=["health"])
def ready(db: Session = Depends(get_db)):
    try:
        db.execute(text("select 1"))
    except Exception:
        raise AppError(503, "unavailable", "database unavailable")
    return {"status": "ready", "database": "ok"}


# ---------------- me ----------------
def _me(db: Session, user: CurrentUser) -> dict:
    prof = db.execute(select(Profile).where(Profile.owner_id == user.user_id)).scalar_one()
    name = db.execute(select(User.name).where(User.id == user.user_id)).scalar()
    return {"user_id": user.user_id, "email": user.email or prof.email, "name": name or prof.display_name,
            "profile": prof}


@router.get("/me", response_model=schemas.MeOut, tags=["me"])
def get_me(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return _me(db, user)


@router.patch("/me", response_model=schemas.MeOut, tags=["me"])
def patch_me(body: schemas.MePatch, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    prof = db.execute(select(Profile).where(Profile.owner_id == user.user_id)).scalar_one()
    data = body.model_dump(exclude_unset=True)
    if "timezone" in data and data["timezone"]:
        from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
        try:
            ZoneInfo(data["timezone"])
        except (ZoneInfoNotFoundError, ValueError):
            raise validation_error("unknown timezone")
    for k, v in data.items():
        if v is not None or k == "display_name":
            setattr(prof, k, v)
    if user.email and prof.email != user.email:
        prof.email = user.email
    db.commit()
    return _me(db, user)


@router.delete("/account", tags=["me"])
def delete_account(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    existing = db.execute(select(DeletionRequest).where(
        DeletionRequest.owner_id == user.user_id, DeletionRequest.status == "scheduled")).scalars().first()
    if existing is None:
        db.add(DeletionRequest(owner_id=user.user_id, status="scheduled",
                               scheduled_for=datetime.now(timezone.utc) + timedelta(days=7)))
        db.commit()
    return {"status": "scheduled"}


# ---------------- accounts ----------------
@router.get("/accounts", response_model=schemas.Page[schemas.AccountOut], tags=["accounts"])
def list_accounts(limit: int = Limit, offset: int = Offset, include_all: bool = False,
                  user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    stmt = select(Account).where(Account.owner_id == user.user_id)
    if not include_all:  # detected-but-undecided and rejected accounts only with include_all=true
        stmt = stmt.where(Account.confirmation_state == "confirmed")
    return _page(db, stmt.order_by(Account.created_at), limit, offset)


@router.get("/accounts/detected", tags=["accounts"])
def detected_accounts(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """New bank accounts found in SMS that the user has not been asked about yet (asked once)."""
    rows = db.execute(select(Account).where(
        Account.owner_id == user.user_id, Account.confirmation_state == "pending", Account.prompt_state == "new",
    ).order_by(Account.detected_at, Account.created_at)).scalars()
    return {"items": [schemas.AccountOut.model_validate(a).model_dump(mode="json") for a in rows]}


@router.post("/accounts/{aid}/decision", response_model=schemas.AccountOut, tags=["accounts"])
def account_decision(aid: uuid.UUID, body: schemas.AccountDecisionIn, user: CurrentUser = Depends(current_user),
                     db: Session = Depends(get_db)):
    acc = get_owned(db, Account, aid, user.user_id, "account")
    before = {"confirmation_state": acc.confirmation_state, "prompt_state": acc.prompt_state}
    if body.nickname is not None:
        acc.nickname = body.nickname.strip() or None
    if body.decision == "later":
        if acc.confirmation_state == "pending":
            acc.prompt_state = "later"
    elif body.decision == "reject":
        acc.confirmation_state, acc.prompt_state = "rejected", None
    else:
        acc.confirmation_state, acc.prompt_state = "confirmed", None
        db.flush()
        capture.assign_past(db, acc)
        if acc.tracking_enabled and acc.bank_code and acc.masked_suffix:
            capture.replay_skipped(db, user.user_id, acc.bank_code, acc.masked_suffix)
    audit(db, user.user_id, "account", acc.id, f"decision_{body.decision}", before,
          {"confirmation_state": acc.confirmation_state, "prompt_state": acc.prompt_state})
    db.commit()
    db.refresh(acc)
    return acc


@router.post("/accounts", response_model=schemas.AccountOut, status_code=201, tags=["accounts"])
def create_account(body: schemas.AccountIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    data = body.model_dump()
    data["bank_code"] = normalize_code(data.get("bank_code"))
    acc = Account(owner_id=user.user_id, **data)
    db.add(acc)
    db.commit()
    db.refresh(acc)
    return acc


@router.patch("/accounts/{aid}", response_model=schemas.AccountOut, tags=["accounts"])
def patch_account(aid: uuid.UUID, body: schemas.AccountPatch, user: CurrentUser = Depends(current_user),
                  db: Session = Depends(get_db)):
    acc = get_owned(db, Account, aid, user.user_id, "account")
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is None and k in ("type", "label", "opening_balance_paise"):
            raise validation_error(f"{k} cannot be null")
        if k == "tracking_enabled" and v is None:
            raise validation_error("tracking_enabled cannot be null")
        if k == "bank_code":
            v = normalize_code(v)
        if k == "nickname" and v is not None:
            v = v.strip() or None
        setattr(acc, k, v)
    db.flush()
    if body.tracking_enabled and acc.confirmation_state == "confirmed" and acc.bank_code and acc.masked_suffix:
        capture.replay_skipped(db, user.user_id, acc.bank_code, acc.masked_suffix)
    db.commit()
    db.refresh(acc)
    return acc


@router.delete("/accounts/{aid}", status_code=204, tags=["accounts"])
def delete_account_item(aid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(get_owned(db, Account, aid, user.user_id, "account"))
    db.commit()
    return Response(status_code=204)


# ---------------- categories ----------------
@router.get("/categories", response_model=schemas.Page[schemas.CategoryOut], tags=["categories"])
def list_categories(limit: int = Query(200, ge=1, le=500), offset: int = Offset,
                    user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    stmt = select(Category).where(Category.owner_id == user.user_id).order_by(
        Category.is_system.desc(), Category.name)
    return _page(db, stmt, limit, offset)


@router.post("/categories", response_model=schemas.CategoryOut, status_code=201, tags=["categories"])
def create_category(body: schemas.CategoryIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    name = body.name.strip()
    dup = db.execute(select(Category.id).where(Category.owner_id == user.user_id, Category.name == name)).first()
    if dup:
        raise conflict("category with this name already exists")
    cat = Category(owner_id=user.user_id, name=name, icon=body.icon, color=body.color, is_system=False)
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat


# ---------------- goals ----------------
@router.get("/goals", response_model=schemas.Page[schemas.GoalOut], tags=["goals"])
def list_goals(limit: int = Limit, offset: int = Offset, user: CurrentUser = Depends(current_user),
               db: Session = Depends(get_db)):
    return _page(db, select(Goal).where(Goal.owner_id == user.user_id).order_by(Goal.created_at), limit, offset)


@router.post("/goals", response_model=schemas.GoalOut, status_code=201, tags=["goals"])
def create_goal(body: schemas.GoalIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    g = Goal(owner_id=user.user_id, **body.model_dump())
    db.add(g)
    db.commit()
    db.refresh(g)
    return g


@router.patch("/goals/{gid}", response_model=schemas.GoalOut, tags=["goals"])
def patch_goal(gid: uuid.UUID, body: schemas.GoalPatch, user: CurrentUser = Depends(current_user),
               db: Session = Depends(get_db)):
    g = get_owned(db, Goal, gid, user.user_id, "goal")
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is None and k not in ("target_date", "monthly_contribution_paise"):
            raise validation_error(f"{k} cannot be null")
        setattr(g, k, v)
    db.commit()
    db.refresh(g)
    return g


@router.delete("/goals/{gid}", status_code=204, tags=["goals"])
def delete_goal(gid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(get_owned(db, Goal, gid, user.user_id, "goal"))
    db.commit()
    return Response(status_code=204)


@router.post("/goals/{gid}/contribute", response_model=schemas.GoalOut, tags=["goals"])
def contribute(gid: uuid.UUID, body: schemas.ContributeIn, user: CurrentUser = Depends(current_user),
               db: Session = Depends(get_db)):
    g = get_owned(db, Goal, gid, user.user_id, "goal")
    g.saved_paise = g.saved_paise + body.amount_paise
    db.commit()
    db.refresh(g)
    return g


# ---------------- recurring ----------------
@router.get("/recurring", response_model=schemas.Page[schemas.RecurringOut], tags=["recurring"])
def list_recurring(limit: int = Limit, offset: int = Offset, user: CurrentUser = Depends(current_user),
                   db: Session = Depends(get_db)):
    stmt = select(RecurringItem).where(RecurringItem.owner_id == user.user_id).order_by(RecurringItem.next_due)
    return _page(db, stmt, limit, offset)


@router.post("/recurring", response_model=schemas.RecurringOut, status_code=201, tags=["recurring"])
def create_recurring(body: schemas.RecurringIn, user: CurrentUser = Depends(current_user),
                     db: Session = Depends(get_db)):
    check_owned(db, Category, body.category_id, user.user_id, "category")
    r = RecurringItem(owner_id=user.user_id, **body.model_dump())
    db.add(r)
    db.commit()
    db.refresh(r)
    return r


@router.patch("/recurring/{rid}", response_model=schemas.RecurringOut, tags=["recurring"])
def patch_recurring(rid: uuid.UUID, body: schemas.RecurringPatch, user: CurrentUser = Depends(current_user),
                    db: Session = Depends(get_db)):
    r = get_owned(db, RecurringItem, rid, user.user_id, "recurring item")
    data = body.model_dump(exclude_unset=True)
    check_owned(db, Category, data.get("category_id"), user.user_id, "category")
    for k, v in data.items():
        if v is None and k not in ("category_id", "principal_paise", "tenure_months", "start_date"):
            raise validation_error(f"{k} cannot be null")
        setattr(r, k, v)
    db.commit()
    db.refresh(r)
    return r


@router.delete("/recurring/{rid}", status_code=204, tags=["recurring"])
def delete_recurring(rid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(get_owned(db, RecurringItem, rid, user.user_id, "recurring item"))
    db.commit()
    return Response(status_code=204)


# ---------------- refunds ----------------
def _refund_state(db: Session, r: Refund) -> str:
    if r.matched_transaction_id is None:
        return "expected" if r.state in ("received", "partial") else r.state
    matched = db.get(Transaction, r.matched_transaction_id)
    if matched is None:
        return "expected"
    return "received" if matched.amount_paise >= r.expected_paise else "partial"


@router.get("/refunds", response_model=schemas.Page[schemas.RefundOut], tags=["refunds"])
def list_refunds(limit: int = Limit, offset: int = Offset, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    return _page(db, select(Refund).where(Refund.owner_id == user.user_id).order_by(Refund.created_at.desc()),
                 limit, offset)


@router.post("/refunds", response_model=schemas.RefundOut, status_code=201, tags=["refunds"])
def create_refund(body: schemas.RefundIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    check_owned(db, Transaction, body.original_transaction_id, user.user_id, "transaction")
    check_owned(db, Transaction, body.matched_transaction_id, user.user_id, "transaction")
    r = Refund(owner_id=user.user_id, **body.model_dump(), state="expected")
    r.state = _refund_state(db, r)
    db.add(r)
    db.commit()
    db.refresh(r)
    return r


@router.patch("/refunds/{rid}", response_model=schemas.RefundOut, tags=["refunds"])
def patch_refund(rid: uuid.UUID, body: schemas.RefundPatch, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    r = get_owned(db, Refund, rid, user.user_id, "refund")
    data = body.model_dump(exclude_unset=True)
    check_owned(db, Transaction, data.get("matched_transaction_id"), user.user_id, "transaction")
    for k, v in data.items():
        if v is None and k in ("expected_paise", "state"):
            raise validation_error(f"{k} cannot be null")
        setattr(r, k, v)
    if "state" not in data and ("matched_transaction_id" in data or "expected_paise" in data):
        r.state = _refund_state(db, r)
    db.commit()
    db.refresh(r)
    return r


# ---------------- consents / devices / support ----------------
@router.get("/consents", response_model=schemas.Page[schemas.ConsentOut], tags=["consents"])
def list_consents(limit: int = Limit, offset: int = Offset, user: CurrentUser = Depends(current_user),
                  db: Session = Depends(get_db)):
    return _page(db, select(Consent).where(Consent.owner_id == user.user_id).order_by(Consent.created_at.desc()),
                 limit, offset)


@router.post("/consents", response_model=schemas.ConsentOut, status_code=201, tags=["consents"])
def create_consent(body: schemas.ConsentIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    c = Consent(owner_id=user.user_id, **body.model_dump())
    db.add(c)
    db.commit()
    db.refresh(c)
    return c


@router.post("/devices", response_model=schemas.DeviceOut, status_code=201, tags=["devices"])
def register_device(body: schemas.DeviceIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    d = db.execute(select(DeviceToken).where(DeviceToken.owner_id == user.user_id,
                                             DeviceToken.token == body.token)).scalar_one_or_none()
    if d is None:
        d = DeviceToken(owner_id=user.user_id, token=body.token, platform=body.platform)
        db.add(d)
    else:
        d.platform = body.platform
        d.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(d)
    return d


@router.post("/support", response_model=schemas.SupportOut, status_code=201, tags=["support"])
def create_ticket(body: schemas.SupportIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    check_owned(db, Transaction, body.transaction_id, user.user_id, "transaction")
    t = SupportTicket(owner_id=user.user_id, **body.model_dump())
    db.add(t)
    db.commit()
    db.refresh(t)
    return t
