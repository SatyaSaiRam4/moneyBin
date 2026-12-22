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


# ---------------- "Is it Shekar?": the same person under a slightly different name ----------------
# Pure rules, ported 1:1 to the phone (android .../quickpay/NameMatch.kt). Both run the shared corpus
# tests/data/person_match_corpus.json (byte-identical copies, checked by jest). Keep the two in sync.
#   exact   = the same words after normalising (case, spaces, dots, honorifics, any order):
#             "Mr. BOSETTI  GANGADHAR" == "Gangadhar Bosetti". The ONLY kind that may attach by itself.
#   similar = every word of the shorter name matches a word of the longer one: same sound (Shekar / Sekhar),
#             an initial (B / Bosetti), a small spelling slip or a longer form (Gangadhar / Gangadharam).
#             A SUGGESTION ("Is it Gangadhar?"): never attached without the user's yes.
HONORIFICS = frozenset((
    "mr", "mrs", "ms", "miss", "dr", "sri", "shri", "shree", "sree", "smt", "kumari", "bhai", "bhaiya", "bhayya",
    "anna", "garu", "gaaru", "ji", "sir", "madam", "uncle", "aunty", "akka",
    "గారు", "అన్న", "శ్రీ", "భాయ్", "जी", "भाई", "श्री"))
_PHONETIC = (("ksh", "ks"), ("x", "ks"), ("sh", "s"), ("th", "t"), ("dh", "d"), ("kh", "k"), ("gh", "g"),
             ("bh", "b"), ("ph", "p"), ("jh", "j"), ("w", "v"), ("z", "j"), ("q", "k"), ("ee", "i"), ("oo", "u"),
             ("aa", "a"), ("y", "i"))


def name_tokens(name: Optional[str]) -> list[str]:
    """Lower-case words of a name, honorifics dropped (unless the name is nothing else)."""
    import unicodedata
    s = unicodedata.normalize("NFC", name or "").lower()
    words: list[str] = []
    cur: list[str] = []
    for ch in s:
        if ch.isalpha() or unicodedata.category(ch).startswith("M"):
            cur.append(ch)
        elif cur:
            words.append("".join(cur))
            cur = []
    if cur:
        words.append("".join(cur))
    kept = [w for w in words if w not in HONORIFICS]
    return kept or words


def phonetic(token: str) -> str:
    """Indian transliteration variants sound the same: sh/s, th/t, ee/i, oo/u, w/v, aa/a, doubled letters."""
    if not token.isascii():
        return token
    t = token
    for a, b in _PHONETIC:
        t = t.replace(a, b)
    out: list[str] = []
    for ch in t:
        if not out or out[-1] != ch:
            out.append(ch)
    return "".join(out)


def _lev(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def _token_match(x: str, y: str) -> Optional[str]:
    """'same' | 'initial' | 'fuzzy' | None for two words."""
    if len(x) == 1 or len(y) == 1:
        return "initial" if x[0] == y[0] else None
    px, py = phonetic(x), phonetic(y)
    if px == py:
        return "same"
    short, long_ = (px, py) if len(px) <= len(py) else (py, px)
    if len(short) >= 5 and long_.startswith(short):
        return "fuzzy"
    allowed = 2 if len(short) >= 8 else 1 if len(short) >= 6 else 0
    if allowed and _lev(px, py) <= allowed:
        return "fuzzy"
    return None


def compare_names(a: Optional[str], b: Optional[str]) -> tuple[str, int]:
    """("exact" | "similar" | "none", score 0..100). Symmetric."""
    ta, tb = name_tokens(a), name_tokens(b)
    if not ta or not tb:
        return "none", 0
    if sorted(ta) == sorted(tb):
        return "exact", 100
    short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    used = [False] * len(long_)
    rank = {"same": 0, "fuzzy": 1, "initial": 2}
    n_fuzzy = n_init = n_word = 0
    # whole words first, initials last, so "B Gangadhar" gives "Gangadhar" its own word before "B" picks one
    for tok in sorted(short, key=lambda w: (len(w) == 1, -len(w), w)):
        best, best_i = None, -1
        for i, other in enumerate(long_):
            if used[i]:
                continue
            m = _token_match(tok, other)
            if m is not None and (best is None or rank[m] < rank[best]):
                best, best_i = m, i
        if best is None:
            return "none", 0
        used[best_i] = True
        if best == "fuzzy":
            n_fuzzy += 1
        if best == "initial":
            n_init += 1
        else:
            n_word += 1
    if n_word == 0:
        return "none", 0
    score = 95 - 10 * n_fuzzy - 5 * n_init - 10 * min(len(long_) - len(short), 2)
    return "similar", max(score, 50)


def rank_people(name: Optional[str], people: list[tuple[str, str, list[str]]], limit: int = 3) -> list[dict]:
    """``people`` = [(id, display name, other known names)] -> [{person_id, display_name, kind, score}], best first.
    When someone matches exactly, only the exact ones are returned."""
    rows = []
    for pid, display, aliases in people:
        best = ("none", 0)
        for n in [display, *aliases]:
            k, s = compare_names(name, n)
            if (k == "exact", s) > (best[0] == "exact", best[1]):
                best = (k, s)
        if best[0] != "none":
            rows.append({"person_id": pid, "display_name": display, "kind": best[0], "score": best[1]})
    if any(r["kind"] == "exact" for r in rows):
        rows = [r for r in rows if r["kind"] == "exact"]
    rows.sort(key=lambda r: (-r["score"], r["display_name"].lower(), r["person_id"]))
    return rows[:limit]


def people_names(db: Session, owner: uuid.UUID) -> list[tuple[str, str, list[str]]]:
    """Every person of the owner with the other names they are known by (confirmed name identities + aliases)."""
    from ..models import PersonAlias
    people = {str(pid): (str(pid), name, []) for pid, name in db.execute(
        select(Person.id, Person.display_name).where(Person.owner_id == owner))}
    for pid, value in db.execute(select(PersonIdentity.person_id, PersonIdentity.value).where(
            PersonIdentity.owner_id == owner, PersonIdentity.kind == "name_alias")):
        if str(pid) in people:
            people[str(pid)][2].append(value)
    for pid, value in db.execute(select(PersonAlias.person_id, PersonAlias.value).where(
            PersonAlias.owner_id == owner, PersonAlias.alias_type == "name")):
        if str(pid) in people and value not in people[str(pid)][2]:
            people[str(pid)][2].append(value)
    return list(people.values())


def match_people(db: Session, owner: uuid.UUID, name: Optional[str], limit: int = 3) -> list[dict]:
    """Ranked people for ``name`` (see ``rank_people``). Owner-scoped."""
    if not name_tokens(name):
        return []
    return rank_people(name, people_names(db, owner), limit)


def exact_person(db: Session, owner: uuid.UUID, name: Optional[str]) -> Optional[Person]:
    """The one person whose name is the same after normalising ("Mr. Gangadhar Bosetti" == "BOSETTI GANGADHAR").
    None when nobody, or more than one person, matches."""
    rows = [r for r in match_people(db, owner, name, limit=2) if r["kind"] == "exact"]
    if len(rows) != 1:
        return None
    return db.get(Person, uuid.UUID(rows[0]["person_id"]))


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
