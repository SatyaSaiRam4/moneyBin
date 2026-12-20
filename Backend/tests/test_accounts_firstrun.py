"""Sign-in, accounts and first run: capture watermark, capture-owner naming, "Primary" identity, switch audit."""

import uuid

from sqlalchemy import text

from connections import engine
from tests.test_auth import PW, bearer, err, signup_verified  # noqa: F401
from tests.test_auth import emails, outbox  # noqa: F401  (fixtures)
from tests.test_capture_1a import post, sms


def test_watermark_new_profile_is_empty(user):
    r = user.get("/v1/events/watermark")
    assert r.status_code == 200
    assert r.json() == {"last_event_at": None, "event_count": 0, "transaction_count": 0}


def test_watermark_uses_message_time_not_upload_time(user):
    post(user, sms("w1", occurred_at="2026-12-10T10:00:00Z"), sms("w2", occurred_at="2026-12-12T08:30:00Z", amount_paise=500))
    r = user.get("/v1/events/watermark").json()
    assert r["event_count"] == 2 and r["transaction_count"] >= 1
    assert r["last_event_at"].startswith("2026-12-12T08:30:00")


def test_watermark_is_owner_scoped(user, make_user):
    other_user = make_user()
    post(user, sms("ow1"))
    assert other_user.get("/v1/events/watermark").json()["event_count"] == 0


def test_masking():
    from app.services.identity import mask_email, mask_phone
    assert mask_email("satya@gmail.com") == "s***@gmail.com"
    assert mask_email("bad") == "***"
    assert mask_phone("+919876543210") == "***10"


def test_capture_owner_names_the_other_profile(client, outbox, emails):  # noqa: F811
    install = str(uuid.uuid4())
    dh = {"X-Device-Install-Id": install}
    ea, eb = emails(), emails()
    a = signup_verified(client, outbox, ea)
    b = signup_verified(client, outbox, eb)
    ha, hb = {**bearer(a["access_token"]), **dh}, {**bearer(b["access_token"]), **dh}
    client.post("/v1/devices", headers=ha, json={"install_id": install, "platform": "android"})
    rb = client.post("/v1/devices", headers=hb, json={"install_id": install, "platform": "android"})
    assert rb.json()["capture_owner"] == "other_profile"
    r = client.get("/v1/devices/capture-owner", headers=hb).json()
    assert r["owner"] == "other"
    local, _, domain = ea.partition("@")
    assert r["masked"] == f"{local[0]}***@{domain}" and local not in r["masked"][1:]
    assert client.get("/v1/devices/capture-owner", headers=ha).json()["owner"] == "self"
    # no install id -> 422; an install id this profile never registered -> 404 (no probing)
    assert client.get("/v1/devices/capture-owner", headers=bearer(a["access_token"])).status_code == 422
    c = signup_verified(client, outbox, emails())
    assert client.get("/v1/devices/capture-owner", headers={**bearer(c["access_token"]), **dh}).status_code == 404


def test_move_records_waiting_count_in_audit(client, outbox, emails):  # noqa: F811
    install = str(uuid.uuid4())
    dh = {"X-Device-Install-Id": install}
    a = signup_verified(client, outbox, emails())
    b = signup_verified(client, outbox, emails())
    ha, hb = {**bearer(a["access_token"]), **dh}, {**bearer(b["access_token"]), **dh}
    client.post("/v1/devices", headers=ha, json={"install_id": install, "platform": "android"})
    did_b = client.post("/v1/devices", headers=hb, json={"install_id": install, "platform": "android"}).json()["id"]
    r = client.post(f"/v1/devices/{did_b}/capture", headers=hb,
                    json={"enabled": True, "confirm_switch": True, "moved_waiting": 62})
    assert r.status_code == 200 and r.json()["capture_enabled"]
    assert client.get("/v1/devices/capture-owner", headers=hb).json()["owner"] == "self"
    with engine.connect() as c:
        row = c.execute(text("SELECT after FROM audit_events WHERE entity_type='device' AND action='bind_capture' "
                             "AND owner_id=:o ORDER BY created_at DESC LIMIT 1"), {"o": b["user"]["id"]}).scalar()
    assert row and row.get("moved_waiting") == 62 and row.get("switched") is True


def test_first_identity_is_flagged_primary(client, outbox, emails):  # noqa: F811
    a = signup_verified(client, outbox, emails())
    items = client.get("/v1/auth/identities", headers=bearer(a["access_token"])).json()["items"]
    assert [i["is_first"] for i in items] == [True]
