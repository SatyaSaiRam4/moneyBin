"""Access JWTs (HS256), refresh-token rotation and one-time code hashing."""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Optional

import jwt
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..models import RefreshToken, User

log = logging.getLogger("moneytrack.auth")

ISSUER = "moneytrack"
AUDIENCE = "moneytrack-app"
ACCESS_TTL_SECONDS = 15 * 60
REFRESH_TTL = timedelta(days=60)
RECENT_AUTH_SECONDS = 5 * 60  # sensitive actions need a sign-in / re-check this recent


@lru_cache(maxsize=1)
def jwt_secret() -> bytes:
    secret = os.getenv("JWT_SECRET", "").strip()
    if secret:
        if len(secret) < 32:
            log.warning("JWT_SECRET is shorter than 32 characters; use a longer random value")
        return secret.encode()
    db_url = os.getenv("DATABASE_URL", "").strip()
    if not db_url:
        raise RuntimeError("JWT_SECRET is not set and DATABASE_URL is unavailable to derive one")
    log.warning("JWT_SECRET is not set; deriving a signing key from DATABASE_URL. Set JWT_SECRET in production.")
    return hmac.new(b"moneytrack-jwt-secret-v1", db_url.encode(), hashlib.sha256).hexdigest().encode()


def _pepper() -> bytes:
    return hmac.new(jwt_secret(), b"moneytrack-code-pepper-v1", hashlib.sha256).digest()


def now() -> datetime:
    return datetime.now(timezone.utc)


# ---------------- access tokens ----------------
def issue_access_token(user: User, recent_auth: bool = False) -> str:
    """``recent_auth=True`` stamps ``rat`` (the time the user last proved who they are: sign-in or re-check).

    Refreshed tokens never carry ``rat``, so a sensitive action needs a fresh proof after 5 minutes.
    """
    iat = now()
    claims = {
        "iss": ISSUER,
        "aud": AUDIENCE,
        "sub": str(user.id),
        "email": user.email,
        "iat": int(iat.timestamp()),
        "exp": int((iat + timedelta(seconds=ACCESS_TTL_SECONDS)).timestamp()),
        "jti": secrets.token_hex(8),
    }
    if recent_auth:
        claims["rat"] = int(iat.timestamp())
    return jwt.encode(claims, jwt_secret(), algorithm="HS256")


def is_own_token(token: str) -> bool:
    """Cheap check (no signature) whether the token claims to be one of ours."""
    try:
        if jwt.get_unverified_header(token).get("alg") != "HS256":
            return False
        return jwt.decode(token, options={"verify_signature": False}).get("iss") == ISSUER
    except jwt.PyJWTError:
        return False


def decode_access_token(token: str) -> dict:
    """Raises jwt.PyJWTError on any problem."""
    return jwt.decode(
        token, jwt_secret(), algorithms=["HS256"], audience=AUDIENCE, issuer=ISSUER,
        options={"require": ["exp", "sub", "iss", "aud"]},
    )


# ---------------- hashing helpers ----------------
def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def hash_code(email: str, purpose: str, code: str) -> str:
    msg = f"{email}|{purpose}|{code}".encode()
    return hmac.new(_pepper(), msg, hashlib.sha256).hexdigest()


def codes_equal(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def new_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


# ---------------- refresh tokens ----------------
def issue_refresh_token(db: Session, user_id: uuid.UUID, family_id: Optional[uuid.UUID] = None,
                        user_agent: Optional[str] = None,
                        device_install_id: Optional[str] = None) -> tuple[str, RefreshToken]:
    raw = secrets.token_urlsafe(48)
    row = RefreshToken(
        id=uuid.uuid4(), user_id=user_id, token_hash=sha256_hex(raw), family_id=family_id or uuid.uuid4(),
        expires_at=now() + REFRESH_TTL, user_agent=(user_agent or None) and user_agent[:500],
        device_install_id=device_install_id,
    )
    db.add(row)
    db.flush()
    return raw, row


class RefreshError(Exception):
    pass


def rotate_refresh_token(db: Session, raw: str, user_agent: Optional[str] = None) -> tuple[str, User]:
    """Revoke ``raw`` and return a new token in the same family.

    Reuse of an already-revoked token revokes the whole family (likely theft). The caller commits.
    """
    row = db.execute(
        select(RefreshToken).where(RefreshToken.token_hash == sha256_hex(raw)).with_for_update()
    ).scalar_one_or_none()
    if row is None:
        raise RefreshError("invalid refresh token")
    ts = now()
    if row.revoked_at is not None:
        revoke_family(db, row.family_id)
        db.commit()
        log.warning("refresh token reuse detected; family %s revoked", row.family_id)
        raise RefreshError("refresh token reuse detected")
    if row.expires_at <= ts:
        raise RefreshError("refresh token expired")
    user = db.get(User, row.user_id)
    if user is None:
        raise RefreshError("invalid refresh token")
    new_raw, new_row = issue_refresh_token(db, row.user_id, row.family_id, user_agent or row.user_agent,
                                           row.device_install_id)
    row.revoked_at = ts
    row.replaced_by_id = new_row.id
    return new_raw, user


def revoke_family(db: Session, family_id: uuid.UUID) -> None:
    db.execute(update(RefreshToken).where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
               .values(revoked_at=now()))


def revoke_token(db: Session, raw: str) -> None:
    db.execute(update(RefreshToken).where(RefreshToken.token_hash == sha256_hex(raw), RefreshToken.revoked_at.is_(None))
               .values(revoked_at=now()))


def revoke_for_device(db: Session, user_id: uuid.UUID, install_id: str) -> None:
    db.execute(update(RefreshToken).where(RefreshToken.user_id == user_id, RefreshToken.device_install_id == install_id,
                                          RefreshToken.revoked_at.is_(None)).values(revoked_at=now()))


def revoke_all_for_user(db: Session, user_id: uuid.UUID, except_family: Optional[uuid.UUID] = None) -> None:
    stmt = update(RefreshToken).where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
    if except_family is not None:
        stmt = stmt.where(RefreshToken.family_id != except_family)
    db.execute(stmt.values(revoked_at=now()))
