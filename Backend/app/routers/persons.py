from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, or_, select, tuple_, update as sa_update
from sqlalchemy.orm import Session, selectinload

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import bad_request
from ..models import Obligation, Person, PersonAlias, PersonIdentity, PersonMerge, Transaction
from ..services import finance, person_timeline
from ..services.common import get_owned, obligation_out, obligation_outstanding, paginate, parse_bound, tx_out

router = APIRouter(prefix="/persons", tags=["persons"])


def _get(db: Session, pid: uuid.UUID, owner: uuid.UUID) -> Person:
    return get_owned(db, Person, pid, owner, "person")


@router.get("", response_model=schemas.Page[schemas.PersonOut])
def list_persons(q: Optional[str] = None, limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
                 user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    stmt = select(Person).where(Person.owner_id == user.user_id).options(selectinload(Person.aliases))
    if q:
        like = f"%{q.strip()}%"
        alias_match = select(PersonAlias.person_id).where(
            PersonAlias.owner_id == user.user_id, PersonAlias.value.ilike(like))
        stmt = stmt.where(or_(Person.display_name.ilike(like), Person.id.in_(alias_match)))
    items, total = paginate(db, stmt.order_by(Person.display_name, Person.created_at), limit, offset)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/names")
def person_names(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Names only, for the phone's "Is it Gangadhar?" matcher (kept encrypted on the phone, no amounts):
    ``{items:[{id, name, aliases:[...]}]}``, at most 2000 people. Cheap: three owner-scoped selects."""
    from ..services import person_identity
    rows = person_identity.people_names(db, user.user_id)[:2000]
    return {"items": [{"id": pid, "name": name, "aliases": aliases[:10]} for pid, name, aliases in rows]}


@router.post("", response_model=schemas.PersonOut, status_code=201)
def create_person(body: schemas.PersonIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    p = Person(owner_id=user.user_id, display_name=body.display_name.strip(), contact_ref=body.contact_ref,
               note=body.note)
    for a in body.aliases:
        p.aliases.append(PersonAlias(owner_id=user.user_id, alias_type=a.alias_type, value=a.value.strip(),
                                     confirmed=a.confirmed))
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


@router.get("/{pid}", response_model=schemas.PersonOut)
def get_person(pid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return _get(db, pid, user.user_id)


@router.patch("/{pid}", response_model=schemas.PersonOut)
def patch_person(pid: uuid.UUID, body: schemas.PersonPatch, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    p = _get(db, pid, user.user_id)
    data = body.model_dump(exclude_unset=True)
    if "display_name" in data and not data["display_name"]:
        raise bad_request("display_name cannot be empty")
    for k, v in data.items():
        setattr(p, k, v.strip() if k == "display_name" else v)
    db.commit()
    db.refresh(p)
    return p


@router.delete("/{pid}", status_code=204)
def delete_person(pid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    p = _get(db, pid, user.user_id)
    db.delete(p)
    db.commit()
    return Response(status_code=204)


@router.post("/{pid}/aliases", response_model=schemas.PersonOut, status_code=201)
def add_alias(pid: uuid.UUID, body: schemas.AliasIn, user: CurrentUser = Depends(current_user),
              db: Session = Depends(get_db)):
    p = _get(db, pid, user.user_id)
    value = body.value.strip()
    existing = next((a for a in p.aliases if a.alias_type == body.alias_type and a.value == value), None)
    if existing:
        existing.confirmed = existing.confirmed or body.confirmed
    else:
        p.aliases.append(PersonAlias(owner_id=user.user_id, alias_type=body.alias_type, value=value,
                                     confirmed=body.confirmed))
    db.commit()
    db.refresh(p)
    return p


@router.post("/{pid}/merge", response_model=schemas.PersonOut)
def merge_person(pid: uuid.UUID, body: schemas.PersonMergeIn, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    if pid == body.other_id:
        raise bad_request("cannot merge a person into itself")
    keep = _get(db, pid, user.user_id)
    other = _get(db, body.other_id, user.user_id)
    owner = user.user_id
    moved_tx = [str(i) for i in db.execute(select(Transaction.id).where(
        Transaction.owner_id == owner, Transaction.person_id == other.id)).scalars()]
    moved_ob = [str(i) for i in db.execute(select(Obligation.id).where(
        Obligation.owner_id == owner, Obligation.person_id == other.id)).scalars()]
    snapshot = {
        "display_name": other.display_name, "contact_ref": other.contact_ref, "note": other.note,
        "created_at": other.created_at.isoformat() if other.created_at else None,
        "aliases": [{"alias_type": a.alias_type, "value": a.value, "confirmed": a.confirmed} for a in other.aliases],
    }
    db.execute(sa_update(Transaction).where(Transaction.owner_id == owner, Transaction.person_id == other.id)
               .values(person_id=keep.id))
    db.execute(sa_update(Obligation).where(Obligation.owner_id == owner, Obligation.person_id == other.id)
               .values(person_id=keep.id))
    # confirmed payment identities follow the merge (remembered so an unmerge can give them back)
    snapshot["identity_ids"] = [str(i) for i in db.execute(select(PersonIdentity.id).where(
        PersonIdentity.owner_id == owner, PersonIdentity.person_id == other.id)).scalars()]
    db.execute(sa_update(PersonIdentity).where(PersonIdentity.owner_id == owner, PersonIdentity.person_id == other.id)
               .values(person_id=keep.id))
    have = {(a.alias_type, a.value) for a in keep.aliases}
    added_aliases: list[PersonAlias] = []
    for a in list(other.aliases):
        if (a.alias_type, a.value) not in have:
            na = PersonAlias(owner_id=owner, alias_type=a.alias_type, value=a.value, confirmed=a.confirmed)
            keep.aliases.append(na)
            added_aliases.append(na)
    kept_fields = {}
    if not keep.note and other.note:
        kept_fields["note"] = keep.note
        keep.note = other.note
    if not keep.contact_ref and other.contact_ref:
        kept_fields["contact_ref"] = keep.contact_ref
        keep.contact_ref = other.contact_ref
    db.flush()
    db.add(PersonMerge(owner_id=owner, kept_person_id=keep.id, merged_person_id=other.id, merged_person=snapshot,
                       moved_transaction_ids=moved_tx, moved_obligation_ids=moved_ob,
                       added_alias_ids=[str(a.id) for a in added_aliases], kept_fields=kept_fields))
    # earlier merges into `other` now belong to `keep` (so they survive the delete below)
    db.execute(sa_update(PersonMerge).where(PersonMerge.owner_id == owner, PersonMerge.kept_person_id == other.id)
               .values(kept_person_id=keep.id))
    db.flush()
    db.expire_all()
    other = db.get(Person, body.other_id)
    db.delete(other)
    db.commit()
    keep = _get(db, pid, owner)
    return keep


@router.get("/{pid}/summary", response_model=schemas.PersonSummaryOut)
def person_summary(pid: uuid.UUID, from_: Optional[str] = Query(None, alias="from"), to: Optional[str] = None,
                   user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    p = _get(db, pid, user.user_id)
    stmt = select(Transaction).where(Transaction.owner_id == user.user_id, Transaction.person_id == p.id,
                                     Transaction.status == "success", Transaction.merged_into_id.is_(None))
    start, end = parse_bound(from_), parse_bound(to, end=True)
    if start:
        stmt = stmt.where(Transaction.occurred_at >= start)
    if end:
        stmt = stmt.where(Transaction.occurred_at < end)
    totals = finance.person_totals(db.execute(stmt).unique().scalars())
    obligations = list(db.execute(select(Obligation).where(
        Obligation.owner_id == user.user_id, Obligation.person_id == p.id).order_by(Obligation.opened_at)
    ).unique().scalars())
    receivable = sum(obligation_outstanding(o) for o in obligations
                     if o.direction == "receivable" and o.state in finance.ACTIVE_OBLIGATION_STATES)
    payable = sum(obligation_outstanding(o) for o in obligations
                  if o.direction == "payable" and o.state in finance.ACTIVE_OBLIGATION_STATES)
    return {
        "person": p,
        "total_sent_paise": totals.total_sent_paise,
        "total_received_paise": totals.total_received_paise,
        "net_outgoing_paise": totals.net_outgoing_paise,
        "transaction_count": totals.transaction_count,
        "receivable_outstanding_paise": receivable,
        "payable_outstanding_paise": payable,
        "unclassified_count": totals.unclassified_count,
        "unclassified_paise": totals.unclassified_paise,
        "by_kind": totals.by_kind_rows(),
        "obligations": [obligation_out(o) for o in obligations],
    }


@router.get("/{pid}/transactions", response_model=schemas.PersonTimelineOut)
def person_transactions(pid: uuid.UUID, from_: Optional[str] = Query(None, alias="from"), to: Optional[str] = None,
                        direction: Optional[str] = Query(None, pattern="^(in|out)$"), q: Optional[str] = None,
                        cursor: Optional[str] = None, limit: int = Query(50, ge=1, le=200),
                        offset: int = Query(0, ge=0),
                        user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Everything with this person, newest first: merged payments once, from every app and bank.

    ``months`` and ``totals`` cover the whole period (``from``/``to``) and ignore ``direction``/``q``, so the
    header numbers stay put while the list is filtered. Page with ``cursor`` (``next_cursor`` of the last page).
    """
    _get(db, pid, user.user_id)
    owner = user.user_id
    base = person_timeline.base_query(db, owner, pid, from_, to)
    totals, months = person_timeline.totals_and_months(db, base)
    rows = person_timeline.apply_row_filters(base, direction, q)
    total = db.execute(select(func.count()).select_from(rows.order_by(None).subquery())).scalar_one()
    rows = rows.order_by(Transaction.occurred_at.desc(), Transaction.id.desc())
    if cursor:
        cur = person_timeline.decode_cursor(cursor)
        if cur is None:
            raise bad_request("invalid cursor")
        rows = rows.where(tuple_(Transaction.occurred_at, Transaction.id) < tuple_(*cur))
    else:
        rows = rows.offset(offset)
    page = list(db.execute(rows.limit(limit + 1)).unique().scalars().all())
    more = len(page) > limit
    page = page[:limit]
    srcs = person_timeline.source_labels(db, page)
    accts = person_timeline.account_labels(db, owner, page)
    items = []
    for t in page:
        labels = [x for x in (person_timeline.label_of(s["app_source"], s["source"]) for s in srcs[t.id]) if x]
        items.append({**tx_out(t).model_dump(), "source_labels": labels, "account_label": accts.get(t.account_id)})
    return {"items": items, "total": total, "limit": limit, "offset": offset,
            "next_cursor": person_timeline.encode_cursor(page[-1]) if more and page else None,
            "totals": totals, "months": months}
