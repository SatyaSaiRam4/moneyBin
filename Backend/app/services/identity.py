"""Linked sign-in identities (``auth_identities``): lookups, linking, primary changes and safety rules.

Rules
- (provider, subject) is globally unique: an identity can belong to one profile only.
- Profiles are never merged automatically. Linking an identity that a different profile has verified
  fails with 409 ``identity_in_use``.
- An *unverified* email (an abandoned email sign-up nobody proved) never blocks the person who proves it:
  that unclaimed sign-up is released (its email and password are cleared; it never had data or tokens).
- The last verified identity of a profile cannot be removed.
- ``users.email`` mirrors the primary email identity (NULL for a phone-only profile).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..errors import AppError
from ..models import AuthIdentity, Profile, User
from .common import audit
from .tokens import now


def identity_in_use() -> AppError:
    return AppError(409, "identity_in_use",
                    "this is already used by another MoneyTrack account. Sign in to that account instead, "
                    "or use a different one")


def find(db: Session, provider: str, subject: str, lock: bool = False) -> Optional[AuthIdentity]:
    stmt = select(AuthIdentity).where(AuthIdentity.provider == provider, AuthIdentity.subject == subject)
    if lock:
        stmt = stmt.with_for_update()
    return db.execute(stmt).scalar_one_or_none()


def user_by_email(db: Session, email: str, lock: bool = False) -> Optional[User]:
    """The profile that signs in with this email: a verified email identity first, else ``users.email``
    (which may be an unverified sign-up waiting for its code)."""
    ident = find(db, "email", email)
    if ident is not None and ident.verified_at is not None:
        stmt = select(User).where(User.id == ident.user_id)
    else:
        stmt = select(User).where(User.email == email)
    if lock:
        stmt = stmt.with_for_update()
    return db.execute(stmt).scalar_one_or_none()


def verified(user: User) -> list[AuthIdentity]:
    return [i for i in user.identities if i.verified_at is not None]


def other_verified(user: User, provider: str) -> list[AuthIdentity]:
    return [i for i in verified(user) if i.provider != provider]


def primary(user: User, provider: str) -> Optional[AuthIdentity]:
    for i in user.identities:
        if i.provider == provider and i.is_primary:
            return i
    return None


def primary_phone(user: User) -> Optional[str]:
    p = primary(user, "phone")
    return p.subject if p is not None and p.verified_at is not None else None


def _release_unclaimed(db: Session, holder: User, email: str) -> None:
    """Free an email held only by an unverified sign-up of another (empty) profile."""
    for i in list(holder.identities):
        if i.provider == "email" and i.subject == email and i.verified_at is None:
            holder.identities.remove(i)
            db.delete(i)
    if holder.email == email and not holder.email_verified:
        holder.email = None
        holder.password_hash = None
    db.flush()


def link(db: Session, user: User, provider: str, subject: str, *, email: Optional[str] = None,
         is_verified: bool = True, make_primary_if_none: bool = True) -> AuthIdentity:
    """Attach (or verify) ``provider:subject`` on ``user``. Raises identity_in_use for another profile."""
    ts = now()
    existing = find(db, provider, subject, lock=True)
    if existing is not None and existing.user_id != user.id:
        holder = db.get(User, existing.user_id)
        if existing.verified_at is not None or not is_verified or holder is None or holder.email_verified \
                or other_verified(holder, "_none_"):
            raise identity_in_use()
        _release_unclaimed(db, holder, subject)
        existing = None
    if provider == "email" and is_verified:
        holder = db.execute(select(User).where(User.email == subject, User.id != user.id)).scalar_one_or_none()
        if holder is not None:
            if holder.email_verified:
                raise identity_in_use()
            _release_unclaimed(db, holder, subject)
    if existing is None:
        existing = AuthIdentity(user_id=user.id, provider=provider, subject=subject, email=email,
                                verified_at=ts if is_verified else None, created_at=ts)
        db.add(existing)
        user.identities.append(existing)
    else:
        if is_verified and existing.verified_at is None:
            existing.verified_at = ts
        if email:
            existing.email = email
    db.flush()
    if make_primary_if_none and is_verified and primary(user, provider) is None:
        set_primary(db, user, existing)
    return existing


def set_primary(db: Session, user: User, ident: AuthIdentity) -> None:
    if ident.verified_at is None:
        raise AppError(409, "not_verified", "confirm this one with a code first")
    for other in user.identities:
        if other.provider == ident.provider and other.is_primary and other.id != ident.id:
            other.is_primary = False
    db.flush()  # the partial unique index allows one primary per provider
    ident.is_primary = True
    if ident.provider == "email":
        holder = db.execute(select(User).where(User.email == ident.subject, User.id != user.id)).scalar_one_or_none()
        if holder is not None:
            if holder.email_verified:
                raise identity_in_use()
            _release_unclaimed(db, holder, ident.subject)
        user.email = ident.subject
        user.email_verified = True
        sync_profile(db, user)
    db.flush()


def can_remove(user: User, ident: AuthIdentity) -> bool:
    return ident.verified_at is None or len(verified(user)) > 1


def unlink(db: Session, user: User, ident: AuthIdentity) -> None:
    if not can_remove(user, ident):
        raise AppError(409, "last_identity",
                       "this is your only way to sign in. Add another way first, then remove this one")
    was_primary = ident.is_primary
    user.identities.remove(ident)
    db.delete(ident)
    db.flush()
    if was_primary:
        nxt = next((i for i in user.identities if i.provider == ident.provider and i.verified_at is not None), None)
        if nxt is not None:
            set_primary(db, user, nxt)
        elif ident.provider == "email":
            user.email = None
            user.email_verified = False
            sync_profile(db, user)
    db.flush()


def touch(ident: AuthIdentity) -> None:
    ident.last_used_at = now()


def cancel_phone_recovery(user: User) -> None:
    """Any sign-in with another identity cancels a pending phone-only recovery."""
    for i in user.identities:
        if i.provider == "phone" and i.recovery_requested_at is not None:
            i.recovery_requested_at = None


def sync_profile(db: Session, user: User) -> None:
    prof = db.execute(select(Profile).where(Profile.owner_id == user.id)).scalar_one_or_none()
    if prof is None:
        return
    if prof.email != user.email:
        prof.email = user.email
    if user.name and not prof.display_name:
        prof.display_name = user.name


def display(ident: AuthIdentity) -> str:
    if ident.provider == "google":
        return ident.email or "Google account"
    return ident.subject


def mask_email(email: str) -> str:
    """``satya@gmail.com`` -> ``s***@gmail.com`` (first letter + *** + domain)."""
    local, _, domain = (email or "").partition("@")
    if not local or not domain:
        return "***"
    return f"{local[0]}***@{domain}"


def mask_phone(phone: str) -> str:
    """``+919876543210`` -> ``••••••••10`` style: only the last two digits are shown."""
    digits = "".join(ch for ch in (phone or "") if ch.isdigit())
    return f"***{digits[-2:]}" if len(digits) >= 2 else "***"


def masked_label(user: User) -> Optional[str]:
    """A safe name for a profile: its first verified email/Google address (masked), else its phone (masked)."""
    for i in first_order(user):
        if i.provider in ("email", "google"):
            addr = i.email if i.provider == "google" else i.subject
            if addr:
                return mask_email(addr)
    for i in first_order(user):
        if i.provider == "phone":
            return mask_phone(i.subject)
    return mask_email(user.email) if user.email else None


def first_order(user: User) -> list[AuthIdentity]:
    """Verified identities, earliest verified first (the first one is the profile's *original* sign-in way)."""
    far = datetime.max.replace(tzinfo=timezone.utc)
    return sorted(verified(user), key=lambda i: (i.verified_at or far, i.created_at or far))


def is_first(user: User, ident: AuthIdentity) -> bool:
    order = first_order(user)
    return bool(order) and order[0].id == ident.id


def identity_out(user: User, ident: AuthIdentity) -> dict:
    return {
        "id": ident.id, "provider": ident.provider, "display": display(ident),
        "email": ident.email if ident.provider == "google" else (ident.subject if ident.provider == "email" else None),
        "phone": ident.subject if ident.provider == "phone" else None,
        "verified": ident.verified_at is not None, "verified_at": ident.verified_at,
        "is_primary": ident.is_primary, "added_at": ident.created_at, "last_used_at": ident.last_used_at,
        "can_remove": can_remove(user, ident),
        "is_first": is_first(user, ident),
    }


def audit_identity(db: Session, user_id: uuid.UUID, ident: AuthIdentity, action: str,
                   extra: Optional[dict] = None) -> None:
    audit(db, user_id, "auth_identity", ident.id, action, None,
          {"provider": ident.provider, "display": display(ident), **(extra or {})})
