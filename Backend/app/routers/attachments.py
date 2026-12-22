"""Receipt photos & voice notes (A16 / C06 / F14): encrypted vault, signed short-lived file links,
retention, and applying a parsed receipt to a transaction.

OCR and speech-to-text happen on the phone; the server only stores the (encrypted) file plus the parsed
fields / transcript the user chose to keep.
"""

from __future__ import annotations

import json
import logging
import secrets
import uuid
from datetime import datetime, time, timedelta, timezone
from typing import Any, Literal, Optional

import jwt
from cryptography.exceptions import InvalidTag
from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import AppError, bad_request, conflict, not_found, validation_error
from ..models import Attachment, Category, Profile, Transaction, TransactionSplit
from ..services import attachments as svc
from ..services import finance, ledger
from ..services.common import audit, check_owned, get_owned, tx_out, tx_snapshot
from ..services.statement_recon import iso
from ..services.tokens import jwt_secret

log = logging.getLogger("moneytrack.attachments")

router = APIRouter(prefix="/attachments", tags=["attachments"])
tx_router = APIRouter(prefix="/transactions", tags=["transactions"])

LINK_AUD = "moneytrack-attachment"
LINK_TTL_SECONDS = 300
MAX_OCR_JSON = 32 * 1024
MAX_TRANSCRIPT = 4000
RETENTION_PREF = "attachment_retention_months"
Kind = Literal["receipt", "voice"]


# ---------------- schemas ----------------
class AttachmentOut(BaseModel):
    id: uuid.UUID
    transaction_id: Optional[uuid.UUID]
    kind: str
    mime_type: str
    size_bytes: int
    sha256: str
    ocr_json: Optional[dict[str, Any]]
    transcript: Optional[str]
    duration_ms: Optional[int]
    retention_months: Optional[int]
    retention_until: Optional[str]
    created_at: str


class AttachmentPatch(BaseModel):
    transaction_id: Optional[uuid.UUID] = None
    transcript: Optional[str] = Field(default=None, max_length=MAX_TRANSCRIPT)
    ocr_json: Optional[dict[str, Any]] = None
    retention_months: Optional[int] = None


class RetentionIn(BaseModel):
    retention_months: Optional[int] = None


class ReceiptItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    amount_paise: schemas.Paise
    category_id: Optional[uuid.UUID] = None


class ApplyReceiptIn(BaseModel):
    attachment_id: uuid.UUID
    use_amount: bool = False
    use_date: bool = False
    use_merchant: bool = False
    # optional user-corrected values; default to the attachment's ocr_json
    amount_paise: Optional[schemas.Paise] = None
    date: Optional[str] = None
    merchant: Optional[str] = Field(default=None, max_length=200)
    items: Optional[list[ReceiptItemIn]] = Field(default=None, max_length=100)


def _out(a: Attachment) -> AttachmentOut:
    return AttachmentOut(
        id=a.id, transaction_id=a.transaction_id, kind=a.kind, mime_type=a.mime_type, size_bytes=a.size_bytes,
        sha256=a.sha256, ocr_json=a.ocr_json, transcript=a.transcript, duration_ms=a.duration_ms,
        retention_months=a.retention_months, retention_until=iso(a.retention_until) if a.retention_until else None,
        created_at=iso(a.created_at))


def _check_retention(months: Optional[int]) -> Optional[int]:
    if months in (None, 0):
        return None
    if months not in svc.RETENTION_CHOICES:
        raise validation_error("retention_months must be 3, 6, 12, 24 or null (keep forever)",
                               {"allowed": list(svc.RETENTION_CHOICES)})
    return months


def _default_retention(db: Session, owner: uuid.UUID) -> Optional[int]:
    prof = db.execute(select(Profile).where(Profile.owner_id == owner)).scalar_one_or_none()
    val = (prof.preferences or {}).get(RETENTION_PREF) if prof else None
    return val if val in svc.RETENTION_CHOICES else None


def _parse_ocr(raw: Any) -> Optional[dict]:
    if raw is None:
        return None
    if isinstance(raw, str):
        if not raw.strip():
            return None
        if len(raw) > MAX_OCR_JSON:
            raise validation_error("ocr_json is too large")
        try:
            raw = json.loads(raw)
        except ValueError:
            raise validation_error("ocr_json must be a JSON object")
    if not isinstance(raw, dict):
        raise validation_error("ocr_json must be a JSON object")
    if len(json.dumps(raw)) > MAX_OCR_JSON:
        raise validation_error("ocr_json is too large")
    return raw


def _owned(db: Session, att_id: uuid.UUID, owner: uuid.UUID) -> Attachment:
    return get_owned(db, Attachment, att_id, owner, "attachment")


# ---------------- endpoints ----------------
@router.post("", response_model=AttachmentOut, status_code=201)
async def upload(
    file: UploadFile = File(...),
    kind: Kind = Form(...),
    transaction_id: Optional[uuid.UUID] = Form(None),
    transcript: Optional[str] = Form(None, max_length=MAX_TRANSCRIPT),
    duration_ms: Optional[int] = Form(None, ge=0),
    ocr_json: Optional[str] = Form(None),
    user: CurrentUser = Depends(current_user),
    db: Session = Depends(get_db),
):
    limit = svc.MAX_RECEIPT_BYTES if kind == "receipt" else svc.MAX_VOICE_BYTES
    data = await file.read(limit + 1)
    checked = svc.validate_file(kind, file.content_type, data, duration_ms)
    ocr = _parse_ocr(ocr_json) if kind == "receipt" else None
    check_owned(db, Transaction, transaction_id, user.user_id, "transaction")
    received = len(data)
    mime, thumb = checked.mime_type, None
    if kind == "receipt":  # stored shrunk (≤ 1600 px, ~250 KB, no EXIF) + a 320 px list thumbnail
        stored = svc.prepare_receipt(data, mime)
        data, mime, thumb = stored.data, stored.mime_type, stored.thumb
    svc.purge_expired(db, user.user_id)
    svc.check_quota(db, user.user_id, len(data))
    att_id = uuid.uuid4()
    version, nonce, ct = svc.encrypt(user.user_id, att_id, data)
    now = datetime.now(timezone.utc)
    months = _default_retention(db, user.user_id)
    att = Attachment(
        id=att_id, owner_id=user.user_id, transaction_id=transaction_id, kind=kind, mime_type=mime,
        size_bytes=len(data), sha256=svc.sha256_hex(data), key_version=version, nonce=nonce, ciphertext=ct,
        ocr_json=ocr, transcript=(transcript or None) if kind == "voice" else None,
        duration_ms=checked.duration_ms, retention_months=months, retention_until=svc.retention_until(now, months),
        created_at=now)
    if thumb is not None:
        svc.encrypt_thumb(att, thumb)
    db.add(att)
    audit(db, user.user_id, "attachment", att_id, "create", None,
          {"kind": kind, "size_bytes": len(data), "received_bytes": received,
           "transaction_id": str(transaction_id) if transaction_id else None})
    db.commit()
    return _out(att)


@router.get("/usage")
def usage(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    if svc.purge_expired(db, user.user_id):
        db.commit()
    rows = db.execute(select(Attachment.kind, Attachment.size_bytes).where(Attachment.owner_id == user.user_id)).all()
    by_kind = {k: {"count": 0, "bytes": 0} for k in ("receipt", "voice")}
    for kind, size in rows:
        by_kind[kind]["count"] += 1
        by_kind[kind]["bytes"] += size
    used = sum(v["bytes"] for v in by_kind.values())
    return {"used_bytes": used, "quota_bytes": svc.QUOTA_BYTES, "count": len(rows), "by_kind": by_kind,
            "retention_months": _default_retention(db, user.user_id),
            "limits": {"receipt_max_bytes": svc.MAX_RECEIPT_BYTES, "voice_max_bytes": svc.MAX_VOICE_BYTES,
                       "voice_max_ms": svc.MAX_VOICE_MS}}


@router.put("/retention")
def set_retention(body: RetentionIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Vault-wide auto-delete: applies to every existing file and becomes the default for new ones."""
    months = _check_retention(body.retention_months)
    prof = db.execute(select(Profile).where(Profile.owner_id == user.user_id)).scalar_one_or_none()
    if prof is not None:
        prefs = dict(prof.preferences or {})
        prefs[RETENTION_PREF] = months
        prof.preferences = prefs
    updated = 0
    for att in db.execute(select(Attachment).where(Attachment.owner_id == user.user_id)).scalars():
        att.retention_months = months
        att.retention_until = svc.retention_until(att.created_at, months)
        updated += 1
    db.flush()
    deleted = svc.purge_expired(db, user.user_id)
    db.commit()
    return {"retention_months": months, "updated": updated, "deleted": deleted}


@router.get("", response_model=list[AttachmentOut])
def list_attachments(transaction_id: Optional[uuid.UUID] = None, kind: Optional[Kind] = None,
                     limit: int = Query(200, ge=1, le=200), offset: int = Query(0, ge=0),
                     user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    if svc.purge_expired(db, user.user_id):
        db.commit()
    stmt = select(Attachment).where(Attachment.owner_id == user.user_id)
    if transaction_id is not None:
        stmt = stmt.where(Attachment.transaction_id == transaction_id)
    if kind is not None:
        stmt = stmt.where(Attachment.kind == kind)
    stmt = stmt.order_by(Attachment.created_at.desc(), Attachment.id).limit(limit).offset(offset)
    return [_out(a) for a in db.execute(stmt).scalars()]


@router.delete("", status_code=200)
def delete_all(kind: Optional[Kind] = None, confirm: str = Query(...), user: CurrentUser = Depends(current_user),
               db: Session = Depends(get_db)):
    if confirm != "DELETE":
        raise validation_error('pass confirm=DELETE to delete all files')
    stmt = delete(Attachment).where(Attachment.owner_id == user.user_id)
    if kind is not None:
        stmt = stmt.where(Attachment.kind == kind)
    n = db.execute(stmt).rowcount or 0
    audit(db, user.user_id, "attachment", user.user_id, "delete_all", None, {"kind": kind, "deleted": n})
    db.commit()
    return {"deleted": n}


@router.get("/file/{token}")
def download(token: str, request: Request, db: Session = Depends(get_db)):
    """Signed 5-minute link (no bearer needed, so an <Image> source can load it). Streams decrypted bytes.

    A link made with ``variant=thumb`` serves the 320 px thumbnail (the full photo when a row has none yet).
    Files never change, so the ETag is the content hash: a matching ``If-None-Match`` gets a 304 without the
    blob being read or decrypted. ``no-store`` stays (receipts are private; the app keeps them in memory only).
    """
    try:
        claims = jwt.decode(token, jwt_secret(), algorithms=["HS256"], audience=LINK_AUD)
        owner = uuid.UUID(claims["sub"])
        att_id = uuid.UUID(claims["aid"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise AppError(410, "gone", "this file link is invalid or has expired")
    thumb = claims.get("v") == "thumb"
    # metadata only first (ciphertext columns are deferred): a 304 never loads the blob
    att = db.execute(select(Attachment).where(Attachment.id == att_id, Attachment.owner_id == owner)
                     ).scalar_one_or_none()
    if att is None:
        raise not_found("attachment")
    etag = f'"{att.sha256[:32]}{"-t" if thumb else ""}"'
    base_headers = {"Cache-Control": "no-store", "ETag": etag}
    if etag in [t.strip() for t in request.headers.get("if-none-match", "").split(",")]:
        return Response(status_code=304, headers=base_headers)
    try:
        data = svc.decrypt_thumb(att) if thumb else None
        mime = "image/jpeg" if data is not None else att.mime_type
        if data is None:
            data = svc.decrypt(att)
    except InvalidTag:
        log.error("attachment %s failed authentication on decrypt", att.id)
        raise AppError(500, "integrity_error", "this file could not be decrypted")
    ext = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "audio/mp4": "m4a", "audio/aac": "aac"}
    return Response(data, media_type=mime, headers={
        **base_headers, "Content-Disposition": f'inline; filename="{att.kind}.{ext.get(mime, "bin")}"'})


@router.get("/{att_id}", response_model=AttachmentOut)
def get_attachment(att_id: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return _out(_owned(db, att_id, user.user_id))


@router.post("/{att_id}/link")
def link(att_id: uuid.UUID, variant: Literal["full", "thumb"] = "full", user: CurrentUser = Depends(current_user),
         db: Session = Depends(get_db)):
    """``variant=thumb``: a link to the small list thumbnail of a receipt (voice notes: always the file)."""
    att = _owned(db, att_id, user.user_id)
    exp = datetime.now(timezone.utc) + timedelta(seconds=LINK_TTL_SECONDS)
    thumb = variant == "thumb" and att.kind == "receipt"
    claims = {"aud": LINK_AUD, "sub": str(user.user_id), "aid": str(att.id), "exp": int(exp.timestamp()),
              "jti": secrets.token_hex(8)}
    if thumb:
        claims["v"] = "thumb"
    token = jwt.encode(claims, jwt_secret(), algorithm="HS256")
    return {"url": f"/v1/attachments/file/{token}", "expires_in": LINK_TTL_SECONDS,
            "mime_type": "image/jpeg" if thumb else att.mime_type, "variant": "thumb" if thumb else "full"}


@router.patch("/{att_id}", response_model=AttachmentOut)
def patch(att_id: uuid.UUID, body: AttachmentPatch, user: CurrentUser = Depends(current_user),
          db: Session = Depends(get_db)):
    att = _owned(db, att_id, user.user_id)
    data = body.model_dump(exclude_unset=True)
    if "transaction_id" in data:
        check_owned(db, Transaction, data["transaction_id"], user.user_id, "transaction")
        att.transaction_id = data["transaction_id"]
    if "transcript" in data:
        if att.kind != "voice":
            raise validation_error("only voice notes have a transcript")
        att.transcript = (data["transcript"] or "").strip() or None
    if "ocr_json" in data:
        if att.kind != "receipt":
            raise validation_error("only receipts have OCR fields")
        att.ocr_json = _parse_ocr(data["ocr_json"])
    if "retention_months" in data:
        months = _check_retention(data["retention_months"])
        att.retention_months = months
        att.retention_until = svc.retention_until(att.created_at, months)
    db.commit()
    db.refresh(att)
    return _out(att)


@router.delete("/{att_id}", status_code=204)
def delete_one(att_id: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    att = _owned(db, att_id, user.user_id)
    audit(db, user.user_id, "attachment", att.id, "delete", {"kind": att.kind, "size_bytes": att.size_bytes}, None)
    db.delete(att)
    db.commit()
    return Response(status_code=204)


# ---------------- apply a parsed receipt to a transaction ----------------
def _ocr_paise(ocr: dict) -> Optional[int]:
    v = ocr.get("total_paise")
    return v if isinstance(v, int) and v > 0 else None


@tx_router.post("/{tx_id}/apply-receipt", response_model=schemas.TransactionOut)
def apply_receipt(tx_id: uuid.UUID, body: ApplyReceiptIn, user: CurrentUser = Depends(current_user),
                  db: Session = Depends(get_db)):
    tx = get_owned(db, Transaction, tx_id, user.user_id, "transaction")
    att = _owned(db, body.attachment_id, user.user_id)
    if att.kind != "receipt":
        raise validation_error("attachment is not a receipt")
    if att.transaction_id is not None and att.transaction_id != tx.id:
        raise conflict("this receipt is attached to a different transaction")
    ocr = att.ocr_json or {}
    before = tx_snapshot(tx) | {"splits": [schemas.SplitOut.model_validate(s).model_dump(mode="json") for s in tx.splits]}
    ledger_changed = False

    new_amount = tx.amount_paise
    if body.use_amount:
        amount = body.amount_paise or _ocr_paise(ocr)
        if amount is None:
            raise validation_error("the receipt has no total amount to use")
        new_amount = amount
    if body.items:
        for it in body.items:
            check_owned(db, Category, it.category_id, user.user_id, "category")
        total = sum(it.amount_paise for it in body.items)
        if total != new_amount:
            raise bad_request("receipt items must add up exactly to the transaction amount", {
                "amount_paise": new_amount, "items_total_paise": total, "difference_paise": new_amount - total})
    elif new_amount != tx.amount_paise and tx.splits:
        raise validation_error("amount changed: update splits first (sum must equal amount)")
    if new_amount != tx.amount_paise:
        tx.amount_paise = new_amount
        ledger_changed = True

    if body.use_date:
        raw = body.date or ocr.get("date")
        try:
            day = datetime.strptime(str(raw)[:10], "%Y-%m-%d").date()
        except (TypeError, ValueError):
            raise validation_error("the receipt has no valid date to use (YYYY-MM-DD)")
        local = tx.occurred_at.astimezone(finance.IST)
        new_dt = datetime.combine(day, time(local.hour, local.minute, local.second), finance.IST)
        if new_dt != tx.occurred_at:
            tx.occurred_at = new_dt.astimezone(timezone.utc)
            ledger_changed = True

    if body.use_merchant:
        merchant = (body.merchant or ocr.get("merchant") or "").strip()[:200]
        if not merchant:
            raise validation_error("the receipt has no merchant name to use")
        if not (tx.counterparty_raw or "").strip():
            tx.counterparty_raw = merchant
        if not (tx.note or "").strip():
            tx.note = merchant

    if body.items:
        tx.splits.clear()
        db.flush()
        for it in body.items:
            tx.splits.append(TransactionSplit(owner_id=user.user_id, category_id=it.category_id,
                                              amount_paise=it.amount_paise, note=it.name.strip()))
    att.transaction_id = tx.id
    db.flush()
    warnings: list[str] = ledger.sync_transaction(db, tx) if ledger_changed else []
    db.refresh(tx)
    audit(db, user.user_id, "transaction", tx.id, "apply_receipt", before,
          tx_snapshot(tx) | {"attachment_id": str(att.id), "items": len(body.items or [])})
    db.commit()
    db.refresh(tx)
    out = tx_out(tx)
    out.warnings = warnings
    return out
