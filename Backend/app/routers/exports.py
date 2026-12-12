from __future__ import annotations

import csv
import io
import re
from typing import Iterator, Optional

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import validation_error
from ..models import Person
from ..services import finance
from ..services.common import get_owned
from .transactions import list_query

router = APIRouter(prefix="/exports", tags=["exports"])

UPI_RE = re.compile(r"\b([A-Za-z0-9._-]+)@([A-Za-z][A-Za-z0-9.]*)\b")


def mask_upi(text: Optional[str]) -> Optional[str]:
    """'sagar123@okaxis' -> 'sa****@okaxis'."""
    if not text:
        return text
    return UPI_RE.sub(lambda m: f"{m.group(1)[:2]}****@{m.group(2)}", text)


def _rupees(paise: int) -> str:
    sign = "-" if paise < 0 else ""
    paise = abs(paise)
    return f"{sign}{paise // 100}.{paise % 100:02d}"


COLUMNS = ["date", "time", "direction", "amount_inr", "amount_paise", "kind", "status", "person", "counterparty",
           "category", "reference", "note", "tags", "source", "app_source"]


@router.post("")
def export(body: schemas.ExportIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    if body.format != "csv" or body.type == "all":
        from .privacy import export_document  # pdf person report / full json export

        return export_document(body, user, db)
    person_id = None
    filename = "moneytrack-transactions.csv"
    if body.type == "person":
        if body.person_id is None:
            raise validation_error("person_id is required for a person export")
        person = get_owned(db, Person, body.person_id, user.user_id, "person")
        person_id = person.id
        safe = re.sub(r"[^A-Za-z0-9_-]+", "-", person.display_name).strip("-") or "person"
        filename = f"moneytrack-{safe}.csv"
    txs = db.execute(list_query(user.user_id, person_id=person_id, from_=body.from_, to=body.to)).unique().scalars().all()

    def rows() -> Iterator[str]:
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(COLUMNS)
        for t in reversed(txs):  # chronological
            local = t.occurred_at.astimezone(finance.IST)
            w.writerow([
                local.date().isoformat(), local.strftime("%H:%M"), t.direction, _rupees(t.amount_paise),
                t.amount_paise, t.kind, t.status, t.person.display_name if t.person else "",
                mask_upi(t.counterparty_raw) or "", t.category.name if t.category else "", t.reference or "",
                mask_upi(t.note) or "", ";".join(t.tags or []), t.source, t.app_source or "",
            ])
            yield buf.getvalue()
            buf.seek(0)
            buf.truncate(0)
        if buf.getvalue():
            yield buf.getvalue()

    first = rows()
    return StreamingResponse(first, media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})
