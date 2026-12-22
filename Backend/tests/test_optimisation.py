"""Optimisation for Render FREE + Supabase FREE (docs/OPTIMISATION.md): photo shrinking + thumbnails, ETag,
voice cap, gzip, pagination caps, no N+1 in list endpoints, indexes, pool sizing, lazy imports, maintenance."""

import io
import os
import random
import subprocess
import sys
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

import pytest
from PIL import Image
from sqlalchemy import event, select, text

import connections
from app.models import Attachment, MayaAction, Notification, SourceEvent
from app.services import attachments as svc
from app.services import image_shrink, maintenance
from connections import SessionLocal, engine

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def DEC(day, hour=10):
    return f"2026-12-{day:02d}T{hour:02d}:00:00Z"


def noisy_jpeg(w=3000, h=2000, quality=95, exif=True, grain=24) -> bytes:
    """A camera-like photo: textured, big, with EXIF incl. a GPS block (grain 8 = very busy, hard to compress)."""
    rnd = random.Random(7)
    sw, sh = max(1, w // grain), max(1, h // grain)
    small = Image.frombytes("RGB", (sw, sh), bytes(rnd.getrandbits(8) for _ in range(sw * sh * 3)))
    img = small.resize((w, h), Image.Resampling.BILINEAR)
    buf = io.BytesIO()
    kw = {}
    if exif:
        ex = Image.Exif()
        ex[0x010F] = "PhoneMaker"  # Make
        ex[0x0112] = 6  # orientation: rotate 90
        ex[0x8825] = {1: "N", 2: (17.0, 23.0, 0.0)}  # GPS IFD
        kw["exif"] = ex.tobytes()
    img.save(buf, "JPEG", quality=quality, **kw)
    return buf.getvalue()


def png_receipt(w=900, h=1400) -> bytes:
    img = Image.new("RGBA", (w, h), (255, 255, 255, 0))
    for y in range(0, h, 40):
        img.paste((0, 0, 0, 255), (40, y, w - 40, y + 4))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def upload(u, data, kind="receipt", mime="image/jpeg", **form):
    return u.post("/v1/attachments", files={"file": ("f", data, mime)},
                  data={"kind": kind, **{k: str(v) for k, v in form.items()}})


def link(u, att_id, variant=None):
    r = u.post(f"/v1/attachments/{att_id}/link", params={"variant": variant} if variant else None)
    assert r.status_code == 200, r.text
    return r.json()


@contextmanager
def count_sql():
    seen = []

    def before(conn, cursor, statement, params, context, executemany):
        seen.append(statement)

    event.listen(engine, "before_cursor_execute", before)
    try:
        yield seen
    finally:
        event.remove(engine, "before_cursor_execute", before)


# ---------------- photos ----------------
def test_big_camera_photo_is_stored_small_without_exif_with_thumbnail(user):
    raw = noisy_jpeg()
    assert len(raw) > 1024 * 1024  # a real phone photo: > 1 MB
    r = upload(user, raw)
    assert r.status_code == 201, r.text
    att = r.json()
    assert att["mime_type"] == "image/jpeg"
    assert att["size_bytes"] <= image_shrink.TARGET_BYTES, att["size_bytes"]
    full = user.c.get(link(user, att["id"])["url"])
    assert full.status_code == 200 and len(full.content) == att["size_bytes"]
    img = Image.open(io.BytesIO(full.content))
    assert max(img.size) == 1600
    assert img.size == (1067, 1600)  # EXIF rotation applied before the metadata was dropped
    assert not img.getexif() and b"Exif" not in full.content[:4096] and b"PhoneMaker" not in full.content
    assert svc.sha256_hex(full.content) == att["sha256"]
    # thumbnail link: a 320 px JPEG, a fraction of the size
    lk = link(user, att["id"], "thumb")
    assert lk["variant"] == "thumb" and lk["mime_type"] == "image/jpeg"
    th = user.c.get(lk["url"])
    assert th.status_code == 200 and th.headers["content-type"] == "image/jpeg"
    timg = Image.open(io.BytesIO(th.content))
    assert max(timg.size) == 320 and len(th.content) < 40 * 1024
    assert len(th.content) * 5 < len(full.content)
    # thumbnail is encrypted at rest too, under its own AAD
    with engine.connect() as conn:
        blob = bytes(conn.execute(text("select thumb_ciphertext from attachments where id = :i"),
                                  {"i": att["id"]}).scalar_one())
    assert th.content not in blob and blob[:3] != b"\xff\xd8\xff"


def test_png_and_small_clean_jpeg(user):
    r = upload(user, png_receipt(), mime="image/png")
    assert r.status_code == 201, r.text
    assert r.json()["mime_type"] == "image/jpeg"  # stored as JPEG (transparent → white)
    small = io.BytesIO()
    Image.new("RGB", (400, 300), (200, 180, 120)).save(small, "JPEG", quality=70)
    r = upload(user, small.getvalue())
    assert r.json()["size_bytes"] == len(small.getvalue())  # already small and clean: kept byte for byte


def test_decompression_bomb_is_refused(user):
    buf = io.BytesIO()
    Image.new("L", (9000, 9000), 255).save(buf, "PNG")  # tiny file, 81 megapixels
    r = upload(user, buf.getvalue(), mime="image/png")
    assert r.status_code == 413 and r.json()["error"]["code"] == "file_too_large"


def test_upload_size_limits(user):
    big = b"\xff\xd8\xff" + b"\x00" * (svc.MAX_RECEIPT_BYTES + 10)
    assert upload(user, big).status_code == 413
    voice = b"\x00\x00\x00\x18ftypM4A " + b"\x00" * (svc.MAX_VOICE_BYTES + 10)
    r = upload(user, voice, kind="voice", mime="audio/mp4", duration_ms=30000)
    assert r.status_code == 413 and r.json()["error"]["details"]["max_bytes"] == 640 * 1024


def test_etag_and_304_without_loading_the_blob(user):
    att = upload(user, noisy_jpeg(800, 600, exif=False)).json()
    url = link(user, att["id"])["url"]
    first = user.c.get(url)
    etag = first.headers["etag"]
    assert etag.startswith('"') and first.headers["cache-control"] == "no-store"
    with count_sql() as sql:
        again = user.c.get(url, headers={"If-None-Match": etag})
    assert again.status_code == 304 and again.content == b""
    assert not any("ciphertext" in s for s in sql)
    thumb_url = link(user, att["id"], "thumb")["url"]
    assert user.c.get(thumb_url).headers["etag"] != etag  # thumb and full never share a cache entry


def test_voice_link_ignores_thumb_variant(user):
    from tests.test_attachments import m4a_bytes

    att = upload(user, m4a_bytes(), kind="voice", mime="audio/mp4", duration_ms=4200).json()
    lk = link(user, att["id"], "thumb")
    assert lk["variant"] == "full" and lk["mime_type"] == "audio/mp4"


def test_shrink_helpers_pure():
    raw = noisy_jpeg(2400, 1800)
    assert image_shrink._jpeg_has_metadata(raw) and image_shrink._jpeg_size(raw) == (2400, 1800)
    out = image_shrink.shrink_receipt(raw, "image/jpeg")
    assert out.changed and len(out.data) <= image_shrink.TARGET_BYTES
    assert not image_shrink._jpeg_has_metadata(out.data)
    assert not image_shrink.needs_shrink(out.data, "image/jpeg")  # shrinking twice changes nothing
    # a very busy photo that stays over 250 KB at quality 50 is made smaller instead (never below 1024 px)
    busy = image_shrink.shrink_receipt(noisy_jpeg(3200, 2400, grain=8, exif=False), "image/jpeg")
    assert len(busy.data) <= image_shrink.TARGET_BYTES or max(busy.width, busy.height) == 1024
    assert 1024 <= max(busy.width, busy.height) <= 1600


# ---------------- HTTP: gzip, pagination, health ----------------
def test_gzip_for_json_but_not_for_small_answers_or_images(user):
    for i in range(30):
        user.post("/v1/transactions", json={"amount_paise": 1000 + i, "direction": "out", "kind": "expense",
                                             "occurred_at": DEC(5), "note": f"tea {i}"})
    r = user.get("/v1/transactions", params={"limit": 30}, headers={"Accept-Encoding": "gzip"})
    assert r.status_code == 200 and r.headers.get("content-encoding") == "gzip"
    assert len(r.json()["items"]) == 30
    raw = user.c.get("/health", headers={"Accept-Encoding": "gzip"})
    assert "content-encoding" not in raw.headers  # < 1 KB
    att = upload(user, noisy_jpeg(800, 600, exif=False)).json()
    img = user.c.get(link(user, att["id"])["url"], headers={"Accept-Encoding": "gzip"})
    assert "content-encoding" not in img.headers  # JPEG is never re-compressed


@pytest.mark.parametrize("path", ["/v1/transactions", "/v1/persons", "/v1/obligations", "/v1/notifications",
                                  "/v1/attachments", "/v1/questions"])
def test_list_pages_are_capped_at_200(user, path):
    assert user.get(path, params={"limit": 201}).status_code == 422
    assert user.get(path, params={"limit": 200}).status_code == 200


def test_health_never_touches_the_database(client):
    with count_sql() as sql:
        assert client.get("/health").json() == {"status": "ok"}
        assert client.head("/health").status_code == 200
    assert sql == []


# ---------------- no N+1 in list endpoints ----------------
def _seed(u, n, tag):
    for i in range(n):
        pid = u.post("/v1/persons", json={"display_name": f"{tag} person {i}",
                                          "aliases": [{"alias_type": "upi_id", "value": f"{tag}{i}@okaxis"}]}).json()["id"]
        r = u.post("/v1/transactions", json={"amount_paise": 5000 + i, "direction": "out", "kind": "loan_given",
                                              "person_id": pid, "occurred_at": DEC(3 + i % 20)})
        assert r.status_code == 201, r.text
        tid = r.json()["id"]
        u.put(f"/v1/transactions/{tid}/splits", json=[{"amount_paise": 5000 + i, "note": "a"}])
        upload(u, noisy_jpeg(200, 150, exif=False), transaction_id=tid)


@pytest.mark.parametrize("path", ["/v1/transactions", "/v1/persons", "/v1/obligations", "/v1/attachments",
                                  "/v1/notifications", "/v1/dashboard"])
def test_list_query_count_does_not_grow_with_rows(make_user, path):
    small, big = make_user(), make_user()
    _seed(small, 2, "s")
    _seed(big, 8, "b")
    counts = []
    for u in (small, big):
        u.get(path)  # warm-up (first call may sweep / tidy)
        with count_sql() as sql:
            assert u.get(path, params={"limit": 100} if path != "/v1/dashboard" else None).status_code == 200
        counts.append(len(sql))
    assert counts[1] <= counts[0], f"{path}: {counts[0]} queries for 2 rows but {counts[1]} for 8 (N+1)"


# ---------------- database ----------------
def test_optimisation_indexes_exist():
    want = {"ix_source_events_transaction", "ix_transaction_sources_source_event",
            "ix_transaction_sources_original_tx", "ix_pending_questions_transaction",
            "ix_pending_questions_source_event", "ix_transactions_person", "ix_transactions_duplicate_of",
            "ix_transactions_transfer_peer", "ix_persons_owner_norm_name", "ix_notifications_owner_open",
            "ix_notifications_owner_unread", "ix_maya_actions_expires", "ix_transactions_owner_occurred",
            "uq_source_events_owner_event_key"}
    with engine.connect() as conn:
        have = set(conn.execute(text("select indexname from pg_indexes where schemaname = 'public'")).scalars())
    assert want <= have, want - have


def test_find_person_by_name_uses_the_expression_index():
    with engine.begin() as conn:
        conn.execute(text("set local enable_seqscan = off"))
        plan = "\n".join(conn.execute(text(
            "explain select id from persons where owner_id = :o and "
            "lower(regexp_replace(trim(display_name), '\\s+', ' ', 'g')) = 'ravi'"), {"o": uuid.uuid4()}).scalars())
    assert "ix_persons_owner_norm_name" in plan


def test_pool_is_sized_for_the_free_pooler():
    assert (connections.POOL_SIZE, connections.MAX_OVERFLOW, connections.POOL_RECYCLE_S) == (3, 2, 300)
    assert engine.pool.size() == 3 and engine.pool._max_overflow == 2 and engine.pool._pre_ping


def test_event_payload_has_parsed_fields_only_and_no_nulls(user):
    ev = {"event_key": "opt-k1", "source": "notification", "app_source": "phonepe", "amount_paise": 25000,
          "direction": "out", "counterparty_raw": "sagar@okaxis", "occurred_at": DEC(6), "parser_version": "1"}
    assert user.post("/v1/events/batch", json={"events": [ev]}).json()["accepted"] == 1
    with SessionLocal() as db:
        se = db.execute(select(SourceEvent).where(SourceEvent.owner_id == user.owner)).scalar_one()
        assert None not in se.payload.values()
        assert se.payload["amount_paise"] == 25000 and se.payload["counterparty_raw"] == "sagar@okaxis"
        assert not {"body", "text", "raw", "message"} & set(se.payload)


def test_cold_start_does_not_import_heavy_libraries():
    code = ("import sys, main; heavy = [m for m in ('fpdf', 'pdfplumber', 'pypdfium2', 'PIL.Image') "
            "if m in sys.modules]; print(','.join(heavy))")
    out = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, capture_output=True, text=True, timeout=60,
                         env={**os.environ})
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip() == ""


# ---------------- maintenance (dry run default) ----------------
def _old(days):
    return datetime.now(timezone.utc) - timedelta(days=days)


def test_maintenance_dry_run_changes_nothing_then_apply_prunes_only_safe_rows(user):
    o = user.owner
    with SessionLocal() as db:
        def n(key, resolved_days, **kw):
            db.add(Notification(owner_id=o, type="unknown_counterparty", title_key="t", body_key="b", params={},
                                dedupe_key=key, resolved_at=_old(resolved_days) if resolved_days is not None else None,
                                created_at=_old((resolved_days or 0) + 1), **kw))
        n(f"txn:{uuid.uuid4()}:unknown_counterparty", 200)  # old, resolved, one-shot → pruned
        n(f"txn:{uuid.uuid4()}:unknown_counterparty", 10)  # resolved recently → kept
        n(f"txn:{uuid.uuid4()}:unknown_counterparty", None)  # open → kept
        n(f"ob:{uuid.uuid4()}:collection_reminder:2026-01-01", 200)  # reminder that could re-appear → kept
        db.add(MayaAction(owner_id=o, kind="add_tx", payload={}, summary="s", status="proposed",
                          expires_at=_old(30), created_at=_old(30)))  # expired unanswered → pruned
        db.add(MayaAction(owner_id=o, kind="add_tx", payload={}, summary="s", status="proposed",
                          expires_at=datetime.now(timezone.utc) + timedelta(minutes=5)))  # live → kept
        db.add(MayaAction(owner_id=o, kind="add_tx", payload={}, summary="s", status="done",
                          expires_at=_old(200), created_at=_old(200)))  # decided long ago → pruned
        db.add(SourceEvent(owner_id=o, event_key="old-1", source="sms",
                           payload={"amount_paise": 100, "direction": "out", "reference": None, "upi_id": None}))
        db.commit()

    def counts():
        with SessionLocal() as db:
            return (db.execute(select(Notification).where(Notification.owner_id == o)).scalars().all().__len__(),
                    db.execute(select(MayaAction).where(MayaAction.owner_id == o)).scalars().all().__len__(),
                    db.execute(select(SourceEvent.payload).where(SourceEvent.owner_id == o)).scalar_one())

    before = counts()
    with SessionLocal() as db:
        dry = maintenance.run(db, apply=False)
        db.rollback()
    assert dry.notifications >= 1 and dry.maya_actions >= 2 and dry.event_payloads >= 1
    assert counts() == before  # dry run: nothing changed
    # the CLI (dry run by default) prints and changes nothing either
    out = subprocess.run([sys.executable, "scripts/optimise_storage.py"], cwd=BACKEND, capture_output=True,
                         text=True, timeout=120, env={**os.environ})
    assert out.returncode == 0, out.stderr
    assert "Dry run: nothing changed" in out.stdout and "Largest tables" in out.stdout
    assert counts() == before
    with SessionLocal() as db:
        maintenance.run(db, apply=True)
    n_left, m_left, payload = counts()
    assert (n_left, m_left) == (3, 1)
    assert payload == {"amount_paise": 100, "direction": "out"}


def test_recompress_existing_photo_dry_run_then_apply(user):
    # an old row stored before shrinking existed: a big photo, no thumbnail
    raw = noisy_jpeg(2400, 1800, grain=8)
    att_id = uuid.uuid4()
    version, nonce, ct = svc.encrypt(user.owner, att_id, raw)
    with SessionLocal() as db:
        db.add(Attachment(id=att_id, owner_id=user.owner, kind="receipt", mime_type="image/jpeg",
                          size_bytes=len(raw), sha256=svc.sha256_hex(raw), key_version=version, nonce=nonce,
                          ciphertext=ct))
        db.commit()
        dry = maintenance.recompress_attachments(db, apply=False)
        db.rollback()
    assert dry.attachments_recompressed >= 1 and dry.thumbnails_added >= 1
    with SessionLocal() as db:
        assert db.get(Attachment, att_id).size_bytes == len(raw)  # unchanged
        maintenance.recompress_attachments(db, apply=True)
    with SessionLocal() as db:
        att = db.get(Attachment, att_id)
        assert att.size_bytes <= image_shrink.TARGET_BYTES < len(raw)
        data = svc.decrypt(att)
        assert svc.sha256_hex(data) == att.sha256 and not image_shrink._jpeg_has_metadata(data)
        assert max(Image.open(io.BytesIO(svc.decrypt_thumb(att))).size) == 320
    # the file still downloads through a normal link
    r = user.c.get(link(user, str(att_id))["url"])
    assert r.status_code == 200 and len(r.content) == att.size_bytes


def test_startup_maintenance_is_off_unless_enabled(monkeypatch):
    monkeypatch.delenv("MAINTENANCE_ON_STARTUP", raising=False)
    assert maintenance.maybe_run_on_startup() is None
