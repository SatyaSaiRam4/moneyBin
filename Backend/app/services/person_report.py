"""Person report PDF (B10) rendered with fpdf2 core fonts (no font files needed).

Privacy: UPI IDs are masked everywhere; references are never printed; notes and gift amounts can be
redacted. Core PDF fonts are Latin-1, so other scripts are replaced and the rupee sign is written "Rs".
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Obligation, Person, Profile, Transaction
from . import finance
from .common import obligation_outstanding, parse_bound

GIFT_KINDS = ("gift_given", "gift_received")
KIND_LABEL = {
    "expense": "Expense", "income": "Income", "self_transfer": "Self transfer", "loan_given": "Loan given",
    "loan_taken": "Loan taken", "repayment_received": "Paid back to you", "repayment_made": "You paid back",
    "gift_given": "Gift given", "gift_received": "Gift received", "shared_expense": "Shared expense",
    "purchase": "Purchase", "refund": "Refund", "investment": "Investment", "card_payment": "Card payment",
    "fee": "Fee", "unclassified": "Unclassified",
}
GOLD = (176, 141, 87)
INK = (24, 24, 27)
MUTED = (110, 110, 118)


@dataclass
class ReportOptions:
    hide_notes: bool = False
    hide_gift_amounts: bool = False
    from_: Optional[str] = None
    to: Optional[str] = None


def includes(opts: ReportOptions) -> list[str]:
    out = ["Header with person name and period", "Totals: sent, received, net, outstanding balances",
           "Loans and dues with paid back and left amounts", "Payment history (date, type, amount)",
           "Masked UPI IDs (e.g. sa****@okaxis); references are never printed"]
    out.append("Notes hidden" if opts.hide_notes else "Notes (UPI IDs masked)")
    if opts.hide_gift_amounts:
        out.append("Gift amounts hidden and left out of totals")
    return out


def _latin(text: Optional[str]) -> str:
    if not text:
        return ""
    text = text.replace("₹", "Rs ").replace("’", "'").replace("‘", "'").replace("—", "-")
    text = text.replace("–", "-").replace("“", '"').replace("”", '"').replace("…", "...")
    return text.encode("latin-1", "replace").decode("latin-1")


def rupees(paise: int) -> str:
    sign = "-" if paise < 0 else ""
    p = abs(paise)
    whole = str(p // 100)
    # Indian grouping: 12,34,567
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        whole = ",".join(groups) + "," + tail
    return f"{sign}Rs {whole}" + (f".{p % 100:02d}" if p % 100 else "")


def build_person_pdf(db: Session, owner: uuid.UUID, person: Person, opts: ReportOptions) -> bytes:
    from ..routers.exports import mask_upi  # local import: exports imports this module

    stmt = select(Transaction).where(Transaction.owner_id == owner, Transaction.person_id == person.id,
                                     Transaction.merged_into_id.is_(None))
    start, end = parse_bound(opts.from_), parse_bound(opts.to, end=True)
    if start:
        stmt = stmt.where(Transaction.occurred_at >= start)
    if end:
        stmt = stmt.where(Transaction.occurred_at < end)
    txs = list(db.execute(stmt.order_by(Transaction.occurred_at)).unique().scalars())
    counted = [t for t in txs if finance.counts(t) and not (opts.hide_gift_amounts and t.kind in GIFT_KINDS)]
    totals = finance.person_totals(counted)
    obligations = list(db.execute(select(Obligation).where(
        Obligation.owner_id == owner, Obligation.person_id == person.id).order_by(Obligation.opened_at)
    ).unique().scalars())
    receivable = sum(obligation_outstanding(o) for o in obligations
                     if o.direction == "receivable" and o.state in finance.ACTIVE_OBLIGATION_STATES)
    payable = sum(obligation_outstanding(o) for o in obligations
                  if o.direction == "payable" and o.state in finance.ACTIVE_OBLIGATION_STATES)
    me = db.execute(select(Profile.display_name).where(Profile.owner_id == owner)).scalar()

    from fpdf import FPDF  # lazy: fpdf adds ~180 ms / several MB to cold start

    pdf = FPDF(format="A4")
    pdf.set_title(_latin(f"Money Bin report - {person.display_name}"))
    pdf.set_author("Money Bin")
    pdf.set_creator("Money Bin")
    pdf.set_auto_page_break(True, margin=18)
    pdf.add_page()
    pdf.set_margins(16, 16, 16)

    # header
    pdf.set_fill_color(*INK)
    pdf.rect(0, 0, 210, 34, "F")
    pdf.set_xy(16, 9)
    pdf.set_text_color(*GOLD)
    pdf.set_font("Helvetica", "B", 9)
    pdf.cell(0, 5, "MONEYTRACK  |  PERSON REPORT", new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Times", "B", 20)
    pdf.cell(0, 10, _latin(person.display_name), new_x="LMARGIN", new_y="NEXT")
    pdf.set_y(40)
    period = "All time"
    if opts.from_ or opts.to:
        period = f"{opts.from_ or 'start'} to {opts.to or 'today'}"
    pdf.set_text_color(*MUTED)
    pdf.set_font("Helvetica", "", 9)
    generated = datetime.now(timezone.utc).astimezone(finance.IST).strftime("%d %b %Y, %H:%M IST")
    pdf.cell(0, 5, _latin(f"Period: {period}    Generated: {generated}"
                          + (f"    Prepared by: {me}" if me else "")), new_x="LMARGIN", new_y="NEXT")
    aliases = [mask_upi(a.value) if a.alias_type == "upi_id" else None for a in person.aliases]
    aliases = [a for a in aliases if a]
    if aliases:
        pdf.cell(0, 5, _latin("UPI: " + ", ".join(aliases[:4])), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(4)

    def section(title: str) -> None:
        pdf.ln(2)
        pdf.set_text_color(*GOLD)
        pdf.set_font("Helvetica", "B", 10)
        pdf.cell(0, 7, title.upper(), new_x="LMARGIN", new_y="NEXT")
        pdf.set_draw_color(*GOLD)
        pdf.line(16, pdf.get_y(), 194, pdf.get_y())
        pdf.ln(2)
        pdf.set_text_color(*INK)

    # totals
    section("Summary")
    rows = [
        ("Total sent", rupees(totals.total_sent_paise)),
        ("Total received", rupees(totals.total_received_paise)),
        ("Net outgoing (not a debt)", rupees(totals.net_outgoing_paise)),
        ("To get (still to come)", rupees(receivable)),
        ("To give (still to go)", rupees(payable)),
        ("Payments counted", str(totals.transaction_count)),
    ]
    for label, value in rows:
        pdf.set_font("Helvetica", "", 10)
        pdf.cell(110, 7, label)
        pdf.set_font("Helvetica", "B", 10)
        pdf.cell(0, 7, value, align="R", new_x="LMARGIN", new_y="NEXT")
    if opts.hide_gift_amounts:
        pdf.set_font("Helvetica", "I", 8)
        pdf.set_text_color(*MUTED)
        pdf.cell(0, 5, "Gift amounts are hidden and not included in these totals.", new_x="LMARGIN", new_y="NEXT")
        pdf.set_text_color(*INK)

    # obligations
    section("Loans & dues")
    if not obligations:
        pdf.set_font("Helvetica", "I", 9)
        pdf.cell(0, 6, "No loans or dues recorded.", new_x="LMARGIN", new_y="NEXT")
    else:
        with pdf.table(col_widths=(34, 30, 30, 30, 26, 28), text_align=("LEFT", "RIGHT", "RIGHT", "RIGHT", "LEFT",
                                                                         "LEFT"),
                       line_height=6, borders_layout="HORIZONTAL_LINES", headings_style=_heading_style()) as table:
            table.row(("Direction", "Amount", "Paid back", "Left", "State", "Due"))
            for o in obligations:
                allocated = sum(a.amount_paise for a in o.allocations)
                table.row((
                    "To get" if o.direction == "receivable" else "To give",
                    rupees(o.principal_paise), rupees(allocated), rupees(obligation_outstanding(o)),
                    o.state.replace("_", " "), o.due_date.strftime("%d %b %Y") if o.due_date else "-",
                ))

    # history
    section("History")
    if not txs:
        pdf.set_font("Helvetica", "I", 9)
        pdf.cell(0, 6, "No payments in this period.", new_x="LMARGIN", new_y="NEXT")
    else:
        pdf.set_font("Helvetica", "", 8)
        with pdf.table(col_widths=(24, 34, 30, 20, 70), text_align=("LEFT", "LEFT", "RIGHT", "LEFT", "LEFT"),
                       line_height=5, borders_layout="HORIZONTAL_LINES", headings_style=_heading_style()) as table:
            table.row(("Date", "Type", "Amount", "Status", "Note"))
            for t in txs:
                hidden = opts.hide_gift_amounts and t.kind in GIFT_KINDS
                amount = "hidden" if hidden else (("+" if t.direction == "in" else "-") + rupees(t.amount_paise))
                note = "" if opts.hide_notes else (mask_upi(t.note) or "")
                table.row((
                    finance.ist_date(t.occurred_at).strftime("%d %b %Y"), KIND_LABEL.get(t.kind, t.kind), amount,
                    t.status, _latin(note)[:120],
                ))

    pdf.ln(6)
    pdf.set_font("Helvetica", "I", 8)
    pdf.set_text_color(*MUTED)
    pdf.multi_cell(0, 4, "Private summary generated by Money Bin. Amounts in Indian Rupees. Only successful "
                         "payments count in totals. Net outgoing is what was sent minus what was received; it is not "
                         "a debt. UPI IDs are masked.")
    return bytes(pdf.output())


def _heading_style():
    from fpdf.fonts import FontFace

    return FontFace(emphasis="BOLD", color=GOLD)
