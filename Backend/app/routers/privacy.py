"""Privacy & portability: PDF person reports (B10), full JSON export / restore (F06/F07),
account deletion (scheduled, cancel, immediate) and settlement share links (B11)."""

from __future__ import annotations

import hashlib
import html
import json
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

import jwt
from fastapi import APIRouter, Depends, Form, Request
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user, require_recent_auth
from ..errors import AppError, bad_request, not_found, validation_error
from ..models import DeletionRequest, Obligation, Person, Profile, ShareLink
from ..services import finance, person_report, portability
from ..services.common import audit, get_owned, obligation_outstanding
from ..services.statement_recon import iso
from ..services.tokens import jwt_secret

router = APIRouter(tags=["privacy"])
public = APIRouter(tags=["public"])

EXPORT_AUD = "moneytrack-export"
EXPORT_TTL = timedelta(minutes=10)
SHARE_TTL = timedelta(days=7)
DELETION_GRACE = timedelta(days=7)


# ---------------- exports (pdf / json) ----------------
def _sign_export(owner: uuid.UUID, claims: dict) -> tuple[str, datetime]:
    exp = datetime.now(timezone.utc) + EXPORT_TTL
    token = jwt.encode({"aud": EXPORT_AUD, "sub": str(owner), "exp": int(exp.timestamp()),
                        "jti": secrets.token_hex(8), **claims}, jwt_secret(), algorithm="HS256")
    return token, exp


def _safe_name(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]+", "-", name).strip("-") or "person"


def export_document(body: schemas.ExportIn, user: CurrentUser, db: Session):
    if body.type == "all":
        require_recent_auth(user)  # everything you own leaves the app: confirm it's you
        if body.format != "json":
            raise validation_error('a full export uses format "json"')
        if body.delivery == "inline":
            return _json_download(portability.export_all(db, user.user_id))
        token, exp = _sign_export(user.user_id, {"k": "all_json"})
        return {"token": token, "path": f"/v1/exports/{token}", "expires_at": iso(exp),
                "filename": "moneytrack-export.json", "content_type": "application/json",
                "includes": ["Everything you own in MoneyTrack: accounts, categories, people, payments, loans, "
                             "budgets, goals, recurring items, refunds, imports and history",
                             "Receipt & voice-note details (OCR fields, transcripts); the files themselves are "
                             "not included",
                             "Smart Cart shopping sessions, their items, your remembered products and price "
                             "history"]}
    if body.format == "pdf":
        if body.type != "person" or body.person_id is None:
            raise validation_error("PDF reports are per person: type \"person\" with person_id")
        person = get_owned(db, Person, body.person_id, user.user_id, "person")
        opts = person_report.ReportOptions(hide_notes=body.hide_notes, hide_gift_amounts=body.hide_gift_amounts,
                                           from_=body.from_, to=body.to)
        token, exp = _sign_export(user.user_id, {
            "k": "person_pdf", "pid": str(person.id), "from": body.from_, "to": body.to,
            "hn": body.hide_notes, "hg": body.hide_gift_amounts})
        return {"token": token, "path": f"/v1/exports/{token}", "expires_at": iso(exp),
                "filename": f"moneytrack-{_safe_name(person.display_name)}.pdf", "content_type": "application/pdf",
                "includes": person_report.includes(opts)}
    raise validation_error("unsupported export format")


def _json_download(doc: dict, filename: str = "moneytrack-export.json") -> Response:
    return Response(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store"})


@router.get("/exports/{token}")
def download_export(token: str, db: Session = Depends(get_db)):
    """Short-lived (10 min) signed download link; no bearer needed so the phone browser can open it."""
    try:
        claims = jwt.decode(token, jwt_secret(), algorithms=["HS256"], audience=EXPORT_AUD)
        owner = uuid.UUID(claims["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise AppError(410, "gone", "this download link is invalid or has expired")
    if claims.get("k") == "all_json":
        return _json_download(portability.export_all(db, owner))
    if claims.get("k") == "person_pdf":
        person = db.execute(select(Person).where(Person.id == uuid.UUID(claims["pid"]), Person.owner_id == owner)
                            ).scalar_one_or_none()
        if person is None:
            raise not_found("person")
        opts = person_report.ReportOptions(hide_notes=bool(claims.get("hn")), hide_gift_amounts=bool(claims.get("hg")),
                                           from_=claims.get("from"), to=claims.get("to"))
        pdf = person_report.build_person_pdf(db, owner, person, opts)
        name = f"moneytrack-{_safe_name(person.display_name)}.pdf"
        return Response(pdf, media_type="application/pdf",
                        headers={"Content-Disposition": f'inline; filename="{name}"', "Cache-Control": "no-store"})
    raise AppError(410, "gone", "this download link is invalid or has expired")


# ---------------- restore ----------------
@router.post("/account/restore")
async def restore_account(request: Request, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    try:
        payload = json.loads(await request.body())
    except (ValueError, UnicodeDecodeError):
        raise bad_request("body must be a MoneyTrack export (JSON)")
    result = portability.restore(db, user.user_id, payload)
    audit(db, user.user_id, "account", user.user_id, "restore", None, result["counts"])
    db.commit()
    return result


# ---------------- deletion ----------------
class DeleteNowIn(BaseModel):
    confirm: str


def _active_request(db: Session, owner: uuid.UUID) -> Optional[DeletionRequest]:
    return db.execute(select(DeletionRequest).where(
        DeletionRequest.owner_id == owner, DeletionRequest.status == "scheduled")
        .order_by(DeletionRequest.created_at.desc())).scalars().first()


@router.get("/account/deletion")
def deletion_status(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    req = _active_request(db, user.user_id)
    if req is None:
        return {"status": "none", "scheduled_for": None}
    return {"status": "scheduled", "scheduled_for": iso(req.scheduled_for)}


@router.post("/account/cancel-deletion")
def cancel_deletion(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    n = 0
    for req in db.execute(select(DeletionRequest).where(
            DeletionRequest.owner_id == user.user_id, DeletionRequest.status == "scheduled")).scalars():
        req.status = "cancelled"
        n += 1
    db.commit()
    return {"status": "cancelled" if n else "none", "scheduled_for": None}


@router.post("/account/delete-now")
def delete_now(body: DeleteNowIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    if body.confirm != "DELETE":
        raise validation_error('type "DELETE" to confirm')
    require_recent_auth(user)
    portability.purge_owner(db, user.user_id)
    db.commit()
    return {"status": "deleted"}


# ---------------- settlement share links ----------------
class ShareLinkIn(BaseModel):
    days: int = Field(7, ge=1, le=7)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _link_out(link: ShareLink, token: Optional[str] = None, base: str = "") -> dict:
    now = datetime.now(timezone.utc)
    state = "revoked" if link.revoked_at else "expired" if link.expires_at <= now else "active"
    out = {"id": str(link.id), "person_id": str(link.person_id), "state": state, "expires_at": iso(link.expires_at),
           "created_at": iso(link.created_at), "response": link.response, "response_note": link.response_note,
           "responded_at": iso(link.responded_at)}
    if token:
        out["token"] = token
        out["path"] = f"/s/{token}"
        out["url"] = f"{base.rstrip('/')}/s/{token}"
    return out


@router.post("/persons/{pid}/share-links", status_code=201)
def create_share_link(pid: uuid.UUID, request: Request, body: Optional[ShareLinkIn] = None,
                      user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    person = get_owned(db, Person, pid, user.user_id, "person")
    token = secrets.token_urlsafe(32)
    link = ShareLink(owner_id=user.user_id, person_id=person.id, token_hash=_hash(token),
                     expires_at=datetime.now(timezone.utc) + timedelta(days=(body.days if body else 7)))
    db.add(link)
    db.commit()
    db.refresh(link)
    base = str(request.base_url)
    fwd = request.headers.get("x-forwarded-proto")
    if fwd == "https" and base.startswith("http://"):
        base = "https://" + base[len("http://"):]
    return _link_out(link, token, base)


@router.get("/persons/{pid}/share-links")
def list_share_links(pid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    get_owned(db, Person, pid, user.user_id, "person")
    links = db.execute(select(ShareLink).where(ShareLink.owner_id == user.user_id, ShareLink.person_id == pid)
                       .order_by(ShareLink.created_at.desc()).limit(20)).scalars().all()
    return {"items": [_link_out(link) for link in links]}


@router.delete("/share-links/{lid}", status_code=204)
def revoke_share_link(lid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    link = get_owned(db, ShareLink, lid, user.user_id, "share link")
    if link.revoked_at is None:
        link.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return Response(status_code=204)


def _valid_link(db: Session, token: str) -> Optional[ShareLink]:
    if not token or len(token) > 100:
        return None
    link = db.execute(select(ShareLink).where(ShareLink.token_hash == _hash(token))).scalar_one_or_none()
    if link is None or link.revoked_at is not None or link.expires_at <= datetime.now(timezone.utc):
        return None
    return link


PAGE_CSP = ("default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; "
            "base-uri 'none'")


def _page(title: str, body: str, status: int = 200) -> HTMLResponse:
    doc = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>{html.escape(title)}</title><style>
body{{margin:0;background:#0b0b0d;color:#f3efe6;font:16px/1.5 -apple-system,Segoe UI,Roboto,sans-serif}}
main{{max-width:520px;margin:0 auto;padding:28px 20px 48px}}
.eyebrow{{color:#c9a96e;letter-spacing:.14em;font-size:12px;text-transform:uppercase}}
h1{{font-family:Georgia,serif;font-weight:600;font-size:28px;margin:6px 0 2px}}
.card{{background:#16161a;border:1px solid #2a2a30;border-radius:18px;padding:18px;margin:16px 0}}
.gold{{border-color:#6d5a37}} .muted{{color:#9a958c;font-size:14px}} .amt{{font-size:30px;font-weight:600}}
table{{width:100%;border-collapse:collapse;font-size:14px}} td{{padding:8px 0;border-bottom:1px solid #24242a}}
td.r{{text-align:right}} textarea{{width:100%;box-sizing:border-box;background:#0f0f12;color:#f3efe6;
border:1px solid #33333a;border-radius:12px;padding:10px;font:inherit;min-height:70px}}
.row{{display:flex;gap:10px;margin-top:12px}} button{{flex:1;min-height:48px;border-radius:14px;font:inherit;
font-weight:600;border:1px solid #c9a96e;cursor:pointer}} .ok{{background:#c9a96e;color:#141414}}
.no{{background:transparent;color:#f3efe6;border-color:#55555c}}
</style></head><body><main>{body}</main></body></html>"""
    return HTMLResponse(doc, status_code=status, headers={
        "Content-Security-Policy": PAGE_CSP, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex"})


def _gone() -> HTMLResponse:
    return _page("Link expired", """<p class="eyebrow">MoneyTrack</p><h1>This link has expired</h1>
<p class="muted">Settlement links work for 7 days and can be switched off by the sender.
Ask them to share a new one.</p>""", 410)


def _summary_html(db: Session, link: ShareLink, token: str, notice: str = "") -> str:
    person = db.get(Person, link.person_id)
    owner_name = db.execute(select(Profile.display_name).where(Profile.owner_id == link.owner_id)).scalar() \
        or "Your contact"
    obs = list(db.execute(select(Obligation).where(
        Obligation.owner_id == link.owner_id, Obligation.person_id == link.person_id,
        Obligation.state.in_(tuple(finance.ACTIVE_OBLIGATION_STATES))).order_by(Obligation.opened_at)
    ).unique().scalars())
    you_owe = sum(obligation_outstanding(o) for o in obs if o.direction == "receivable")
    they_owe = sum(obligation_outstanding(o) for o in obs if o.direction == "payable")
    net = you_owe - they_owe
    esc = html.escape
    owner = esc(owner_name)
    if net > 0:
        headline = f"You owe {owner}"
    elif net < 0:
        headline = f"{owner} owes you"
    else:
        headline = "You’re all settled"
    rows = "".join(
        f"<tr><td>{esc(finance.ist_date(o.opened_at).strftime('%d %b %Y'))}<br><span class='muted'>"
        f"{'You borrowed' if o.direction == 'receivable' else 'You lent'}</span></td>"
        f"<td class='r'>{esc(person_report.rupees(o.principal_paise).replace('Rs ', '₹'))}<br><span class='muted'>"
        f"{esc(person_report.rupees(obligation_outstanding(o)).replace('Rs ', '₹'))} left</span></td></tr>"
        for o in obs)
    answered = ""
    if link.response:
        answered = (f"<p class='muted'>You {esc(link.response)} this on "
                    f"{esc(finance.ist_date(link.responded_at).strftime('%d %b %Y'))}. You can change your answer.</p>")
    body = f"""<p class="eyebrow">MoneyTrack · Settlement summary</p>
<h1>{esc(person.display_name if person else 'Summary')}</h1>
<p class="muted">Shared by {owner}. Read-only — no sign-in needed. Expires
{esc(finance.ist_date(link.expires_at).strftime('%d %b %Y'))}.</p>
{f'<div class="card gold"><strong>{esc(notice)}</strong></div>' if notice else ''}
<div class="card gold"><div class="muted">{headline}</div>
<div class="amt">{esc(person_report.rupees(abs(net)).replace('Rs ', '₹'))}</div></div>
<div class="card"><table>{rows or "<tr><td class='muted'>No open loans or dues.</td></tr>"}</table></div>
<div class="card"><form method="post" action="/s/{esc(token)}/respond">
<label class="muted" for="note">Add a note (optional)</label>
<textarea id="note" name="note" maxlength="500" placeholder="e.g. I paid ₹2,000 on Sunday"></textarea>
<div class="row"><button class="ok" name="action" value="confirm" type="submit">Confirm</button>
<button class="no" name="action" value="dispute" type="submit">Dispute</button></div></form>{answered}</div>
<p class="muted">Amounts in Indian Rupees. Only the balance between you two is shown.</p>"""
    return body


@public.get("/s/{token}", response_class=HTMLResponse, include_in_schema=False)
def share_page(token: str, db: Session = Depends(get_db)):
    link = _valid_link(db, token)
    if link is None:
        return _gone()
    body = _summary_html(db, link, token)
    return _page("Settlement summary · MoneyTrack", body)


@public.post("/s/{token}/respond", response_class=HTMLResponse, include_in_schema=False)
def share_respond(token: str, action: Literal["confirm", "dispute"] = Form(...),
                  note: Optional[str] = Form(None), db: Session = Depends(get_db)):
    link = _valid_link(db, token)
    if link is None:
        return _gone()
    note = (note or "").strip()[:500] or None
    now = datetime.now(timezone.utc)
    status = "confirmed" if action == "confirm" else "disputed"
    link.response, link.response_note, link.responded_at = status, note, now
    for ob in db.execute(select(Obligation).where(
            Obligation.owner_id == link.owner_id, Obligation.person_id == link.person_id,
            Obligation.state.in_(tuple(finance.ACTIVE_OBLIGATION_STATES)))).unique().scalars():
        ob.counterparty_status, ob.counterparty_note, ob.counterparty_responded_at = status, note, now
    audit(db, link.owner_id, "share_link", link.id, status, None, {"note": note})
    db.commit()
    msg = "Thanks — you confirmed this summary." if status == "confirmed" else \
        "Thanks — your dispute was sent. They’ll see your note."
    body = _summary_html(db, link, token, msg)
    return _page("Settlement summary · MoneyTrack", body)

