"""Repair people whose name was saved as a sentence ("Shekhar sent on rupee", "Gangadhar send").

    python scripts/repair_sentence_names.py --owner <profile-uuid>             # dry run (default): prints the plan
    python scripts/repair_sentence_names.py --owner <profile-uuid> --apply     # really rename

A name "looks like a sentence" when a verb of giving / receiving (sent, paid, gave, పంపాడు, भेजा ...) comes after its
first word. The clean name is what the app's name splitter (payment_notes.parse_name_purpose) makes of it.

- No other person has the clean name: --apply renames the person (audited). Nothing else changes.
- Someone already has it (same name after normalising, as person_identity matches names): a MERGE is proposed, never
  done here, because a merge removes the duplicate's row. Use the app's Merge on the kept person (or
  POST /v1/persons/<keep>/merge {"other_id": <sentence person>}); it can be undone.
- A payment with no person whose printed name looks like a sentence is only listed (the bank's text is kept).
No row is ever deleted; only this owner's rows are read or changed. Safe to run again (idempotent).
On Render: open the service's Shell, `cd Backend` and run the command above.
"""

from __future__ import annotations

import argparse
import os
import sys
import uuid
from dataclasses import dataclass
from typing import Optional

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@dataclass
class Fix:
    kind: str                              # "rename" | "merge" | "payment"
    entity_id: uuid.UUID                   # the person (rename / merge) or the payment (payment)
    old: str
    new: str
    keep_id: Optional[uuid.UUID] = None    # merge: the person who already has the clean name
    keep_name: Optional[str] = None


def _clean(name: Optional[str]) -> Optional[str]:
    from app.services.payment_notes import looks_like_sentence, parse_name_purpose
    if not name or not looks_like_sentence(name):
        return None
    clean, _purpose, err = parse_name_purpose(name)
    if err or not clean or clean == name.strip():
        return None
    return clean


def plan(db, owner: uuid.UUID) -> list[Fix]:
    from sqlalchemy import select

    from app.models import Person, Transaction
    from app.services import person_identity as pid_svc

    fixes: list[Fix] = []
    people = list(db.execute(select(Person).where(Person.owner_id == owner).order_by(Person.created_at, Person.id))
                  .scalars())
    sentence_ids = {p.id for p in people if _clean(p.display_name)}
    renamed: dict[str, tuple[uuid.UUID, str]] = {}   # clean name (normalised) -> the person renamed to it in this run
    for p in people:
        clean = _clean(p.display_name)
        if clean is None:
            continue
        keep: Optional[tuple[uuid.UUID, str]] = None
        for r in pid_svc.match_people(db, owner, clean, limit=10):
            rid = uuid.UUID(r["person_id"])
            if r["kind"] == "exact" and rid != p.id and rid not in sentence_ids:
                keep = (rid, r["display_name"])
                break
        if keep is None:
            ident = pid_svc.lookup(db, owner, "name_alias", clean)
            if ident is not None and ident.person_id != p.id and ident.person_id not in sentence_ids:
                other = db.get(Person, ident.person_id)
                keep = (other.id, other.display_name)
        norm = " ".join(sorted(pid_svc.name_tokens(clean)))
        if keep is None and norm in renamed:                # two sentences for the same person: the first one stays
            keep = renamed[norm]
        if keep is not None:
            fixes.append(Fix("merge", p.id, p.display_name, clean, keep[0], keep[1]))
        else:
            renamed[norm] = (p.id, clean)
            fixes.append(Fix("rename", p.id, p.display_name, clean))
    for tx in db.execute(select(Transaction).where(
            Transaction.owner_id == owner, Transaction.person_id.is_(None),
            Transaction.counterparty_raw.is_not(None)).order_by(Transaction.occurred_at, Transaction.id)).scalars():
        clean = _clean(tx.counterparty_raw)
        if clean is not None:
            fixes.append(Fix("payment", tx.id, tx.counterparty_raw, clean))
    return fixes


def apply(db, owner: uuid.UUID, fixes: list[Fix]) -> int:
    """Rename the people of the "rename" fixes (audited). Merges and payments are only proposed. Returns renames."""
    from app.models import Person
    from app.services.common import audit

    done = 0
    for f in fixes:
        if f.kind != "rename":
            continue
        p = db.get(Person, f.entity_id)
        if p is None or p.owner_id != owner or p.display_name != f.old:
            continue
        p.display_name = f.new
        audit(db, owner, "person", p.id, "repair_sentence_name", {"display_name": f.old}, {"display_name": f.new})
        done += 1
    db.flush()
    return done


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--owner", required=True, type=uuid.UUID, help="the profile (owner) uuid")
    ap.add_argument("--dry-run", action="store_true", help="only print the plan (this is the default)")
    ap.add_argument("--apply", action="store_true", help="really rename (without it nothing changes)")
    args = ap.parse_args(argv)
    if args.apply and args.dry_run:
        ap.error("--apply and --dry-run exclude each other")
    from connections import SessionLocal  # noqa: E402

    with SessionLocal() as db:
        fixes = plan(db, args.owner)
        renamed = 0
        if args.apply:
            renamed = apply(db, args.owner, fixes)
            db.commit()
    verb = "renamed" if args.apply else "would rename"
    for f in fixes:
        if f.kind == "rename":
            print(f"{verb} person {f.entity_id}: {f.old!r} -> {f.new!r}")
        elif f.kind == "merge":
            print(f"merge proposed (not done): person {f.entity_id} {f.old!r} is {f.keep_name!r} ({f.keep_id}); "
                  f"in the app open {f.keep_name!r} and Merge, or POST /v1/persons/{f.keep_id}/merge "
                  f"{{\"other_id\": \"{f.entity_id}\"}}")
        else:
            print(f"payment {f.entity_id} has no person and its printed name {f.old!r} looks like a sentence "
                  f"(would be {f.new!r}); left as printed")
    n_merge = sum(f.kind == "merge" for f in fixes)
    n_pay = sum(f.kind == "payment" for f in fixes)
    if args.apply:
        print(f"{renamed} person(s) renamed, {n_merge} merge(s) proposed, {n_pay} payment(s) listed")
    else:
        print(f"{sum(f.kind == 'rename' for f in fixes)} rename(s), {n_merge} merge(s) proposed, "
              f"{n_pay} payment(s) listed (dry run, nothing changed)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
