"""Storage housekeeping for the Supabase FREE database (500 MB). Every function is a dry run unless
``apply=True``; none of them touches money data (transactions, people, debts, groups, receipts' content).

- prune_notifications: resolved "one-shot" notifications older than N days (payment / event / question /
  new-account alerts). Reminders that can come back (debts ``ob:``, bills ``rec:``, quiet phone ``dev:``)
  are never pruned, so deleting their history can never make an old reminder pop up again.
- prune_maya_actions: Maya proposals that expired unanswered, and decided ones older than N days.
- compact_event_payloads: drops JSON nulls from source_events.payload (no information is lost; new events
  are already stored without nulls).
- recompress_attachments: re-encodes oversize receipt photos (≤ 1600 px, ~250 KB, no EXIF) and builds the
  missing list thumbnails. Same row, same key; the photo stays.
- table_sizes: what each table costs on disk.
"""

from __future__ import annotations

import logging
import os
import threading
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import and_, delete, func, or_, select, text, update
from sqlalchemy.orm import Session, undefer

from ..models import Attachment, MayaAction, Notification, SourceEvent

log = logging.getLogger("moneytrack.maintenance")

NOTIFICATION_KEEP_DAYS = 90
MAYA_DECIDED_KEEP_DAYS = 90
MAYA_EXPIRED_GRACE_DAYS = 7
# dedupe-key prefixes of notifications that are created once and can never be re-created by a later check
ONE_SHOT_PREFIXES = ("txn:", "evt:", "q:", "acct:")


@dataclass
class Report:
    apply: bool
    notifications: int = 0
    maya_actions: int = 0
    event_payloads: int = 0
    event_payload_bytes_saved: int = 0
    attachments_recompressed: int = 0
    attachment_bytes_before: int = 0
    attachment_bytes_after: int = 0
    thumbnails_added: int = 0
    errors: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return asdict(self)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _one_shot():
    return or_(*[Notification.dedupe_key.startswith(p) for p in ONE_SHOT_PREFIXES])


def prune_notifications(db: Session, *, apply: bool = False, keep_days: int = NOTIFICATION_KEEP_DAYS,
                        now: Optional[datetime] = None) -> int:
    cutoff = (now or _now()) - timedelta(days=keep_days)
    where = and_(Notification.resolved_at.is_not(None), Notification.resolved_at < cutoff, _one_shot())
    if not apply:
        return int(db.execute(select(func.count()).select_from(Notification).where(where)).scalar_one())
    return db.execute(delete(Notification).where(where)).rowcount or 0


def prune_maya_actions(db: Session, *, apply: bool = False, keep_days: int = MAYA_DECIDED_KEEP_DAYS,
                       now: Optional[datetime] = None) -> int:
    now = now or _now()
    where = or_(
        and_(MayaAction.status == "proposed", MayaAction.expires_at < now - timedelta(days=MAYA_EXPIRED_GRACE_DAYS)),
        and_(MayaAction.status != "proposed", MayaAction.created_at < now - timedelta(days=keep_days)),
    )
    if not apply:
        return int(db.execute(select(func.count()).select_from(MayaAction).where(where)).scalar_one())
    return db.execute(delete(MayaAction).where(where)).rowcount or 0


def compact_event_payloads(db: Session, *, apply: bool = False) -> tuple[int, int]:
    """(rows, bytes saved) for stripping JSON nulls from source_events.payload."""
    stripped = func.jsonb_strip_nulls(SourceEvent.payload)
    where = SourceEvent.payload != stripped
    rows, saved = db.execute(select(
        func.count(), func.coalesce(func.sum(func.pg_column_size(SourceEvent.payload) - func.pg_column_size(stripped)), 0)
    ).where(where)).one()
    if apply and rows:
        db.execute(update(SourceEvent).where(where).values(payload=stripped))
    return int(rows), int(saved)


def recompress_attachments(db: Session, *, apply: bool = False, batch: int = 50,
                           report: Optional[Report] = None) -> Report:
    """Shrink oversize receipt photos and add missing thumbnails, one row at a time (low memory)."""
    from . import attachments as svc
    from . import image_shrink

    report = report or Report(apply=apply)
    last_id = None
    while True:
        stmt = (select(Attachment.id).where(Attachment.kind == "receipt",
                                             or_(Attachment.size_bytes > image_shrink.KEEP_BYTES,
                                                 Attachment.mime_type != "image/jpeg",
                                                 Attachment.thumb_ciphertext.is_(None)))
                .order_by(Attachment.id).limit(batch))
        if last_id is not None:
            stmt = stmt.where(Attachment.id > last_id)
        ids = list(db.execute(stmt).scalars())
        if not ids:
            break
        for att_id in ids:
            last_id = att_id
            att = db.execute(select(Attachment).where(Attachment.id == att_id).options(
                undefer(Attachment.nonce), undefer(Attachment.ciphertext))).scalar_one()
            try:
                data = svc.decrypt(att)
                shrunk = image_shrink.shrink_receipt(data, att.mime_type)
                thumb = image_shrink.make_thumbnail(shrunk.data) if att.thumb_ciphertext is None else None
            except Exception as exc:  # an unreadable file is reported, never deleted
                report.errors.append(f"{att.id}: {type(exc).__name__}")
                continue
            if shrunk.changed and len(shrunk.data) < len(data):
                report.attachments_recompressed += 1
                report.attachment_bytes_before += len(data)
                report.attachment_bytes_after += len(shrunk.data)
                if apply:
                    _, att.nonce, att.ciphertext = svc.encrypt(
                        att.owner_id, att.id, shrunk.data, version_key=(att.key_version, svc._key_for(att.key_version)))
                    att.mime_type = shrunk.mime_type
                    att.size_bytes = len(shrunk.data)
                    att.sha256 = svc.sha256_hex(shrunk.data)
            if thumb is not None:
                report.thumbnails_added += 1
                if apply:
                    svc.encrypt_thumb(att, thumb)
            if apply:
                db.commit()  # one row at a time: a long run never holds a big transaction
            db.expunge(att)
    return report


def table_sizes(db: Session, top: int = 15) -> list[dict]:
    rows = db.execute(text(
        "select c.relname, pg_total_relation_size(c.oid) as total, pg_relation_size(c.oid) as heap, "
        "pg_indexes_size(c.oid) as idx, c.reltuples::bigint as rows "
        "from pg_class c join pg_namespace n on n.oid = c.relnamespace "
        "where c.relkind = 'r' and n.nspname = 'public' order by total desc limit :n"), {"n": top}).all()
    return [{"table": r.relname, "total_bytes": int(r.total), "heap_bytes": int(r.heap),
             "index_bytes": int(r.idx), "approx_rows": max(0, int(r.rows))} for r in rows]


def run(db: Session, *, apply: bool = False, prune: bool = True, compact: bool = True,
        recompress: bool = False, keep_days: int = NOTIFICATION_KEEP_DAYS) -> Report:
    report = Report(apply=apply)
    if prune:
        report.notifications = prune_notifications(db, apply=apply, keep_days=keep_days)
        report.maya_actions = prune_maya_actions(db, apply=apply)
    if compact:
        report.event_payloads, report.event_payload_bytes_saved = compact_event_payloads(db, apply=apply)
    if apply:
        db.commit()
    if recompress:
        recompress_attachments(db, apply=apply, report=report)
    return report


def maybe_run_on_startup() -> Optional[threading.Thread]:
    """``MAINTENANCE_ON_STARTUP=true``: prune + compact (never recompress) in a background thread, so a
    waking Render instance answers /health at once. Off by default."""
    if os.getenv("MAINTENANCE_ON_STARTUP", "").strip().lower() != "true":
        return None

    def work():
        from connections import SessionLocal

        try:
            with SessionLocal() as db:
                r = run(db, apply=True)
                log.info("startup maintenance: %s", r.as_dict())
        except Exception as exc:  # pragma: no cover - database unavailable
            log.warning("startup maintenance skipped: %s", exc)

    t = threading.Thread(target=work, name="maintenance", daemon=True)
    t.start()
    return t
