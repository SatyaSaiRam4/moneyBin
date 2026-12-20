""""Your phones": authorized devices of a profile and payment-capture ownership (Phase 1B).

- A phone is identified by ``install_id`` (random UUID made on the phone, kept in its secure store).
- Signing in on a phone makes it an authorized phone of that profile. Removing it ("revoke") signs that phone
  out (its refresh tokens are revoked) and stops its capture uploads. The row is kept (``revoked_at``).
- Payment capture on one phone belongs to ONE profile. The first profile to register the phone owns it.
  Another profile signing in on the same phone gets capture OFF; moving capture needs an explicit
  ``confirm_switch`` and a fresh re-check (recent auth).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user, require_recent_auth
from ..errors import AppError, not_found
from ..models import DeviceToken, User
from ..services import identity as ids
from ..services import tokens
from ..services.common import audit

router = APIRouter(prefix="/devices", tags=["devices"])

DEVICE_HEADER = "X-Device-Install-Id"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def header_install_id(request: Request) -> Optional[str]:
    raw = (request.headers.get(DEVICE_HEADER) or "").strip()
    return raw or None


def capture_owner_row(db: Session, install_id: str) -> Optional[DeviceToken]:
    return db.execute(select(DeviceToken).where(DeviceToken.install_id == install_id,
                                                DeviceToken.capture_enabled.is_(True))).scalar_one_or_none()


def device_out(db: Session, d: DeviceToken, this_install: Optional[str]) -> dict:
    out = schemas.DeviceOut.model_validate(d).model_dump()
    out["this_device"] = bool(this_install and d.install_id == this_install)
    if d.install_id:
        owner = capture_owner_row(db, d.install_id)
        out["capture_owner"] = ("none" if owner is None else
                                "this_profile" if owner.owner_id == d.owner_id else "other_profile")
    return out


def _owned(db: Session, did: uuid.UUID, owner: uuid.UUID) -> DeviceToken:
    d = db.execute(select(DeviceToken).where(DeviceToken.id == did, DeviceToken.owner_id == owner)
                   .with_for_update()).scalar_one_or_none()
    if d is None:
        raise not_found("phone")
    return d


def _device_audit(db: Session, owner: uuid.UUID, d: DeviceToken, action: str, extra: Optional[dict] = None):
    audit(db, owner, "device", d.id, action, None,
          {"install_id": d.install_id, "name": d.name, "model": d.model, **(extra or {})})


@router.post("", response_model=schemas.DeviceOut, status_code=201)
def register_device(body: schemas.DeviceIn, request: Request, user: CurrentUser = Depends(current_user),
                    db: Session = Depends(get_db)):
    if not body.install_id:  # pre-1B clients: push token only
        if not body.token:
            raise AppError(422, "validation_error", "install_id or token is required")
        d = db.execute(select(DeviceToken).where(DeviceToken.owner_id == user.user_id,
                                                 DeviceToken.token == body.token)).scalar_one_or_none()
        if d is None:
            d = DeviceToken(owner_id=user.user_id, token=body.token, platform=body.platform)
            db.add(d)
        else:
            d.platform = body.platform
            d.updated_at = _now()
        d.last_seen_at = _now()
        db.commit()
        db.refresh(d)
        return device_out(db, d, None)

    ts = _now()
    d = db.execute(select(DeviceToken).where(DeviceToken.owner_id == user.user_id,
                                             DeviceToken.install_id == body.install_id)
                   .with_for_update()).scalar_one_or_none()
    if d is not None and d.revoked_at is not None:
        # A removed phone comes back only with a sign-in made after the removal.
        fresh = user.dev or (user.issued_at is not None and user.issued_at > int(d.revoked_at.timestamp()))
        if not fresh:
            raise AppError(403, "device_revoked", "this phone was removed from your account; please sign in again")
        d.revoked_at = None
        d.authorized = True
        _device_audit(db, user.user_id, d, "reauthorize")
    if d is None:
        d = DeviceToken(owner_id=user.user_id, install_id=body.install_id, platform=body.platform, first_seen_at=ts)
        db.add(d)
        db.flush()
        _device_audit(db, user.user_id, d, "register")
    d.platform = body.platform
    if body.token:
        d.token = body.token
    if body.model:
        d.model = body.model
    if body.name and not d.name:
        d.name = body.name
    d.authorized = True
    d.last_seen_at = ts
    db.flush()
    # First profile on this phone owns capture; others start with capture OFF.
    if not d.capture_enabled and capture_owner_row(db, body.install_id) is None:
        try:
            with db.begin_nested():
                d.capture_enabled = True
                db.flush()
            _device_audit(db, user.user_id, d, "bind_capture", {"reason": "first profile on this phone"})
        except IntegrityError:
            d.capture_enabled = False  # another profile won the race
    db.commit()
    db.refresh(d)
    return device_out(db, d, body.install_id)


@router.get("", response_model=list[schemas.DeviceOut])
def list_devices(request: Request, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.execute(select(DeviceToken).where(DeviceToken.owner_id == user.user_id)
                      .order_by(DeviceToken.revoked_at.is_not(None), DeviceToken.last_seen_at.desc().nulls_last(),
                                DeviceToken.created_at.desc())).scalars().all()
    here = header_install_id(request)
    return [device_out(db, d, here) for d in rows]


@router.get("/capture-owner")
def capture_owner(request: Request, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Who owns payment capture on THIS phone (the caller's current install id), named safely.

    ``owner``: ``self`` (the caller), ``other`` (another profile, ``masked`` names it as ``s***@gmail.com`` or
    ``***42``), or ``none``. Only answers for an install id this profile has registered, so it can't be used to
    probe other phones.
    """
    install = header_install_id(request)
    if not install:
        raise AppError(422, "validation_error", "X-Device-Install-Id header is required")
    mine = db.execute(select(DeviceToken).where(DeviceToken.owner_id == user.user_id,
                                                DeviceToken.install_id == install)).scalar_one_or_none()
    if mine is None or mine.revoked_at is not None or not mine.authorized:
        raise not_found("phone")
    row = capture_owner_row(db, install)
    if row is None:
        return {"owner": "none", "masked": None}
    if row.owner_id == user.user_id:
        return {"owner": "self", "masked": ids.masked_label(db.get(User, user.user_id))}
    holder = db.get(User, row.owner_id)
    return {"owner": "other", "masked": ids.masked_label(holder) if holder is not None else None}


@router.patch("/{did}", response_model=schemas.DeviceOut)
def rename_device(did: uuid.UUID, body: schemas.DevicePatch, request: Request,
                  user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    d = _owned(db, did, user.user_id)
    if "name" in body.model_fields_set:
        d.name = (body.name or "").strip() or None
    db.commit()
    db.refresh(d)
    return device_out(db, d, header_install_id(request))


@router.delete("/{did}", response_model=schemas.DeviceOut)
def revoke_device(did: uuid.UUID, request: Request, user: CurrentUser = Depends(current_user),
                  db: Session = Depends(get_db)):
    """Remove a phone: it is signed out and can no longer upload payments for this profile."""
    require_recent_auth(user)
    d = _owned(db, did, user.user_id)
    if d.revoked_at is None:
        d.revoked_at = _now()
        d.authorized = False
        d.capture_enabled = False
        if d.install_id:
            tokens.revoke_for_device(db, user.user_id, d.install_id)
        _device_audit(db, user.user_id, d, "revoke")
    db.commit()
    db.refresh(d)
    return device_out(db, d, header_install_id(request))


@router.post("/{did}/capture", response_model=schemas.DeviceOut)
def set_capture(did: uuid.UUID, body: schemas.DeviceCaptureIn, request: Request,
                user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    d = _owned(db, did, user.user_id)
    if not body.enabled:
        if d.capture_enabled:
            d.capture_enabled = False
            _device_audit(db, user.user_id, d, "unbind_capture")
        db.commit()
        db.refresh(d)
        return device_out(db, d, header_install_id(request))
    if d.revoked_at is not None or not d.authorized or not d.install_id:
        raise AppError(409, "device_not_authorized", "this phone is not signed in to your account")
    if not d.capture_enabled:
        current = db.execute(select(DeviceToken).where(DeviceToken.install_id == d.install_id,
                                                       DeviceToken.capture_enabled.is_(True))
                             .with_for_update()).scalar_one_or_none()
        if current is not None and current.owner_id != user.user_id:
            if not body.confirm_switch:
                raise AppError(409, "capture_bound_elsewhere",
                               "payment reading on this phone belongs to another account. Moving it here stops it "
                               "for that account on this phone", {"requires": ["confirm_switch", "reauth"]})
            require_recent_auth(user)
            current.capture_enabled = False
            _device_audit(db, current.owner_id, current, "capture_moved_away")
            db.flush()
        d.capture_enabled = True
        _device_audit(db, user.user_id, d, "bind_capture",
                      {"switched": current is not None,
                       **({"moved_waiting": body.moved_waiting} if body.moved_waiting is not None else {})})
    db.commit()
    db.refresh(d)
    return device_out(db, d, header_install_id(request))


def check_event_device(db: Session, owner: uuid.UUID, install_id: Optional[str]) -> None:
    """Events from a phone must come from an authorized (not removed) phone of this profile.

    Pre-1B app versions send no install id; those uploads are still accepted.
    """
    if not install_id:
        return
    d = db.execute(select(DeviceToken).where(DeviceToken.owner_id == owner, DeviceToken.install_id == install_id)
                   ).scalar_one_or_none()
    if d is None or not d.authorized or d.revoked_at is not None:
        raise AppError(403, "device_not_authorized",
                       "this phone is not allowed to add payments to this account; please sign in again")
    d.last_seen_at = _now()
