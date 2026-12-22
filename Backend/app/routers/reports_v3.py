"""Financial Reports API: savings overview, spending breakdown, scoped CSV / PDF download."""

from __future__ import annotations

import csv
import io
import re
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

import jwt
from fastapi import APIRouter, Depends, Query, Response
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from connections import get_db

from ..auth import CurrentUser, current_user
from ..errors import AppError, validation_error
from ..models import Account, Person
from ..schemas import In
from ..services import finance, person_report, reports_v3
from ..services.common import get_owned
from ..services.tokens import jwt_secret
from .exports import COLUMNS, _rupees, mask_upi
from .privacy import EXPORT_AUD, _safe_name, _sign_export
from .transactions import list_query

router = APIRouter(prefix="/reports", tags=["reports"])
public = APIRouter(prefix="/reports", tags=["reports"])
NOTE = "Money Bin report (not a bank statement)"


def _account(value: Optional[str]) -> Optional[str]:
    try:
        return reports_v3.parse_account(value)
    except ValueError:
        raise validation_error("account_id must be an account id, 'cash' or 'all'")


@router.get("/savings")
def savings(from_: Optional[str] = Query(None, alias="from"), to: Optional[str] = None,
            account_id: Optional[str] = None, user: CurrentUser = Depends(current_user),
            db: Session = Depends(get_db)):
    """Left over (money got - spent), savings %, last 6 months, expected repayments, SMS-reported balances."""
    return _jsonable(reports_v3.savings(db, user.user_id, from_, to, _account(account_id)))


@router.get("/spending")
def spending(from_: Optional[str] = Query(None, alias="from"), to: Optional[str] = None,
             account_id: Optional[str] = None,
             group_by: Literal["category", "person", "bank", "app"] = "category",
             user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Where the money went: rows by type / person / bank / app with ₹ and %, biggest, previous period."""
    return _jsonable(reports_v3.spending(db, user.user_id, from_, to, _account(account_id), group_by))


def _jsonable(x):
    if isinstance(x, dict):
        return {("from" if k == "from_" else k): _jsonable(v) for k, v in x.items()}
    if isinstance(x, list):
        return [_jsonable(v) for v in x]
    if isinstance(x, datetime):
        return x.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    if isinstance(x, uuid.UUID):
        return str(x)
    return x


# ---------------- download ----------------
class ReportExportIn(In):
    from_: Optional[str] = Field(None, alias="from")
    to: Optional[str] = None
    scope: Literal["all", "person", "account", "app"] = "all"
    scope_id: Optional[str] = None
    format: Literal["csv", "pdf"] = "pdf"


def _scope_txs(db: Session, owner: uuid.UUID, body: ReportExportIn, counted_only: bool) -> tuple[list, str]:
    kw = {"from_": body.from_, "to": body.to}
    label = "Everything"
    if body.scope == "person":
        if not body.scope_id:
            raise validation_error("scope_id is required for one person")
        p = get_owned(db, Person, uuid.UUID(body.scope_id), owner, "person")
        kw["person_id"] = p.id
        label = p.display_name
    if body.scope == "app":
        if body.scope_id not in reports_v3.APP_LABELS:
            raise validation_error("scope_id must be phonepe, gpay, paytm, bank, cash or other")
        kw["app_source"] = body.scope_id
        label = reports_v3.APP_LABELS[body.scope_id]
    txs = list(db.execute(list_query(owner, **kw)).unique().scalars().all())
    if body.scope == "account":
        if not body.scope_id:
            raise validation_error("scope_id is required for one account")
        acc = _account(body.scope_id)
        if acc == reports_v3.CASH:
            ids = {a.id for a in db.execute(select(Account).where(Account.owner_id == owner,
                                                                  Account.type == "cash")).scalars()}
            txs = [t for t in txs if t.account_id in ids or t.app_source == "cash"]
            label = "Cash"
        else:
            a = get_owned(db, Account, uuid.UUID(acc), owner, "account")
            txs = [t for t in txs if t.account_id == a.id]
            label = reports_v3.account_label(a)
    if counted_only:
        txs = [t for t in txs if finance.counts(t)]
    return txs, label


@router.post("/export")
def create_export(body: ReportExportIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Returns a 10-minute download link (open it in the phone's browser / share it)."""
    txs, label = _scope_txs(db, user.user_id, body, counted_only=False)  # validates scope
    ext = body.format
    name = f"moneytrack-report-{_safe_name(label)}.{ext}"
    if body.format == "pdf" and body.scope == "person":
        token, exp = _sign_export(user.user_id, {"k": "person_pdf", "pid": body.scope_id, "from": body.from_,
                                                 "to": body.to, "hn": False, "hg": False})
        path = f"/v1/exports/{token}"
    else:
        token, exp = _sign_export(user.user_id, {"k": "report", "from": body.from_, "to": body.to,
                                                 "scope": body.scope, "sid": body.scope_id, "fmt": body.format})
        path = f"/v1/reports/download/{token}"
    return {"token": token, "path": path, "expires_at": exp.isoformat().replace("+00:00", "Z"), "filename": name,
            "content_type": "application/pdf" if ext == "pdf" else "text/csv", "note": NOTE, "count": len(txs),
            "includes": ["Your payments for the dates you chose", "Totals: money got, spent, left over",
                         "UPI IDs are hidden (sa****@okaxis)", NOTE]}


@public.get("/download/{token}")
def download(token: str, db: Session = Depends(get_db)):
    try:
        c = jwt.decode(token, jwt_secret(), algorithms=["HS256"], audience=EXPORT_AUD)
        owner = uuid.UUID(c["sub"])
        if c.get("k") != "report":
            raise KeyError("k")
    except (jwt.PyJWTError, KeyError, ValueError):
        raise AppError(410, "gone", "this download link is invalid or has expired")
    body = ReportExportIn(**{"from": c.get("from"), "to": c.get("to"), "scope": c["scope"], "scope_id": c.get("sid"),
                             "format": c["fmt"]})
    txs, label = _scope_txs(db, owner, body, counted_only=False)
    name = f"moneytrack-report-{_safe_name(label)}.{body.format}"
    if body.format == "csv":
        return Response(_csv(txs), media_type="text/csv; charset=utf-8",
                        headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"})
    return Response(_pdf(txs, label, body), media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{name}"', "Cache-Control": "no-store"})


def _csv(txs: list) -> str:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(COLUMNS)
    for t in reversed(txs):
        local = t.occurred_at.astimezone(finance.IST)
        w.writerow([local.date().isoformat(), local.strftime("%H:%M"), t.direction, _rupees(t.amount_paise),
                    t.amount_paise, t.kind, t.status, t.person.display_name if t.person else "",
                    mask_upi(t.counterparty_raw) or "", t.category.name if t.category else "", t.reference or "",
                    mask_upi(t.note) or "", ";".join(t.tags or []), t.source, t.app_source or ""])
    return buf.getvalue()


def _pdf(txs: list, label: str, body: ReportExportIn) -> bytes:
    lat, rs = person_report._latin, person_report.rupees
    counted = [t for t in txs if finance.counts(t)]
    income, expense = finance.total_income(counted), finance.total_expense(counted)
    from fpdf import FPDF  # lazy: fpdf adds ~180 ms / several MB to cold start

    pdf = FPDF(format="A4")
    pdf.set_title(lat(NOTE))
    pdf.set_author("Money Bin")
    pdf.set_auto_page_break(True, margin=16)
    pdf.set_margins(16, 16, 16)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(0, 9, "Money Bin report", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "I", 9)
    pdf.cell(0, 5, NOTE, new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 10)
    period = f"{body.from_ or 'start'} to {body.to or 'today'}"
    pdf.cell(0, 6, lat(f"{label}  |  {period}"), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)
    for k, v in (("Money got", rs(income)), ("Money spent", rs(expense)), ("Left over", rs(income - expense)),
                 ("Payments counted", str(len(counted)))):
        pdf.set_font("Helvetica", "", 10)
        pdf.cell(110, 7, k)
        pdf.set_font("Helvetica", "B", 10)
        pdf.cell(0, 7, v, align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)
    pdf.set_font("Helvetica", "", 8)
    with pdf.table(col_widths=(22, 34, 30, 30, 62), text_align=("LEFT", "LEFT", "RIGHT", "LEFT", "LEFT"),
                   line_height=5, borders_layout="HORIZONTAL_LINES") as table:
        table.row(("Date", "Who", "Amount", "Type", "Note"))
        for t in txs[:1500]:
            who = (t.person.display_name if t.person else None) or mask_upi(t.counterparty_raw) or ""
            table.row((finance.ist_date(t.occurred_at).strftime("%d %b %Y"), lat(who)[:30],
                       ("+" if t.direction == "in" else "-") + rs(t.amount_paise),
                       lat(t.category.name if t.category else t.kind)[:24], lat(mask_upi(t.note) or "")[:60]))
    pdf.ln(4)
    pdf.set_font("Helvetica", "I", 8)
    pdf.multi_cell(0, 4, "Only successful payments count in totals. Moving money between your own accounts, loans "
                         "and paying back are not counted as spending or income. UPI IDs are hidden.")
    return bytes(pdf.output())
