"""Access-token verification and the ``current_user`` dependency.

Order: MoneyTrack's own HS256 tokens (iss=moneytrack), then legacy Supabase tokens, plus the
``X-Dev-User`` bypass when ``ALLOW_DEV_AUTH=true``.
"""

from __future__ import annotations

import os
import uuid
from dataclasses import dataclass
from functools import lru_cache
from typing import Optional

import jwt
from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from connections import get_db

from .errors import unauthorized
from .models import Category, Profile, User
from .services import tokens as own_tokens

SYSTEM_CATEGORIES = [
    "Food", "Groceries", "Petrol", "Rent", "Shopping", "Bills", "Travel", "Health",
    "Education", "Entertainment", "Salary", "Loan", "Gift", "Investment", "Fees", "Other",
]
AUDIENCE = "authenticated"


@dataclass(frozen=True)
class CurrentUser:
    user_id: uuid.UUID
    email: Optional[str]


def _env(name: str) -> str:
    return os.getenv(name, "").strip()


@lru_cache(maxsize=4)
def _jwks_client(url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(url, cache_keys=True, lifespan=3600)


def verify_token(token: str) -> dict:
    """Verify an access token (ours first, then Supabase). Raises AppError(401) on any failure."""
    if own_tokens.is_own_token(token):
        try:
            return own_tokens.decode_access_token(token)
        except jwt.ExpiredSignatureError:
            raise unauthorized("token expired")
        except jwt.PyJWTError:
            raise unauthorized("invalid token")
    return verify_supabase_token(token)


def verify_supabase_token(token: str) -> dict:
    """Verify a legacy Supabase access token. Raises AppError(401) on any failure."""
    supabase_url = _env("SUPABASE_URL").rstrip("/")
    secret = _env("SUPABASE_JWT_SECRET")
    if not supabase_url and not secret:
        raise unauthorized("server auth is not configured")
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError:
        raise unauthorized("invalid token")
    alg = header.get("alg")
    try:
        if alg == "HS256":
            if not secret:
                raise unauthorized("invalid token")
            return jwt.decode(token, secret, algorithms=["HS256"], audience=AUDIENCE)
        if alg in ("ES256", "RS256") and supabase_url:
            client = _jwks_client(f"{supabase_url}/auth/v1/.well-known/jwks.json")
            key = client.get_signing_key_from_jwt(token)
            return jwt.decode(token, key.key, algorithms=["ES256", "RS256"], audience=AUDIENCE)
    except jwt.ExpiredSignatureError:
        raise unauthorized("token expired")
    except jwt.PyJWTError:
        raise unauthorized("invalid token")
    raise unauthorized("invalid token")


def ensure_profile(db: Session, user: CurrentUser, require_account: bool = False) -> None:
    """Create the profile and seed system categories on first access (idempotent)."""
    exists = db.execute(select(Profile.id).where(Profile.owner_id == user.user_id)).first()
    if exists:
        return
    account = db.execute(select(User.email, User.name).where(User.id == user.user_id)).first()
    if require_account and account is None:
        # e.g. a still-unexpired access token of a deleted account: never resurrect its data
        raise unauthorized("account no longer exists")
    email = (account.email if account else None) or user.email
    name = account.name if account else None
    db.execute(
        pg_insert(Profile)
        .values(id=uuid.uuid4(), owner_id=user.user_id, email=email, display_name=name, preferences={})
        .on_conflict_do_nothing(index_elements=["owner_id"])
    )
    db.execute(
        pg_insert(Category)
        .values([
            {"id": uuid.uuid4(), "owner_id": user.user_id, "name": n, "is_system": True}
            for n in SYSTEM_CATEGORIES
        ])
        .on_conflict_do_nothing(constraint="uq_categories_owner_name")
    )
    db.commit()


def _user_from_request(request: Request) -> CurrentUser:
    if _env("ALLOW_DEV_AUTH").lower() == "true":
        dev = request.headers.get("X-Dev-User")
        if dev:
            try:
                return CurrentUser(user_id=uuid.UUID(dev), email=None)
            except ValueError:
                raise unauthorized("invalid X-Dev-User")
    auth = request.headers.get("Authorization", "")
    scheme, _, token = auth.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise unauthorized("missing bearer token")
    claims = verify_token(token.strip())
    try:
        user_id = uuid.UUID(str(claims.get("sub")))
    except ValueError:
        raise unauthorized("invalid token subject")
    return CurrentUser(user_id=user_id, email=claims.get("email"))


def current_user(request: Request, db: Session = Depends(get_db)) -> CurrentUser:
    user = _user_from_request(request)
    token = request.headers.get("Authorization", "").partition(" ")[2].strip()
    ensure_profile(db, user, require_account=bool(token) and own_tokens.is_own_token(token))
    return user
