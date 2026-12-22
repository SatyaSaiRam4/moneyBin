"""Bank SMS-alert policies: a versioned set (DB) with a bundled copy, the "above" comparison, and search.

Schema of ``app/data/moneytrack_bank_sms_coverage.json`` (and of any file given to
``scripts/import_bank_policies.py``)::

    {"policy_set_version": 1,                      # optional; the DB assigns the real version on import
     "banks": [{
        "id": "CANARA",                            # unique, A-Z 0-9 _ (matches capture bank codes where they exist)
        "name": "Canara Bank",
        "short_names": ["Canara", "CNRB"],         # abbreviations / other names, searched too
        "kind": "public|private|small_finance|payments|cooperative|regional_rural|foreign|other",
        "products": [{"product": "debit|credit|upi|card|...", "out_threshold_paise": 20000,
                      "in_threshold_paise": 20000}],      # optional per-product rows
        "out_threshold_paise": 20000,              # SMS alerts for payments OUT are sent when amount is ABOVE this
        "in_threshold_paise": 50000,               # ... for money IN
        "effective_date": "2027-01-01" | null,     # null = not confirmed
        "status": "verified|rbi_fallback|unconfirmed",
        "source_note": "free text"}]}

Rules: money is integer paise; "above" means strictly greater; a policy is *active* only when its effective date
is on or before today (IST); an unconfirmed date is never active; RBI fallback rows are not bank-specific and are
never a delivery guarantee. A transaction below a threshold is NEVER rejected: the threshold only explains whether
the bank is expected to have sent an SMS.
"""

from __future__ import annotations

import json
import os
import re
from datetime import date
from typing import Any, Iterable, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import BANK_POLICY_STATUSES, BankPolicy, BankPolicySet

DATA_FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data",
                         "moneytrack_bank_sms_coverage.json")
KINDS = ("public", "private", "small_finance", "payments", "cooperative", "regional_rural", "foreign", "other")
_ID_RE = re.compile(r"^[A-Z0-9_]{2,30}$")
MAX_PAISE = 10_000_000_00  # Rs 1 crore: a larger "threshold" is a typo


# ---------------- loading / validation ----------------
def load_bundled(path: Optional[str] = None) -> dict:
    with open(path or DATA_FILE, encoding="utf-8") as f:
        return json.load(f)


def _paise(v: Any, where: str, errors: list[str]) -> int:
    if isinstance(v, bool) or not isinstance(v, int) or v < 0 or v > MAX_PAISE:
        errors.append(f"{where}: must be a whole number of paise (0 - {MAX_PAISE}), got {v!r}")
        return 0
    return v


def validate_set(data: Any) -> tuple[list[dict], list[str]]:
    """(normalized banks, errors). Nothing is guessed: a bad row is an error, never silently repaired."""
    errors: list[str] = []
    if not isinstance(data, dict) or not isinstance(data.get("banks"), list) or not data["banks"]:
        return [], ["file must be an object with a non-empty 'banks' list"]
    out: list[dict] = []
    seen: set[str] = set()
    for i, b in enumerate(data["banks"]):
        w = f"banks[{i}]"
        if not isinstance(b, dict):
            errors.append(f"{w}: must be an object")
            continue
        bid = str(b.get("id") or "").strip().upper()
        w = f"banks[{i}] ({bid or '?'})"
        if not _ID_RE.match(bid):
            errors.append(f"{w}: id must be 2-30 chars of A-Z 0-9 _")
        if bid in seen:
            errors.append(f"{w}: duplicate id")
        seen.add(bid)
        name = str(b.get("name") or "").strip()
        if not name or len(name) > 120:
            errors.append(f"{w}: name is required (max 120)")
        shorts = b.get("short_names") or []
        if not isinstance(shorts, list) or not all(isinstance(s, str) and s.strip() for s in shorts):
            errors.append(f"{w}: short_names must be a list of non-empty strings")
            shorts = []
        kind = b.get("kind") or "other"
        if kind not in KINDS:
            errors.append(f"{w}: kind must be one of {', '.join(KINDS)}")
        status = b.get("status")
        if status not in BANK_POLICY_STATUSES:
            errors.append(f"{w}: status must be one of {', '.join(BANK_POLICY_STATUSES)}")
        out_t = _paise(b.get("out_threshold_paise"), f"{w}.out_threshold_paise", errors)
        in_t = _paise(b.get("in_threshold_paise"), f"{w}.in_threshold_paise", errors)
        eff = b.get("effective_date")
        eff_d: Optional[date] = None
        if eff is not None:
            try:
                eff_d = date.fromisoformat(str(eff))
            except ValueError:
                errors.append(f"{w}: effective_date must be YYYY-MM-DD or null")
        if status == "verified" and eff_d is None:
            errors.append(f"{w}: a verified policy needs an effective_date (use status 'unconfirmed' otherwise)")
        products = []
        for j, p in enumerate(b.get("products") or []):
            pw = f"{w}.products[{j}]"
            if not isinstance(p, dict) or not str(p.get("product") or "").strip():
                errors.append(f"{pw}: needs a 'product'")
                continue
            products.append({"product": str(p["product"]).strip().lower(),
                             "out_threshold_paise": _paise(p.get("out_threshold_paise"), pw + ".out", errors),
                             "in_threshold_paise": _paise(p.get("in_threshold_paise"), pw + ".in", errors)})
        out.append({"bank_id": bid, "name": name, "short_names": [s.strip() for s in shorts], "kind": kind,
                    "products": products, "out_threshold_paise": out_t, "in_threshold_paise": in_t,
                    "effective_date": eff_d, "status": status, "source_note": (b.get("source_note") or None)})
    return out, errors


# ---------------- DB: versions ----------------
def current_version(db: Session) -> int:
    return int(db.execute(select(func.max(BankPolicySet.version))).scalar() or 0)


def _row_dict(r: BankPolicy) -> dict:
    return {"bank_id": r.bank_id, "name": r.name, "short_names": list(r.short_names or []), "kind": r.kind,
            "products": list(r.products or []), "out_threshold_paise": int(r.out_threshold_paise),
            "in_threshold_paise": int(r.in_threshold_paise), "effective_date": r.effective_date,
            "status": r.status, "source_note": r.source_note}


def _same(a: list[dict], b: list[dict]) -> bool:
    key = lambda rows: sorted(rows, key=lambda r: r["bank_id"])  # noqa: E731
    return key(a) == key(b)


def publish(db: Session, banks: list[dict], note: Optional[str] = None) -> int:
    """Store ``banks`` (already validated) as a new version; unchanged content publishes nothing. Returns the
    current version. Does not commit."""
    cur = current_version(db)
    if cur and _same(policies(db, cur), banks):
        return cur
    version = cur + 1
    db.add(BankPolicySet(version=version, note=note))
    db.flush()
    for b in banks:
        db.add(BankPolicy(policy_set_version=version, **b))
    db.flush()
    return version


def ensure_seeded(db: Session) -> int:
    """Idempotent: when no policy set exists yet, publish the bundled one as version 1."""
    if current_version(db):
        return current_version(db)
    banks, errors = validate_set(load_bundled())
    if errors:  # the bundled file is part of the app: a bad one is a bug, not user input
        raise RuntimeError("bundled bank policy file is invalid: " + "; ".join(errors[:3]))
    v = publish(db, banks, "bundled seed")
    db.commit()
    return v


def policies(db: Session, version: Optional[int] = None) -> list[dict]:
    version = version or current_version(db)
    rows = db.execute(select(BankPolicy).where(BankPolicy.policy_set_version == version)
                      .order_by(BankPolicy.name)).scalars().all()
    return [_row_dict(r) for r in rows]


def bundled_policies() -> list[dict]:
    banks, _ = validate_set(load_bundled())
    return banks


# ---------------- presentation ----------------
def is_active(p: dict, today: date) -> bool:
    eff = p.get("effective_date")
    return eff is not None and eff <= today


def to_out(p: dict, today: date) -> dict:
    """JSON for the app. ``active`` is computed from today (IST) every time and never stored."""
    eff = p["effective_date"]
    return {"id": p["bank_id"], "name": p["name"], "short_names": p["short_names"], "kind": p["kind"],
            "products": p["products"], "out_threshold_paise": p["out_threshold_paise"],
            "in_threshold_paise": p["in_threshold_paise"], "effective_date": eff.isoformat() if eff else None,
            "status": p["status"], "source_note": p["source_note"], "active": is_active(p, today)}


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9 ]+", "", s.lower().replace("&", " and ")).strip()


def search(rows: Iterable[dict], q: Optional[str]) -> list[dict]:
    """Find by name or abbreviation (case/punctuation-insensitive). Best matches first: exact abbreviation,
    then name/abbreviation prefix, then substring."""
    rows = list(rows)
    nq = _norm(q or "")
    if not nq:
        return rows
    scored: list[tuple[int, str, dict]] = []
    for r in rows:
        names = [_norm(r["name"])] + [_norm(s) for s in r["short_names"]] + [r["bank_id"].lower()]
        if any(n == nq for n in names[1:]):
            s = 0
        elif any(n.startswith(nq) for n in names):
            s = 1
        elif any(nq in n for n in names):
            s = 2
        elif all(w in " ".join(names) for w in nq.split()):
            s = 3
        else:
            continue
        scored.append((s, r["name"], r))
    scored.sort(key=lambda t: (t[0], t[1]))
    return [r for _, _, r in scored]


# ---------------- the "above" comparison ----------------
def threshold_for(p: dict, direction: str, product: Optional[str] = None) -> int:
    """Threshold in paise for one direction ('in'|'out'); a named product (debit/credit/upi) wins when present."""
    if direction not in ("in", "out"):
        raise ValueError("direction must be 'in' or 'out'")
    if product:
        for row in p.get("products") or []:
            if row["product"] == product.lower():
                return int(row[f"{direction}_threshold_paise"])
    return int(p[f"{direction}_threshold_paise"])


def sms_expectation(p: dict, direction: str, amount_paise: int, today: date, product: Optional[str] = None) -> dict:
    """Would this bank be expected to send an SMS for the amount? Never a guarantee, never a rejection.

    ``state``: ``expected`` (active and strictly above the threshold; for an RBI row: required by the RBI rule),
    ``may_not_send`` (active, at or below: depends on the bank), ``upcoming`` (rule starts later: nothing
    promised yet), ``unknown_date`` (effective date unconfirmed).
    """
    th = threshold_for(p, direction, product)
    above = amount_paise > th
    eff = p.get("effective_date")
    if eff is None:
        state = "unknown_date"
    elif eff > today:
        state = "upcoming"
    else:
        state = "expected" if above else "may_not_send"
    return {"bank_id": p["bank_id"], "status": p["status"], "direction": direction, "threshold_paise": th,
            "above": above, "active": is_active(p, today), "state": state,
            "effective_date": eff.isoformat() if eff else None, "bank_specific": p["status"] != "rbi_fallback"}
