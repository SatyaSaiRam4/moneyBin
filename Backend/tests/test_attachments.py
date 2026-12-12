"""Receipts & voice notes: encryption at rest, isolation, validation, quota, links, retention, purge, apply-receipt."""

import io
import struct
import time
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from PIL import Image
from sqlalchemy import text

from app.routers import attachments as att_router
from app.services import attachments as svc
from app.services import portability
from app.services.tokens import jwt_secret
from connections import SessionLocal, engine


def jpeg_bytes(w=64, h=48, color=(200, 180, 120)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), color).save(buf, "JPEG", quality=80)
    return buf.getvalue()


def png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), (10, 20, 30)).save(buf, "PNG")
    return buf.getvalue()


def _box(typ: bytes, payload: bytes) -> bytes:
    return struct.pack(">I4s", 8 + len(payload), typ) + payload


def m4a_bytes(duration_ms=4200) -> bytes:
    ftyp = _box(b"ftyp", b"M4A " + struct.pack(">I", 0) + b"M4A mp42isom")
    mvhd = _box(b"mvhd", bytes([0, 0, 0, 0]) + struct.pack(">IIII", 0, 0, 1000, duration_ms) + b"\x00" * 80)
    moov = _box(b"moov", mvhd)
    mdat = _box(b"mdat", b"\x21\x10\x05" * 300)
    return ftyp + moov + mdat


def upload(u, data, kind="receipt", mime="image/jpeg", **form):
    return u.post("/v1/attachments", files={"file": ("f", data, mime)},
                  data={"kind": kind, **{k: str(v) for k, v in form.items()}})


def make_tx(u, amount=50000):
    r = u.post("/v1/transactions", json={"amount_paise": amount, "direction": "out", "kind": "expense",
                                          "occurred_at": "2026-12-10T09:30:00Z", "status": "success"})
    assert r.status_code == 201, r.text
    return r.json()


def fetch_link(u, att_id):
    r = u.post(f"/v1/attachments/{att_id}/link")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["expires_in"] == 300
    return body["url"]


def test_upload_encrypts_and_round_trips(user):
    img = jpeg_bytes()
    r = upload(user, img, ocr_json='{"total_paise": 50000, "merchant": "Hotel Paradise"}')
    assert r.status_code == 201, r.text
    att = r.json()
    assert att["mime_type"] == "image/jpeg" and att["size_bytes"] == len(img)
    assert att["ocr_json"]["merchant"] == "Hotel Paradise"
    # the database column never contains the plaintext
    with engine.connect() as conn:
        row = conn.execute(text("select ciphertext, nonce, key_version from attachments where id = :i"),
                           {"i": att["id"]}).one()
    blob = bytes(row.ciphertext)
    assert img not in blob and img[:64] not in blob and blob[:3] != b"\xff\xd8\xff"
    assert len(row.nonce) == 12 and row.key_version in (1, 2)
    # signed link streams decrypted bytes with the right headers, and works without auth
    url = fetch_link(user, att["id"])
    got = user.c.get(url)
    assert got.status_code == 200
    assert got.content == img
    assert got.headers["content-type"] == "image/jpeg"
    assert got.headers["cache-control"] == "no-store"
    # metadata endpoints
    assert user.get(f"/v1/attachments/{att['id']}").json()["sha256"] == att["sha256"]
    assert [a["id"] for a in user.get("/v1/attachments?kind=receipt").json()] == [att["id"]]
    assert user.get("/v1/attachments?kind=voice").json() == []


def test_nonce_unique_per_file(user):
    img = jpeg_bytes()
    a = upload(user, img).json()
    b = upload(user, img).json()
    with engine.connect() as conn:
        rows = conn.execute(text("select nonce, ciphertext from attachments where id in (:a, :b)"),
                            {"a": a["id"], "b": b["id"]}).all()
    assert bytes(rows[0].nonce) != bytes(rows[1].nonce)
    assert bytes(rows[0].ciphertext) != bytes(rows[1].ciphertext)


def test_blob_cannot_be_moved_to_another_row(user):
    a = upload(user, jpeg_bytes()).json()
    b = upload(user, png_bytes(), mime="image/png").json()
    with engine.begin() as conn:  # swap a's ciphertext onto b: AAD binds it to a's id, so decryption fails
        conn.execute(text("update attachments set ciphertext = (select ciphertext from attachments where id=:a), "
                          "nonce = (select nonce from attachments where id=:a) where id=:b"), {"a": a["id"], "b": b["id"]})
    r = user.c.get(fetch_link(user, b["id"]))
    assert r.status_code == 500


def test_owner_isolation(make_user):
    a, b = make_user(), make_user()
    att = upload(a, jpeg_bytes()).json()
    assert b.get(f"/v1/attachments/{att['id']}").status_code == 404
    assert b.post(f"/v1/attachments/{att['id']}/link").status_code == 404
    assert b.patch(f"/v1/attachments/{att['id']}", json={"transcript": "x"}).status_code == 404
    assert b.delete(f"/v1/attachments/{att['id']}").status_code == 404
    assert b.get("/v1/attachments").json() == []
    # B cannot attach to A's transaction either
    tx = make_tx(a)
    r = upload(b, jpeg_bytes(), transaction_id=tx["id"])
    assert r.status_code == 404
    # and cannot apply A's receipt to B's transaction
    btx = make_tx(b)
    assert b.post(f"/v1/transactions/{btx['id']}/apply-receipt", json={"attachment_id": att["id"]}).status_code == 404
    assert a.get(f"/v1/attachments/{att['id']}").status_code == 200


def test_validation_size_type_magic(user):
    # declared mime not allowed
    assert upload(user, b"%PDF-1.4 hello", mime="application/pdf").status_code == 415
    # declared jpeg but bytes are not an image (magic bytes check)
    r = upload(user, b"<html>not a jpeg</html>" * 10, mime="image/jpeg")
    assert r.status_code == 415 and r.json()["error"]["code"] == "unsupported_media_type"
    # png bytes declared as jpeg
    assert upload(user, png_bytes(), mime="image/jpeg").status_code == 415
    # image uploaded as a voice note
    assert upload(user, jpeg_bytes(), kind="voice", mime="audio/mp4", duration_ms=1000).status_code == 415
    # audio uploaded as a receipt
    assert upload(user, m4a_bytes(), kind="receipt", mime="audio/mp4").status_code == 415
    # receipt > 2 MB
    big = b"\xff\xd8\xff\xe0" + b"\x00" * (2 * 1024 * 1024)
    r = upload(user, big)
    assert r.status_code == 413 and r.json()["error"]["code"] == "file_too_large"
    # voice > 1 MB
    r = upload(user, m4a_bytes() + b"\x00" * (1024 * 1024), kind="voice", mime="audio/mp4")
    assert r.status_code == 413
    # empty file
    assert upload(user, b"").status_code == 422
    # bad kind
    assert upload(user, jpeg_bytes(), kind="video").status_code == 422
    # png + webp accepted
    assert upload(user, png_bytes(), mime="image/png").status_code == 201
    webp = io.BytesIO()
    Image.new("RGB", (4, 4)).save(webp, "WEBP")
    assert upload(user, webp.getvalue(), mime="image/webp").status_code == 201


def test_voice_note_duration(user):
    r = upload(user, m4a_bytes(4200), kind="voice", mime="audio/mp4", transcript="lunch with Sagar")
    assert r.status_code == 201, r.text
    v = r.json()
    assert v["duration_ms"] == 4200 and v["transcript"] == "lunch with Sagar" and v["mime_type"] == "audio/mp4"
    # duration read from the file wins over the client's claim
    r = upload(user, m4a_bytes(75_000), kind="voice", mime="audio/m4a", duration_ms=10_000)
    assert r.status_code == 422
    # ADTS AAC (no container duration): client duration is required and checked
    adts = bytes([0xFF, 0xF1, 0x50, 0x80, 0x02, 0x1F, 0xFC]) + b"\x00" * 200
    assert upload(user, adts, kind="voice", mime="audio/aac").status_code == 422
    assert upload(user, adts, kind="voice", mime="audio/aac", duration_ms=70_000).status_code == 422
    r = upload(user, adts, kind="voice", mime="audio/aac", duration_ms=3000)
    assert r.status_code == 201 and r.json()["duration_ms"] == 3000
    url = fetch_link(user, v["id"])
    got = user.c.get(url)
    assert got.headers["content-type"] == "audio/mp4" and got.content == m4a_bytes(4200)
    # patch transcript
    r = user.patch(f"/v1/attachments/{v['id']}", json={"transcript": "  dinner  "})
    assert r.json()["transcript"] == "dinner"


def test_quota(user, monkeypatch):
    img = jpeg_bytes()
    monkeypatch.setattr(svc, "QUOTA_BYTES", len(img) * 2 + 10)
    assert upload(user, img).status_code == 201
    assert upload(user, img).status_code == 201
    r = upload(user, img)
    assert r.status_code == 413
    err = r.json()["error"]
    assert err["code"] == "quota_exceeded" and err["details"]["used_bytes"] == len(img) * 2
    usage = user.get("/v1/attachments/usage").json()
    assert usage["used_bytes"] == len(img) * 2 and usage["by_kind"]["receipt"]["count"] == 2


def test_signed_link_expiry_and_tampering(user, monkeypatch):
    att = upload(user, jpeg_bytes()).json()
    expired = jwt.encode({"aud": att_router.LINK_AUD, "sub": str(user.owner), "aid": att["id"],
                          "exp": int(time.time()) - 5}, jwt_secret(), algorithm="HS256")
    r = user.c.get(f"/v1/attachments/file/{expired}")
    assert r.status_code == 410 and r.json()["error"]["code"] == "gone"
    # wrong audience (e.g. an export token) is rejected
    other = jwt.encode({"aud": "moneytrack-export", "sub": str(user.owner), "aid": att["id"],
                        "exp": int(time.time()) + 60}, jwt_secret(), algorithm="HS256")
    assert user.c.get(f"/v1/attachments/file/{other}").status_code == 410
    assert user.c.get("/v1/attachments/file/garbage").status_code == 410
    # a link for a deleted attachment 404s
    url = fetch_link(user, att["id"])
    assert user.delete(f"/v1/attachments/{att['id']}").status_code == 204
    assert user.c.get(url).status_code == 404


def test_retention_and_purge(user):
    att = upload(user, jpeg_bytes()).json()
    assert att["retention_until"] is None
    r = user.patch(f"/v1/attachments/{att['id']}", json={"retention_months": 6})
    assert r.status_code == 200 and r.json()["retention_months"] == 6 and r.json()["retention_until"]
    assert user.patch(f"/v1/attachments/{att['id']}", json={"retention_months": 5}).status_code == 422
    # vault-wide setting becomes the default for new files
    r = user.put("/v1/attachments/retention", json={"retention_months": 3})
    assert r.status_code == 200 and r.json()["updated"] == 1
    new = upload(user, jpeg_bytes()).json()
    assert new["retention_months"] == 3
    assert user.get("/v1/attachments/usage").json()["retention_months"] == 3
    # backdate the first file past its retention: the purge removes it, the other survives
    with engine.begin() as conn:
        conn.execute(text("update attachments set retention_until = now() - interval '1 day' where id = :i"),
                     {"i": att["id"]})
    with SessionLocal() as db:
        assert svc.purge_expired(db) >= 1
        db.commit()
    assert user.get(f"/v1/attachments/{att['id']}").status_code == 404
    assert user.get(f"/v1/attachments/{new['id']}").status_code == 200
    # never = keep forever
    r = user.put("/v1/attachments/retention", json={"retention_months": None})
    assert r.json()["retention_months"] is None
    assert user.get(f"/v1/attachments/{new['id']}").json()["retention_until"] is None


def test_add_months():
    d = datetime(2026, 1, 31, tzinfo=timezone.utc)
    assert svc.add_months(d, 1) == datetime(2026, 2, 28, tzinfo=timezone.utc)
    assert svc.add_months(d, 24) == datetime(2028, 1, 31, tzinfo=timezone.utc)


def test_delete_all_and_tx_delete_unlinks(user):
    tx = make_tx(user)
    a = upload(user, jpeg_bytes(), transaction_id=tx["id"]).json()
    upload(user, m4a_bytes(), kind="voice", mime="audio/mp4")
    assert [x["id"] for x in user.get(f"/v1/attachments?transaction_id={tx['id']}").json()] == [a["id"]]
    assert user.delete(f"/v1/transactions/{tx['id']}").status_code == 204
    assert user.get(f"/v1/attachments/{a['id']}").json()["transaction_id"] is None  # ON DELETE SET NULL
    assert user.delete("/v1/attachments?confirm=nope").status_code == 422
    r = user.delete("/v1/attachments?kind=voice&confirm=DELETE")
    assert r.json()["deleted"] == 1
    r = user.delete("/v1/attachments?confirm=DELETE")
    assert r.json()["deleted"] == 1
    assert user.get("/v1/attachments").json() == []


def test_export_has_metadata_not_bytes_and_account_purge(user):
    att = upload(user, jpeg_bytes(), ocr_json='{"merchant": "Kirana"}').json()
    with SessionLocal() as db:
        doc = portability.export_all(db, user.owner)
    rows = doc["tables"]["attachments"]
    assert rows[0]["id"] == att["id"] and rows[0]["ocr_json"] == {"merchant": "Kirana"}
    assert "ciphertext" not in rows[0] and "nonce" not in rows[0]
    with SessionLocal() as db:
        portability.purge_owner(db, user.owner)
        db.commit()
    with engine.connect() as conn:
        assert conn.execute(text("select count(*) from attachments where owner_id = :o"),
                            {"o": user.owner}).scalar() == 0


def test_apply_receipt(user):
    tx = make_tx(user, 50000)
    ocr = {"total_paise": 52000, "date": "2026-12-08", "merchant": "Hotel Paradise",
           "items": [{"name": "Biryani", "amount_paise": 30000}, {"name": "Coke", "amount_paise": 20000}]}
    import json as _json
    att = upload(user, jpeg_bytes(), ocr_json=_json.dumps(ocr), transaction_id=tx["id"]).json()
    cat = user.get("/v1/categories").json()["items"][0]["id"]

    # items that don't add up -> 400 with the difference
    r = user.post(f"/v1/transactions/{tx['id']}/apply-receipt", json={
        "attachment_id": att["id"], "items": [{"name": "Biryani", "amount_paise": 30000}]})
    assert r.status_code == 400
    assert r.json()["error"]["details"] == {"amount_paise": 50000, "items_total_paise": 30000,
                                            "difference_paise": 20000}

    # merchant + date + exact item split
    r = user.post(f"/v1/transactions/{tx['id']}/apply-receipt", json={
        "attachment_id": att["id"], "use_merchant": True, "use_date": True,
        "items": [{"name": "Biryani", "amount_paise": 30000, "category_id": cat},
                  {"name": "Coke", "amount_paise": 20000}]})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["note"] == "Hotel Paradise" and out["counterparty_raw"] == "Hotel Paradise"
    assert out["occurred_at"].startswith("2026-12-08T09:30")
    assert sorted(s["amount_paise"] for s in out["splits"]) == [20000, 30000]
    assert {s["note"] for s in out["splits"]} == {"Biryani", "Coke"}

    # using the OCR amount while splits exist and no items given -> refused
    r = user.post(f"/v1/transactions/{tx['id']}/apply-receipt", json={"attachment_id": att["id"], "use_amount": True})
    assert r.status_code == 422
    # using the OCR amount with matching items works
    r = user.post(f"/v1/transactions/{tx['id']}/apply-receipt", json={
        "attachment_id": att["id"], "use_amount": True,
        "items": [{"name": "Biryani", "amount_paise": 32000}, {"name": "Coke", "amount_paise": 20000}]})
    assert r.status_code == 200 and r.json()["amount_paise"] == 52000

    # a receipt attached to another transaction cannot be applied here
    tx2 = make_tx(user, 1000)
    r = user.post(f"/v1/transactions/{tx2['id']}/apply-receipt", json={"attachment_id": att["id"]})
    assert r.status_code == 409
    # voice notes are not receipts
    v = upload(user, m4a_bytes(), kind="voice", mime="audio/mp4").json()
    assert user.post(f"/v1/transactions/{tx2['id']}/apply-receipt",
                     json={"attachment_id": v["id"]}).status_code == 422
    # missing OCR values are never invented
    bare = upload(user, jpeg_bytes()).json()
    r = user.post(f"/v1/transactions/{tx2['id']}/apply-receipt", json={"attachment_id": bare["id"], "use_amount": True})
    assert r.status_code == 422


def test_encrypt_with_env_key(monkeypatch):
    import base64
    import os as _os

    owner, aid = uuid.uuid4(), uuid.uuid4()
    svc._env_key.cache_clear()
    monkeypatch.setenv("ATTACHMENTS_KEY", base64.b64encode(_os.urandom(32)).decode())
    try:
        version, nonce, ct = svc.encrypt(owner, aid, b"hello")
        assert version == svc.KEY_VERSION_ENV

        class A:  # minimal stand-in for the model
            pass

        a = A()
        a.key_version, a.nonce, a.ciphertext, a.owner_id, a.id = version, nonce, ct, owner, aid
        assert svc.decrypt(a) == b"hello"
        # derived-key files remain readable after ATTACHMENTS_KEY is introduced
        _, dkey = svc.KEY_VERSION_DERIVED, svc._derived_key()
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM

        n2 = b"\x01" * 12
        a.key_version, a.nonce = svc.KEY_VERSION_DERIVED, n2
        a.ciphertext = AESGCM(dkey).encrypt(n2, b"old", f"{owner}:{aid}".encode())
        assert svc.decrypt(a) == b"old"
    finally:
        svc._env_key.cache_clear()
    monkeypatch.setenv("ATTACHMENTS_KEY", "too-short")
    svc._env_key.cache_clear()
    try:
        try:
            svc.current_key()
            raise AssertionError("expected RuntimeError")
        except RuntimeError:
            pass
    finally:
        monkeypatch.delenv("ATTACHMENTS_KEY")
        svc._env_key.cache_clear()


def test_retention_until_helper():
    now = datetime(2026, 12, 12, tzinfo=timezone.utc)
    assert svc.retention_until(now, None) is None
    assert svc.retention_until(now, 12) == now.replace(year=2027)
    assert svc.retention_until(now, 3) - now > timedelta(days=80)
