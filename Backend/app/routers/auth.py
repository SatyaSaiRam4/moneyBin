"""Backend-owned authentication: email + password with emailed codes, Google ID tokens, JWT + refresh rotation."""

from __future__ import annotations

import logging
import uuid
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import AppError, bad_request, unauthorized
from ..models import AuthCode, Profile, User, UserIdentity
from ..services import email as mailer
from ..services import google_auth, passwords, tokens
from ..services.tokens import now

log = logging.getLogger("moneytrack.auth")

router = APIRouter(prefix="/auth", tags=["auth"])

CODE_TTL = timedelta(minutes=10)
CODE_MAX_ATTEMPTS = 5
CODE_RESEND_SECONDS = 60
LOCKOUT_THRESHOLD = 10
LOCKOUT_DURATION = timedelta(minutes=15)


# ---------------- errors ----------------
def rate_limited(retry_after: int, message: str = "too many requests, please wait") -> AppError:
    return AppError(429, "rate_limited", message, {"retry_after": max(1, int(retry_after))})


def invalid_code() -> AppError:
    return AppError(400, "invalid_code", "the code is invalid or has expired")


def invalid_credentials() -> AppError:
    return AppError(401, "invalid_credentials", "incorrect email or password")


def _check_password(pw: str) -> None:
    if len(pw) < passwords.PASSWORD_MIN_LENGTH:
        raise AppError(422, "validation_error",
                       f"password must be at least {passwords.PASSWORD_MIN_LENGTH} characters")


# ---------------- helpers ----------------
def _user_by_email(db: Session, email: str, lock: bool = False) -> Optional[User]:
    stmt = select(User).where(User.email == email)
    if lock:
        stmt = stmt.with_for_update()
    return db.execute(stmt).scalar_one_or_none()


def auth_user(user: User) -> dict:
    providers = (["password"] if user.password_hash else []) + sorted({i.provider for i in user.identities})
    return {"id": user.id, "email": user.email, "name": user.name, "email_verified": user.email_verified,
            "providers": providers, "avatar_url": user.avatar_url}


def _token_pair(db: Session, user: User, request: Request, family_id: Optional[uuid.UUID] = None,
                refresh_raw: Optional[str] = None) -> dict:
    if refresh_raw is None:
        refresh_raw, _ = tokens.issue_refresh_token(db, user.id, family_id, request.headers.get("user-agent"))
    access = tokens.issue_access_token(user)
    out = {"access_token": access, "refresh_token": refresh_raw, "token_type": "bearer",
           "expires_in": tokens.ACCESS_TTL_SECONDS, "user": auth_user(user)}
    db.commit()
    return out


def _sync_profile(db: Session, user: User) -> None:
    prof = db.execute(select(Profile).where(Profile.owner_id == user.id)).scalar_one_or_none()
    if prof is None:
        return
    if prof.email != user.email:
        prof.email = user.email
    if user.name and not prof.display_name:
        prof.display_name = user.name


def _issue_code(db: Session, email: str, purpose: str, send: bool = True) -> None:
    """Create a fresh code (invalidating older ones) and email it.

    A row is written even when ``send`` is False (no such account) so that rate limiting behaves
    identically for known and unknown emails. Raises rate_limited / email_send_failed.
    """
    ts = now()
    last = db.execute(
        select(func.max(AuthCode.created_at)).where(AuthCode.email == email, AuthCode.purpose == purpose)
    ).scalar()
    if last is not None:
        elapsed = (ts - last).total_seconds()
        if elapsed < CODE_RESEND_SECONDS:
            raise rate_limited(CODE_RESEND_SECONDS - elapsed, "please wait before requesting another code")
    if not mailer.email_enabled():  # checked even for unknown emails: same answer either way
        log.error("cannot send %s code: no email provider configured", purpose)
        raise mailer.send_failed()
    # housekeeping: invalidate older codes for this email+purpose, purge stale rows
    db.execute(
        AuthCode.__table__.update()
        .where(AuthCode.email == email, AuthCode.purpose == purpose, AuthCode.consumed_at.is_(None))
        .values(consumed_at=ts)
    )
    db.execute(delete(AuthCode).where(AuthCode.created_at < ts - timedelta(days=2)))
    code = tokens.new_code()
    db.add(AuthCode(email=email, purpose=purpose, code_hash=tokens.hash_code(email, purpose, code),
                    expires_at=ts + CODE_TTL, created_at=ts))
    db.flush()
    if send:
        try:
            mailer.send_code_email(email, purpose, code)
        except AppError:
            db.rollback()
            raise
    db.commit()


def _consume_code(db: Session, email: str, purpose: str, code: str) -> None:
    """Validate the newest live code. Wrong guesses count; 5 wrong → code dead. Raises invalid_code."""
    ts = now()
    row = db.execute(
        select(AuthCode)
        .where(AuthCode.email == email, AuthCode.purpose == purpose, AuthCode.consumed_at.is_(None))
        .order_by(AuthCode.created_at.desc()).limit(1).with_for_update()
    ).scalar_one_or_none()
    if row is None or row.expires_at <= ts or row.attempts >= CODE_MAX_ATTEMPTS:
        db.rollback()
        raise invalid_code()
    candidate = tokens.hash_code(email, purpose, code.strip())
    if not tokens.codes_equal(candidate, row.code_hash):
        row.attempts += 1
        if row.attempts >= CODE_MAX_ATTEMPTS:
            row.consumed_at = ts
        db.commit()
        raise invalid_code()
    row.consumed_at = ts


def _load_user(db: Session, cu: CurrentUser) -> User:
    user = db.get(User, cu.user_id)
    if user is None:
        raise unauthorized("no account for this token")
    return user


# ---------------- endpoints ----------------
@router.get("/config", response_model=schemas.AuthConfigOut)
def auth_config():
    return {"google_web_client_id": google_auth.web_client_id(), "email_enabled": mailer.email_enabled(),
            "password_min_length": passwords.PASSWORD_MIN_LENGTH}


@router.post("/signup", response_model=schemas.SignupOut, status_code=201)
def signup(body: schemas.SignupIn, db: Session = Depends(get_db)):
    _check_password(body.password)
    user = _user_by_email(db, body.email, lock=True)
    if user is not None and user.email_verified:
        raise AppError(409, "email_taken", "an account with this email already exists")
    name = (body.name or "").strip() or None
    if user is None:
        user = User(email=body.email, name=name, password_hash=passwords.hash_password(body.password),
                    email_verified=False)
        db.add(user)
    else:
        # Unverified accounts are unclaimed: the latest signup sets the password (verification proves ownership).
        user.password_hash = passwords.hash_password(body.password)
        if name:
            user.name = name
    db.commit()
    try:
        _issue_code(db, body.email, "verify_email")
    except AppError as exc:
        if exc.code != "rate_limited":
            raise
        # a code was sent less than 60 s ago; it is still valid
    return {"status": "verification_sent", "email": body.email}


@router.post("/verify-email", response_model=schemas.TokenPairOut)
def verify_email(body: schemas.EmailCodeIn, request: Request, db: Session = Depends(get_db)):
    user = _user_by_email(db, body.email, lock=True)
    if user is None:
        raise invalid_code()
    _consume_code(db, body.email, "verify_email", body.code)
    user.email_verified = True
    user.failed_login_count = 0
    user.locked_until = None
    user.last_login_at = now()
    _sync_profile(db, user)
    return _token_pair(db, user, request)


@router.post("/resend-code", response_model=schemas.StatusOut)
def resend_code(body: schemas.ResendCodeIn, db: Session = Depends(get_db)):
    user = _user_by_email(db, body.email)
    if body.purpose == "verify_email":
        send = user is not None and not user.email_verified
    else:
        send = user is not None
    _issue_code(db, body.email, body.purpose, send=send)
    return {"status": "sent"}


@router.post("/login", response_model=schemas.TokenPairOut)
def login(body: schemas.LoginIn, request: Request, db: Session = Depends(get_db)):
    ts = now()
    user = _user_by_email(db, body.email, lock=True)
    if user is not None and user.locked_until is not None and user.locked_until > ts:
        db.rollback()
        raise rate_limited((user.locked_until - ts).total_seconds(),
                           "too many failed attempts, try again later")
    if user is None or not passwords.verify_password(user.password_hash, body.password):
        if user is not None:
            user.failed_login_count += 1
            if user.failed_login_count >= LOCKOUT_THRESHOLD:
                user.locked_until = ts + LOCKOUT_DURATION
                user.failed_login_count = 0
                log.warning("account locked after repeated failures: %s", user.id)
            db.commit()
        raise invalid_credentials()
    user.failed_login_count = 0
    user.locked_until = None
    if passwords.needs_rehash(user.password_hash):
        user.password_hash = passwords.hash_password(body.password)
    if not user.email_verified:
        db.commit()
        try:
            _issue_code(db, user.email, "verify_email")
        except AppError as exc:
            if exc.code != "rate_limited":
                raise
        raise AppError(403, "email_not_verified", "verify your email to continue; we sent you a new code")
    user.last_login_at = ts
    return _token_pair(db, user, request)


@router.post("/google", response_model=schemas.TokenPairOut)
def google_login(body: schemas.GoogleIn, request: Request, db: Session = Depends(get_db)):
    try:
        ident = google_auth.verify_google_id_token(body.id_token)
    except google_auth.GoogleTokenError as exc:
        raise AppError(401, "invalid_credentials", str(exc))
    link = db.execute(
        select(UserIdentity).where(UserIdentity.provider == "google", UserIdentity.provider_subject == ident.subject)
    ).scalar_one_or_none()
    if link is not None:
        user = db.get(User, link.user_id)
        link.email = ident.email
    else:
        user = _user_by_email(db, ident.email, lock=True)
        if user is None:
            user = User(email=ident.email, name=ident.name, avatar_url=ident.picture, email_verified=True)
            db.add(user)
            db.flush()
        elif not user.email_verified:
            # Google proved ownership of an unclaimed address: drop any password set by an unverified signup.
            user.password_hash = None
            user.email_verified = True
        db.add(UserIdentity(user_id=user.id, provider="google", provider_subject=ident.subject, email=ident.email))
        db.flush()
        db.refresh(user, ["identities"])
    if not user.name and ident.name:
        user.name = ident.name
    if not user.avatar_url and ident.picture:
        user.avatar_url = ident.picture
    user.failed_login_count = 0
    user.locked_until = None
    user.last_login_at = now()
    _sync_profile(db, user)
    return _token_pair(db, user, request)


@router.post("/password/forgot", response_model=schemas.StatusOut)
def forgot_password(body: schemas.ForgotIn, db: Session = Depends(get_db)):
    user = _user_by_email(db, body.email)
    try:
        _issue_code(db, body.email, "reset_password", send=user is not None)
    except AppError as exc:
        if exc.code != "rate_limited":
            raise
    return {"status": "sent"}


@router.post("/password/reset", response_model=schemas.TokenPairOut)
def reset_password(body: schemas.ResetIn, request: Request, db: Session = Depends(get_db)):
    _check_password(body.new_password)
    user = _user_by_email(db, body.email, lock=True)
    if user is None:
        raise invalid_code()
    _consume_code(db, body.email, "reset_password", body.code)
    user.password_hash = passwords.hash_password(body.new_password)
    user.email_verified = True
    user.failed_login_count = 0
    user.locked_until = None
    user.last_login_at = now()
    tokens.revoke_all_for_user(db, user.id)
    return _token_pair(db, user, request)


@router.post("/refresh", response_model=schemas.TokenPairOut)
def refresh(body: schemas.RefreshIn, request: Request, db: Session = Depends(get_db)):
    try:
        new_raw, user = tokens.rotate_refresh_token(db, body.refresh_token, request.headers.get("user-agent"))
    except tokens.RefreshError as exc:
        db.rollback()
        raise unauthorized(str(exc))
    return _token_pair(db, user, request, refresh_raw=new_raw)


@router.post("/logout", response_model=schemas.StatusOut)
def logout(body: schemas.RefreshIn, db: Session = Depends(get_db)):
    tokens.revoke_token(db, body.refresh_token)
    db.commit()
    return {"status": "ok"}


@router.post("/logout-all", response_model=schemas.StatusOut)
def logout_all(cu: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    tokens.revoke_all_for_user(db, cu.user_id)
    db.commit()
    return {"status": "ok"}


@router.get("/me", response_model=schemas.AuthUserOut)
def get_auth_me(cu: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return auth_user(_load_user(db, cu))


@router.patch("/me", response_model=schemas.AuthUserOut)
def patch_auth_me(body: schemas.AuthMePatch, cu: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    user = _load_user(db, cu)
    if "name" in body.model_fields_set:
        user.name = (body.name or "").strip() or None
        prof = db.execute(select(Profile).where(Profile.owner_id == user.id)).scalar_one_or_none()
        if prof is not None and user.name:
            prof.display_name = user.name
    db.commit()
    return auth_user(user)


@router.post("/password/change", response_model=schemas.StatusOut)
def change_password(body: schemas.PasswordChangeIn, cu: CurrentUser = Depends(current_user),
                    db: Session = Depends(get_db)):
    user = _load_user(db, cu)
    _check_password(body.new_password)
    if user.password_hash is not None:
        if not body.current_password or not passwords.verify_password(user.password_hash, body.current_password):
            raise invalid_credentials()
    elif body.current_password:
        raise bad_request("this account has no password yet; omit current_password to set one")
    user.password_hash = passwords.hash_password(body.new_password)
    db.commit()
    return {"status": "ok"}
