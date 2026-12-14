"""Phase 1B: linked sign-in identities, phone codes, recent auth, phones (devices) and capture ownership.

Email / Google are faked as in test_auth; SMS uses the real ``console`` adapter (ALLOW_DEV_AUTH=true).
Every user created here is purged afterwards.
"""

import os
import uuid

import pytest
from sqlalchemy import text

from app.services import google_auth, sms, tokens
from connections import engine
from tests.test_auth import PW, bearer, err, last_code, signup_verified
from tests.test_auth import emails, outbox  # noqa: F401  (fixtures)

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


# ---------------------------------------------------------------- fixtures / helpers
@pytest.fixture
def console_sms(monkeypatch):
    monkeypatch.setenv("SMS_PROVIDER", "console")
    sms.ConsoleSender.outbox.clear()
    return sms.ConsoleSender.outbox


@pytest.fixture
def made():
    """Collects user ids to purge (phone-only users have no email for the emails fixture)."""
    ids: list[str] = []
    yield ids
    from app.services.portability import purge_owner
    from connections import SessionLocal
    with SessionLocal() as db:
        for uid in ids:
            purge_owner(db, uuid.UUID(uid))
        db.commit()


def phones():
    return "+9198" + f"{uuid.uuid4().int % 10**8:08d}"


def sms_code(outbox_, phone):
    for to, code in reversed(outbox_):
        if to == phone:
            return code
    raise AssertionError(f"no sms to {phone}")


def backdate(target, seconds=61):
    with engine.begin() as c:
        c.execute(text("UPDATE auth_codes SET created_at = created_at - make_interval(secs => :s) WHERE email = :e"),
                  {"e": target, "s": seconds})


def set_google(monkeypatch, accounts: dict):
    """accounts: id_token -> (sub, email)."""
    def _verify(token):
        token = token.removesuffix("-google-token")
        if token not in accounts:
            raise google_auth.GoogleTokenError("invalid google token")
        sub, email = accounts[token]
        return google_auth.GoogleIdentity(subject=sub, email=email, name="G", picture=None)
    monkeypatch.setattr(google_auth, "verify_google_id_token", _verify)


def stale_token(user_id: str) -> dict:
    """An access token like one from /refresh: valid, but no recent sign-in."""
    from app.models import User
    from connections import SessionLocal
    with SessionLocal() as db:
        u = db.get(User, uuid.UUID(user_id))
        return bearer(tokens.issue_access_token(u))


def phone_signin(client, sms_box, phone, headers=None):
    r = client.post("/v1/auth/phone/start", json={"phone": phone})
    assert r.status_code == 200, r.text
    return client.post("/v1/auth/phone/verify", json={"phone": phone, "code": sms_code(sms_box, phone)},
                       headers=headers or {})


# ---------------------------------------------------------------- migration backfill
def test_migration_backfills_existing_users():
    from alembic import command
    from alembic.config import Config

    cfg = Config(os.path.join(BACKEND, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(BACKEND, "alembic"))
    engine.dispose()
    command.downgrade(cfg, "35c291ee41ce")
    verified_id, unverified_id, google_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    tag = uuid.uuid4().hex[:8]
    try:
        with engine.begin() as c:  # old shape: users.email NOT NULL, google subs in user_identities
            for uid, email, ok in ((verified_id, f"old-v-{tag}@example.test", True),
                                   (unverified_id, f"old-u-{tag}@example.test", False),
                                   (google_id, f"old-g-{tag}@example.test", True)):
                c.execute(text("INSERT INTO users (id, email, email_verified, password_hash) VALUES (:i, :e, :v, 'x')"),
                          {"i": uid, "e": email, "v": ok})
            c.execute(text("INSERT INTO user_identities (id, user_id, provider, provider_subject, email) "
                           "VALUES (gen_random_uuid(), :u, 'google', :s, :e)"),
                      {"u": google_id, "s": f"old-sub-{tag}", "e": f"old-g-{tag}@example.test"})
            c.execute(text("INSERT INTO device_tokens (id, owner_id, token, platform) VALUES "
                           "(gen_random_uuid(), :u, :t, 'android')"), {"u": verified_id, "t": f"push-{tag}"})
        command.upgrade(cfg, "head")
        with engine.connect() as c:
            rows = c.execute(text("SELECT user_id, provider, subject, verified_at IS NOT NULL AS v, is_primary "
                                  "FROM auth_identities WHERE user_id IN (:a, :b, :g) ORDER BY provider"),
                             {"a": verified_id, "b": unverified_id, "g": google_id}).all()
            by = {(r.user_id, r.provider): r for r in rows}
            assert by[(verified_id, "email")].v and by[(verified_id, "email")].is_primary
            assert not by[(unverified_id, "email")].v
            assert by[(google_id, "email")].v
            g = by[(google_id, "google")]
            assert g.subject == f"old-sub-{tag}" and g.v and g.is_primary
            assert len(rows) == 4
            # legacy table untouched (no data deleted); device row kept and authorized
            assert c.execute(text("SELECT count(*) FROM user_identities WHERE user_id=:g"), {"g": google_id}).scalar() == 1
            d = c.execute(text("SELECT authorized, capture_enabled, token FROM device_tokens WHERE owner_id=:u"),
                          {"u": verified_id}).one()
            assert d.authorized and not d.capture_enabled and d.token == f"push-{tag}"
    finally:
        engine.dispose()
        command.upgrade(cfg, "head")
        with engine.begin() as c:
            for uid in (verified_id, unverified_id, google_id):
                c.execute(text("DELETE FROM device_tokens WHERE owner_id=:u"), {"u": uid})
                c.execute(text("DELETE FROM users WHERE id=:u"), {"u": uid})


def test_backfilled_google_user_still_signs_in(client, monkeypatch, made):
    """A pre-1B Google user (legacy shape, backfilled) gets the same profile back."""
    tag = uuid.uuid4().hex[:8]
    uid = uuid.uuid4()
    email = f"bf-{tag}@example.test"
    with engine.begin() as c:
        c.execute(text("INSERT INTO users (id, email, email_verified) VALUES (:i, :e, true)"), {"i": uid, "e": email})
        c.execute(text("INSERT INTO auth_identities (id, user_id, provider, subject, email, verified_at, is_primary) "
                       "VALUES (gen_random_uuid(), :u, 'google', :s, :e, now(), true), "
                       "(gen_random_uuid(), :u, 'email', :e, null, now(), true)"),
                  {"u": uid, "s": f"bf-sub-{tag}", "e": email})
    made.append(str(uid))
    set_google(monkeypatch, {"tok": (f"bf-sub-{tag}", email)})
    r = client.post("/v1/auth/google", json={"id_token": "tok-google-token"})
    assert r.status_code == 200 and r.json()["user"]["id"] == str(uid) and not r.json()["new_profile"]


# ---------------------------------------------------------------- identities
def test_multiple_google_accounts_one_profile(client, monkeypatch, made):
    t = uuid.uuid4().hex[:8]
    set_google(monkeypatch, {"g1": (f"s1-{t}", f"one-{t}@example.test"), "g2": (f"s2-{t}", f"two-{t}@example.test")})
    a = client.post("/v1/auth/google", json={"id_token": "g1-google-token"}).json()
    made.append(a["user"]["id"])
    assert a["new_profile"] is True
    h = bearer(a["access_token"])
    r = client.post("/v1/auth/identities/google", headers=h, json={"id_token": "g2-google-token"})
    assert r.status_code == 201, r.text
    googles = [i for i in r.json()["items"] if i["provider"] == "google"]
    assert len(googles) == 2 and sum(i["is_primary"] for i in googles) == 1
    # either Google account opens the same profile
    b = client.post("/v1/auth/google", json={"id_token": "g2-google-token"}).json()
    assert b["user"]["id"] == a["user"]["id"] and b["new_profile"] is False
    # linking again is a no-op
    assert client.post("/v1/auth/identities/google", headers=h, json={"id_token": "g2-google-token"}).status_code == 201


def test_unrelated_google_account_is_isolated(client, monkeypatch, made):
    t = uuid.uuid4().hex[:8]
    set_google(monkeypatch, {"ga": (f"a-{t}", f"a-{t}@example.test"), "gb": (f"b-{t}", f"b-{t}@example.test")})
    a = client.post("/v1/auth/google", json={"id_token": "ga-google-token"}).json()
    b = client.post("/v1/auth/google", json={"id_token": "gb-google-token"}).json()
    made += [a["user"]["id"], b["user"]["id"]]
    assert a["user"]["id"] != b["user"]["id"] and b["new_profile"] is True
    ha, hb = bearer(a["access_token"]), bearer(b["access_token"])
    tx = client.post("/v1/transactions", headers=ha, json={"amount_paise": 777, "direction": "out",
                                                           "occurred_at": "2026-12-01T10:00:00Z"}).json()
    assert client.get(f"/v1/transactions/{tx['id']}", headers=hb).status_code == 404
    assert client.get("/v1/transactions", headers=hb).json()["total"] == 0
    # B cannot see or touch A's identities / phones
    a_ident = client.get("/v1/auth/identities", headers=ha).json()["items"][0]["id"]
    assert client.delete(f"/v1/auth/identities/{a_ident}", headers=hb).status_code == 404
    assert client.post(f"/v1/auth/identities/{a_ident}/primary", headers=hb).status_code == 404
    assert all(i["provider"] != "google" or i["display"] == f"b-{t}@example.test"
               for i in client.get("/v1/auth/identities", headers=hb).json()["items"])


def test_linking_conflicts_never_merge(client, monkeypatch, outbox, emails, made):
    t = uuid.uuid4().hex[:8]
    ea = emails()
    a = signup_verified(client, outbox, ea)
    b_email = emails()
    b = signup_verified(client, outbox, b_email)
    set_google(monkeypatch, {"gb": (f"gb-{t}", b_email), "gx": (f"gx-{t}", f"x-{t}@example.test")})
    hb = bearer(b["access_token"])
    assert client.post("/v1/auth/identities/google", headers=hb, json={"id_token": "gx-google-token"}).status_code == 201
    made.append(client.get("/v1/auth/me", headers=hb).json()["id"])
    ha = bearer(a["access_token"])
    # Google account already linked to B
    r = client.post("/v1/auth/identities/google", headers=ha, json={"id_token": "gx-google-token"})
    assert r.status_code == 409 and err(r) == "identity_in_use"
    # Google account whose email is B's verified email
    r = client.post("/v1/auth/identities/google", headers=ha, json={"id_token": "gb-google-token"})
    assert r.status_code == 409 and err(r) == "identity_in_use"
    # B's email
    r = client.post("/v1/auth/identities/email/start", headers=ha, json={"email": b_email})
    assert r.status_code == 409 and err(r) == "identity_in_use"
    # B still intact, A unchanged
    assert client.post("/v1/auth/login", json={"email": b_email, "password": PW}).json()["user"]["id"] == b["user"]["id"]
    assert len(client.get("/v1/auth/identities", headers=ha).json()["items"]) == 1


def test_link_email_with_code_then_primary(client, outbox, emails):
    a = signup_verified(client, outbox, emails())
    h = bearer(a["access_token"])
    new = emails()
    r = client.post("/v1/auth/identities/email/start", headers=h, json={"email": new})
    assert r.status_code == 200 and r.json()["channel"] == "email"
    code = last_code(outbox, new, "link_email")
    # a code is bound to the profile that asked: another session cannot use it
    other = signup_verified(client, outbox, emails())
    r = client.post("/v1/auth/identities/email/verify", headers=bearer(other["access_token"]),
                    json={"email": new, "code": code})
    assert r.status_code == 400
    r = client.post("/v1/auth/identities/email/verify", headers=h, json={"email": new, "code": code})
    assert r.status_code == 201
    items = r.json()["items"]
    added = next(i for i in items if i["display"] == new)
    assert added["verified"] and not added["is_primary"]
    # sign in with the second email (same password) -> same profile
    assert client.post("/v1/auth/login", json={"email": new, "password": PW}).json()["user"]["id"] == a["user"]["id"]
    r = client.post(f"/v1/auth/identities/{added['id']}/primary", headers=h)
    assert r.status_code == 200
    assert client.get("/v1/auth/me", headers=h).json()["email"] == new
    with engine.begin() as c:  # the emails fixture cleans up by users.email
        c.execute(text("UPDATE users SET email = :old WHERE id = :u"), {"old": a["user"]["email"], "u": a["user"]["id"]})


def test_last_identity_protection_and_unlink(client, monkeypatch, outbox, emails, made):
    t = uuid.uuid4().hex[:8]
    set_google(monkeypatch, {"g": (f"only-{t}", f"only-{t}@example.test"), "g2": (f"two-{t}", f"two-{t}@x.test")})
    a = client.post("/v1/auth/google", json={"id_token": "g-google-token"}).json()
    made.append(a["user"]["id"])
    h = bearer(a["access_token"])
    items = client.get("/v1/auth/identities", headers=h).json()["items"]
    email_id = next(i["id"] for i in items if i["provider"] == "email")
    google_id = next(i["id"] for i in items if i["provider"] == "google")
    assert client.delete(f"/v1/auth/identities/{email_id}", headers=h).status_code == 200
    r = client.delete(f"/v1/auth/identities/{google_id}", headers=h)
    assert r.status_code == 409 and err(r) == "last_identity"
    # with a second Google account, the first can go
    client.post("/v1/auth/identities/google", headers=h, json={"id_token": "g2-google-token"})
    r = client.delete(f"/v1/auth/identities/{google_id}", headers=h)
    assert r.status_code == 200
    left = r.json()["items"]
    assert len(left) == 1 and left[0]["is_primary"] and left[0]["can_remove"] is False
    with engine.connect() as c:
        acts = c.execute(text("SELECT action FROM audit_events WHERE owner_id=:u AND entity_type='auth_identity'"),
                         {"u": a["user"]["id"]}).scalars().all()
    assert acts.count("unlink") == 2 and "link" in acts


def test_recent_auth_gating(client, monkeypatch, outbox, emails, made):
    a = signup_verified(client, outbox, emails())
    uid = a["user"]["id"]
    stale = stale_token(uid)
    ident = client.get("/v1/auth/identities", headers=stale).json()["items"][0]["id"]
    for method, path, body in (("DELETE", f"/v1/auth/identities/{ident}", None),
                               ("POST", f"/v1/auth/identities/{ident}/primary", None),
                               ("POST", "/v1/auth/identities/email/start", {"email": "x@example.test"}),
                               ("DELETE", "/v1/account", None),
                               ("POST", "/v1/account/delete-now", {"confirm": "DELETE"}),
                               ("POST", "/v1/exports", {"type": "all", "format": "json"})):
        r = client.request(method, path, headers=stale, json=body)
        assert r.status_code == 403 and err(r) == "reauth_required", (path, r.text)
    # wrong password, then right password -> fresh token works
    assert client.post("/v1/auth/reauth", headers=stale, json={"password": "nope nope"}).status_code == 401
    r = client.post("/v1/auth/reauth", headers=stale, json={"password": PW})
    assert r.status_code == 200 and r.json()["recent_auth_expires_in"] == 300
    fresh = bearer(r.json()["access_token"])
    assert client.post("/v1/exports", headers=fresh, json={"type": "all", "format": "json"}).status_code == 200
    # code re-check
    r = client.post("/v1/auth/reauth/send-code", headers=stale, json={})
    assert r.status_code == 200 and r.json()["channel"] == "email"
    code = last_code(outbox, a["user"]["email"], "reauth")
    assert client.post("/v1/auth/reauth", headers=stale, json={"code": "000000" if code != "000000" else "111111"}
                       ).status_code == 400
    assert client.post("/v1/auth/reauth", headers=stale, json={"code": code}).status_code == 200
    # a refreshed token is never "recent"
    ref = client.post("/v1/auth/refresh", json={"refresh_token": a["refresh_token"]}).json()
    r = client.delete("/v1/account", headers=bearer(ref["access_token"]))
    assert r.status_code == 403
    # Google re-check only with a Google account linked to this profile
    set_google(monkeypatch, {"stranger": (f"str-{uuid.uuid4().hex}", "stranger@example.test")})
    assert client.post("/v1/auth/reauth", headers=stale, json={"google_id_token": "stranger-google-token"}).status_code == 401


# ---------------------------------------------------------------- phone
def test_phone_not_configured_503(client, monkeypatch):
    monkeypatch.setenv("SMS_PROVIDER", "")
    assert client.get("/v1/auth/config").json()["phone_enabled"] is False
    r = client.post("/v1/auth/phone/start", json={"phone": "9876543210"})
    assert r.status_code == 503 and err(r) == "phone_not_configured"
    # console adapter is refused outside dev auth
    monkeypatch.setenv("SMS_PROVIDER", "console")
    monkeypatch.setenv("ALLOW_DEV_AUTH", "false")
    assert sms.sms_enabled() is False
    monkeypatch.setenv("ALLOW_DEV_AUTH", "true")
    assert sms.sms_enabled() is True


def test_phone_normalisation():
    n = sms.normalize_phone
    assert n("98765 43210") == "+919876543210"
    assert n("098765-43210") == "+919876543210"
    assert n("+91 98765 43210") == "+919876543210"
    assert n("919876543210") == "+919876543210"
    assert n("0044 20 7946 0958") == "+442079460958"
    for bad in ("12345", "5876543210", "abc", "", "+91 12345 67890"):
        with pytest.raises(sms.PhoneError):
            n(bad)


def test_phone_signup_signin_with_console_adapter(client, console_sms, made):
    phone = phones()
    r = phone_signin(client, console_sms, phone)
    assert r.status_code == 200, r.text
    p = r.json()
    made.append(p["user"]["id"])
    assert p["new_profile"] is True and p["user"]["email"] is None and p["user"]["phone"] == phone
    assert "phone" in p["user"]["providers"]
    assert client.get("/v1/me", headers=bearer(p["access_token"])).status_code == 200
    # same number again -> same profile (spaced local format normalises)
    backdate(phone)
    local = phone[3:8] + " " + phone[8:]
    client.post("/v1/auth/phone/start", json={"phone": local})
    r = client.post("/v1/auth/phone/verify", json={"phone": local, "code": sms_code(console_sms, phone)})
    assert r.json()["user"]["id"] == p["user"]["id"] and r.json()["new_profile"] is False
    # wrong code x5 kills it; resend within 60 s is rate-limited
    backdate(phone)
    client.post("/v1/auth/phone/start", json={"phone": phone})
    assert client.post("/v1/auth/phone/start", json={"phone": phone}).status_code == 429
    good = sms_code(console_sms, phone)
    bad = "000000" if good != "000000" else "111111"
    for _ in range(5):
        assert client.post("/v1/auth/phone/verify", json={"phone": phone, "code": bad}).status_code == 400
    assert client.post("/v1/auth/phone/verify", json={"phone": phone, "code": good}).status_code == 400


def test_phone_hourly_cap(client, console_sms):
    phone = phones()
    for _ in range(5):
        assert client.post("/v1/auth/phone/start", json={"phone": phone}).status_code == 200
        backdate(phone)
    r = client.post("/v1/auth/phone/start", json={"phone": phone})
    assert r.status_code == 429
    with engine.begin() as c:
        c.execute(text("DELETE FROM auth_codes WHERE email=:p"), {"p": phone})


def test_link_phone_and_recycled_number_protection(client, monkeypatch, console_sms, outbox, emails):
    a = signup_verified(client, outbox, emails())
    h = bearer(a["access_token"])
    phone = phones()
    r = client.post("/v1/auth/identities/phone/start", headers=h, json={"phone": phone})
    assert r.status_code == 200, r.text
    r = client.post("/v1/auth/identities/phone/verify", headers=h,
                    json={"phone": phone, "code": sms_code(console_sms, phone)})
    assert r.status_code == 201
    # phone alone cannot open a profile that also has a verified email
    backdate(phone)
    r = phone_signin(client, console_sms, phone)
    assert r.status_code == 403 and err(r) == "second_factor_required"
    d = r.json()["error"]["details"]
    assert "password" in d["methods"] and "email_code" in d["methods"] and d["email_hint"]
    ch = d["challenge"]
    assert client.post("/v1/auth/phone/second-factor", json={"challenge": ch, "password": "wrong pw!"}).status_code == 401
    r = client.post("/v1/auth/phone/second-factor", json={"challenge": ch, "password": PW})
    assert r.status_code == 200 and r.json()["user"]["id"] == a["user"]["id"]
    # emailed code works too
    assert client.post("/v1/auth/phone/second-factor/send-code", json={"challenge": ch}).status_code == 200
    code = last_code(outbox, a["user"]["email"], "phone_second_factor")
    assert client.post("/v1/auth/phone/second-factor", json={"challenge": ch, "code": code}).status_code == 200
    # cooling-off recovery: pending for 7 days, then the phone alone works
    r = client.post("/v1/auth/phone/recovery", json={"challenge": ch})
    assert r.status_code == 202 and r.json()["status"] == "recovery_pending"
    backdate(phone)
    assert phone_signin(client, console_sms, phone).status_code == 403
    with engine.begin() as c:
        c.execute(text("UPDATE auth_identities SET recovery_requested_at = now() - interval '8 days' "
                       "WHERE provider='phone' AND subject=:p"), {"p": phone})
    backdate(phone)
    r = phone_signin(client, console_sms, phone)
    assert r.status_code == 200 and r.json()["user"]["id"] == a["user"]["id"]
    # a phone already on A cannot be linked by B
    b = signup_verified(client, outbox, emails())
    r = client.post("/v1/auth/identities/phone/start", headers=bearer(b["access_token"]), json={"phone": phone})
    assert r.status_code == 409 and err(r) == "identity_in_use"
    with engine.begin() as c:
        c.execute(text("DELETE FROM auth_codes WHERE email=:p"), {"p": phone})


def test_recovery_cancelled_by_other_sign_in(client, console_sms, outbox, emails):
    email = emails()
    a = signup_verified(client, outbox, email)
    h = bearer(a["access_token"])
    phone = phones()
    client.post("/v1/auth/identities/phone/start", headers=h, json={"phone": phone})
    client.post("/v1/auth/identities/phone/verify", headers=h, json={"phone": phone, "code": sms_code(console_sms, phone)})
    backdate(phone)
    ch = phone_signin(client, console_sms, phone).json()["error"]["details"]["challenge"]
    client.post("/v1/auth/phone/recovery", json={"challenge": ch})
    assert client.post("/v1/auth/login", json={"email": email, "password": PW}).status_code == 200
    with engine.connect() as c:
        assert c.execute(text("SELECT recovery_requested_at FROM auth_identities WHERE subject=:p"),
                         {"p": phone}).scalar() is None
        c.execute(text("DELETE FROM auth_codes WHERE email=:p"), {"p": phone})
        c.commit()


# ---------------------------------------------------------------- phones + capture ownership
def _install():
    return str(uuid.uuid4())


def test_device_binding_and_capture_ownership(client, monkeypatch, outbox, emails):
    install = _install()
    dh = {"X-Device-Install-Id": install}
    a = signup_verified(client, outbox, emails())
    b = signup_verified(client, outbox, emails())
    ha = {**bearer(a["access_token"]), **dh}
    hb = {**bearer(b["access_token"]), **dh}
    ra = client.post("/v1/devices", headers=ha, json={"install_id": install, "platform": "android", "model": "Pixel"})
    assert ra.status_code == 201 and ra.json()["capture_enabled"] and ra.json()["capture_owner"] == "this_profile"
    assert ra.json()["this_device"] is True
    # second profile on the same phone: capture stays OFF
    rb = client.post("/v1/devices", headers=hb, json={"install_id": install, "platform": "android"})
    assert rb.status_code == 201 and not rb.json()["capture_enabled"] and rb.json()["capture_owner"] == "other_profile"
    did_b = rb.json()["id"]
    # moving capture needs explicit confirmation ...
    r = client.post(f"/v1/devices/{did_b}/capture", headers=hb, json={"enabled": True})
    assert r.status_code == 409 and err(r) == "capture_bound_elsewhere"
    # ... and a recent re-check
    stale_b = {**stale_token(b["user"]["id"]), **dh}
    r = client.post(f"/v1/devices/{did_b}/capture", headers=stale_b, json={"enabled": True, "confirm_switch": True})
    assert r.status_code == 403 and err(r) == "reauth_required"
    r = client.post(f"/v1/devices/{did_b}/capture", headers=hb, json={"enabled": True, "confirm_switch": True})
    assert r.status_code == 200 and r.json()["capture_enabled"]
    la = client.get("/v1/devices", headers=ha).json()
    assert la[0]["capture_enabled"] is False and la[0]["capture_owner"] == "other_profile"
    # cross-profile ids are 404
    assert client.patch(f"/v1/devices/{did_b}", headers=ha, json={"name": "x"}).status_code == 404
    assert client.delete(f"/v1/devices/{did_b}", headers=ha).status_code == 404
    # rename
    assert client.patch(f"/v1/devices/{did_b}", headers=hb, json={"name": "Amma's phone"}).json()["name"] == "Amma's phone"
    with engine.connect() as c:
        acts = c.execute(text("SELECT action FROM audit_events WHERE entity_type='device' AND owner_id IN (:a, :b)"),
                         {"a": a["user"]["id"], "b": b["user"]["id"]}).scalars().all()
    assert {"register", "bind_capture", "capture_moved_away"} <= set(acts)


def test_queued_event_owner_protection_and_revoke(client, outbox, emails):
    install = _install()
    dh = {"X-Device-Install-Id": install}
    # signing in with the install header authorizes the phone and ties the session to it
    email = emails()
    client.post("/v1/auth/signup", json={"email": email, "password": PW})
    a = client.post("/v1/auth/verify-email", headers=dh, json={"email": email, "code": last_code(outbox, email)}).json()
    b = signup_verified(client, outbox, emails())
    ha = {**bearer(a["access_token"]), **dh}
    hb = bearer(b["access_token"])
    ev = {"event_key": f"k-{uuid.uuid4().hex}", "source": "notification", "amount_paise": 5000, "direction": "out",
          "occurred_at": "2026-12-01T10:00:00Z", "status": "success"}
    # events queued for A can never be uploaded under B
    r = client.post("/v1/events/batch", headers=hb, json={"events": [ev], "capture_owner_id": a["user"]["id"]})
    assert r.status_code == 403 and err(r) == "capture_owner_mismatch"
    # B is not an authorized user of this phone
    r = client.post("/v1/events/batch", headers={**hb, **dh}, json={"events": [ev], "capture_owner_id": b["user"]["id"]})
    assert r.status_code == 403 and err(r) == "device_not_authorized"
    r = client.post("/v1/events/batch", headers=ha, json={"events": [ev], "capture_owner_id": a["user"]["id"]})
    assert r.status_code == 200 and r.json()["accepted"] == 1
    # old app (no install id, no owner) still works
    ev2 = {**ev, "event_key": f"k-{uuid.uuid4().hex}"}
    assert client.post("/v1/events/batch", headers=bearer(a["access_token"]), json={"events": [ev2]}).status_code == 200
    # remove the phone: needs recent auth, signs it out, blocks its uploads
    did = client.get("/v1/devices", headers=ha).json()[0]["id"]
    stale = {**stale_token(a["user"]["id"]), **dh}
    assert client.delete(f"/v1/devices/{did}", headers=stale).status_code == 403
    r = client.delete(f"/v1/devices/{did}", headers=ha)
    assert r.status_code == 200 and r.json()["revoked_at"] and not r.json()["authorized"]
    assert client.post("/v1/auth/refresh", json={"refresh_token": a["refresh_token"]}).status_code == 401
    ev3 = {**ev, "event_key": f"k-{uuid.uuid4().hex}"}
    r = client.post("/v1/events/batch", headers=ha, json={"events": [ev3], "capture_owner_id": a["user"]["id"]})
    assert r.status_code == 403 and err(r) == "device_not_authorized"
    # the old (pre-removal) token cannot re-register the phone ...
    r = client.post("/v1/devices", headers=stale, json={"install_id": install, "platform": "android"})
    assert r.status_code == 403 and err(r) == "device_revoked"
    # ... a fresh sign-in on the phone authorizes it again
    r = client.post("/v1/auth/login", headers=dh, json={"email": email, "password": PW})
    assert r.status_code == 200
    ev4 = {**ev, "event_key": f"k-{uuid.uuid4().hex}"}
    r = client.post("/v1/events/batch", headers={**bearer(r.json()["access_token"]), **dh},
                    json={"events": [ev4], "capture_owner_id": a["user"]["id"]})
    assert r.status_code == 200


def test_legacy_push_token_registration_still_works(user):
    r = user.post("/v1/devices", json={"token": "push-abc", "platform": "android"})
    assert r.status_code == 201 and r.json()["token"] == "push-abc"
    assert user.post("/v1/devices", json={"platform": "android"}).status_code == 422
    assert len(user.get("/v1/devices").json()) == 1
