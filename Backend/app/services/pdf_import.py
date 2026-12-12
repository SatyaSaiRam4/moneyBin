"""Text-based PDF bank statements -> the same ParsedRow list as CSV imports (A04).

Strategy:
1. Tables (ruled statements, most Indian banks): every table row on every page is turned
   into a CSV row and fed to the CSV parser, which finds the header and maps columns.
2. Otherwise, text lines: a line that starts with a date and ends with one to three amounts
   ("05/12/2026  SWIGGY UPI/123  450.50  12,000.00"). With a running balance the direction is
   inferred from the balance change; otherwise from Dr/Cr markers.

Scanned (image-only) PDFs have no text and are reported as such. The password of a protected
PDF is only used in memory to open the file; it is never stored or logged.
"""

from __future__ import annotations

import csv
import io
import re
from decimal import Decimal
from typing import Optional

from .csv_import import ParsedRow, parse_amount, parse_csv, parse_date, to_paise

MAX_PAGES = 60


class PdfPasswordError(ValueError):
    """The PDF is encrypted and the password is missing or wrong."""

    def __init__(self, missing: bool):
        super().__init__("this PDF is password protected" if missing else "incorrect PDF password")
        self.missing = missing


def is_pdf(content: bytes) -> bool:
    return content[:1024].lstrip().startswith(b"%PDF")


def _open(content: bytes, password: Optional[str]):
    import pdfplumber
    from pdfminer.pdfdocument import PDFPasswordIncorrect

    try:
        pdf = pdfplumber.open(io.BytesIO(content), password=password or "")
        # force decryption / first page parse now so password problems surface here
        if pdf.pages:
            pdf.pages[0].extract_text()
        return pdf
    except PDFPasswordIncorrect:
        raise PdfPasswordError(missing=not password)
    except Exception as exc:  # pdfplumber wraps pdfminer errors: PdfminerException(PDFPasswordIncorrect())
        inner = exc.args[0] if exc.args and isinstance(exc.args[0], BaseException) else exc
        name = f"{type(exc).__name__} {type(inner).__name__}".lower()
        if isinstance(inner, PDFPasswordIncorrect) or "password" in name:
            raise PdfPasswordError(missing=not password)
        raise ValueError("could not read this PDF")


_DATE_START = re.compile(
    r"^(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[ \-][A-Za-z]{3,9}[ \-]\d{2,4})\s+(.*)$"
)
_AMOUNT = r"(?:\(?-?[\d,]+\.\d{2}\)?(?:\s?(?:Cr|Dr|CR|DR)\.?)?)"
_TAIL = re.compile(rf"^(.*?)\s+({_AMOUNT})(?:\s+({_AMOUNT}))?(?:\s+({_AMOUNT}))?\s*$")


def _parse_text_lines(lines: list[str]) -> list[ParsedRow]:
    out: list[ParsedRow] = []
    prev_balance: Optional[Decimal] = None
    n = 0
    for line in lines:
        line = re.sub(r"\s+", " ", line).strip()
        m = _DATE_START.match(line)
        if not m:
            low = line.lower()
            if "opening balance" in low:
                amts = re.findall(r"[\d,]+\.\d{2}", line)
                if amts:
                    prev_balance = parse_amount(amts[-1])
            continue
        date_s, rest = m.group(1), m.group(2)
        # value date right after the txn date is common: drop it from the description
        rest = re.sub(r"^\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}\s+", "", rest)
        t = _TAIL.match(rest)
        if not t:
            continue
        desc = t.group(1).strip()
        amounts = [a for a in t.groups()[1:] if a]
        n += 1
        pr = ParsedRow(row_number=n, raw={"line": line[:500]})
        try:
            pr.occurred_on = parse_date(date_s)
            value: Optional[Decimal] = None
            direction: Optional[str] = None
            balance: Optional[Decimal] = None
            if len(amounts) >= 2:
                balance = parse_amount(amounts[-1])
                movement = [parse_amount(a) for a in amounts[:-1]]
                nonzero = [(i, v) for i, v in enumerate(movement) if v not in (None, Decimal(0))]
                if not nonzero:
                    raise ValueError("no amount")
                idx, value = nonzero[0]
                if prev_balance is not None and balance is not None:
                    direction = "in" if balance > prev_balance else "out"
                elif len(movement) == 2:
                    direction = "out" if idx == 0 else "in"  # Withdrawal | Deposit | Balance
            else:
                value = parse_amount(amounts[0])
            marker = re.search(r"(?i)\b(cr|dr)\.?\s*$", amounts[0])
            if direction is None:
                if marker:
                    direction = "in" if marker.group(1).lower() == "cr" else "out"
                elif value is not None and value < 0:
                    direction = "out"
                else:
                    raise ValueError("cannot tell debit from credit")
            if value is None:
                raise ValueError("no amount")
            pr.direction = direction
            pr.amount_paise = to_paise(abs(value))
            if pr.amount_paise <= 0:
                raise ValueError("amount must be positive")
            pr.counterparty_raw = desc[:500] or None
            ref = re.search(r"\b(?:UTR|REF|RRN)[ :#-]*([A-Za-z0-9]{6,})", desc, re.I)
            pr.reference = ref.group(1)[:200] if ref else None
            if balance is not None:
                prev_balance = balance
        except ValueError as exc:
            pr.error = str(exc)
        out.append(pr)
    return out


def parse_pdf(content: bytes, password: Optional[str] = None, mapping: Optional[dict] = None) -> list[ParsedRow]:
    pdf = _open(content, password)
    try:
        pages = pdf.pages[:MAX_PAGES]
        table_rows: list[list[str]] = []
        lines: list[str] = []
        for page in pages:
            for table in page.extract_tables() or []:
                for row in table:
                    table_rows.append([re.sub(r"\s+", " ", c or "").strip() for c in row])
            text = page.extract_text() or ""
            lines.extend(text.splitlines())
    finally:
        pdf.close()

    if table_rows:
        buf = io.StringIO()
        csv.writer(buf).writerows(table_rows)
        try:
            rows = parse_csv(buf.getvalue().encode("utf-8"), mapping)
            if rows:
                return rows
        except ValueError:
            pass  # tables without a recognisable header: fall back to text lines
    if not "".join(lines).strip():
        raise ValueError("this PDF has no text layer (scanned image) - export a CSV or text PDF instead")
    rows = _parse_text_lines(lines)
    if not rows:
        raise ValueError("no transactions found in this PDF")
    return rows
