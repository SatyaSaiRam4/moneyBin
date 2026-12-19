"""``Needs your answer``: who / what for / which way. Thin layer over ``services.questions``."""

from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from connections import get_db

from ..auth import CurrentUser, current_user
from ..schemas_people import AnswerIn, AnswerManyIn
from ..services import person_identity, questions

router = APIRouter(prefix="/questions", tags=["questions"])


def to_answer(body: AnswerIn) -> questions.Answer:
    return questions.Answer(person_id=body.person_id, new_person_name=body.new_person_name, purpose=body.purpose,
                            direction=body.direction,
                            bank_account=body.bank_account.model_dump() if body.bank_account else None)


@router.get("")
def list_questions(kind: Optional[str] = Query(None, pattern="^(who|purpose|direction)$"),
                   limit: int = Query(100, ge=1, le=200),
                   user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    rows = questions.list_pending(db, user.user_id, kind, limit)
    out = {"items": [questions.view(db, q) for q in rows], "purposes": list(questions.PURPOSES)}
    db.commit()  # stale questions close themselves while listing
    return out


@router.get("/queue")
def review_queue(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Pending questions in the order to ask them (oldest first). Each item carries its own transaction id."""
    rows = questions.list_pending(db, user.user_id, None, 200)
    items = [{"position": i + 1, **questions.view(db, q)} for i, q in enumerate(rows)]
    db.commit()
    return {"items": items, "total": len(items), "purposes": list(questions.PURPOSES)}


@router.post("/answers")
def answer_many(body: AnswerManyIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    items = [(i.question_id, i.transaction_id, None if i.skip else to_answer(i)) for i in body.items]
    results = questions.answer_many(db, user.user_id, items)
    db.commit()
    return {"results": results, "ok": sum(1 for r in results if r["ok"]), "failed": sum(1 for r in results if not r["ok"])}


@router.post("/{qid}/answer")
def answer_one(qid: uuid.UUID, body: AnswerIn, user: CurrentUser = Depends(current_user),
               db: Session = Depends(get_db)):
    out = questions.answer(db, user.user_id, qid, to_answer(body), expect_transaction_id=body.transaction_id)
    db.commit()
    return out


@router.post("/{qid}/skip")
def skip_one(qid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    out = questions.skip(db, user.user_id, qid)
    db.commit()
    return out


@router.get("/{qid}/suggestions")
def suggestions(qid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    q = questions.get_question(db, user.user_id, qid)
    v = questions.view(db, q)
    return {"suggestions": v["suggestions"]}
