"""Backend-owned auth: signup/verify/login, codes, refresh rotation, lockout, Google, isolation.

Email sending is monkeypatched (codes are captured in memory). Every row created here is deleted.
"""

import time
import uuid
from datetime import timedelta

import jwt
import pytest
from sqlalchemy import text

from app.models import User
from app.services import email as mailer
from app.services import google_auth, tokens
from connections import engine
from tests.conftest import _cleanup

PW = "correct horse 1"


@pytest.fixture
def outbox(monkeypatch):
    sent: list[tuple[str, str, str]] = []
    monkeypatch.setattr(mailer, "email_enabled", lambda: True)
    monkeypatch.setattr(mailer, "send_code_email", lambda to, purpose, code: sent.append((to, purpose, code)))
    return sent


@pytest.fixture
def emails():
    made: list[str] = []

    def _new() -> str:
        e = f"mt-test-{uuid.uuid4().hex[:12]}@example.test"
        made.append(e)
        return e

    yield _new
    with engine.begin() as conn:
        for e in made:
            uid = conn.execute(text("SELECT id FROM users WHERE email = :e"), {"e": e}).scalar()
            conn.execute(text("DELETE FROM auth_codes WHERE email = :e"), {"e": e})
            conn.execute(text("DELETE FROM users WHERE email = :e"), {"e": e})  # cascades identities/tokens
            if uid:
                _cleanup(uid)


def last_code(outbox, email, purpose="verify_email"):
    for to, p, code in reversed(outbox):
        if to == email and p == purpose:
            return code
    raise AssertionError(f"no {purpose} code sent to {email}")


def backdate_codes(email, seconds=61):
    with engine.begin() as conn:
        conn.execute(text("UPDATE auth_codes SET created_at = created_at - make_interval(secs => :s) WHERE email = :e"),
                     {"e": email, "s": seconds})


def bearer(tok):
    return {"Authorization": f"Bearer {tok}"}


def signup_verified(client, outbox, email, name="Test User"):
    r = client.post("/v1/auth/signup", json={"email": email, "password": PW, "name": name})
    assert r.status_code == 201, r.text
    r = client.post("/v1/auth/verify-email", json={"email": email, "code": last_code(outbox, email)})
    assert r.status_code == 200, r.text
    return r.json()


def err(r):
    return r.json()["error"]["code"]


# ---------------------------------------------------------------------------
def test_config(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_IDS", " web-id.apps.googleusercontent.com , android-id ")
    monkeypatch.delenv("GOOGLE_WEB_CLIENT_ID", raising=False)
    body = client.get("/v1/auth/config").json()
    assert body["google_web_client_id"] == "web-id.apps.googleusercontent.com"
    assert body["password_min_length"] == 8
    monkeypatch.setenv("GOOGLE_WEB_CLIENT_ID", "explicit-web")
    assert client.get("/v1/auth/config").json()["google_web_client_id"] == "explicit-web"


def test_signup_verify_tokens_and_me(client, outbox, emails):
    email = emails()
    r = client.post("/v1/auth/signup", json={"email": "  " + email.upper() + " ", "password": PW, "name": "Asha"})
    assert r.status_code == 201
    assert r.json() == {"status": "verification_sent", "email": email}
    code = last_code(outbox, email)
    assert len(code) == 6 and code.isdigit()

    pair = client.post("/v1/auth/verify-email", json={"email": email, "code": code}).json()
    assert pair["token_type"] == "bearer" and pair["expires_in"] == 900
    assert pair["user"]["email"] == email and pair["user"]["email_verified"] is True
    assert pair["user"]["providers"] == ["password"] and pair["user"]["name"] == "Asha"
    claims = jwt.decode(pair["access_token"], options={"verify_signature": False})
    assert claims["iss"] == "moneytrack" and claims["aud"] == "moneytrack-app"
    assert claims["sub"] == pair["user"]["id"] and claims["email"] == email
    assert claims["exp"] - claims["iat"] == 900

    me = client.get("/v1/me", headers=bearer(pair["access_token"]))
    assert me.status_code == 200, me.text
    assert me.json()["user_id"] == pair["user"]["id"]
    assert me.json()["email"] == email
    assert me.json()["profile"]["display_name"] == "Asha"
    assert client.get("/v1/auth/me", headers=bearer(pair["access_token"])).json()["email"] == email

    r = client.patch("/v1/auth/me", headers=bearer(pair["access_token"]), json={"name": "Asha K"})
    assert r.json()["name"] == "Asha K"

    # code is single use
    r = client.post("/v1/auth/verify-email", json={"email": email, "code": code})
    assert r.status_code == 400 and err(r) == "invalid_code"

    # login works
    r = client.post("/v1/auth/login", json={"email": email, "password": PW})
    assert r.status_code == 200 and r.json()["user"]["id"] == pair["user"]["id"]


def test_login_wrong_password_and_unknown(client, outbox, emails):
    email = emails()
    signup_verified(client, outbox, email)
    r = client.post("/v1/auth/login", json={"email": email, "password": "wrong password"})
    assert r.status_code == 401 and err(r) == "invalid_credentials"
    r = client.post("/v1/auth/login", json={"email": emails(), "password": PW})
    assert r.status_code == 401 and err(r) == "invalid_credentials"


def test_unverified_login_403_sends_code(client, outbox, emails):
    email = emails()
    client.post("/v1/auth/signup", json={"email": email, "password": PW})
    backdate_codes(email)
    n = len(outbox)
    r = client.post("/v1/auth/login", json={"email": email, "password": PW})
    assert r.status_code == 403 and err(r) == "email_not_verified"
    assert len(outbox) == n + 1
    # the new code works, the old one was invalidated
    r = client.post("/v1/auth/verify-email", json={"email": email, "code": last_code(outbox, email)})
    assert r.status_code == 200


def test_duplicate_signup(client, outbox, emails):
    email = emails()
    client.post("/v1/auth/signup", json={"email": email, "password": PW})
    # unverified duplicate → same 201 (code still valid, not resent within 60 s)
    r = client.post("/v1/auth/signup", json={"email": email, "password": "another pass 2"})
    assert r.status_code == 201
    client.post("/v1/auth/verify-email", json={"email": email, "code": last_code(outbox, email)})
    r = client.post("/v1/auth/signup", json={"email": email, "password": PW})
    assert r.status_code == 409 and err(r) == "email_taken"
    # latest unverified signup's password is the one that counts
    assert client.post("/v1/auth/login", json={"email": email, "password": "another pass 2"}).status_code == 200


def test_signup_validation(client, outbox, emails):
    r = client.post("/v1/auth/signup", json={"email": emails(), "password": "short"})
    assert r.status_code == 422
    r = client.post("/v1/auth/signup", json={"email": "not-an-email", "password": PW})
    assert r.status_code == 422


def test_wrong_code_five_times_kills_code(client, outbox, emails):
    email = emails()
    client.post("/v1/auth/signup", json={"email": email, "password": PW})
    code = last_code(outbox, email)
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"
    for _ in range(5):
        r = client.post("/v1/auth/verify-email", json={"email": email, "code": wrong})
        assert r.status_code == 400 and err(r) == "invalid_code"
    r = client.post("/v1/auth/verify-email", json={"email": email, "code": code})
    assert r.status_code == 400 and err(r) == "invalid_code"


def test_expired_code(client, outbox, emails):
    email = emails()
    client.post("/v1/auth/signup", json={"email": email, "password": PW})
    with engine.begin() as conn:
        conn.execute(text("UPDATE auth_codes SET expires_at = now() - interval '1 second' WHERE email = :e"),
                     {"e": email})
    r = client.post("/v1/auth/verify-email", json={"email": email, "code": last_code(outbox, email)})
    assert r.status_code == 400 and err(r) == "invalid_code"


def test_resend_rate_limit_and_no_enumeration(client, outbox, emails):
    email = emails()
    client.post("/v1/auth/signup", json={"email": email, "password": PW})
    r = client.post("/v1/auth/resend-code", json={"email": email, "purpose": "verify_email"})
    assert r.status_code == 429 and err(r) == "rate_limited"
    backdate_codes(email)
    n = len(outbox)
    r = client.post("/v1/auth/resend-code", json={"email": email, "purpose": "verify_email"})
    assert r.status_code == 200 and r.json() == {"status": "sent"}
    assert len(outbox) == n + 1

    # unknown email: same answers, nothing sent, same rate limit
    ghost = emails()
    n = len(outbox)
    r = client.post("/v1/auth/resend-code", json={"email": ghost, "purpose": "verify_email"})
    assert r.status_code == 200 and r.json() == {"status": "sent"}
    r = client.post("/v1/auth/resend-code", json={"email": ghost, "purpose": "verify_email"})
    assert r.status_code == 429
    assert client.post("/v1/auth/password/forgot", json={"email": ghost}).json() == {"status": "sent"}
    assert len(outbox) == n


def test_email_not_configured_503(client, monkeypatch, emails):
    monkeypatch.setattr(mailer, "email_enabled", lambda: False)
    r = client.post("/v1/auth/password/forgot", json={"email": emails()})
    assert r.status_code == 503 and err(r) == "email_send_failed"


def test_forgot_reset_revokes_old_refresh(client, outbox, emails):
    email = emails()
    pair = signup_verified(client, outbox, email)
    old_refresh = pair["refresh_token"]
    r = client.post("/v1/auth/password/forgot", json={"email": email})
    assert r.json() == {"status": "sent"}
    code = last_code(outbox, email, "reset_password")
    r = client.post("/v1/auth/password/reset", json={"email": email, "code": code, "new_password": "short"})
    assert r.status_code == 422
    r = client.post("/v1/auth/password/reset", json={"email": email, "code": code, "new_password": "brand new pw 9"})
    assert r.status_code == 200, r.text
    new_pair = r.json()
    assert client.post("/v1/auth/refresh", json={"refresh_token": old_refresh}).status_code == 401
    assert client.post("/v1/auth/refresh", json={"refresh_token": new_pair["refresh_token"]}).status_code == 200
    assert client.post("/v1/auth/login", json={"email": email, "password": PW}).status_code == 401
    assert client.post("/v1/auth/login", json={"email": email, "password": "brand new pw 9"}).status_code == 200


def test_refresh_rotation_and_reuse_detection(client, outbox, emails):
    email = emails()
    pair = signup_verified(client, outbox, email)
    r1 = pair["refresh_token"]
    p2 = client.post("/v1/auth/refresh", json={"refresh_token": r1})
    assert p2.status_code == 200
    r2 = p2.json()["refresh_token"]
    assert r2 != r1
    assert client.get("/v1/me", headers=bearer(p2.json()["access_token"])).status_code == 200
    p3 = client.post("/v1/auth/refresh", json={"refresh_token": r2}).json()
    r3 = p3["refresh_token"]
    # reuse of r1 (already rotated) → 401 and the whole family dies, including r3
    assert client.post("/v1/auth/refresh", json={"refresh_token": r1}).status_code == 401
    assert client.post("/v1/auth/refresh", json={"refresh_token": r3}).status_code == 401
    # other sessions (a separate login = separate family) are unaffected
    other = client.post("/v1/auth/login", json={"email": email, "password": PW}).json()
    assert client.post("/v1/auth/refresh", json={"refresh_token": other["refresh_token"]}).status_code == 200
    assert client.post("/v1/auth/refresh", json={"refresh_token": "garbage"}).status_code == 401


def test_logout_and_logout_all(client, outbox, emails):
    email = emails()
    pair = signup_verified(client, outbox, email)
    r = client.post("/v1/auth/logout", json={"refresh_token": pair["refresh_token"]})
    assert r.json() == {"status": "ok"}
    assert client.post("/v1/auth/refresh", json={"refresh_token": pair["refresh_token"]}).status_code == 401
    assert client.post("/v1/auth/logout", json={"refresh_token": "unknown"}).json() == {"status": "ok"}

    a = client.post("/v1/auth/login", json={"email": email, "password": PW}).json()
    b = client.post("/v1/auth/login", json={"email": email, "password": PW}).json()
    assert client.post("/v1/auth/logout-all", headers=bearer(a["access_token"])).status_code == 200
    for p in (a, b):
        assert client.post("/v1/auth/refresh", json={"refresh_token": p["refresh_token"]}).status_code == 401


def test_password_change(client, outbox, emails):
    email = emails()
    pair = signup_verified(client, outbox, email)
    h = bearer(pair["access_token"])
    r = client.post("/v1/auth/password/change", headers=h, json={"current_password": "nope nope", "new_password": "x" * 9})
    assert r.status_code == 401 and err(r) == "invalid_credentials"
    r = client.post("/v1/auth/password/change", headers=h, json={"current_password": PW, "new_password": "changed pw 7"})
    assert r.json() == {"status": "ok"}
    assert client.post("/v1/auth/login", json={"email": email, "password": "changed pw 7"}).status_code == 200


def test_lockout_after_ten_failures(client, outbox, emails):
    email = emails()
    signup_verified(client, outbox, email)
    for _ in range(10):
        r = client.post("/v1/auth/login", json={"email": email, "password": "bad password"})
        assert r.status_code == 401
    r = client.post("/v1/auth/login", json={"email": email, "password": PW})
    assert r.status_code == 429 and err(r) == "rate_limited"
    with engine.begin() as conn:
        conn.execute(text("UPDATE users SET locked_until = now() - interval '1 second' WHERE email = :e"), {"e": email})
    assert client.post("/v1/auth/login", json={"email": email, "password": PW}).status_code == 200


def test_access_token_checks(client, outbox, emails):
    email = emails()
    pair = signup_verified(client, outbox, email)
    claims = jwt.decode(pair["access_token"], options={"verify_signature": False})
    expired = jwt.encode({**claims, "exp": int(time.time()) - 5}, tokens.jwt_secret(), algorithm="HS256")
    r = client.get("/v1/me", headers=bearer(expired))
    assert r.status_code == 401 and "expired" in r.json()["error"]["message"]
    forged = jwt.encode(claims, "not-the-secret-not-the-secret-123", algorithm="HS256")
    assert client.get("/v1/me", headers=bearer(forged)).status_code == 401
    wrong_aud = jwt.encode({**claims, "aud": "other"}, tokens.jwt_secret(), algorithm="HS256")
    assert client.get("/v1/me", headers=bearer(wrong_aud)).status_code == 401


# ---------------- Google ----------------
def fake_google(monkeypatch, **ident):
    def _verify(token):
        if token == "bad-token-xyz":
            raise google_auth.GoogleTokenError("invalid google token")
        return google_auth.GoogleIdentity(**ident)
    monkeypatch.setattr(google_auth, "verify_google_id_token", _verify)


def test_google_create_and_relogin(client, monkeypatch, emails):
    email = emails()
    sub = f"g-{uuid.uuid4().hex}"
    fake_google(monkeypatch, subject=sub, email=email, name="G User", picture="https://example.test/p.png")
    r = client.post("/v1/auth/google", json={"id_token": "fake-google-id-token"})
    assert r.status_code == 200, r.text
    u = r.json()["user"]
    assert u["providers"] == ["google"] and u["email_verified"] is True and u["name"] == "G User"
    assert u["avatar_url"] == "https://example.test/p.png"
    again = client.post("/v1/auth/google", json={"id_token": "fake-google-id-token"}).json()
    assert again["user"]["id"] == u["id"]
    assert client.get("/v1/me", headers=bearer(again["access_token"])).json()["email"] == email
    r = client.post("/v1/auth/google", json={"id_token": "bad-token-xyz"})
    assert r.status_code == 401
    # google-only account: password login fails, password can be set without current_password
    assert client.post("/v1/auth/login", json={"email": email, "password": PW}).status_code == 401
    r = client.post("/v1/auth/password/change", headers=bearer(again["access_token"]), json={"new_password": PW})
    assert r.status_code == 200
    r = client.post("/v1/auth/login", json={"email": email, "password": PW})
    assert r.status_code == 200 and sorted(r.json()["user"]["providers"]) == ["google", "password"]


def test_google_links_existing_email(client, outbox, monkeypatch, emails):
    email = emails()
    pair = signup_verified(client, outbox, email)
    fake_google(monkeypatch, subject=f"g-{uuid.uuid4().hex}", email=email, name=None, picture=None)
    r = client.post("/v1/auth/google", json={"id_token": "fake-google-id-token"})
    assert r.status_code == 200
    u = r.json()["user"]
    assert u["id"] == pair["user"]["id"]
    assert sorted(u["providers"]) == ["google", "password"]
    assert client.post("/v1/auth/login", json={"email": email, "password": PW}).status_code == 200


def test_google_claims_unverified_signup(client, outbox, monkeypatch, emails):
    email = emails()
    client.post("/v1/auth/signup", json={"email": email, "password": PW})  # never verified
    fake_google(monkeypatch, subject=f"g-{uuid.uuid4().hex}", email=email, name="Real Owner", picture=None)
    u = client.post("/v1/auth/google", json={"id_token": "fake-google-id-token"}).json()["user"]
    assert u["email_verified"] is True and u["providers"] == ["google"]
    # password set by the unverified signup no longer works
    assert client.post("/v1/auth/login", json={"email": email, "password": PW}).status_code == 401


def test_google_verifier_claim_checks(monkeypatch):
    from google.oauth2 import id_token

    monkeypatch.setenv("GOOGLE_CLIENT_IDS", "web-id,android-id")
    base = {"aud": "web-id", "iss": "https://accounts.google.com", "email_verified": True,
            "email": "X@Example.test", "sub": "123", "name": "X"}
    claims = dict(base)
    monkeypatch.setattr(id_token, "verify_oauth2_token", lambda *a, **k: dict(claims))
    ident = google_auth.verify_google_id_token("t")
    assert ident.email == "x@example.test" and ident.subject == "123"
    for bad in ({"aud": "someone-else"}, {"email_verified": False}, {"iss": "evil.example"}):
        claims.clear()
        claims.update({**base, **bad})
        with pytest.raises(google_auth.GoogleTokenError):
            google_auth.verify_google_id_token("t")
    monkeypatch.setenv("GOOGLE_CLIENT_IDS", "")
    with pytest.raises(google_auth.GoogleTokenError):
        google_auth.verify_google_id_token("t")


# ---------------- isolation ----------------
def test_data_isolation_with_real_tokens(client, outbox, emails):
    a = signup_verified(client, outbox, emails(), name="A")
    b = signup_verified(client, outbox, emails(), name="B")
    ha, hb = bearer(a["access_token"]), bearer(b["access_token"])
    r = client.post("/v1/transactions", headers=ha,
                    json={"amount_paise": 12345, "direction": "out", "occurred_at": "2026-12-01T10:00:00Z"})
    assert r.status_code == 201, r.text
    tx_id = r.json()["id"]
    assert client.get(f"/v1/transactions/{tx_id}", headers=ha).status_code == 200
    assert client.get(f"/v1/transactions/{tx_id}", headers=hb).status_code == 404
    assert client.get("/v1/transactions", headers=hb).json()["total"] == 0
    assert client.patch(f"/v1/transactions/{tx_id}", headers=hb, json={"note": "x"}).status_code == 404
    assert client.delete(f"/v1/transactions/{tx_id}", headers=hb).status_code == 404


def test_user_row_matches_owner_id(client, outbox, emails):
    email = emails()
    pair = signup_verified(client, outbox, email)
    with engine.connect() as conn:
        row = conn.execute(text("SELECT id, email_verified FROM users WHERE email = :e"), {"e": email}).one()
    assert str(row.id) == pair["user"]["id"] and row.email_verified is True
    assert User.__tablename__ == "users"
    assert timedelta(days=60) == tokens.REFRESH_TTL
