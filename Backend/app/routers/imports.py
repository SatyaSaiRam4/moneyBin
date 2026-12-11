from __future__ import annotations

import hashlib
import json
import uuid
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import bad_request, conflict
from ..models import Import, ImportRow, Transaction, TransactionSource
from ..services import finance
from ..services.common import get_owned
from ..services.csv_import import MAX_BYTES, parse_csv
from ..services.transactions import add_source, create_transaction, match_person_by_alias

router = APIRouter(prefix="/imports", tags=["imports"])


def _row_key(data: dict):
    occurred = datetime.fromisoformat(data["occurred_at"].replace("Z", "+00:00"))
    return finance.ist_date(occurred), data["amount_paise"], data["direction"]


def detect_duplicates(db: Session, owner: uuid.UUID, rows: list[tuple[int, dict]]) -> dict[int, uuid.UUID]:
    """Map row_number -> existing transaction id for rows already present.

    A row is a duplicate if an existing transaction has the same reference, or else the
    same IST date + amount + direction. Each existing transaction matches at most one row,
    so two genuine identical rows in a file still need two existing transactions.
    """
    if not rows:
        return {}
    result: dict[int, uuid.UUID] = {}
    used: set[uuid.UUID] = set()

    refs = {d["reference"] for _, d in rows if d.get("reference")}
    by_ref: dict[str, uuid.UUID] = {}
    if refs:
        for tx in db.execute(select(Transaction).where(
                Transaction.owner_id == owner, Transaction.reference.in_(refs)
        ).order_by(Transaction.created_at)).unique().scalars():
            root = tx.merged_into_id or tx.id
            by_ref.setdefault(tx.reference, root)

    dates = [_row_key(d)[0] for _, d in rows]
    start = finance.ist_day_start_utc(min(dates))
    end = finance.ist_day_start_utc(max(dates) + timedelta(days=1))
    pool: dict[tuple, list[uuid.UUID]] = defaultdict(list)
    for tx in db.execute(select(Transaction).where(
            Transaction.owner_id == owner, Transaction.merged_into_id.is_(None),
            Transaction.occurred_at >= start, Transaction.occurred_at < end,
    ).order_by(Transaction.occurred_at, Transaction.created_at)).unique().scalars():
        pool[(finance.ist_date(tx.occurred_at), tx.amount_paise, tx.direction)].append(tx.id)

    for n, d in rows:
        ref = d.get("reference")
        if ref and ref in by_ref:
            result[n] = by_ref[ref]
            used.add(by_ref[ref])
    for n, d in rows:
        if n in result:
            continue
        for tx_id in pool.get(_row_key(d), []):
            if tx_id not in used:
                used.add(tx_id)
                result[n] = tx_id
                break
    return result


def import_out(imp: Import, created_count: int = 0) -> dict:
    return {
        "id": imp.id, "filename": imp.filename, "status": imp.status, "row_count": imp.row_count,
        "error_count": imp.error_count, "duplicate_count": imp.duplicate_count, "created_at": imp.created_at,
        "created_count": created_count,
        "rows": [{"row_number": r.row_number, "data": r.data, "error": r.error, "duplicate_of_id": r.duplicate_of_id}
                 for r in imp.rows],
    }


@router.post("", response_model=schemas.ImportOut, status_code=201)
async def create_import(file: UploadFile = File(...), mapping: Optional[str] = Form(None),
                        user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    filename = (file.filename or "upload.csv").strip()
    if not filename.lower().endswith(".csv"):
        raise bad_request("only .csv files are supported")
    content = await file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise bad_request("file too large (max 5 MB)")
    if not content.strip():
        raise bad_request("file is empty")
    mapping_obj = None
    if mapping:
        try:
            mapping_obj = json.loads(mapping)
            if not isinstance(mapping_obj, dict):
                raise ValueError
        except ValueError:
            raise bad_request("mapping must be a JSON object")
    try:
        parsed = parse_csv(content, mapping_obj)
    except ValueError as exc:
        raise bad_request(str(exc))
    except Exception:
        raise bad_request("could not parse CSV")
    if len(parsed) > 20000:
        raise bad_request("too many rows (max 20000)")

    imp = Import(owner_id=user.user_id, filename=filename[:300], status="preview", mapping=mapping_obj,
                 file_sha256=hashlib.sha256(content).hexdigest())
    valid: list[tuple[int, dict]] = []
    for pr in parsed:
        data = {"occurred_at": None, "amount_paise": pr.amount_paise, "direction": pr.direction,
                "counterparty_raw": pr.counterparty_raw, "reference": pr.reference, "note": pr.note}
        if pr.occurred_on:
            data["occurred_at"] = finance.ist_day_start_utc(pr.occurred_on).isoformat().replace("+00:00", "Z")
        if pr.error is None:
            valid.append((pr.row_number, data))
        imp.rows.append(ImportRow(owner_id=user.user_id, row_number=pr.row_number, data=data, raw=pr.raw,
                                  error=pr.error))
    dups = detect_duplicates(db, user.user_id, valid)
    for r in imp.rows:
        r.duplicate_of_id = dups.get(r.row_number)
    imp.row_count = len(parsed)
    imp.error_count = sum(1 for p in parsed if p.error)
    imp.duplicate_count = len(dups)
    db.add(imp)
    db.commit()
    db.refresh(imp)
    return import_out(imp)


@router.get("/{iid}", response_model=schemas.ImportOut)
def get_import(iid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return import_out(get_owned(db, Import, iid, user.user_id, "import"))


@router.post("/{iid}/confirm", response_model=schemas.ImportOut)
def confirm_import(iid: uuid.UUID, body: Optional[schemas.ImportConfirmIn] = None,
                   user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    imp = get_owned(db, Import, iid, owner, "import")
    # lock the import row so two concurrent confirms cannot both create transactions
    status = db.execute(select(Import.status).where(Import.id == imp.id).with_for_update()).scalar_one()
    if status != "preview":
        raise conflict(f"import is already {status}")
    skip = set((body.skip_rows if body else []) or [])
    candidates = [(r.row_number, r.data) for r in imp.rows if r.error is None]
    dups = detect_duplicates(db, owner, candidates)  # re-check: data may have changed since preview
    created = 0
    seen_refs: dict[str, uuid.UUID] = {}
    for r in imp.rows:
        r.duplicate_of_id = dups.get(r.row_number)
        if r.error is not None or r.row_number in skip:
            continue
        d = r.data
        ref = d.get("reference")
        dup_id = r.duplicate_of_id or (seen_refs.get(ref) if ref else None)
        if dup_id is not None:
            r.duplicate_of_id = dup_id
            target = db.get(Transaction, dup_id)
            has_csv = db.execute(select(TransactionSource.id).where(
                TransactionSource.transaction_id == dup_id, TransactionSource.source == "csv_import")).first()
            if target is not None and not has_csv:
                add_source(db, target, source="csv_import", app_source="bank", reference=ref, import_row_id=r.id)
            continue
        occurred = datetime.fromisoformat(d["occurred_at"].replace("Z", "+00:00"))
        person_id = match_person_by_alias(db, owner, d.get("counterparty_raw"))
        tx = create_transaction(
            db, owner, amount_paise=d["amount_paise"], direction=d["direction"], occurred_at=occurred,
            source="csv_import", kind="unclassified", status="success", person_id=person_id,
            reference=ref, counterparty_raw=d.get("counterparty_raw"), note=d.get("note"), app_source="bank",
            import_id=imp.id, import_row_id=r.id,
        )
        r.transaction_id = tx.id
        if ref:
            seen_refs[ref] = tx.id
        created += 1
    imp.duplicate_count = sum(1 for r in imp.rows if r.duplicate_of_id is not None)
    imp.status = "confirmed"
    db.commit()
    db.refresh(imp)
    return import_out(imp, created)
