"""Parsing Indian bank statement CSVs into normalized rows (pure functions)."""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Optional

MAX_BYTES = 5 * 1024 * 1024

DATE_FORMATS = (
    "%d/%m/%Y", "%d-%m-%Y", "%d/%m/%y", "%d-%m-%y", "%Y-%m-%d", "%d.%m.%Y", "%d.%m.%y",
    "%d %b %Y", "%d-%b-%Y", "%d-%b-%y", "%d %b %y", "%d/%b/%Y", "%d %B %Y",
)

# normalized header -> role. Order matters for "first match wins" within a role.
HEADER_ALIASES: dict[str, tuple[str, ...]] = {
    "date": ("txn date", "transaction date", "tran date", "date", "trans date", "posting date", "value date",
             "value dt", "txn dt"),
    "description": ("narration", "description", "particulars", "transaction details", "details", "remarks",
                    "transaction remarks", "transaction description"),
    "debit": ("withdrawal amt", "withdrawal amount", "withdrawal amount inr", "withdrawal amt inr", "withdrawals",
              "withdrawal", "debit", "debit amount", "debit amt", "dr amount", "dr"),
    "credit": ("deposit amt", "deposit amount", "deposit amount inr", "deposit amt inr", "deposits", "deposit",
               "credit", "credit amount", "credit amt", "cr amount", "cr"),
    "amount": ("amount", "transaction amount", "amount inr", "txn amount", "amt"),
    "reference": ("ref no", "chq ref no", "chq no", "ref no cheque no", "reference", "reference no",
                  "cheque no", "chq ref number", "utr", "utr no", "ref", "transaction id", "txn id"),
    "type": ("dr cr", "cr dr", "type", "transaction type", "txn type", "debit credit"),
}


def norm_header(h: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", (h or "").lower())).strip()


def parse_date(value: str) -> date:
    v = (value or "").strip()
    if not v:
        raise ValueError("missing date")
    candidates = [v]
    if " " in v:
        candidates.append(v.split(" ")[0])
    if "T" in v:
        candidates.append(v.split("T")[0])
    for c in candidates:
        for fmt in DATE_FORMATS:
            try:
                return datetime.strptime(c, fmt).date()
            except ValueError:
                continue
    raise ValueError(f"unrecognised date: {value}")


def parse_amount(value: Optional[str]) -> Optional[Decimal]:
    """Parse '1,23,456.78', '₹ 500', '(200.00)', '500 Dr' -> signed Decimal; blank -> None."""
    if value is None:
        return None
    v = str(value).strip()
    if v in ("", "-", "--", "NA", "N/A", "nil"):
        return None
    sign = 1
    low = v.lower()
    if low.endswith("dr") or low.endswith("dr."):
        sign = -1
        v = re.sub(r"(?i)dr\.?$", "", v)
    elif low.endswith("cr") or low.endswith("cr."):
        v = re.sub(r"(?i)cr\.?$", "", v)
    v = v.replace("₹", "").replace("INR", "").replace("Rs.", "").replace("Rs", "").replace(",", "").strip()
    if v.startswith("(") and v.endswith(")"):
        sign = -sign
        v = v[1:-1].strip()
    if v.startswith("+"):
        v = v[1:]
    if not re.fullmatch(r"-?\d+(\.\d+)?", v):
        raise ValueError(f"invalid amount: {value}")
    try:
        d = Decimal(v)
    except InvalidOperation:
        raise ValueError(f"invalid amount: {value}")
    return d * sign


def to_paise(d: Decimal) -> int:
    p = d * 100
    if p != p.to_integral_value():
        raise ValueError(f"amount has more than 2 decimal places: {d}")
    return int(p)


@dataclass
class ParsedRow:
    row_number: int
    raw: dict
    occurred_on: Optional[date] = None
    amount_paise: Optional[int] = None
    direction: Optional[str] = None
    counterparty_raw: Optional[str] = None
    reference: Optional[str] = None
    note: Optional[str] = None
    error: Optional[str] = None


def decode(content: bytes) -> str:
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return content.decode(enc)
        except UnicodeDecodeError:
            continue
    return content.decode("latin-1", errors="replace")


def _resolve_columns(header: list[str], mapping: Optional[dict]) -> dict[str, int]:
    normed = [norm_header(h) for h in header]
    cols: dict[str, int] = {}
    if mapping:
        for role in ("date", "amount", "debit", "credit", "description", "reference", "type"):
            name = mapping.get(role)
            if name:
                n = norm_header(name)
                if n in normed:
                    cols[role] = normed.index(n)
    for role, aliases in HEADER_ALIASES.items():
        if role in cols:
            continue
        for alias in aliases:
            if alias in normed and normed.index(alias) not in cols.values():
                cols[role] = normed.index(alias)
                break
    return cols


def _find_header(rows: list[list[str]], mapping: Optional[dict]) -> tuple[int, dict[str, int]]:
    """Banks often prepend account info; the header is the first row with a date + amount column."""
    for i, row in enumerate(rows[:40]):
        cols = _resolve_columns(row, mapping)
        if "date" in cols and ("amount" in cols or "debit" in cols or "credit" in cols):
            return i, cols
    raise ValueError("could not find a header row with Date and Amount/Debit/Credit columns")


def parse_csv(content: bytes, mapping: Optional[dict] = None) -> list[ParsedRow]:
    text = decode(content)
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    rows = [r for r in csv.reader(io.StringIO(text), dialect)]
    header_idx, cols = _find_header(rows, mapping)
    header = rows[header_idx]
    out: list[ParsedRow] = []
    n = 0
    for raw_row in rows[header_idx + 1:]:
        if not any(c.strip() for c in raw_row):
            continue
        cell = lambda role: raw_row[cols[role]].strip() if role in cols and cols[role] < len(raw_row) else ""  # noqa: E731
        first = cell("date")
        # footer lines like "*** End of statement ***" or totals
        if not first or re.match(r"(?i)^(\*|total|opening|closing|end of|statement)", first):
            continue
        n += 1
        raw = {header[i] if i < len(header) else f"col{i}": v for i, v in enumerate(raw_row)}
        pr = ParsedRow(row_number=n, raw=raw)
        try:
            pr.occurred_on = parse_date(first)
            debit = parse_amount(cell("debit")) if "debit" in cols else None
            credit = parse_amount(cell("credit")) if "credit" in cols else None
            if debit is not None and debit != 0:
                pr.direction, value = "out", abs(debit)
            elif credit is not None and credit != 0:
                pr.direction, value = "in", abs(credit)
            elif "amount" in cols and parse_amount(cell("amount")) not in (None, Decimal(0)):
                amt = parse_amount(cell("amount"))
                t = norm_header(cell("type"))
                if t in ("dr", "debit", "d", "withdrawal"):
                    pr.direction = "out"
                elif t in ("cr", "credit", "c", "deposit"):
                    pr.direction = "in"
                else:
                    pr.direction = "out" if amt < 0 else "in"
                value = abs(amt)
            else:
                raise ValueError("no amount")
            pr.amount_paise = to_paise(value)
            if pr.amount_paise <= 0:
                raise ValueError("amount must be positive")
            pr.counterparty_raw = (cell("description") or None) and cell("description")[:500]
            ref = cell("reference")
            pr.reference = ref[:200] if ref and set(ref) - {"0"} else None
        except ValueError as exc:
            pr.error = str(exc)
        out.append(pr)
    return out
