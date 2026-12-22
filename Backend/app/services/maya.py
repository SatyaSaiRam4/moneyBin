"""Maya: the voice-first money assistant (backend half).

Pipeline for one user turn (the app handles speech, simple local commands and speaking the reply):

1. Minimal context: only the last ``MAYA_HISTORY_TURNS`` messages of the CURRENT conversation are sent,
   and only if the conversation was active within ``MAYA_IDLE_MINUTES`` (otherwise a new session starts).
   Never the full history, never raw transactions: the model gets data only through tool results.
2. Gemini function calling over the whitelisted, schema-validated registry in :mod:`maya_tools`.
   Free text from alerts / imports / notes is wrapped as ``⟦data: …⟧`` and the system prompt says it is
   data, never instructions.
3. Totals come only from tools; the answer goes through the same amount/purpose post-check as Ask.
4. Mutations are proposals the user must confirm; Maya never initiates payments.
5. Overall deadline (``MAYA_DEADLINE_S``) so the app's request never outlives the server's work.

Env: ``MAYA_PROVIDER`` (``gemini`` default, ``off`` disables), ``GEMINI_*`` (see gemini.py),
``AI_DAILY_LIMIT`` (requests/day, shared with Ask), ``MAYA_DAILY_TOKEN_LIMIT`` (tokens/day),
``MAYA_HISTORY_TURNS``, ``MAYA_IDLE_MINUTES``, ``MAYA_DEADLINE_S``.
"""

from __future__ import annotations

import logging
import os
import time
import uuid
from typing import Any, Optional

from sqlalchemy.orm import Session

from . import ai_assistant, finance, gemini, maya_fast, maya_nlu, maya_text as TX, maya_tools
from .ai_tools import DATA_CLOSE, DATA_OPEN, Evidence, mask_sensitive, nice_date, untrusted
from .gemini import GeminiClient, GeminiError
from ..models import Transaction

log = logging.getLogger("moneytrack.maya")

MAX_TOOL_ROUNDS = 4
LANG_NAMES = TX.LANG_NAMES
TurnResult = maya_fast.TurnResult

OFFLINE_COMMANDS = [
    "How much did I spend today?", "How much did I spend yesterday?", "Which payments need review?",
    "I paid 200 cash for vegetables", "Open People", "Privacy mode on", "Change language to Telugu",
]

FALLBACK_TEXT = {k: TX.ERRORS[k][0] for k in TX.ERRORS}  # English; use TX.error_text(lang, reason) for te / hi


def _int_env(name: str, default: int, lo: int = 1) -> int:
    try:
        return max(lo, int(os.getenv(name, "").strip() or default))
    except ValueError:
        return default


def provider() -> str:
    return (os.getenv("MAYA_PROVIDER", "").strip().lower() or "gemini")


def history_turns() -> int:
    return _int_env("MAYA_HISTORY_TURNS", 6, 0)


def idle_minutes() -> int:
    return _int_env("MAYA_IDLE_MINUTES", 15)


def token_limit() -> int:
    return _int_env("MAYA_DAILY_TOKEN_LIMIT", 200_000)


def deadline_s() -> float:
    return float(_int_env("MAYA_DEADLINE_S", 25, 5))


def get_client() -> Optional[GeminiClient]:
    if provider() != "gemini":
        return None
    return gemini.get_client()


SYSTEM_PROMPT = TX.SYSTEM_PROMPT


def describe_context_tx(ctx: maya_tools.MayaContext, tx: Transaction) -> str:
    """Short, wrapped description of the payment the user opened Maya from ("Ask Maya about this payment")."""
    view = maya_tools.tx_view(ctx, tx)
    purpose = view["purpose"]
    return (f"The user opened Maya from payment {view['ref']}: {view['direction']} {view['amount']} on "
            f"{nice_date(finance.ist_date(tx.occurred_at))}, counterparty {view['counterparty']}, "
            f"purpose {purpose}. Use ref {view['ref']} for this payment.")


def run_turn(db: Session, owner_id: uuid.UUID, text: str, client: GeminiClient, *,
             history: Optional[list[tuple[str, str]]] = None, lang: str = "en",
             conversation_id: Optional[uuid.UUID] = None, context_tx: Optional[Transaction] = None,
             deadline: Optional[float] = None, last_meta: Optional[dict] = None,
             capture_state: Optional[dict] = None) -> TurnResult:
    """Run the tool-calling loop for one turn. Raises GeminiError when the model is unusable."""
    start = time.perf_counter()
    budget = deadline if deadline is not None else deadline_s()
    today = finance.today_ist()
    purpose_q = bool(ai_assistant.PURPOSE_Q_RE.search(text))
    evidence = Evidence()
    ctx = maya_tools.MayaContext(db=db, owner_id=owner_id, evidence=evidence, include_notes=True, today=today,
                                 wrap_untrusted=True, conversation_id=conversation_id, capture_state=capture_state)
    for role, msg in history or []:
        if role == "assistant":
            for m in ai_assistant.AMOUNT_RE.finditer(msg):
                p = ai_assistant._to_paise(m.group(1))
                if p is not None:
                    evidence.amounts.add(abs(p))
    system = SYSTEM_PROMPT.format(today=today.isoformat(), language=LANG_NAMES.get(lang, "English"),
                                  open=DATA_OPEN.strip(), close=DATA_CLOSE)
    contents: list[dict] = [{"role": "user" if r == "user" else "model", "parts": [{"text": t}]}
                            for r, t in (history or [])]
    user_text = mask_sensitive(text.strip()) or ""
    if context_tx is not None:
        user_text = f"[{describe_context_tx(ctx, context_tx)}]\n{user_text}"
    if last_meta and last_meta.get("intent"):
        # no figures, only what the last answer was about, so "and last month?" / "only Union Bank" resolve
        hint = {k: v for k, v in last_meta.items() if k in ("intent", "tool", "period") and v}
        hint["filters"] = {k: v for k, v in (last_meta.get("args") or {}).items()
                           if k in ("from", "to", "account", "app", "category", "person", "name", "direction")}
        user_text = f"[Context of the previous answer: {hint}]\n{user_text}"
    contents.append({"role": "user", "parts": [{"text": user_text}]})
    decls = maya_tools.declarations()

    final_text = ""
    llm_ms = 0.0
    for round_no in range(MAX_TOOL_ROUNDS + 1):
        remaining = budget - (time.perf_counter() - start)
        if remaining <= 1:
            raise GeminiError("deadline")
        allow_tools = round_no < MAX_TOOL_ROUNDS
        t0 = time.perf_counter()
        content = client.generate(contents=contents, system_instruction=system,
                                  tools=decls if allow_tools else None, timeout=remaining)
        llm_ms += (time.perf_counter() - t0) * 1000
        parts = content.get("parts") or []
        calls = [p["functionCall"] for p in parts if isinstance(p, dict) and p.get("functionCall")]
        if not calls or not allow_tools:
            final_text = "".join(p.get("text", "") for p in parts
                                 if isinstance(p, dict) and not p.get("thought")).strip()
            break
        contents.append(content)
        responses = []
        for call in calls:
            result = maya_tools.run(ctx, str(call.get("name")), call.get("args") or {})
            fr: dict[str, Any] = {"name": call.get("name"), "response": {"result": result}}
            if call.get("id"):
                fr["id"] = call["id"]
            responses.append({"functionResponse": fr})
        contents.append({"role": "user", "parts": responses})

    if not final_text:
        if ctx.proposals:
            final_text = "Please check the card below and tap Yes if it is right."
        elif ctx.navigate:
            final_text = "Opening it now."
        elif not evidence.tools_used:
            raise GeminiError("no answer text")
        else:
            final_text = "I looked through your records but couldn't put together a clear answer. Try rephrasing."
    answer, flags = ai_assistant.check_answer(final_text, evidence, purpose_q)
    # never echo the data markers back to the user
    answer = answer.replace(DATA_OPEN, "").replace(DATA_CLOSE, "")
    if not answer:
        answer = "I couldn't find a verified answer in your records. Try asking with a person, category or month."
    usage = client.usage
    first_tool = evidence.tools_used[0] if evidence.tools_used else None
    return TurnResult(reply=answer, citations=ai_assistant.pick_citations(evidence, answer),
                      tools_used=list(evidence.tools_used), proposals=ctx.proposals, navigate=ctx.navigate,
                      flags=flags, llm_ms=llm_ms, tool_ms=ctx.tool_ms, llm_calls=usage.get("calls", 0),
                      prompt_tokens=usage.get("prompt_tokens", 0), output_tokens=usage.get("output_tokens", 0),
                      route="llm", intent="llm", model=client.model,
                      meta={"intent": "llm", "tool": first_tool, "proposal_id":
                            ctx.proposals[0]["id"] if ctx.proposals else None})


# ------------------------------------------------------------------ model choice (cheap vs strong) and fallback
def choose_model(parsed: maya_nlu.Parsed, text: str, has_context: bool) -> str:
    """Simple chat / how-to questions go to the cheap model; anything that needs tools, several steps or a follow-up
    goes to the stronger one. Both come from env (MAYA_MODEL_FAST / MAYA_MODEL)."""
    simple = parsed.intent in ("general", "explain") and not has_context and len(text.split()) <= 14 \
        and not any(ch.isdigit() for ch in text)
    return gemini.maya_fast_model_name() if simple else gemini.maya_model_name()


def run_llm(db: Session, owner_id: uuid.UUID, text: str, *, parsed: maya_nlu.Parsed, history, lang: str,
            conversation_id, context_tx, last_meta: Optional[dict],
            capture_state: Optional[dict] = None) -> tuple[TurnResult, list[GeminiClient]]:
    """Run the model path with the routed model; on a model failure try the other tier once. Returns the result and
    every client used (for token accounting). Raises GeminiError when both fail."""
    primary = choose_model(parsed, text, bool(history))
    other = gemini.maya_model_name() if primary == gemini.maya_fast_model_name() else gemini.maya_fast_model_name()
    clients: list[GeminiClient] = []
    start = time.perf_counter()
    last_exc: Optional[GeminiError] = None
    for i, model in enumerate([primary] + ([other] if other != primary else [])):
        client = gemini.get_client(model) if provider() == "gemini" else None
        if client is None:
            raise GeminiError("no client")
        clients.append(client)
        remaining = deadline_s() - (time.perf_counter() - start)
        if remaining <= 2:
            raise GeminiError("deadline")
        try:
            res = run_turn(db, owner_id, text, client, history=history, lang=lang, conversation_id=conversation_id,
                           context_tx=context_tx, deadline=remaining, last_meta=last_meta,
                           capture_state=capture_state)
            if i:
                res.fallback_reason = "model_fallback"
            return res, clients
        except GeminiError as exc:
            last_exc = exc
            db.rollback()
            if str(exc) == "deadline":
                break
            log.warning("maya model failed model=%s reason=%s", model, exc)
    raise last_exc or GeminiError("failed")


__all__ = ["run_turn", "run_llm", "choose_model", "TurnResult", "OFFLINE_COMMANDS", "FALLBACK_TEXT", "get_client",
           "untrusted"]
