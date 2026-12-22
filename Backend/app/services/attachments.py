"""Receipt photos and voice notes (A16 / C06 / F14): encryption at rest, file validation, quota and retention.

Encryption: AES-256-GCM, a fresh random 96-bit nonce per file, AAD = "<owner_id>:<attachment_id>" so a blob
cannot be swapped onto another row or user. Key versions:
- 1: HKDF-SHA256 derived from JWT_SECRET (fallback when ATTACHMENTS_KEY is unset; a warning is logged)
- 2: ATTACHMENTS_KEY (base64 of 32 random bytes)
Files are written with the best available key; any stored version can still be read as long as its key exists.
The key itself is never logged.
"""

from __future__ import annotations

import base64
import calendar
import hashlib
import logging
import os
import struct
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import lru_cache
from typing import Optional

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..errors import AppError, validation_error
from ..models import Attachment
from .tokens import jwt_secret

log = logging.getLogger("moneytrack.attachments")

KEY_VERSION_DERIVED = 1
KEY_VERSION_ENV = 2

MAX_RECEIPT_BYTES = 2 * 1024 * 1024  # upload limit; what is STORED is shrunk to ~250 KB (image_shrink)
# The app records 32 kbps mono AAC (~240 KB a minute); older versions recorded 64 kbps (~480 KB a minute).
MAX_VOICE_BYTES = 640 * 1024
MAX_VOICE_MS = 60_000
VOICE_TOLERANCE_MS = 1_500  # recorder auto-stop at 60 s can overshoot by a frame or two
def _quota_mb() -> int:
    try:
        return max(10, min(1024, int(os.getenv("ATTACHMENTS_QUOTA_MB", "").strip() or 200)))
    except ValueError:
        return 200


# Per person. On Supabase FREE (500 MB for everything) set ATTACHMENTS_QUOTA_MB=50 (docs/OPTIMISATION.md).
QUOTA_BYTES = _quota_mb() * 1024 * 1024
RETENTION_CHOICES = (3, 6, 12, 24)

IMAGE_MIMES = {"image/jpeg", "image/png", "image/webp"}
AUDIO_MIMES = {"audio/mp4", "audio/aac", "audio/m4a", "audio/x-m4a"}
KIND_MIMES = {"receipt": IMAGE_MIMES, "voice": AUDIO_MIMES}


# ---------------- keys ----------------
@lru_cache(maxsize=1)
def _env_key() -> Optional[bytes]:
    raw = os.getenv("ATTACHMENTS_KEY", "").strip()
    if not raw:
        return None
    try:
        key = base64.b64decode(raw, validate=True)
    except ValueError:
        raise RuntimeError("ATTACHMENTS_KEY must be base64 of 32 random bytes")
    if len(key) != 32:
        raise RuntimeError("ATTACHMENTS_KEY must decode to exactly 32 bytes")
    return key


@lru_cache(maxsize=1)
def _derived_key() -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=b"moneytrack-attachments",
                info=b"attachments-key-v1").derive(jwt_secret())


_warned = False


def current_key() -> tuple[int, bytes]:
    global _warned
    env = _env_key()
    if env is not None:
        return KEY_VERSION_ENV, env
    if not _warned:
        log.warning("ATTACHMENTS_KEY is not set; deriving the attachment encryption key from JWT_SECRET. "
                    "Set ATTACHMENTS_KEY (base64, 32 bytes) in production.")
        _warned = True
    return KEY_VERSION_DERIVED, _derived_key()


def _key_for(version: int) -> bytes:
    if version == KEY_VERSION_ENV:
        key = _env_key()
        if key is None:
            raise RuntimeError("attachment was encrypted with ATTACHMENTS_KEY, which is no longer set")
        return key
    if version == KEY_VERSION_DERIVED:
        return _derived_key()
    raise RuntimeError(f"unknown attachment key version {version}")


def _aad(owner_id: uuid.UUID, attachment_id: uuid.UUID, part: str = "") -> bytes:
    # the thumbnail has its own AAD so it can never be swapped with the full file (or another row's)
    return f"{owner_id}:{attachment_id}{':' + part if part else ''}".encode()


def encrypt(owner_id: uuid.UUID, attachment_id: uuid.UUID, data: bytes, part: str = "",
            version_key: Optional[tuple[int, bytes]] = None) -> tuple[int, bytes, bytes]:
    """Returns (key_version, nonce, ciphertext+tag)."""
    version, key = version_key or current_key()
    nonce = os.urandom(12)
    return version, nonce, AESGCM(key).encrypt(nonce, data, _aad(owner_id, attachment_id, part))


def decrypt(att: Attachment) -> bytes:
    return AESGCM(_key_for(att.key_version)).decrypt(att.nonce, att.ciphertext, _aad(att.owner_id, att.id))


def encrypt_thumb(att: Attachment, thumb: bytes) -> None:
    """Store an encrypted thumbnail on the row (same key version as the full file)."""
    _, att.thumb_nonce, att.thumb_ciphertext = encrypt(
        att.owner_id, att.id, thumb, "thumb", (att.key_version, _key_for(att.key_version)))


def decrypt_thumb(att: Attachment) -> Optional[bytes]:
    if not att.thumb_ciphertext or not att.thumb_nonce:
        return None
    return AESGCM(_key_for(att.key_version)).decrypt(att.thumb_nonce, att.thumb_ciphertext,
                                                     _aad(att.owner_id, att.id, "thumb"))


@dataclass
class Stored:
    data: bytes
    mime_type: str
    thumb: Optional[bytes]


def prepare_receipt(data: bytes, mime: str) -> Stored:
    """Shrink a validated receipt photo for storage and make its list thumbnail (Pillow, lazily imported)."""
    from . import image_shrink

    try:
        shrunk = image_shrink.shrink_receipt(data, mime)
        thumb = image_shrink.make_thumbnail(shrunk.data)
    except image_shrink.ImageTooLarge as exc:
        raise AppError(413, "file_too_large", str(exc), {"max_pixels": image_shrink.MAX_PIXELS})
    except Exception:  # a corrupt image Pillow cannot read
        raise AppError(415, "unsupported_media_type", "this image could not be read")
    return Stored(shrunk.data, shrunk.mime_type, thumb)


# ---------------- validation ----------------
def sniff(data: bytes) -> Optional[str]:
    """Canonical mime from magic bytes, or None if not an allowed format."""
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if len(data) >= 12 and data[4:8] == b"ftyp":
        if data[8:12] in (b"heic", b"heix", b"mif1", b"msf1", b"avif", b"avis"):
            return None  # HEIF/AVIF images share the ISO box format
        return "audio/mp4"
    if len(data) >= 7 and data[0] == 0xFF and (data[1] & 0xF6) == 0xF0:  # ADTS sync word, layer 00
        return "audio/aac"
    return None


def mp4_duration_ms(data: bytes) -> Optional[int]:
    """Duration from the moov/mvhd box of an MP4/M4A file (None if it cannot be read)."""
    def boxes(buf: bytes, start: int, end: int):
        i = start
        while i + 8 <= end:
            size, typ = struct.unpack(">I4s", buf[i:i + 8])
            header = 8
            if size == 1:
                if i + 16 > end:
                    return
                size = struct.unpack(">Q", buf[i + 8:i + 16])[0]
                header = 16
            elif size == 0:
                size = end - i
            if size < header or i + size > end:
                return
            yield typ, i + header, i + size
            i += size

    try:
        for typ, s, e in boxes(data, 0, len(data)):
            if typ != b"moov":
                continue
            for t2, s2, e2 in boxes(data, s, e):
                if t2 != b"mvhd":
                    continue
                version = data[s2]
                if version == 1:
                    timescale, duration = struct.unpack(">IQ", data[s2 + 20:s2 + 32])
                else:
                    timescale, duration = struct.unpack(">II", data[s2 + 12:s2 + 20])
                if timescale <= 0:
                    return None
                return int(duration * 1000 // timescale)
    except (struct.error, IndexError):
        return None
    return None


@dataclass
class Checked:
    mime_type: str
    duration_ms: Optional[int]


def too_large(message: str, limit: int) -> AppError:
    return AppError(413, "file_too_large", message, {"max_bytes": limit})


def validate_file(kind: str, declared_mime: Optional[str], data: bytes, duration_ms: Optional[int]) -> Checked:
    if kind not in KIND_MIMES:
        raise validation_error('kind must be "receipt" or "voice"')
    if not data:
        raise validation_error("file is empty")
    limit = MAX_RECEIPT_BYTES if kind == "receipt" else MAX_VOICE_BYTES
    if len(data) > limit:
        raise too_large(f"{kind} files can be at most {limit // (1024 * 1024)} MB", limit)
    mime = (declared_mime or "").split(";")[0].strip().lower()
    if mime not in KIND_MIMES[kind]:
        raise AppError(415, "unsupported_media_type", f"{mime or 'unknown'} is not allowed for a {kind}",
                       {"allowed": sorted(KIND_MIMES[kind])})
    actual = sniff(data)
    if actual is None or actual not in KIND_MIMES[kind]:
        raise AppError(415, "unsupported_media_type", "file contents do not match an allowed format")
    if kind == "receipt" and actual != mime:
        raise AppError(415, "unsupported_media_type", f"file is {actual}, not {mime}")
    if kind == "voice":
        parsed = mp4_duration_ms(data) if actual == "audio/mp4" else None
        dur = parsed if parsed is not None else duration_ms
        if dur is None:
            raise validation_error("duration_ms is required for a voice note")
        if dur < 0 or dur > MAX_VOICE_MS + VOICE_TOLERANCE_MS:
            raise validation_error("voice notes can be at most 60 seconds", {"duration_ms": dur})
        return Checked(actual, min(dur, MAX_VOICE_MS))
    return Checked(actual, None)


# ---------------- quota & retention ----------------
def used_bytes(db: Session, owner_id: uuid.UUID) -> int:
    return int(db.execute(select(func.coalesce(func.sum(Attachment.size_bytes), 0))
                          .where(Attachment.owner_id == owner_id)).scalar() or 0)


def check_quota(db: Session, owner_id: uuid.UUID, incoming: int) -> None:
    used = used_bytes(db, owner_id)
    if used + incoming > QUOTA_BYTES:
        raise AppError(413, "quota_exceeded", "your receipts & voice notes storage is full",
                       {"used_bytes": used, "quota_bytes": QUOTA_BYTES, "incoming_bytes": incoming})


def add_months(dt: datetime, months: int) -> datetime:
    m = dt.month - 1 + months
    year, month = dt.year + m // 12, m % 12 + 1
    day = min(dt.day, calendar.monthrange(year, month)[1])
    return dt.replace(year=year, month=month, day=day)


def retention_until(created_at: datetime, months: Optional[int]) -> Optional[datetime]:
    return add_months(created_at, months) if months else None


def purge_expired(db: Session, owner_id: Optional[uuid.UUID] = None, now: Optional[datetime] = None) -> int:
    """Delete attachments whose user-chosen retention has passed. Returns rows deleted (caller commits)."""
    now = now or datetime.now(timezone.utc)
    stmt = delete(Attachment).where(Attachment.retention_until.is_not(None), Attachment.retention_until <= now)
    if owner_id is not None:
        stmt = stmt.where(Attachment.owner_id == owner_id)
    return db.execute(stmt).rowcount or 0


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()
