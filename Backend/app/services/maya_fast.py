"""Maya's no-model path: run a parsed command through the whitelisted tools and phrase the answer from templates.

Used when :func:`maya_nlu.parse` is confident (``route == "fast"``). Same safety as the model path: tools only,
totals from backend queries (exact paise), mutations only as proposals, every sentence through the amount check.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

from . import ai_assistant, maya_coverage, maya_nlu, maya_text as TX, maya_tools
from .ai_tools import Evidence


@dataclass
class TurnResult:
    reply: str
    citations: list[dict] = field(default_factory=list)
    tools_used: list[str] = field(default_factory=list)
    proposals: list[dict] = field(default_factory=list)
    navigate: Optional[dict] = None
    flags: list[str] = field(default_factory=list)
    llm_ms: float = 0.0
    tool_ms: float = 0.0
    llm_calls: int = 0
    prompt_tokens: int = 0
    output_tokens: int = 0
    route: str = "llm"                    # fast | llm | clarify | local
    intent: str = ""
    clarification: Optional[dict] = None  # {"slot", "choices": [{"label", "value"}]}
    meta: dict = field(default_factory=dict)  # stored with the assistant message for follow-ups
    model: Optional[str] = None
    fallback_reason: Optional[str] = None


def _choices(slot: str, values: list) -> list[dict]:
    out = []
    for v in values:
        if slot == "amount_choice":
            out.append({"label": f"₹{v:,.0f}" if float(v).is_integer() else f"₹{v:,.2f}", "value": v})
        elif slot == "direction":
            out.append({"label": v, "value": "in" if v == "received" else "out"})
        else:
            out.append({"label": str(v), "value": v})
    return out


def clarification_result(slot: str, values: list, lang: str, intent: str, args: Optional[dict] = None,
                         tool: Optional[str] = None) -> TurnResult:
    labels = [c["label"] for c in _choices(slot, values)]
    q = TX.clarify(lang, slot, labels if slot != "heard" else values)
    return TurnResult(reply=q, route="clarify", intent=intent,
                      clarification={"slot": slot, "choices": _choices(slot, values)},
                      meta={"intent": intent, "tool": tool, "args": args or {}, "pending_slot": slot})


def similar_person_result(names: list[str], typed: str, lang: str, parsed: maya_nlu.Parsed) -> TurnResult:
    """"Is it Shekar Ad?" with one button per similar person (max 3) and "Someone new" (keeps the typed name)."""
    choices = [{"label": n, "value": n} for n in names[:3]]
    choices.append({"label": TX.someone_new(lang), "value": {"new": typed}})
    return TurnResult(reply=TX.is_it(lang, names[:3]), route="clarify", intent=parsed.intent,
                      clarification={"slot": "person", "choices": choices},
                      meta={"intent": parsed.intent, "tool": parsed.tool, "args": parsed.args or {},
                            "pending_slot": "person"})


def apply_choice(p: maya_nlu.Parsed, choice: dict) -> maya_nlu.Parsed:
    """The user tapped one of the choices of an earlier clarification."""
    slot, value = choice.get("slot"), choice.get("value")
    args = dict(p.args)
    if slot == "person":
        key = next((k for k in ("person_name", "name", "person") if k in args), "person_name")
        # "Someone new" after "Is it Shekar Ad?": the typed name, as a new person (see ``new_person_choice``)
        args[key] = value.get("new") if isinstance(value, dict) else value
        p.said_person = None  # answered: never asked twice
    elif slot in ("amount", "amount_choice"):
        args["amount_rupees"] = float(value)
    elif slot == "direction":
        args["direction"] = value
        p.tool = "propose_cash_transaction"
    elif slot == "payment":
        args["ref"] = value
    elif slot == "count":
        args["count"] = int(value)
    elif slot == "heard":
        pass
    p.args, p.clarify, p.route = args, None, "fast"
    if p.tool is None and p.intent == "add_cash" and "direction" in args:
        p.tool = "propose_cash_transaction"
    p.confidence = max(p.confidence, 0.9)
    return p


def _tool_error(lang: str, res: dict, parsed: maya_nlu.Parsed) -> Optional[TurnResult]:
    if "error" not in res and not res.get("ambiguous") and res.get("found") is not False:
        return None
    if res.get("ambiguous_choices"):
        return clarification_result("payment", [c["label"] for c in res["ambiguous_choices"]], lang, parsed.intent,
                                    parsed.args, parsed.tool)
    if res.get("ambiguous"):
        names = [c["name"] if isinstance(c, dict) else c for c in res.get("candidates", [])]
        if res.get("similar"):
            return similar_person_result(names, res.get("typed") or "", lang, parsed)
        return clarification_result("person", names, lang, parsed.intent, parsed.args, parsed.tool)
    msg = res.get("error") or res.get("message") or ""
    reply = TX.not_found(lang)
    if "not in your people" in msg:
        reply = msg
    return TurnResult(reply=reply, route="fast", intent=parsed.intent, flags=["tool_error"])


def run_parsed(ctx: maya_tools.MayaContext, parsed: maya_nlu.Parsed, lang: str) -> TurnResult:
    """Execute one parsed command. Caller has checked ``parsed.route == 'fast'`` (or 'local')."""
    intent, tool, args = parsed.intent, parsed.tool, dict(parsed.args)
    if parsed.clarify:
        slot = parsed.clarify["slot"]
        return clarification_result(slot, parsed.clarify.get("choices", []), lang, intent, args, tool)
    if intent == "greeting":
        return TurnResult(reply=TX.greeting(lang), route="local", intent=intent)
    if intent == "payment_request":
        return TurnResult(reply=TX.cannot_pay(lang), route="fast", intent=intent)
    if tool is None:
        return TurnResult(reply=TX.clarify(lang, "unknown", []), route="clarify", intent=intent)
    if parsed.intent == "split":
        args.setdefault("people", [])
    if parsed.said_person and not ctx.new_person and args.get("person_name") \
            and maya_tools.REGISTRY[tool].kind == "propose":
        # "paid shekar 500" when only "Shekar Ad" exists: ask "Is it Shekar Ad?" before any card
        return similar_person_result([args["person_name"]], parsed.said_person, lang, parsed)
    res = maya_tools.run(ctx, tool, args)
    if intent in maya_coverage.INTENTS and "error" not in res:
        kind_state = ((res.get("sources") or {}).get(res.get("kind") or "sms") or {}).get("state")
        if (intent == "bank_limit" and not res.get("banks")) or (intent == "explain_untracked" and
                                                                  res.get("none_selected")) or (
                intent == "tracking_state" and kind_state != "on"):
            ctx.navigate = ctx.navigate or {"screen": "TrackingCheck"}
        reply = maya_coverage.reply(lang, intent, res)
        answer, flags = ai_assistant.check_answer(reply, ctx.evidence, False)
        return TurnResult(reply=answer or TX.not_found(lang), tools_used=list(ctx.evidence.tools_used),
                          navigate=ctx.navigate, flags=flags, tool_ms=ctx.tool_ms, route="fast", intent=intent,
                          meta={"intent": intent, "tool": tool, "args": args})
    err = _tool_error(lang, res, parsed)
    if err:
        return err
    key = parsed.period
    kind = maya_tools.REGISTRY[tool].kind
    if kind == "propose":
        reply = TX.proposal_made(lang)
    elif kind == "nav":
        reply = TX.opening(lang)
    elif intent == "spend_total":
        reply = TX.spend_total(lang, res, key)
    elif intent == "received_total":
        reply = TX.received_total(lang, res, key)
    elif intent == "savings":
        reply = TX.savings(lang, res, key)
    elif intent == "who_owes":
        reply = TX.who_owes(lang, res, args.get("direction"))
    elif intent == "person_total":
        reply = TX.person_total(lang, res, parsed.focus)
    elif intent == "spend_by_category":
        reply = TX.by_category(lang, res, key)
    elif intent == "category_spend":
        reply = TX.category_total(lang, res, key, args.get("category", ""))
    elif intent in ("needs_review", "identify_tx"):
        reply = TX.review_list(lang, res)
        ctx.navigate = ctx.navigate or {"screen": "Review"}
    elif intent in ("list_payments", "filtered_total", "person_history"):
        reply = TX.filtered_total(lang, res, parsed.focus or "both", key)
    elif intent == "compare_months":
        reply = TX.compare(lang, res)
    elif intent == "split":
        sh = res.get("shares") or []
        reply = (f"Each share is {sh[0]['share']}." if lang == "en" else
                 f"ఒక్కొక్కరికి {sh[0]['share']}." if lang == "te" else f"हर किसी का हिस्सा {sh[0]['share']}.") \
            if sh and all(s.get("share") == sh[0].get("share") for s in sh) else TX.done(lang)
    else:
        reply = TX.done(lang)
    answer, flags = ai_assistant.check_answer(reply, ctx.evidence, False)
    meta = {"intent": intent, "tool": tool, "args": args, "period": key, "focus": parsed.focus,
            "proposal_id": ctx.proposals[0]["id"] if ctx.proposals else None}
    return TurnResult(reply=answer or TX.not_found(lang), citations=ai_assistant.pick_citations(ctx.evidence, answer),
                      tools_used=list(ctx.evidence.tools_used), proposals=ctx.proposals, navigate=ctx.navigate,
                      flags=flags, tool_ms=ctx.tool_ms, route="fast", intent=intent, meta=meta,
                      llm_ms=0.0, llm_calls=0)


def new_person_choice(choice: Optional[dict]) -> Optional[str]:
    """The name the user chose to keep as "someone new" (a person-choice tap), else None."""
    if not choice or choice.get("slot") != "person" or not isinstance(choice.get("value"), dict):
        return None
    v = choice["value"].get("new")
    return v.strip()[:100] if isinstance(v, str) and v.strip() else None


def new_context(db, owner_id, today, conversation_id=None, capture_state=None) -> maya_tools.MayaContext:
    return maya_tools.MayaContext(db=db, owner_id=owner_id, evidence=Evidence(), include_notes=True, today=today,
                                  wrap_untrusted=True, conversation_id=conversation_id, capture_state=capture_state)
