"""AI assistant (F12 / C08): ask, history, suggestions, insights.

Privacy: ``/ai/ask`` requires the latest ``ai`` consent to be granted; only minimal, masked tool
results are sent to Google Gemini; history is short, pruned and user-deletable; per-user daily cap.
Insights and suggestions are deterministic and never call the model.
"""

from __future__ import annotations

import logging
import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from connections import get_db

from ..auth import CurrentUser, current_user
from ..errors import AppError
from ..models import AiMessage, AiUsage, Consent
from ..schemas import UTCDateTime
from ..services import ai_assistant, finance, gemini

log = logging.getLogger("moneytrack.ai")
router = APIRouter(prefix="/ai", tags=["ai"])

DEFAULT_DAILY_LIMIT = 50
HISTORY_KEEP = 40          # messages kept per user (older ones are deleted)
HISTORY_MAX_AGE_DAYS = 30  # and nothing older than this


def daily_limit() -> int:
    try:
        return max(1, int(os.getenv("AI_DAILY_LIMIT", "").strip() or DEFAULT_DAILY_LIMIT))
    except ValueError:
        return DEFAULT_DAILY_LIMIT


# ---------------- schemas ----------------
class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    conversation_id: Optional[uuid.UUID] = None


class Citation(BaseModel):
    type: str
    id: Optional[str] = None
    label: str
    amount_paise: Optional[int] = None


class AskOut(BaseModel):
    conversation_id: uuid.UUID
    message_id: uuid.UUID
    answer: str
    citations: list[Citation]
    tools_used: list[str]
    disclaimer: str
    created_at: UTCDateTime


class AiMessageOut(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    role: str
    content: str
    citations: list[Citation]
    tools_used: list[str]
    created_at: UTCDateTime


class HistoryOut(BaseModel):
    items: list[AiMessageOut]


class InsightAction(BaseModel):
    type: str
    id: Optional[str] = None


class Insight(BaseModel):
    id: str
    kind: str
    title: str
    body: str
    amount_paise: Optional[int] = None
    tone: str
    action: Optional[InsightAction] = None


class InsightsOut(BaseModel):
    items: list[Insight]
    generated_at: UTCDateTime


class SuggestionsOut(BaseModel):
    items: list[str]
    consent_granted: bool
    available: bool


# ---------------- helpers ----------------
def ai_consent_granted(db: Session, owner: uuid.UUID) -> bool:
    latest = db.execute(select(Consent.granted).where(Consent.owner_id == owner, Consent.scope == "ai")
                        .order_by(Consent.created_at.desc()).limit(1)).scalar()
    return bool(latest)


def _seconds_to_ist_midnight() -> int:
    now = datetime.now(timezone.utc)
    nxt = finance.ist_day_start_utc(finance.today_ist(now) + timedelta(days=1))
    return max(1, int((nxt - now).total_seconds()))


def _consume_quota(db: Session, owner: uuid.UUID) -> None:
    day = finance.today_ist()
    stmt = pg_insert(AiUsage).values(id=uuid.uuid4(), owner_id=owner, day=day, request_count=1)
    stmt = stmt.on_conflict_do_update(constraint="uq_ai_usage_owner_day",
                                      set_={"request_count": AiUsage.request_count + 1,
                                            "updated_at": datetime.now(timezone.utc)})
    count = db.execute(stmt.returning(AiUsage.request_count)).scalar_one()
    db.commit()
    if count > daily_limit():
        raise AppError(429, "rate_limited", f"daily AI limit of {daily_limit()} questions reached",
                       {"retry_after": _seconds_to_ist_midnight(), "limit": daily_limit()})


def _prune(db: Session, owner: uuid.UUID) -> None:
    cutoff = datetime.now(timezone.utc) - timedelta(days=HISTORY_MAX_AGE_DAYS)
    db.execute(delete(AiMessage).where(AiMessage.owner_id == owner, AiMessage.created_at < cutoff))
    keep = select(AiMessage.id).where(AiMessage.owner_id == owner).order_by(
        AiMessage.created_at.desc()).limit(HISTORY_KEEP)
    db.execute(delete(AiMessage).where(AiMessage.owner_id == owner, AiMessage.id.not_in(keep)))


def _unavailable() -> AppError:
    return AppError(503, "ai_unavailable", "the assistant is unavailable right now, please try again later")


# ---------------- endpoints ----------------
@router.post("/ask", response_model=AskOut)
def ask(body: AskIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    if not ai_consent_granted(db, owner):
        raise AppError(403, "consent_required", "allow the AI assistant first (consent scope 'ai')",
                       {"scope": "ai"})
    client = gemini.get_client()
    if client is None:
        raise _unavailable()
    question = body.question.strip()
    if not question:
        raise AppError(422, "validation_error", "question must not be empty")
    _consume_quota(db, owner)

    conv = body.conversation_id or uuid.uuid4()
    prior = list(db.execute(select(AiMessage).where(AiMessage.owner_id == owner, AiMessage.conversation_id == conv)
                            .order_by(AiMessage.created_at.desc()).limit(ai_assistant.HISTORY_TURNS)).scalars())
    history = [(m.role, m.content) for m in reversed(prior)]
    try:
        result = ai_assistant.ask(db, owner, question, client, history)
    except gemini.GeminiError as exc:
        log.warning("assistant failed: %s", exc)
        raise _unavailable()

    now = datetime.now(timezone.utc)
    db.add(AiMessage(owner_id=owner, conversation_id=conv, role="user",
                     content=ai_assistant.mask_sensitive(question) or question, created_at=now))
    reply = AiMessage(owner_id=owner, conversation_id=conv, role="assistant", content=result["answer"],
                      citations=result["citations"], tools_used=result["tools_used"],
                      created_at=now + timedelta(microseconds=1))
    db.add(reply)
    db.flush()
    _prune(db, owner)
    db.commit()
    return {"conversation_id": conv, "message_id": reply.id, "answer": result["answer"],
            "citations": result["citations"], "tools_used": result["tools_used"],
            "disclaimer": result["disclaimer"], "created_at": reply.created_at}


@router.get("/history", response_model=HistoryOut)
def history(conversation_id: Optional[uuid.UUID] = None, limit: int = Query(40, ge=1, le=100),
            user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    stmt = select(AiMessage).where(AiMessage.owner_id == user.user_id)
    if conversation_id:
        stmt = stmt.where(AiMessage.conversation_id == conversation_id)
    rows = list(db.execute(stmt.order_by(AiMessage.created_at.desc()).limit(limit)).scalars())
    return {"items": [_msg_out(m) for m in reversed(rows)]}


def _msg_out(m: AiMessage) -> dict[str, Any]:
    return {"id": m.id, "conversation_id": m.conversation_id, "role": m.role, "content": m.content,
            "citations": m.citations or [], "tools_used": list(m.tools_used or []), "created_at": m.created_at}


@router.delete("/history")
def clear_history(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    deleted = db.execute(delete(AiMessage).where(AiMessage.owner_id == user.user_id)).rowcount
    db.commit()
    return {"status": "ok", "deleted": deleted}


@router.get("/suggestions", response_model=SuggestionsOut)
def suggestions(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return {"items": ai_assistant.suggestions(db, user.user_id),
            "consent_granted": ai_consent_granted(db, user.user_id), "available": gemini.configured()}


@router.get("/insights", response_model=InsightsOut)
def insights(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return {"items": ai_assistant.insights(db, user.user_id), "generated_at": datetime.now(timezone.utc)}
