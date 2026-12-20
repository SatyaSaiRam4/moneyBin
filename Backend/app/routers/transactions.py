from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import bad_request, conflict, not_found, validation_error
from ..models import Account, Category, Person, Transaction, TransactionSource, TransactionSplit
from ..services import person_identity, capture, ledger, notifications
from ..services.planning_db import learn_category
from ..services.common import (
    audit, check_owned, find_or_create_person, get_owned, paginate, parse_bound, tx_out, tx_snapshot,
)
from ..services.transactions import create_transaction

router = APIRouter(prefix="/transactions", tags=["transactions"])

LEDGER_FIELDS = {"amount_paise", "direction", "kind", "status", "person_id", "occurred_at"}


def list_query(owner_id: uuid.UUID, *, q=None, person_id=None, category_id=None, kind=None, direction=None,
               status=None, source=None, app_source=None, from_=None, to=None, min_paise=None, max_paise=None,
               needs_review=None, include_merged=False):
    stmt = select(Transaction).where(Transaction.owner_id == owner_id)
    if not include_merged:
        stmt = stmt.where(Transaction.merged_into_id.is_(None))
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.outerjoin(Person, Transaction.person_id == Person.id).where(or_(
            Transaction.note.ilike(like), Transaction.counterparty_raw.ilike(like),
            Transaction.reference.ilike(like), Person.display_name.ilike(like),
        ))
    for col, val in ((Transaction.person_id, person_id), (Transaction.category_id, category_id),
                     (Transaction.kind, kind), (Transaction.direction, direction), (Transaction.status, status),
                     (Transaction.source, source), (Transaction.app_source, app_source),
                     (Transaction.needs_review, needs_review)):
        if val is not None:
            stmt = stmt.where(col == val)
    start, end = parse_bound(from_), parse_bound(to, end=True)
    if start:
        stmt = stmt.where(Transaction.occurred_at >= start)
    if end:
        stmt = stmt.where(Transaction.occurred_at < end)
    if min_paise is not None:
        stmt = stmt.where(Transaction.amount_paise >= min_paise)
    if max_paise is not None:
        stmt = stmt.where(Transaction.amount_paise <= max_paise)
    return stmt.order_by(Transaction.occurred_at.desc(), Transaction.created_at.desc())


@router.get("", response_model=schemas.Page[schemas.TransactionOut])
def list_transactions(
    q: Optional[str] = None, person_id: Optional[uuid.UUID] = None, category_id: Optional[uuid.UUID] = None,
    kind: Optional[schemas.Kind] = None, direction: Optional[schemas.Direction] = None,
    status: Optional[schemas.Status] = None, source: Optional[schemas.Source] = None,
    app_source: Optional[schemas.AppSource] = None,
    from_: Optional[str] = Query(None, alias="from"), to: Optional[str] = None,
    min_paise: Optional[int] = None, max_paise: Optional[int] = None, needs_review: Optional[bool] = None,
    include_merged: bool = False,
    limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
    user: CurrentUser = Depends(current_user), db: Session = Depends(get_db),
):
    stmt = list_query(user.user_id, q=q, person_id=person_id, category_id=category_id, kind=kind,
                      direction=direction, status=status, source=source, app_source=app_source, from_=from_,
                      to=to, min_paise=min_paise, max_paise=max_paise, needs_review=needs_review,
                      include_merged=include_merged)
    items, total = paginate(db, stmt, limit, offset)
    return {"items": [tx_out(t) for t in items], "total": total, "limit": limit, "offset": offset}


def _check_refs(db: Session, owner_id: uuid.UUID, data: dict) -> None:
    check_owned(db, Account, data.get("account_id"), owner_id, "account")
    check_owned(db, Person, data.get("person_id"), owner_id, "person")
    check_owned(db, Category, data.get("category_id"), owner_id, "category")


def _by_client_id(db: Session, owner_id: uuid.UUID, client_id: Optional[str]) -> Optional[Transaction]:
    if not client_id:
        return None
    return db.execute(select(Transaction).where(
        Transaction.owner_id == owner_id, Transaction.client_id == client_id)).unique().scalar_one_or_none()


@router.post("", response_model=schemas.TransactionOut, status_code=201)
def create(body: schemas.TransactionIn, response: Response, user: CurrentUser = Depends(current_user),
           db: Session = Depends(get_db)):
    existing = _by_client_id(db, user.user_id, body.client_id)
    if existing is not None:  # offline retry: same idempotency key -> the original transaction
        response.status_code = 200
        return tx_out(existing)
    data = body.model_dump()
    _check_refs(db, user.user_id, data)
    person_id = body.person_id
    if person_id is None and body.person_name:
        person_id = find_or_create_person(db, user.user_id, body.person_name).id
    tx = create_transaction(
        db, user.user_id, amount_paise=body.amount_paise, direction=body.direction, kind=body.kind,
        status=body.status, occurred_at=body.occurred_at, account_id=body.account_id, person_id=person_id,
        category_id=body.category_id, note=body.note, tags=body.tags, reference=body.reference,
        app_source=body.app_source, counterparty_raw=body.counterparty_raw, source="manual",
    )
    learn_category(db, tx)  # C05: remember counterparty -> category


    if body.client_id:
        tx.client_id = body.client_id
    audit(db, user.user_id, "transaction", tx.id, "create", None, tx_snapshot(tx))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = _by_client_id(db, user.user_id, body.client_id)
        if existing is None:
            raise
        response.status_code = 200
        return tx_out(existing)
    db.refresh(tx)
    return tx_out(tx)


@router.post("/merge", response_model=schemas.TransactionOut)
def merge(body: schemas.MergeIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    if body.keep_id == body.merge_id:
        raise bad_request("keep_id and merge_id must differ")
    keep = get_owned(db, Transaction, body.keep_id, user.user_id, "transaction")
    other = get_owned(db, Transaction, body.merge_id, user.user_id, "transaction")
    if keep.merged_into_id is not None:
        raise conflict("keep transaction is itself merged")
    if other.merged_into_id is not None:
        raise conflict("transaction already merged")
    before = tx_snapshot(other)
    for tx in db.execute(select(Transaction).where(
            Transaction.owner_id == user.user_id, Transaction.merged_into_id == other.id)).scalars():
        tx.merged_into_id = keep.id
    other.merged_into_id = keep.id
    other.needs_review = False
    notifications.close_for_transaction(db, user.user_id, other.id)  # the loser's centre items are done
    for src in db.execute(select(TransactionSource).where(
            TransactionSource.owner_id == user.user_id, TransactionSource.transaction_id == other.id)).scalars():
        src.transaction_id = keep.id
    if keep.duplicate_candidate_of_id == other.id:
        keep.duplicate_candidate_of_id = None
    if keep.reference is None and other.reference:
        keep.reference = other.reference
    keep.needs_review = keep.needs_review and keep.duplicate_candidate_of_id is None and keep.person_id is None
    db.flush()
    ledger.sync_transaction(db, other)
    audit(db, user.user_id, "transaction", other.id, "merge", before, {"merged_into_id": str(keep.id)})
    db.commit()
    db.refresh(keep)
    return tx_out(keep)


def _with_sources(db: Session, tx: Transaction) -> schemas.TransactionOut:
    out = tx_out(tx)
    out.sources = [schemas.TxSourceOut.model_validate(s) for s in db.execute(select(TransactionSource).where(
        TransactionSource.owner_id == tx.owner_id, TransactionSource.transaction_id == tx.id,
    ).order_by(TransactionSource.created_at)).scalars()]
    return out


@router.get("/{tx_id}", response_model=schemas.TransactionOut)
def get_one(tx_id: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return _with_sources(db, get_owned(db, Transaction, tx_id, user.user_id, "transaction"))


@router.post("/{tx_id}/sources/{source_id}/split", response_model=schemas.SourceSplitOut)
def split_source(tx_id: uuid.UUID, source_id: uuid.UUID, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    """"These are different": a capture source that was merged in becomes its own transaction."""
    tx = get_owned(db, Transaction, tx_id, user.user_id, "transaction")
    src = db.get(TransactionSource, source_id)
    if src is None or src.owner_id != user.user_id or src.transaction_id != tx.id:
        raise not_found("source")
    n = len(list(db.execute(select(TransactionSource.id).where(
        TransactionSource.owner_id == user.user_id, TransactionSource.transaction_id == tx.id)).scalars()))
    if n < 2:
        raise conflict("this payment has only one source")
    before = tx_snapshot(tx)
    try:
        new = capture.split_source(db, tx, src)
    except ValueError as e:
        raise conflict(str(e))
    audit(db, user.user_id, "transaction", tx.id, "split_source", before, {"created_id": str(new.id)})
    db.commit()
    db.refresh(tx)
    db.refresh(new)
    return {"kept": _with_sources(db, tx), "created": _with_sources(db, new)}


@router.patch("/{tx_id}", response_model=schemas.TransactionOut)
def update(tx_id: uuid.UUID, body: schemas.TransactionPatch, user: CurrentUser = Depends(current_user),
           db: Session = Depends(get_db)):
    tx = get_owned(db, Transaction, tx_id, user.user_id, "transaction")
    data = body.model_dump(exclude_unset=True)
    _check_refs(db, user.user_id, data)
    person_name = data.pop("person_name", None)
    if person_name and "person_id" not in data:
        data["person_id"] = find_or_create_person(db, user.user_id, person_name).id
    for f in ("direction", "kind", "status", "occurred_at", "amount_paise"):
        if f in data and data[f] is None:
            raise validation_error(f"{f} cannot be null")
    if "tags" in data:
        data["tags"] = [t.strip() for t in (data["tags"] or []) if t and t.strip()]
    if "amount_paise" in data and tx.splits and data["amount_paise"] != tx.amount_paise:
        raise validation_error("amount changed: update splits first (sum must equal amount)")
    before = tx_snapshot(tx)
    newly_identified = data.get("person_id") is not None and tx.person_id is None
    ledger_changed = any(f in data and data[f] != getattr(tx, f) for f in LEDGER_FIELDS)
    for k, v in data.items():
        setattr(tx, k, v)
    if "person_id" in data and data["person_id"] is not None and "needs_review" not in data \
            and tx.duplicate_candidate_of_id is None:
        tx.needs_review = False
    db.flush()
    warnings: list[str] = []
    if ledger_changed:
        warnings = ledger.sync_transaction(db, tx)
    db.refresh(tx)
    if newly_identified:  # Phase 2: the user named the counterparty -> remember its reliable identifiers
        person = db.get(Person, tx.person_id)
        if person is not None:
            person_identity.learn_from_transaction(db, user.user_id, person, tx)
    if data.get("category_id") is not None and str(data["category_id"]) != before.get("category_id"):
        learn_category(db, tx)  # C05: user set/changed the category
    audit(db, user.user_id, "transaction", tx.id, "update", before, tx_snapshot(tx))
    db.commit()
    db.refresh(tx)
    out = tx_out(tx)
    out.warnings = warnings
    return out


@router.delete("/{tx_id}", status_code=204)
def delete(tx_id: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    tx = get_owned(db, Transaction, tx_id, user.user_id, "transaction")
    before = tx_snapshot(tx)
    # anything merged into this one becomes standalone again
    for child in db.execute(select(Transaction).where(
            Transaction.owner_id == user.user_id, Transaction.merged_into_id == tx.id)).scalars():
        child.merged_into_id = None
        for src in db.execute(select(TransactionSource).where(
                TransactionSource.transaction_id == tx.id,
                TransactionSource.original_transaction_id == child.id)).scalars():
            src.transaction_id = child.id
        db.flush()
        ledger.sync_transaction(db, child)
    ledger.detach_transaction(db, tx)
    db.delete(tx)
    audit(db, user.user_id, "transaction", tx_id, "delete", before, None)
    db.commit()
    return Response(status_code=204)


@router.put("/{tx_id}/splits", response_model=schemas.TransactionOut)
def put_splits(tx_id: uuid.UUID, body: list[schemas.SplitIn], user: CurrentUser = Depends(current_user),
               db: Session = Depends(get_db)):
    tx = get_owned(db, Transaction, tx_id, user.user_id, "transaction")
    if body and sum(s.amount_paise for s in body) != tx.amount_paise:
        raise validation_error("sum of splits must equal transaction amount",
                               {"amount_paise": tx.amount_paise, "splits_total_paise": sum(s.amount_paise for s in body)})
    for s in body:
        check_owned(db, Category, s.category_id, user.user_id, "category")
    before = tx_snapshot(tx) | {"splits": [schemas.SplitOut.model_validate(s).model_dump(mode="json") for s in tx.splits]}
    tx.splits.clear()
    db.flush()
    for s in body:
        tx.splits.append(TransactionSplit(owner_id=user.user_id, category_id=s.category_id,
                                          amount_paise=s.amount_paise, note=s.note))
    db.flush()
    audit(db, user.user_id, "transaction", tx.id, "splits", before,
          {"splits": [s.model_dump(mode="json") for s in body]})
    db.commit()
    db.refresh(tx)
    return tx_out(tx)


@router.post("/{tx_id}/unmerge", response_model=schemas.TransactionOut)
def unmerge(tx_id: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    tx = get_owned(db, Transaction, tx_id, user.user_id, "transaction")
    if tx.merged_into_id is None:
        raise conflict("transaction is not merged")
    parent_id = tx.merged_into_id
    tx.merged_into_id = None
    for src in db.execute(select(TransactionSource).where(
            TransactionSource.owner_id == user.user_id,
            TransactionSource.original_transaction_id == tx.id)).scalars():
        src.transaction_id = tx.id
    db.flush()
    ledger.sync_transaction(db, tx)
    audit(db, user.user_id, "transaction", tx.id, "unmerge", {"merged_into_id": str(parent_id)}, {"merged_into_id": None})
    db.commit()
    db.refresh(tx)
    return tx_out(tx)
