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
from ..auth import CurrentUser, current_user, require_recent_auth
from ..errors import AppError, bad_request, unauthorized
from ..models import AuthCode, DeviceToken, Profile, User
from ..services import email as mailer
from ..services import google_auth, passwords, tokens
from ..services import identity as ids
from ..services import sms
from ..services.tokens import now

log = logging.getLogger("moneytrack.auth")

router = APIRouter(prefix="/auth", tags=["auth"])

CODE_TTL = timedelta(minutes=10)
CODE_MAX_ATTEMPTS = 5
CODE_RESEND_SECONDS = 60
LOCKOUT_THRESHOLD = 10
LOCKOUT_DURATION = timedelta(minutes=15)
HOURLY_CODE_CAP = 5  # phone, linking and re-check codes per target per hour (SMS costs money)
CAPPED_PURPOSES = {"phone_login", "link_email", "link_phone", "reauth", "phone_second_factor"}
DEVICE_HEADER = "X-Device-Install-Id"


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
    return ids.user_by_email(db, email, lock)


def auth_user(user: User) -> dict:
    kinds = {i.provider for i in user.identities if i.verified_at is not None and i.provider != "email"}
    providers = (["password"] if user.password_hash else []) + sorted(kinds)
    return {"id": user.id, "email": user.email, "name": user.name, "email_verified": user.email_verified,
            "providers": providers, "avatar_url": user.avatar_url, "phone": ids.primary_phone(user)}


def device_install_id(request: Request) -> Optional[str]:
    raw = (request.headers.get(DEVICE_HEADER) or "").strip()
    if 8 <= len(raw) <= 64 and all(c.isalnum() or c == "-" for c in raw):
        return raw
    return None


def _authorize_device(db: Session, user: User, install_id: Optional[str], request: Request) -> None:
    """A fresh sign-in on a phone makes it an authorized phone of this profile (again, if it was removed)."""
    if not install_id:
        return
    ts = now()
    d = db.execute(select(DeviceToken).where(DeviceToken.owner_id == user.id, DeviceToken.install_id == install_id)
                   .with_for_update()).scalar_one_or_none()
    if d is None:
        ua = (request.headers.get("user-agent") or "")[:120] or None
        d = DeviceToken(owner_id=user.id, install_id=install_id, platform="android", model=ua, first_seen_at=ts)
        db.add(d)
    d.authorized = True
    d.revoked_at = None
    d.last_seen_at = ts
    db.flush()


def _token_pair(db: Session, user: User, request: Request, family_id: Optional[uuid.UUID] = None,
                refresh_raw: Optional[str] = None, new_profile: bool = False) -> dict:
    """``refresh_raw`` given = a refresh (no proof of identity); otherwise a sign-in (recent auth)."""
    signing_in = refresh_raw is None
    if signing_in:
        install = device_install_id(request)
        refresh_raw, _ = tokens.issue_refresh_token(db, user.id, family_id, request.headers.get("user-agent"),
                                                    install)
        _authorize_device(db, user, install, request)
    access = tokens.issue_access_token(user, recent_auth=signing_in)
    out = {"access_token": access, "refresh_token": refresh_raw, "token_type": "bearer",
           "expires_in": tokens.ACCESS_TTL_SECONDS, "user": auth_user(user), "new_profile": new_profile}
    db.commit()
    return out


def _sync_profile(db: Session, user: User) -> None:
    ids.sync_profile(db, user)


def _issue_code(db: Session, email: str, purpose: str, send: bool = True, channel: str = "email",
                bind: str = "") -> None:
    """Create a fresh code (invalidating older ones) and send it by email (or SMS for ``channel="sms"``).

    ``email`` is the target: an email address or an E.164 phone. ``bind`` (e.g. a profile id) is mixed into
    the hash so a linking / re-check code only works for the session that asked for it.
    A row is written even when ``send`` is False (no such account) so that rate limiting behaves
    identically for known and unknown emails. Raises rate_limited / email_send_failed / phone_not_configured.
    """
    ts = now()
    last = db.execute(
        select(func.max(AuthCode.created_at)).where(AuthCode.email == email, AuthCode.purpose == purpose)
    ).scalar()
    if last is not None:
        elapsed = (ts - last).total_seconds()
        if elapsed < CODE_RESEND_SECONDS:
            raise rate_limited(CODE_RESEND_SECONDS - elapsed, "please wait before requesting another code")
    if purpose in CAPPED_PURPOSES:
        recent = db.execute(select(func.count()).select_from(AuthCode).where(
            AuthCode.email == email, AuthCode.created_at > ts - timedelta(hours=1))).scalar() or 0
        if recent >= HOURLY_CODE_CAP:
            raise rate_limited(3600, "too many codes for this number or email, please try again in an hour")
    if channel == "sms":
        if not sms.sms_enabled():
            raise sms.not_configured()
    elif not mailer.email_enabled():  # checked even for unknown emails: same answer either way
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
    db.add(AuthCode(email=email, purpose=purpose, code_hash=tokens.hash_code(email + bind, purpose, code),
                    expires_at=ts + CODE_TTL, created_at=ts))
    db.flush()
    if send:
        try:
            if channel == "sms":
                sms.send_code(email, code)
            else:
                mailer.send_code_email(email, purpose, code)
        except AppError:
            db.rollback()
            raise
    db.commit()


def _consume_code(db: Session, email: str, purpose: str, code: str, bind: str = "") -> None:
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
    candidate = tokens.hash_code(email + bind, purpose, code.strip())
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
            "password_min_length": passwords.PASSWORD_MIN_LENGTH, "phone_enabled": sms.sms_enabled(),
            "phone_default_country": "+91"}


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
        db.flush()
        if ids.find(db, "email", body.email) is None:
            ids.link(db, user, "email", body.email, is_verified=False)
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
    ident = ids.link(db, user, "email", body.email)
    ids.touch(ident)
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
    ident = ids.find(db, "email", body.email)
    if ident is None or ident.verified_at is None:
        db.commit()
        try:
            _issue_code(db, body.email, "verify_email")
        except AppError as exc:
            if exc.code != "rate_limited":
                raise
        raise AppError(403, "email_not_verified", "verify your email to continue; we sent you a new code")
    ids.touch(ident)
    ids.cancel_phone_recovery(user)
    user.last_login_at = ts
    return _token_pair(db, user, request)


@router.post("/google", response_model=schemas.TokenPairOut)
def google_login(body: schemas.GoogleIn, request: Request, db: Session = Depends(get_db)):
    try:
        ident = google_auth.verify_google_id_token(body.id_token)
    except google_auth.GoogleTokenError as exc:
        raise AppError(401, "invalid_credentials", str(exc))
    user, _created = google_sign_in(db, ident)
    return _token_pair(db, user, request, new_profile=_created)


def google_sign_in(db: Session, ident: google_auth.GoogleIdentity) -> tuple[User, bool]:
    """Profile for a verified Google account: its linked profile (by ``sub``), else the profile that owns
    the Google email (the account is linked to it), else a brand-new profile. Returns (user, created)."""
    created = False
    link = ids.find(db, "google", ident.subject, lock=True)
    if link is not None:
        user = db.get(User, link.user_id)
        link.email = ident.email
        if link.verified_at is None:
            link.verified_at = now()
    else:
        user = _user_by_email(db, ident.email, lock=True)
        if user is None:
            user = User(email=ident.email, name=ident.name, avatar_url=ident.picture, email_verified=True)
            db.add(user)
            db.flush()
            ids.link(db, user, "email", ident.email)
            created = True
        elif not user.email_verified and user.email == ident.email:
            # Google proved ownership of an unclaimed address: drop any password set by an unverified signup.
            user.password_hash = None
            user.email_verified = True
            ids.link(db, user, "email", ident.email)
        link = ids.link(db, user, "google", ident.subject, email=ident.email)
        ids.audit_identity(db, user.id, link, "link", {"via": "google_sign_in"})
    ids.touch(link)
    ids.cancel_phone_recovery(user)
    if not user.name and ident.name:
        user.name = ident.name
    if not user.avatar_url and ident.picture:
        user.avatar_url = ident.picture
    user.failed_login_count = 0
    user.locked_until = None
    user.last_login_at = now()
    _sync_profile(db, user)
    return user, created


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
    ident = ids.link(db, user, "email", body.email)  # the code proved this email
    ids.touch(ident)
    ids.cancel_phone_recovery(user)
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


# =====================================================================================
# Phase 1B: mobile number codes, second factor for phone sign-in, recent-auth re-check,
# linked sign-in ways ("identities").
# =====================================================================================
PHONE_RECOVERY_COOLING = timedelta(days=7)
CHALLENGE_AUD = "moneytrack-phone-2fa"
CHALLENGE_TTL = timedelta(minutes=10)


def _phone(raw: str) -> str:
    try:
        return sms.normalize_phone(raw)
    except sms.PhoneError as exc:
        raise AppError(422, "invalid_phone", str(exc))


def _check_lockout(db: Session, user: User) -> None:
    ts = now()
    if user.locked_until is not None and user.locked_until > ts:
        db.rollback()
        raise rate_limited((user.locked_until - ts).total_seconds(), "too many failed attempts, try again later")


def _password_failed(db: Session, user: User) -> AppError:
    user.failed_login_count += 1
    if user.failed_login_count >= LOCKOUT_THRESHOLD:
        user.locked_until = now() + LOCKOUT_DURATION
        user.failed_login_count = 0
        log.warning("account locked after repeated failures: %s", user.id)
    db.commit()
    return AppError(401, "invalid_credentials", "that password is not right")


def _verify_factor(db: Session, user: User, *, password: Optional[str], code: Optional[str],
                   code_targets: list[tuple[str, str]], google_id_token: Optional[str]) -> None:
    """Prove the person controls ``user`` with ONE of: password, a code we sent (``code_targets`` =
    [(target, purpose)] it may have gone to) or a Google ID token of a Google account linked to ``user``."""
    if password:
        _check_lockout(db, user)
        if not passwords.verify_password(user.password_hash, password):
            raise _password_failed(db, user)
        user.failed_login_count = 0
        return
    if google_id_token:
        try:
            g = google_auth.verify_google_id_token(google_id_token)
        except google_auth.GoogleTokenError as exc:
            raise AppError(401, "invalid_credentials", str(exc))
        link = ids.find(db, "google", g.subject)
        if link is None or link.user_id != user.id or link.verified_at is None:
            raise AppError(401, "invalid_credentials", "that Google account is not linked to this profile")
        ids.touch(link)
        return
    if code:
        last_error: Optional[AppError] = None
        for target, purpose in code_targets:
            try:
                _consume_code(db, target, purpose, code, bind=str(user.id))
                return
            except AppError as exc:
                last_error = exc
        raise last_error or invalid_code()
    raise bad_request("give a password, a code or a Google sign-in")


# ---------------- phone sign-in ----------------
def _challenge(user: User, phone_ident_id: uuid.UUID) -> str:
    import jwt as _jwt
    exp = now() + CHALLENGE_TTL
    return _jwt.encode({"aud": CHALLENGE_AUD, "sub": str(user.id), "iid": str(phone_ident_id),
                        "exp": int(exp.timestamp())}, tokens.jwt_secret(), algorithm="HS256")


def _read_challenge(db: Session, token: str):
    import jwt as _jwt
    try:
        claims = _jwt.decode(token, tokens.jwt_secret(), algorithms=["HS256"], audience=CHALLENGE_AUD)
        user = db.get(User, uuid.UUID(claims["sub"]))
        ident_id = uuid.UUID(claims["iid"])
    except (_jwt.PyJWTError, KeyError, ValueError):
        raise AppError(401, "challenge_expired", "this sign-in step has expired; please start again")
    ident = next((i for i in user.identities if i.id == ident_id), None) if user else None
    if user is None or ident is None or ident.provider != "phone":
        raise AppError(401, "challenge_expired", "this sign-in step has expired; please start again")
    return user, ident


def _primary_email_target(user: User) -> Optional[str]:
    p = ids.primary(user, "email")
    if p is not None and p.verified_at is not None:
        return p.subject
    other = next((i for i in user.identities if i.provider == "email" and i.verified_at is not None), None)
    return other.subject if other else None


def _second_factor_error(user: User, ident) -> AppError:
    methods = []
    if user.password_hash:
        methods.append("password")
    email = _primary_email_target(user)
    if email and mailer.email_enabled():
        methods.append("email_code")
    if any(i.provider == "google" and i.verified_at is not None for i in user.identities):
        methods.append("google")
    details = {"challenge": _challenge(user, ident.id), "methods": methods,
               "email_hint": sms.mask_email(email) if email else None,
               "recovery_available_at": None, "cooling_off_days": PHONE_RECOVERY_COOLING.days}
    if ident.recovery_requested_at is not None:
        details["recovery_available_at"] = (ident.recovery_requested_at + PHONE_RECOVERY_COOLING).isoformat()
    return AppError(403, "second_factor_required",
                    "this account also has a Google account or email. Please confirm one of them too", details)


@router.post("/phone/start", response_model=schemas.PhoneCodeSentOut)
def phone_start(body: schemas.PhoneStartIn, db: Session = Depends(get_db)):
    """Text a 6-digit sign-in code. Works for new numbers too (sign-up)."""
    if not sms.sms_enabled():
        raise sms.not_configured()
    phone = _phone(body.phone)
    _issue_code(db, phone, "phone_login", channel="sms")
    return {"status": "sent", "phone": phone, "phone_masked": sms.mask_phone(phone)}


@router.post("/phone/verify", response_model=schemas.TokenPairOut)
def phone_verify(body: schemas.PhoneVerifyIn, request: Request, db: Session = Depends(get_db)):
    phone = _phone(body.phone)
    _consume_code(db, phone, "phone_login", body.code)
    ident = ids.find(db, "phone", phone, lock=True)
    created = False
    if ident is None or ident.verified_at is None:
        if ident is not None:  # an unverified number on some profile: the code just proved it
            user = db.get(User, ident.user_id)
            ident.verified_at = now()
        else:
            user = User(email=None, email_verified=False)
            db.add(user)
            db.flush()
            ident = ids.link(db, user, "phone", phone)
            created = True
    else:
        user = db.get(User, ident.user_id)
        # Recycled-number protection: a number alone cannot open a profile that also has a Google account /
        # email, unless one of those is proved too (second factor) or the cooling-off period has passed.
        if ids.other_verified(user, "phone"):
            ts = now()
            if ident.recovery_requested_at is None or ident.recovery_requested_at + PHONE_RECOVERY_COOLING > ts:
                db.commit()  # the phone code is used up either way
                raise _second_factor_error(user, ident)
            ident.recovery_requested_at = None
            ids.audit_identity(db, user.id, ident, "phone_recovery_completed")
    _check_lockout(db, user)
    ids.touch(ident)
    user.last_login_at = now()
    return _token_pair(db, user, request, new_profile=created)


@router.post("/phone/second-factor/send-code", response_model=schemas.CodeSentOut)
def phone_second_factor_send(body: schemas.ChallengeIn, db: Session = Depends(get_db)):
    user, _ident = _read_challenge(db, body.challenge)
    email = _primary_email_target(user)
    if email is None:
        raise AppError(409, "no_email", "this account has no email to send a code to")
    _issue_code(db, email, "phone_second_factor", bind=str(user.id))
    return {"status": "sent", "channel": "email", "hint": sms.mask_email(email)}


@router.post("/phone/second-factor", response_model=schemas.TokenPairOut)
def phone_second_factor(body: schemas.SecondFactorIn, request: Request, db: Session = Depends(get_db)):
    user, ident = _read_challenge(db, body.challenge)
    email = _primary_email_target(user)
    _verify_factor(db, user, password=body.password, code=body.code,
                   code_targets=[(email, "phone_second_factor")] if email else [],
                   google_id_token=body.google_id_token)
    ident.recovery_requested_at = None
    ids.touch(ident)
    user.last_login_at = now()
    return _token_pair(db, user, request)


@router.post("/phone/recovery", response_model=schemas.RecoveryOut, status_code=202)
def phone_recovery(body: schemas.ChallengeIn, db: Session = Depends(get_db)):
    """Lost the Google account / email too? Start the cooling-off clock. After 7 days the phone code alone
    opens the profile. Any sign-in with the other identity in the meantime cancels it."""
    user, ident = _read_challenge(db, body.challenge)
    if ident.recovery_requested_at is None:
        ident.recovery_requested_at = now()
        ids.audit_identity(db, user.id, ident, "phone_recovery_requested")
        email = _primary_email_target(user)
        db.commit()
        if email and mailer.email_enabled():
            try:
                mailer.send_email(
                    email, "Someone asked to open your MoneyTrack with your mobile number",
                    "<p>Someone asked to open your MoneyTrack account using only your mobile number. "
                    "If this was not you, sign in to MoneyTrack with Google or your email now: that cancels it.</p>",
                    "Someone asked to open your MoneyTrack account using only your mobile number. If this was "
                    "not you, sign in to MoneyTrack with Google or your email now: that cancels it.")
            except AppError:
                log.warning("phone recovery notice email failed for %s", user.id)
    db.commit()
    return {"status": "recovery_pending", "available_at": ident.recovery_requested_at + PHONE_RECOVERY_COOLING}


# ---------------- recent-auth re-check ----------------
def _reauth_target(user: User, identity_id: Optional[uuid.UUID]):
    cands = [i for i in user.identities if i.provider in ("email", "phone") and i.verified_at is not None]
    if identity_id is not None:
        ident = next((i for i in cands if i.id == identity_id), None)
        if ident is None:
            raise AppError(404, "not_found", "sign-in way not found")
        return ident
    for provider in ("email", "phone"):
        p = ids.primary(user, provider)
        if p is not None and p.verified_at is not None:
            return p
    if cands:
        return cands[0]
    raise AppError(409, "no_code_target", "this account has no email or phone to send a code to")


@router.post("/reauth/send-code", response_model=schemas.CodeSentOut)
def reauth_send_code(body: schemas.ReauthSendIn, cu: CurrentUser = Depends(current_user),
                     db: Session = Depends(get_db)):
    user = _load_user(db, cu)
    ident = _reauth_target(user, body.identity_id)
    channel = "sms" if ident.provider == "phone" else "email"
    _issue_code(db, ident.subject, "reauth", channel=channel, bind=str(user.id))
    hint = sms.mask_phone(ident.subject) if channel == "sms" else sms.mask_email(ident.subject)
    return {"status": "sent", "channel": channel, "hint": hint}


@router.post("/reauth", response_model=schemas.ReauthOut)
def reauth(body: schemas.ReauthIn, cu: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Confirm it's you (password, a code from /reauth/send-code, or a linked Google account). Returns a
    new access token that allows sensitive actions for 5 minutes."""
    user = _load_user(db, cu)
    targets = []
    if body.code:
        if body.identity_id is not None:
            t = _reauth_target(user, body.identity_id)
            targets = [(t.subject, "reauth")]
        else:  # the email / phone the newest live re-check code went to
            subjects = [i.subject for i in user.identities
                        if i.provider in ("email", "phone") and i.verified_at is not None]
            newest = db.execute(select(AuthCode.email).where(
                AuthCode.email.in_(subjects), AuthCode.purpose == "reauth", AuthCode.consumed_at.is_(None))
                .order_by(AuthCode.created_at.desc()).limit(1)).scalar() if subjects else None
            targets = [(newest, "reauth")] if newest else []
    _verify_factor(db, user, password=body.password, code=body.code, code_targets=targets,
                   google_id_token=body.google_id_token)
    access = tokens.issue_access_token(user, recent_auth=True)
    db.commit()
    return {"access_token": access, "token_type": "bearer", "expires_in": tokens.ACCESS_TTL_SECONDS,
            "recent_auth_expires_in": tokens.RECENT_AUTH_SECONDS}


# ---------------- linked sign-in ways ----------------
def _identities_out(user: User) -> dict:
    return {"items": [ids.identity_out(user, i) for i in user.identities], "has_password": bool(user.password_hash),
            "phone_enabled": sms.sms_enabled()}


def _owned_identity(user: User, iid: uuid.UUID):
    ident = next((i for i in user.identities if i.id == iid), None)
    if ident is None:
        raise AppError(404, "not_found", "sign-in way not found")
    return ident


@router.get("/identities", response_model=schemas.IdentitiesOut)
def list_identities(cu: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return _identities_out(_load_user(db, cu))


@router.post("/identities/google", response_model=schemas.IdentitiesOut, status_code=201)
def link_google(body: schemas.GoogleIn, cu: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    require_recent_auth(cu)
    user = _load_user(db, cu)
    try:
        g = google_auth.verify_google_id_token(body.id_token)
    except google_auth.GoogleTokenError as exc:
        raise AppError(401, "invalid_credentials", str(exc))
    # the Google account's email belongs to another profile: signing in with it would open that profile
    other = ids.user_by_email(db, g.email)
    if other is not None and other.id != user.id and other.email_verified:
        raise ids.identity_in_use()
    existing = ids.find(db, "google", g.subject)
    if existing is not None and existing.user_id == user.id:
        return _identities_out(user)
    ident = ids.link(db, user, "google", g.subject, email=g.email)
    ids.audit_identity(db, user.id, ident, "link")
    db.commit()
    return _identities_out(user)


def _check_free(db: Session, user: User, provider: str, subject: str) -> None:
    existing = ids.find(db, provider, subject)
    if existing is not None and existing.user_id != user.id and existing.verified_at is not None:
        raise ids.identity_in_use()
    if provider == "email":
        holder = ids.user_by_email(db, subject)
        if holder is not None and holder.id != user.id and holder.email_verified:
            raise ids.identity_in_use()


@router.post("/identities/email/start", response_model=schemas.CodeSentOut)
def link_email_start(body: schemas.LinkEmailStartIn, cu: CurrentUser = Depends(current_user),
                     db: Session = Depends(get_db)):
    require_recent_auth(cu)
    user = _load_user(db, cu)
    _check_free(db, user, "email", body.email)
    _issue_code(db, body.email, "link_email", bind=str(user.id))
    return {"status": "sent", "channel": "email", "hint": sms.mask_email(body.email)}


@router.post("/identities/email/verify", response_model=schemas.IdentitiesOut, status_code=201)
def link_email_verify(body: schemas.LinkEmailVerifyIn, cu: CurrentUser = Depends(current_user),
                      db: Session = Depends(get_db)):
    user = _load_user(db, cu)
    _consume_code(db, body.email, "link_email", body.code, bind=str(user.id))
    _check_free(db, user, "email", body.email)
    ident = ids.link(db, user, "email", body.email)
    ids.audit_identity(db, user.id, ident, "link")
    db.commit()
    return _identities_out(user)


@router.post("/identities/phone/start", response_model=schemas.PhoneCodeSentOut)
def link_phone_start(body: schemas.PhoneStartIn, cu: CurrentUser = Depends(current_user),
                     db: Session = Depends(get_db)):
    require_recent_auth(cu)
    if not sms.sms_enabled():
        raise sms.not_configured()
    user = _load_user(db, cu)
    phone = _phone(body.phone)
    _check_free(db, user, "phone", phone)
    _issue_code(db, phone, "link_phone", channel="sms", bind=str(user.id))
    return {"status": "sent", "phone": phone, "phone_masked": sms.mask_phone(phone)}


@router.post("/identities/phone/verify", response_model=schemas.IdentitiesOut, status_code=201)
def link_phone_verify(body: schemas.PhoneVerifyIn, cu: CurrentUser = Depends(current_user),
                      db: Session = Depends(get_db)):
    user = _load_user(db, cu)
    phone = _phone(body.phone)
    _consume_code(db, phone, "link_phone", body.code, bind=str(user.id))
    _check_free(db, user, "phone", phone)
    existing = ids.find(db, "phone", phone)
    if existing is not None and existing.user_id != user.id:  # unverified elsewhere: the code proved it here
        db.delete(existing)
        db.flush()
    ident = ids.link(db, user, "phone", phone)
    ids.audit_identity(db, user.id, ident, "link")
    db.commit()
    return _identities_out(user)


@router.post("/identities/{iid}/primary", response_model=schemas.IdentitiesOut)
def make_primary(iid: uuid.UUID, cu: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    require_recent_auth(cu)
    user = _load_user(db, cu)
    ident = _owned_identity(user, iid)
    if not ident.is_primary:
        ids.set_primary(db, user, ident)
        ids.audit_identity(db, user.id, ident, "make_primary")
        db.commit()
    return _identities_out(user)


@router.delete("/identities/{iid}", response_model=schemas.IdentitiesOut)
def unlink_identity(iid: uuid.UUID, cu: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    require_recent_auth(cu)
    user = _load_user(db, cu)
    ident = _owned_identity(user, iid)
    ids.audit_identity(db, user.id, ident, "unlink")
    ids.unlink(db, user, ident)
    db.commit()
    return _identities_out(user)
