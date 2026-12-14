"""Maya endpoints: warmup, chat (one turn), confirm-before-mutate actions, usage.

See docs/MAYA.md and API_CONTRACT.md (Maya). Consent: chat needs the ``ai`` consent like Ask.
Direct proposals (``POST /maya/actions``) and confirm/cancel never call the model, so they do not need it.
"""

from __future__ import annotations

import logging
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from connections import get_db

from ..auth import CurrentUser, current_user
from ..errors import AppError
from ..models import AiMessage, AiUsage, MayaAction, Transaction
from ..schemas import UTCDateTime
from ..services import ai_assistant, finance, gemini, maya, maya_tools
from ..services.ai_tools import Evidence, mask_sensitive
from ..services.common import get_owned
from .ai import _prune, ai_consent_granted, daily_limit

log = logging.getLogger("moneytrack.maya")
router = APIRouter(prefix="/maya", tags=["maya"])
public = APIRouter(prefix="/maya", tags=["maya"])

Lang = Literal["en", "te", "hi"]


# ---------------- schemas ----------------
class ChatContext(BaseModel):
    transaction_id: Optional[uuid.UUID] = None


class ChatIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    conversation_id: Optional[uuid.UUID] = None
    lang: Lang = "en"
    context: Optional[ChatContext] = None


class ProposalOut(BaseModel):
    id: uuid.UUID
    kind: str
    summary: str
    fields: dict[str, Any]
    expires_at: UTCDateTime


class Fallback(BaseModel):
    reason: Literal["unavailable", "unreachable", "limit", "timeout"]
    offline_commands: list[str]


class Timings(BaseModel):
    backend_ms: int
    tool_ms: int
    llm_ms: int
    llm_calls: int


class Usage(BaseModel):
    requests_today: int
    request_limit: int
    tokens_today: int
    token_limit: int


class ChatOut(BaseModel):
    conversation_id: uuid.UUID
    message_id: Optional[uuid.UUID]
    reply: str
    lang: Lang
    citations: list[dict[str, Any]]
    proposals: list[ProposalOut]
    navigate: Optional[dict[str, Any]] = None
    tools_used: list[str]
    fallback: Optional[Fallback] = None
    session_reset: bool = False
    timings: Timings
    usage: Usage
    disclaimer: str


class DirectProposalIn(BaseModel):
    kind: Literal["create_cash_transaction", "add_due", "create_person"]
    args: dict[str, Any]
    conversation_id: Optional[uuid.UUID] = None


class ConfirmIn(BaseModel):
    idempotency_key: str = Field(min_length=8, max_length=100)
    changes: Optional[dict[str, Any]] = None


class ActionOut(BaseModel):
    id: uuid.UUID
    kind: str
    status: str
    summary: str
    fields: dict[str, Any]
    result: Optional[dict[str, Any]] = None
    expires_at: UTCDateTime


class WarmupOut(BaseModel):
    status: str
    ai_available: bool
    provider: str
    model: Optional[str]
    db_ms: int


# ---------------- helpers ----------------
def _usage_row(db: Session, owner: uuid.UUID) -> tuple[int, int]:
    row = db.execute(select(AiUsage).where(AiUsage.owner_id == owner, AiUsage.day == finance.today_ist())).scalar()
    if row is None:
        return 0, 0
    return row.request_count, row.prompt_tokens + row.output_tokens


def _usage(db: Session, owner: uuid.UUID) -> dict:
    req, tok = _usage_row(db, owner)
    return {"requests_today": req, "request_limit": daily_limit(), "tokens_today": tok,
            "token_limit": maya.token_limit()}


def _count_request(db: Session, owner: uuid.UUID) -> None:
    stmt = pg_insert(AiUsage).values(id=uuid.uuid4(), owner_id=owner, day=finance.today_ist(), request_count=1)
    stmt = stmt.on_conflict_do_update(constraint="uq_ai_usage_owner_day",
                                      set_={"request_count": AiUsage.request_count + 1,
                                            "updated_at": datetime.now(timezone.utc)})
    db.execute(stmt)
    db.commit()


def _add_tokens(db: Session, owner: uuid.UUID, prompt: int, output: int) -> None:
    if not (prompt or output):
        return
    db.execute(update(AiUsage).where(AiUsage.owner_id == owner, AiUsage.day == finance.today_ist()).values(
        prompt_tokens=AiUsage.prompt_tokens + prompt, output_tokens=AiUsage.output_tokens + output))


def _session(db: Session, owner: uuid.UUID, conv: Optional[uuid.UUID]) -> tuple[uuid.UUID, list[tuple[str, str]], bool]:
    """(conversation_id, capped recent turns, session_reset). Idle conversations start fresh."""
    if conv is None:
        return uuid.uuid4(), [], False
    rows = list(db.execute(select(AiMessage).where(AiMessage.owner_id == owner, AiMessage.conversation_id == conv)
                           .order_by(AiMessage.created_at.desc()).limit(max(1, maya.history_turns()))).scalars())
    if not rows:
        return conv, [], False
    idle = datetime.now(timezone.utc) - rows[0].created_at > timedelta(minutes=maya.idle_minutes())
    if idle:
        return uuid.uuid4(), [], True
    turns = maya.history_turns()
    hist = [(m.role, m.content) for m in reversed(rows)][-turns:] if turns else []
    return conv, hist, False


def _proposal_out(a: MayaAction) -> dict:
    return {"id": a.id, "kind": a.kind, "summary": a.summary, "fields": a.payload, "expires_at": a.expires_at}


def _action_out(a: MayaAction) -> dict:
    return {**_proposal_out(a), "status": a.status, "result": a.result}


# ---------------- endpoints ----------------
@public.get("/warmup", response_model=WarmupOut)
def warmup(db: Session = Depends(get_db)):
    """Cheap ping the app fires when Maya opens, so a sleeping Render instance wakes before the first question.
    Touches the DB (pool) but never calls the model."""
    t0 = time.perf_counter()
    db.execute(text("SELECT 1"))
    available = maya.provider() == "gemini" and gemini.configured()
    return {"status": "ok", "ai_available": available, "provider": maya.provider(),
            "model": gemini.model_name() if available else None, "db_ms": int((time.perf_counter() - t0) * 1000)}


@router.get("/usage", response_model=Usage)
def usage(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    return _usage(db, user.user_id)


@router.post("/chat", response_model=ChatOut)
def chat(body: ChatIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    t_start = time.perf_counter()
    owner = user.user_id
    if not ai_consent_granted(db, owner):
        raise AppError(403, "consent_required", "allow Maya's AI answers first (consent scope 'ai')", {"scope": "ai"})
    question = body.text.strip()
    if not question:
        raise AppError(422, "validation_error", "text must not be empty")
    context_tx: Optional[Transaction] = None
    if body.context and body.context.transaction_id:
        context_tx = get_owned(db, Transaction, body.context.transaction_id, owner, "transaction")
    conv, hist, reset = _session(db, owner, body.conversation_id)

    def out(reply: str, *, fallback: Optional[str] = None, result: Optional[maya.TurnResult] = None,
            message_id: Optional[uuid.UUID] = None) -> dict:
        backend_ms = int((time.perf_counter() - t_start) * 1000)
        timings = {"backend_ms": backend_ms, "tool_ms": int(result.tool_ms) if result else 0,
                   "llm_ms": int(result.llm_ms) if result else 0, "llm_calls": result.llm_calls if result else 0}
        # timings and counts only: never the question or the answer
        log.info("maya turn backend_ms=%s llm_ms=%s tool_ms=%s llm_calls=%s tools=%s fallback=%s",
                 timings["backend_ms"], timings["llm_ms"], timings["tool_ms"], timings["llm_calls"],
                 ",".join(result.tools_used) if result else "", fallback or "")
        return {"conversation_id": conv, "message_id": message_id, "reply": reply, "lang": body.lang,
                "citations": result.citations if result else [],
                "proposals": [_proposal_out(db.get(MayaAction, uuid.UUID(p["id"]))) for p in result.proposals]
                if result else [],
                "navigate": result.navigate if result else None,
                "tools_used": result.tools_used if result else [],
                "fallback": {"reason": fallback, "offline_commands": maya.OFFLINE_COMMANDS} if fallback else None,
                "session_reset": reset, "timings": timings, "usage": _usage(db, owner),
                "disclaimer": ai_assistant.DISCLAIMER}

    client = maya.get_client()
    if client is None:
        return out(maya.FALLBACK_TEXT["unavailable"], fallback="unavailable")
    requests_today, tokens_today = _usage_row(db, owner)
    if requests_today >= daily_limit() or tokens_today >= maya.token_limit():
        return out(maya.FALLBACK_TEXT["limit"], fallback="limit")
    _count_request(db, owner)
    try:
        result = maya.run_turn(db, owner, question, client, history=hist, lang=body.lang, conversation_id=conv,
                               context_tx=context_tx)
    except gemini.GeminiError as exc:
        db.rollback()  # drops any half-made proposals
        _add_tokens(db, owner, client.usage["prompt_tokens"], client.usage["output_tokens"])
        db.commit()
        reason = "timeout" if str(exc) == "deadline" else "unreachable"
        log.warning("maya model failed: %s", exc)
        return out(maya.FALLBACK_TEXT[reason], fallback=reason)
    _add_tokens(db, owner, result.prompt_tokens, result.output_tokens)
    now = datetime.now(timezone.utc)
    db.add(AiMessage(owner_id=owner, conversation_id=conv, role="user",
                     content=mask_sensitive(question) or question, created_at=now))
    reply = AiMessage(owner_id=owner, conversation_id=conv, role="assistant", content=result.reply,
                      citations=result.citations, tools_used=result.tools_used,
                      created_at=now + timedelta(microseconds=1))
    db.add(reply)
    db.flush()
    _prune(db, owner)
    db.commit()
    return out(result.reply, result=result, message_id=reply.id)


@router.post("/actions", response_model=ActionOut, status_code=201)
def propose(body: DirectProposalIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Create a proposal from a structured command the app understood on the phone (no model involved).
    Validated with the same schemas as the model's tools."""
    tool_name, _ = maya_tools.DIRECT[body.kind]
    ctx = maya_tools.MayaContext(db=db, owner_id=user.user_id, evidence=Evidence(),
                                 conversation_id=body.conversation_id)
    spec, parsed, err = maya_tools.validate(tool_name, body.args)
    if err:
        raise AppError(422, "validation_error", err)
    res = spec.fn(ctx, parsed)  # type: ignore[union-attr]
    if not ctx.proposals:
        raise AppError(409, "conflict", res.get("message") or "nothing to propose")
    db.commit()
    return _action_out(db.get(MayaAction, uuid.UUID(ctx.proposals[0]["id"])))


def _owned_action(db: Session, owner: uuid.UUID, aid: uuid.UUID, lock: bool = False) -> MayaAction:
    stmt = select(MayaAction).where(MayaAction.id == aid, MayaAction.owner_id == owner)
    if lock:
        stmt = stmt.with_for_update()
    a = db.execute(stmt).scalar_one_or_none()
    if a is None:
        raise AppError(404, "not_found", "action not found")
    return a


@router.post("/actions/{aid}/confirm", response_model=ActionOut)
def confirm(aid: uuid.UUID, body: ConfirmIn, user: CurrentUser = Depends(current_user),
            db: Session = Depends(get_db)):
    owner = user.user_id
    a = _owned_action(db, owner, aid, lock=True)  # row lock: a double tap waits, then sees "done"
    if a.status == "done":
        if a.idempotency_key != body.idempotency_key:
            raise AppError(409, "conflict", "this was already done")
        return _action_out(a)  # same key -> same result, nothing written twice
    if a.status != "proposed":
        raise AppError(409, "conflict", f"this was {a.status}")
    if a.expires_at < datetime.now(timezone.utc):
        raise AppError(410, "gone", "this suggestion expired; ask Maya again")
    clash = db.execute(select(MayaAction.id).where(MayaAction.owner_id == owner,
                                                   MayaAction.idempotency_key == body.idempotency_key,
                                                   MayaAction.id != a.id)).first()
    if clash:
        raise AppError(409, "conflict", "idempotency key already used for another action")
    payload = maya_tools.apply_changes(a, body.changes)
    result = maya_tools.execute_action(db, owner, a, payload)
    a.payload, a.status, a.result = payload, "done", result
    a.idempotency_key = body.idempotency_key
    a.decided_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(a)
    return _action_out(a)


@router.post("/actions/{aid}/cancel", response_model=ActionOut)
def cancel(aid: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    a = _owned_action(db, user.user_id, aid, lock=True)
    if a.status == "proposed":
        a.status, a.decided_at = "cancelled", datetime.now(timezone.utc)
        db.commit()
        db.refresh(a)
    return _action_out(a)
