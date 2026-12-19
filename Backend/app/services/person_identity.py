"""Confirmed payment identities per person (UPI id, bank account, phone, name).

Rules (Phase 2):
- An identity the user CONFIRMED belongs to exactly one person (unique per owner + kind + value).
- A transaction is linked automatically only through a confirmed identity. A similar name never links
  by itself: ``similar_persons`` only SUGGESTS.
- A later notification without a reliable identity is never linked to "the previous person".
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from difflib import SequenceMatcher
from typing import Optional

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..models import Person, PersonIdentity, Transaction
from . import ledger
from .common import audit

KINDS = ("upi_id", "bank_account", "phone", "name_alias")


class IdentityConflict(Exception):
    """The identity already belongs to another person."""

    def __init__(self, person_id: uuid.UUID, identity: "PersonIdentity"):
        super().__init__("identity belongs to another person")
        self.person_id = person_id
        self.identity = identity


def normalise(kind: str, value: Optional[str], bank_code: Optional[str] = None) -> Optional[str]:
    if value is None:
        return None
    v = value.strip()
    if not v:
        return None
    if kind == "upi_id":
        v = v.lower().replace(" ", "")
        return v if "@" in v else None
    if kind == "phone":
        digits = re.sub(r"\D", "", v)
        return digits[-10:] if len(digits) >= 10 else None
    if kind == "bank_account":
        digits = re.sub(r"\D", "", v)
        if len(digits) < 3:
            return None
        return f"{(bank_code or 'unknown').strip().lower()}:{digits[-6:]}"
    if kind == "name_alias":
        v = re.sub(r"\s+", " ", v.lower())
        return v if len(v) >= 2 else None
    return None


def lookup(db: Session, owner: uuid.UUID, kind: str, value: Optional[str],
           bank_code: Optional[str] = None) -> Optional[PersonIdentity]:
    norm = normalise(kind, value, bank_code)
    if norm is None:
        return None
    return db.execute(select(PersonIdentity).where(
        PersonIdentity.owner_id == owner, PersonIdentity.kind == kind, PersonIdentity.value == norm)
    ).scalar_one_or_none()


def find_person_id(db: Session, owner: uuid.UUID, *, upi_id: Optional[str] = None,
                   name: Optional[str] = None) -> Optional[uuid.UUID]:
    """The person a payment belongs to, through a CONFIRMED identity only (UPI id first, then exact name)."""
    ident = lookup(db, owner, "upi_id", upi_id)
    if ident is None:
        ident = lookup(db, owner, "name_alias", name)
    return ident.person_id if ident else None


def add_identity(db: Session, owner: uuid.UUID, person: Person, kind: str, value: str, *,
                 bank_code: Optional[str] = None, source: str = "manual") -> tuple[Optional[PersonIdentity], bool]:
    """Confirm an identity for ``person``. Returns (identity, created). Raises IdentityConflict if it
    already belongs to someone else; returns (None, False) when the value is not usable."""
    norm = normalise(kind, value, bank_code)
    if norm is None:
        return None, False
    existing = lookup(db, owner, kind, value, bank_code)
    if existing is not None:
        if existing.person_id != person.id:
            raise IdentityConflict(existing.person_id, existing)
        return existing, False
    ident = PersonIdentity(owner_id=owner, person_id=person.id, kind=kind, value=norm,
                           bank_code=(bank_code or None), confirmed_at=datetime.now(timezone.utc), source=source)
    try:
        with db.begin_nested():
            db.add(ident)
            db.flush()
    except IntegrityError:  # concurrent insert
        again = lookup(db, owner, kind, value, bank_code)
        if again is not None and again.person_id == person.id:
            return again, False
        if again is None:
            raise
        raise IdentityConflict(again.person_id, again)
    return ident, True


def learn_from_transaction(db: Session, owner: uuid.UUID, person: Person, tx: Transaction,
                           bank_account: Optional[dict] = None) -> list[dict]:
    """Save the reliable identifiers of ``tx`` as confirmed identities of ``person``.

    Returns [{kind, value, created, conflict_person_id?}]. A conflicting identifier is never moved.
    """
    wanted: list[tuple[str, Optional[str], Optional[str]]] = []
    if tx.upi_id:
        wanted.append(("upi_id", tx.upi_id, None))
    if tx.counterparty_raw and "@" not in tx.counterparty_raw:
        wanted.append(("name_alias", tx.counterparty_raw, None))
    if bank_account and bank_account.get("suffix"):
        wanted.append(("bank_account", str(bank_account["suffix"]), bank_account.get("bank_code")))
    out = []
    for kind, value, bank in wanted:
        try:
            ident, created = add_identity(db, owner, person, kind, value, bank_code=bank, source="answer")
        except IdentityConflict as c:
            out.append({"kind": kind, "value": normalise(kind, value, bank), "created": False,
                        "conflict_person_id": str(c.person_id)})
            continue
        if ident is not None:
            out.append({"kind": kind, "value": ident.value, "created": created})
    return out


def similar_persons(db: Session, owner: uuid.UUID, name: Optional[str], limit: int = 3,
                    threshold: float = 0.72) -> list[dict]:
    """People whose name looks like ``name``. SUGGESTION ONLY: callers must never auto-link from this."""
    if not name or len(name.strip()) < 2:
        return []
    n = re.sub(r"\s+", " ", name.strip().lower())
    scored = []
    for p in db.execute(select(Person).where(Person.owner_id == owner)).scalars():
        pn = re.sub(r"\s+", " ", p.display_name.strip().lower())
        score = SequenceMatcher(None, n, pn).ratio()
        if n in pn or pn in n:
            score = max(score, 0.8)
        if score >= threshold:
            scored.append({"person_id": str(p.id), "display_name": p.display_name, "score": round(score, 2)})
    scored.sort(key=lambda r: -r["score"])
    return scored[:limit]


def link_transaction(db: Session, owner: uuid.UUID, tx: Transaction, person: Person, *, action: str = "link_person"
                     ) -> None:
    """Attach ``person`` to ``tx`` (explicit user choice) and keep obligations consistent."""
    before = {"person_id": str(tx.person_id) if tx.person_id else None}
    tx.person_id = person.id
    if tx.duplicate_candidate_of_id is None:
        tx.needs_review = False
    db.flush()
    db.expire(tx, ["person"])
    ledger.sync_transaction(db, tx)
    audit(db, owner, "transaction", tx.id, action, before, {"person_id": str(person.id)})
