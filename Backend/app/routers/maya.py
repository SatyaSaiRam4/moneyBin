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
from ..models import AiMessage, AiUsage, MayaAction, Person, Transaction, User
from .. import schemas
from ..schemas import UTCDateTime
from ..services import (ai_assistant, finance, gemini, maya, maya_fast, maya_nlu, maya_text, maya_tools, payment_notes,
                        person_identity)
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


class SttAlt(BaseModel):
    text: str = Field(max_length=500)
    confidence: Optional[float] = Field(None, ge=0, le=1)


class Stt(BaseModel):
    """What the speech recognizer knows about the text. Absent for typed messages."""
    confidence: Optional[float] = Field(None, ge=0, le=1)
    alternatives: list[SttAlt] = Field(default_factory=list, max_length=5)


class Choice(BaseModel):
    """The user tapped one of the choices of an earlier clarification (send the ORIGINAL text again)."""
    slot: Literal["person", "amount", "amount_choice", "direction", "payment", "count", "heard"]
    value: Any = None


class SourceState(BaseModel):
    model_config = {"extra": "forbid"}
    permitted: bool
    enabled: bool
    last_capture_at: Optional[UTCDateTime] = None


class CaptureState(BaseModel):
    """What the phone knows about its tracking sources (the server cannot see permissions). Flags and a time only:
    never message, notification or email text."""
    model_config = {"extra": "forbid"}
    sms: Optional[SourceState] = None
    payments: Optional[SourceState] = None
    email: Optional[SourceState] = None


class ChatIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    conversation_id: Optional[uuid.UUID] = None
    lang: Lang = "en"
    context: Optional[ChatContext] = None
    client_turn_id: Optional[str] = Field(None, min_length=8, max_length=64)
    stt: Optional[Stt] = None
    choice: Optional[Choice] = None
    capture_state: Optional[CaptureState] = None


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
    nlu_ms: int = 0
    total_ms: int = 0


class Usage(BaseModel):
    requests_today: int
    request_limit: int
    tokens_today: int
    token_limit: int
    plan: Literal["free", "premium"] = "free"
    requests_remaining: int = 0
    tokens_remaining: int = 0


class ClarifyChoice(BaseModel):
    label: str
    value: Any = None


class Clarification(BaseModel):
    slot: str
    choices: list[ClarifyChoice]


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
    clarification: Optional[Clarification] = None
    route: str = "llm"                      # fast | local | llm | clarify
    intent: str = ""
    command: Optional[dict[str, Any]] = None   # app-side action: {"type": "language", "lang": "te"} / privacy / stop
    model: Optional[str] = None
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
    # who confirmed and how. Required, so a voice client cannot be mistaken for a tap.
    source: Literal["tap", "voice"]
    client_turn_id: str = Field(min_length=8, max_length=64)
    # voice only: ms since Maya's own speech ended (None = Maya was not speaking) and the recognizer's confidence
    maya_speech_ended_ms_ago: Optional[int] = Field(None, ge=0)
    stt_confidence: Optional[float] = Field(None, ge=0, le=1)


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


# ---------------- plan, limits, usage ----------------
def _plan(db: Session, owner: uuid.UUID) -> str:
    u = db.get(User, owner)
    return u.plan if u is not None and u.plan in ("free", "premium") else "free"


def _limits(plan: str) -> tuple[int, int]:
    """(requests per day, tokens per day) for the plan. Env: MAYA_DAILY_LIMIT_PREMIUM / MAYA_DAILY_TOKEN_LIMIT_PREMIUM.
    Free uses AI_DAILY_LIMIT / MAYA_DAILY_TOKEN_LIMIT as before. Nothing sets 'premium' yet (no billing)."""
    if plan == "premium":
        return (maya._int_env("MAYA_DAILY_LIMIT_PREMIUM", daily_limit() * 6),
                maya._int_env("MAYA_DAILY_TOKEN_LIMIT_PREMIUM", maya.token_limit() * 5))
    return daily_limit(), maya.token_limit()


def _usage_row(db: Session, owner: uuid.UUID) -> tuple[int, int]:
    row = db.execute(select(AiUsage).where(AiUsage.owner_id == owner, AiUsage.day == finance.today_ist())).scalar()
    if row is None:
        return 0, 0
    return row.request_count, row.prompt_tokens + row.output_tokens


def _usage(db: Session, owner: uuid.UUID) -> dict:
    req, tok = _usage_row(db, owner)
    plan = _plan(db, owner)
    rl, tl = _limits(plan)
    return {"requests_today": req, "request_limit": rl, "tokens_today": tok, "token_limit": tl, "plan": plan,
            "requests_remaining": max(0, rl - req), "tokens_remaining": max(0, tl - tok)}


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


def _session(db: Session, owner: uuid.UUID, conv: Optional[uuid.UUID]):
    """(conversation_id, capped recent turns, session_reset, last assistant meta). Idle conversations start fresh."""
    if conv is None:
        return uuid.uuid4(), [], False, None
    rows = list(db.execute(select(AiMessage).where(AiMessage.owner_id == owner, AiMessage.conversation_id == conv)
                           .order_by(AiMessage.created_at.desc()).limit(max(2, maya.history_turns()))).scalars())
    if not rows:
        return conv, [], False, None
    idle = datetime.now(timezone.utc) - rows[0].created_at > timedelta(minutes=maya.idle_minutes())
    if idle:
        return uuid.uuid4(), [], True, None
    turns = maya.history_turns()
    hist = [(m.role, m.content) for m in reversed(rows)][-turns:] if turns else []
    last = next((m.meta for m in rows if m.role == "assistant" and m.meta), None)
    return conv, hist, False, last


def _people_names(db: Session, owner: uuid.UUID) -> list[str]:
    rows = db.execute(select(Person).where(Person.owner_id == owner)).unique().scalars()
    out: list[str] = []
    for p in rows:
        out.append(p.display_name)
    return out


def _supersede(db: Session, owner: uuid.UUID, conv: uuid.UUID, keep: list[dict]) -> None:
    """A turn that makes a NEW card replaces any older card still waiting in this conversation, so an old 'yes'
    cannot apply it. ``keep`` = the cards made in this turn."""
    if not keep:
        return
    ids = [uuid.UUID(p["id"]) for p in keep]
    db.execute(update(MayaAction).where(MayaAction.owner_id == owner, MayaAction.conversation_id == conv,
                                        MayaAction.status == "proposed", MayaAction.id.notin_(ids)).values(
        status="cancelled", decided_at=datetime.now(timezone.utc)))


def _proposal_out(a: MayaAction) -> dict:
    fields = {k: v for k, v in a.payload.items() if not k.startswith("_")}
    return {"id": a.id, "kind": a.kind, "summary": a.summary, "fields": fields, "expires_at": a.expires_at}


def _action_out(a: MayaAction) -> dict:
    return {**_proposal_out(a), "status": a.status, "result": a.result}


def _fast_path_on() -> bool:
    import os
    return os.getenv("MAYA_FAST_PATH", "true").strip().lower() not in ("0", "false", "no", "off")


# ---------------- endpoints ----------------
@public.get("/warmup", response_model=WarmupOut)
def warmup(db: Session = Depends(get_db)):
    """Cheap ping the app fires when Maya opens, so a sleeping Render instance wakes before the first question.
    Touches the DB (pool) but never calls the model."""
    t0 = time.perf_counter()
    db.execute(text("SELECT 1"))
    available = maya.provider() == "gemini" and gemini.configured()
    return {"status": "ok", "ai_available": available, "provider": maya.provider(),
            "model": gemini.maya_model_name() if available else None,
            "db_ms": int((time.perf_counter() - t0) * 1000)}


@router.get("/usage", response_model=Usage)
def usage(user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Plan ('free' | 'premium') and today's remaining Maya quota. Commands answered without the model are free."""
    return _usage(db, user.user_id)


def _first_tool(parsed: maya_nlu.Parsed) -> str:
    return parsed.tool or ""


@router.post("/chat", response_model=ChatOut)
def chat(body: ChatIn, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    t_start = time.perf_counter()
    owner = user.user_id
    question = body.text.strip()
    if not question:
        raise AppError(422, "validation_error", "text must not be empty")
    context_tx: Optional[Transaction] = None
    if body.context and body.context.transaction_id:
        context_tx = get_owned(db, Transaction, body.context.transaction_id, owner, "transaction")
    conv, hist, reset, last_meta = _session(db, owner, body.conversation_id)
    lang = body.lang
    today = finance.today_ist()
    nlu_ms = 0.0

    def out(result: Optional[maya_fast.TurnResult], reply: str, *, fallback: Optional[str] = None,
            message_id: Optional[uuid.UUID] = None, command: Optional[dict] = None) -> dict:
        total_ms = int((time.perf_counter() - t_start) * 1000)
        timings = {"backend_ms": total_ms, "total_ms": total_ms, "nlu_ms": int(nlu_ms),
                   "tool_ms": int(result.tool_ms) if result else 0, "llm_ms": int(result.llm_ms) if result else 0,
                   "llm_calls": result.llm_calls if result else 0}
        route = result.route if result else "llm"
        # Structured, content-free log line: route / intent / tool / model / stage times / fallback. No text, no amounts.
        log.info("maya turn route=%s intent=%s tool=%s model=%s lang=%s nlu_ms=%s tool_ms=%s llm_ms=%s total_ms=%s "
                 "llm_calls=%s fallback=%s flags=%s", route, result.intent if result else "", 
                 (result.meta.get("tool") if result and result.meta else "") or "", result.model if result else "",
                 lang, timings["nlu_ms"], timings["tool_ms"], timings["llm_ms"], total_ms, timings["llm_calls"],
                 fallback or (result.fallback_reason if result else "") or "", ",".join(result.flags) if result else "")
        return {"conversation_id": conv, "message_id": message_id, "reply": reply, "lang": lang,
                "citations": result.citations if result else [],
                "proposals": [_proposal_out(db.get(MayaAction, uuid.UUID(p["id"]))) for p in result.proposals]
                if result else [],
                "navigate": result.navigate if result else None,
                "tools_used": result.tools_used if result else [],
                "fallback": {"reason": fallback, "offline_commands": maya.OFFLINE_COMMANDS} if fallback else None,
                "clarification": result.clarification if result else None, "route": route,
                "intent": result.intent if result else "", "command": command,
                "model": result.model if result else None,
                "session_reset": reset, "timings": timings, "usage": _usage(db, owner),
                "disclaimer": ai_assistant.DISCLAIMER}

    def persist(result: maya_fast.TurnResult) -> uuid.UUID:
        now = datetime.now(timezone.utc)
        for pr in result.proposals:  # remember which turn made the card: a voice 'yes' must come from another turn
            act = db.get(MayaAction, uuid.UUID(pr["id"]))
            if act is not None and body.client_turn_id:
                act.payload = {**act.payload, "_turn": body.client_turn_id}
        db.add(AiMessage(owner_id=owner, conversation_id=conv, role="user",
                         content=mask_sensitive(question) or question, created_at=now))
        meta = {k: v for k, v in (result.meta or {}).items() if k in ("intent", "tool", "args", "period", "focus",
                                                                       "proposal_id", "pending_slot")}
        reply = AiMessage(owner_id=owner, conversation_id=conv, role="assistant", content=result.reply,
                          citations=result.citations, tools_used=result.tools_used, meta=meta,
                          created_at=now + timedelta(microseconds=1))
        db.add(reply)
        db.flush()
        _prune(db, owner)
        db.commit()
        return reply.id

    # ---- 1. understand (no model, a few ms)
    t_nlu = time.perf_counter()
    people = _people_names(db, owner)
    parsed = maya_nlu.followup(question, last_meta, people, today) if last_meta else None
    followed = parsed is not None
    if parsed is None:
        parsed = maya_nlu.parse(question, people, today)
    if body.choice:
        parsed = maya_fast.apply_choice(maya_nlu.parse(question, people, today), body.choice.model_dump())
    multi = [] if (followed or body.choice) else maya_nlu.parse_all(question, people, today)
    nlu_ms = (time.perf_counter() - t_nlu) * 1000

    # ---- 2. never act on an uncertain recognition: ask first
    if body.stt is not None and not body.choice and parsed.intent in maya_nlu.MUTATING_INTENTS:
        conf = body.stt.confidence
        alts = [a.model_dump() for a in body.stt.alternatives]
        amounts = maya_nlu.amount_alternatives(question, alts, conf)
        if len(amounts) > 1:
            res = maya_fast.clarification_result("amount_choice", amounts[:3], lang, parsed.intent, parsed.args,
                                                 parsed.tool)
            res.clarification["original_text"] = question
            reply_id = persist(res)
            return out(res, res.reply, message_id=reply_id)
        if conf is not None and conf < _stt_min_conf():
            res = maya_fast.clarification_result("heard", [question], lang, parsed.intent, parsed.args, parsed.tool)
            reply_id = persist(res)
            return out(res, res.reply, message_id=reply_id)

    # ---- 3. app-side commands (language, privacy, stop): nothing to run on the server
    if parsed.intent in ("language", "privacy", "stop") and parsed.route != "clarify":
        res = maya_fast.TurnResult(reply=maya_text.done(lang), route="local", intent=parsed.intent,
                                   meta={"intent": parsed.intent})
        reply_id = persist(res)
        return out(res, res.reply, message_id=reply_id, command={"type": parsed.intent, **parsed.args})
    if parsed.intent == "sensitive":
        res = maya_fast.TurnResult(reply=maya_text.sensitive(lang), route="local", intent="sensitive",
                                   navigate={"screen": "Settings"}, meta={"intent": "sensitive"})
        reply_id = persist(res)
        return out(res, res.reply, message_id=reply_id)

    # ---- 4. no-model path for confident commands
    if _fast_path_on() and (parsed.route in ("fast", "local", "clarify") or multi and len(multi) > 1):
        ctx = maya_fast.new_context(db, owner, today, conv, _capture_state(body))
        ctx.new_person = maya_fast.new_person_choice(body.choice.model_dump() if body.choice else None)
        if parsed.intent == "cancel_pending":
            n = db.execute(update(MayaAction).where(MayaAction.owner_id == owner, MayaAction.id == uuid.UUID(
                last_meta["proposal_id"])).where(MayaAction.status == "proposed").values(
                status="cancelled", decided_at=datetime.now(timezone.utc))).rowcount if last_meta and last_meta.get(
                "proposal_id") else 0
            res = maya_fast.TurnResult(reply=maya_text.cancelled(lang) if n else maya_text.nothing_to_cancel(lang),
                                       route="fast", intent="cancel_pending", meta={"intent": "cancel_pending"})
        elif parsed.intent == "change_pending":
            res = _change_pending(db, owner, conv, today, parsed, last_meta, lang)
        elif multi and len(multi) > 1:
            parts = [maya_fast.run_parsed(ctx, p, lang) for p in multi]
            res = parts[0]
            res.reply = " ".join(x.reply for x in parts)
            res.route = "fast"
            res.intent = "+".join(x.intent for x in parts)
            res.tools_used = list(ctx.evidence.tools_used)
            res.proposals = ctx.proposals
            res.meta = parts[-1].meta
            res.tool_ms = ctx.tool_ms
            res.clarification = next((x.clarification for x in parts if x.clarification), None)
            if res.clarification:
                res.route = "clarify"
        else:
            res = maya_fast.run_parsed(ctx, parsed, lang)
        res.meta = {**(res.meta or {}), "intent": res.meta.get("intent") or res.intent} if res.meta else {
            "intent": res.intent}
        _supersede(db, owner, conv, res.proposals)
        reply_id = persist(res)
        return out(res, res.reply, message_id=reply_id)

    # ---- 5. the model (needs the 'ai' consent, a key and quota)
    if not ai_consent_granted(db, owner):
        raise AppError(403, "consent_required", "allow Maya's AI answers first (consent scope 'ai')", {"scope": "ai"})
    if not maya.get_client():
        res = maya_fast.TurnResult(reply=maya_text.error_text(lang, "unavailable"), route="llm", intent="llm")
        return out(res, res.reply, fallback="unavailable")
    plan = _plan(db, owner)
    requests_today, tokens_today = _usage_row(db, owner)
    req_limit, tok_limit = _limits(plan)
    if requests_today >= req_limit or tokens_today >= tok_limit:
        res = maya_fast.TurnResult(reply=maya_text.error_text(lang, "limit"), route="llm", intent="llm")
        return out(res, res.reply, fallback="limit")
    _count_request(db, owner)
    try:
        result, clients = maya.run_llm(db, owner, question, parsed=parsed, history=hist, lang=lang,
                                       conversation_id=conv, context_tx=context_tx, last_meta=last_meta,
                                       capture_state=_capture_state(body))
    except gemini.GeminiError as exc:
        db.rollback()  # drops any half-made proposals
        reason = "timeout" if str(exc) == "deadline" else "unreachable"
        log.warning("maya model failed: %s", exc)
        res = maya_fast.TurnResult(reply=maya_text.error_text(lang, reason), route="llm", intent="llm")
        return out(res, res.reply, fallback=reason)
    finally:
        pass
    _add_tokens(db, owner, sum(c.usage["prompt_tokens"] for c in clients), sum(c.usage["output_tokens"] for c in clients))
    result.prompt_tokens = sum(c.usage["prompt_tokens"] for c in clients)
    result.llm_calls = sum(c.usage["calls"] for c in clients)
    _supersede(db, owner, conv, result.proposals)
    reply_id = persist(result)
    return out(result, result.reply, message_id=reply_id)


def _capture_state(body: ChatIn) -> Optional[dict]:
    if body.capture_state is None:
        return None
    d = body.capture_state.model_dump(mode="json")
    return {k: v for k, v in d.items() if v is not None}


def _stt_min_conf() -> float:
    import os
    try:
        return float(os.getenv("MAYA_STT_MIN_CONFIDENCE", "0.55"))
    except ValueError:
        return 0.55


def _change_pending(db: Session, owner: uuid.UUID, conv: uuid.UUID, today, parsed: maya_nlu.Parsed,
                    last_meta: Optional[dict], lang: str) -> maya_fast.TurnResult:
    """'change it to 600': cancel the card that is waiting and make a new one with the new amount."""
    old_id = (last_meta or {}).get("proposal_id")
    old = db.get(MayaAction, uuid.UUID(old_id)) if old_id else None
    if old is None or old.owner_id != owner or old.status != "proposed" or "amount_paise" not in old.payload:
        return maya_fast.TurnResult(reply=maya_text.clarify(lang, "payment", []), route="clarify", intent="change_pending",
                                    clarification={"slot": "payment", "choices": []})
    args = dict((last_meta or {}).get("args") or {})
    args["amount_rupees"] = parsed.args["amount_rupees"]
    tool = (last_meta or {}).get("tool")
    if tool not in ("propose_cash_transaction", "propose_money_due", "propose_record_repayment"):
        return maya_fast.TurnResult(reply=maya_text.clarify(lang, "payment", []), route="clarify", intent="change_pending",
                                    clarification={"slot": "payment", "choices": []})
    old.status, old.decided_at = "cancelled", datetime.now(timezone.utc)
    ctx = maya_fast.new_context(db, owner, today, conv)
    p = maya_nlu.Parsed((last_meta or {}).get("intent", "add_cash"), tool=tool, args=args, confidence=0.9, route="fast")
    return maya_fast.run_parsed(ctx, p, lang)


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
    if body.conversation_id is not None:
        pass  # a new direct card replaces older waiting ones below
    try:
        res = spec.fn(ctx, parsed)  # type: ignore[union-attr]
    except maya_tools.AmbiguousPerson as exc:
        raise AppError(409, "ambiguous_person", "several people match; ask which one", {"candidates": exc.names})
    except maya_tools.ToolError as exc:
        raise AppError(409, "conflict", str(exc))
    if not ctx.proposals:
        raise AppError(409, "conflict", res.get("message") or "nothing to propose")
    _supersede(db, user.user_id, body.conversation_id, ctx.proposals) if body.conversation_id else None
    db.commit()
    return _action_out(db.get(MayaAction, uuid.UUID(ctx.proposals[0]["id"])))


@router.post("/payment-note", response_model=ActionOut, status_code=201)
def propose_payment_note(body: schemas.PaymentNoteIn, user: CurrentUser = Depends(current_user),
                         db: Session = Depends(get_db)):
    """Maya heard "what was it for?" for one payment (the notification's Maya card): a card to confirm, never a
    silent save. No model involved. Confirm with the normal ``/actions/{id}/confirm``."""
    owner = user.user_id
    if body.transaction_id is not None:
        tx = get_owned(db, Transaction, body.transaction_id, owner, "payment")
    else:
        tx = payment_notes.find_by_event(db, owner, body.event_key or "")
    if body.kind == "name":
        return _propose_payment_name(db, owner, tx, body.text)
    it = payment_notes.interpret(db, owner, body.text)
    label = it.purpose.capitalize() if it.quick_pick else f"“{it.purpose}”"
    payload: dict[str, Any] = {"transaction_id": str(tx.id), "was_amount_paise": tx.amount_paise,
                               "was_date": finance.ist_date(tx.occurred_at).isoformat(),
                               "purpose": it.purpose, "set_purpose": True, "quick_pick": it.quick_pick}
    if it.category is not None and tx.category_id is None:
        payload["category_id"], payload["category_name"] = str(it.category.id), it.category.name
    ctx = maya_tools.MayaContext(db=db, owner_id=owner, evidence=Evidence())
    maya_tools._propose(ctx, "correct_transaction", payload, f"Record this payment as {label}?")
    db.commit()
    return _action_out(db.get(MayaAction, uuid.UUID(ctx.proposals[0]["id"])))


def _propose_payment_name(db: Session, owner: uuid.UUID, tx: Transaction, text: str) -> ActionOut:
    """"Munawar" / "Munawar for food": a card to confirm "Record this as Munawar?" (person, plus purpose if said).

    An existing person under the same name ("shekar garu" = "Shekar") is used as is. A merely SIMILAR one ("shekar"
    vs "Shekar Ad") is never picked silently: ``fields.person_choices`` (max 3) and the summary "Is it Shekar Ad?";
    the card confirms with ``changes: {person_id}`` for a choice, or without changes for "someone new"."""
    name, purpose = payment_notes.split_name_purpose(text)
    payload: dict[str, Any] = {"transaction_id": str(tx.id), "was_amount_paise": tx.amount_paise,
                               "was_date": finance.ist_date(tx.occurred_at).isoformat(),
                               "person_name": name, "set_person": True}
    ranked = person_identity.match_people(db, owner, name)
    exact = [r for r in ranked if r["kind"] == "exact"]
    if len(exact) == 1:
        payload["person_id"], payload["person_name"] = exact[0]["person_id"], exact[0]["display_name"]
        name = exact[0]["display_name"]
    elif ranked and not exact and tx.person_id is None:
        payload["person_choices"] = [{"person_id": r["person_id"], "person_name": r["display_name"]}
                                     for r in ranked[:3]]
    label = name
    if purpose:
        it = payment_notes.interpret(db, owner, purpose)
        payload.update({"purpose": it.purpose, "set_purpose": True, "quick_pick": it.quick_pick})
        if it.category is not None and tx.category_id is None:
            payload["category_id"], payload["category_name"] = str(it.category.id), it.category.name
        label = f"{name} · {it.purpose.capitalize() if it.quick_pick else it.purpose}"
    ctx = maya_tools.MayaContext(db=db, owner_id=owner, evidence=Evidence())
    choices = payload.get("person_choices") or []
    summary = (f"Is it {choices[0]['person_name']}?" if len(choices) == 1
               else f"Is it {' or '.join(c['person_name'] for c in choices)}?" if choices
               else f"Record this payment as {label}?")
    maya_tools._propose(ctx, "correct_transaction", payload, summary)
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


def _guard_voice_confirm(a: MayaAction, body: ConfirmIn) -> None:
    """A spoken 'yes' must be a real, separate, confident answer from the user, never Maya's own voice or the same
    turn that made the card. When in doubt the user taps. Taps always pass this check."""
    if body.source != "voice":
        return
    if a.status == "done":
        return  # an idempotent replay of something already done is handled below
    import os
    try:
        guard_ms = int(os.getenv("MAYA_VOICE_CONFIRM_GUARD_MS", "1500"))
    except ValueError:
        guard_ms = 1500
    too_soon = body.maya_speech_ended_ms_ago is not None and body.maya_speech_ended_ms_ago < guard_ms
    same_turn = body.client_turn_id == (a.payload or {}).get("_turn")
    unsure = body.stt_confidence is not None and body.stt_confidence < 0.8
    if too_soon or same_turn or unsure:
        raise AppError(409, "needs_tap", "please tap Yes on the card to confirm",
                       {"reason": "too_soon" if too_soon else "same_turn" if same_turn else "low_confidence"})


@router.post("/actions/{aid}/confirm", response_model=ActionOut)
def confirm(aid: uuid.UUID, body: ConfirmIn, user: CurrentUser = Depends(current_user),
            db: Session = Depends(get_db)):
    owner = user.user_id
    a = _owned_action(db, owner, aid, lock=True)  # row lock: a double tap waits, then sees "done"
    _guard_voice_confirm(a, body)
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
