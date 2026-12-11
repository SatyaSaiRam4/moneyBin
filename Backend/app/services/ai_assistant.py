"""Ask MoneyTrack: Gemini function-calling loop + evidence post-checks + deterministic insights.

The model only chooses which read-only tools to call and phrases the answer. All money is
computed by the tools (``ai_tools``). After the model answers we verify it:

- every ₹ amount in the answer must appear in tool data (else the sentence is removed),
- "paid X for <purpose>" claims must use words present in tool data (else removed),
- when the question is about purpose and a payment's purpose is not recorded, the answer must
  say it is unknown (added deterministically if the model did not),
- UPI IDs / phone numbers are masked in the final text.
"""

from __future__ import annotations

import re
import uuid
from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import Category, Obligation, Person, RecurringItem, Transaction
from . import ai_tools, analytics, finance
from .ai_tools import Evidence, ToolContext, inr, mask_sensitive
from .common import obligation_outstanding
from .gemini import GeminiClient, GeminiError

MAX_TOOL_ROUNDS = 5
HISTORY_TURNS = 6
MAX_CITATIONS = 8
DISCLAIMER = ("Answers use only your MoneyTrack records and may be incomplete. Tap a citation to check. "
              "Not financial advice.")

PURPOSE_Q_RE = re.compile(
    r"\b(why|what\s+for|for\s+what|purpose|reason|note|notes|what\s+did\s+i\s+(pay|send|give|transfer|spend)"
    r"|what\s+was\s+.*\s+for|paid\s+.*\s+for)\b", re.I)

SYSTEM_PROMPT = """You are MoneyTrack's read-only money assistant for a user in India. Today is {today} (Asia/Kolkata).

Hard rules:
1. Use ONLY facts returned by the tools. Call tools for every money question; never rely on memory or guesses.
2. NEVER do arithmetic on money. Quote amounts exactly as the tools' preformatted strings (e.g. "₹1,23,456").
   If a total you need is not returned by a tool, call a tool with the right date range instead.
3. A payment's purpose is only what the tool's "purpose" field says. If it is "unknown (not recorded)", say the
   purpose is unknown / not recorded and offer to help the user add a note. Never invent or infer a purpose.
4. Money sent to a person is NOT debt. Who owes whom comes only from they_owe_you / you_owe_them / obligations.
5. If a person match is ambiguous, ask which person they mean (list the candidate names). If nothing is found, say so.
6. You cannot change any data. If asked to edit, tell the user where in the app to do it.
7. Resolve relative dates ("this month", "in November", "last week") to YYYY-MM-DD ranges using today's date.
   A month name without a year means its most recent occurrence not after today.
8. Be brief: 1-4 short sentences, plain text, no markdown tables. Mention transaction refs like T1 only if useful.
"""


# ---------------- post-checks (pure) ----------------
AMOUNT_RE = re.compile(r"(?:₹|\bRs\.?\s?|\bINR\s?)\s?(-?\d[\d,]*(?:\.\d{1,2})?)", re.I)
SENTENCE_RE = re.compile(r"(?<=[a-z0-9)\]%][.!?])\s+(?=[A-Z\"'(₹])")
PURPOSE_CLAIM_RE = re.compile(
    r"\b(?:paid|pay|sent|send|transferred|spent|gave|given|payment|payments)\b[^.!?]*?\bfor\s+(?:the\s+|a\s+|an\s+|"
    r"his\s+|her\s+|their\s+|your\s+|some\s+)?([a-z][a-z-]+)", re.I)
PURPOSE_STOPWORDS = {
    "this", "that", "these", "those", "it", "them", "you", "him", "her", "me", "us", "each", "all", "total",
    "period", "month", "week", "year", "day", "today", "yesterday", "now", "which", "what", "more", "less",
    "january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
    "november", "december", "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
    "last", "next", "same", "rs", "inr", "one", "two", "three", "several", "multiple", "various", "both",
    "unknown", "unrecorded", "no", "an", "any", "something", "reasons", "purpose", "purposes",
}
UNKNOWN_WORDS_RE = re.compile(r"\b(unknown|not recorded|isn't recorded|wasn't recorded|no purpose|not known)\b", re.I)


def _to_paise(raw: str) -> Optional[int]:
    try:
        return int(round(float(raw.replace(",", "")) * 100))
    except ValueError:
        return None


def amount_supported(paise: int, evidence: set[int]) -> bool:
    paise = abs(paise)
    return any(abs(paise - e) < 100 for e in evidence)  # allow rounding to whole rupees


def check_answer(answer: str, evidence: Evidence, purpose_question: bool) -> tuple[str, list[str]]:
    """Return (clean_answer, flags). Removes sentences with unverifiable amounts or purposes."""
    flags: list[str] = []
    kept: list[str] = []
    for sentence in SENTENCE_RE.split(answer.strip()):
        if not sentence:
            continue
        bad_amount = False
        for m in AMOUNT_RE.finditer(sentence):
            p = _to_paise(m.group(1))
            if p is not None and not amount_supported(p, evidence.amounts):
                bad_amount = True
        cut_at: Optional[int] = None
        for m in PURPOSE_CLAIM_RE.finditer(sentence):
            word = m.group(1).lower()
            if word in PURPOSE_STOPWORDS or word in evidence.vocab:
                continue
            stem = word.rstrip("s")
            if stem in evidence.vocab or any(v.startswith(stem) for v in evidence.vocab if len(stem) >= 4):
                continue
            # unsupported purpose: drop the " for <purpose> ..." clause, keep the verified rest
            clause = sentence.rfind(" for ", 0, m.end(1))
            cut_at = clause if cut_at is None else min(cut_at, clause)
        if bad_amount:
            flags.append("unverified_amount")
            continue
        if cut_at is not None:
            flags.append("unverified_purpose")
            sentence = sentence[:cut_at].rstrip(" ,;:") + "."
            if len(sentence.split()) < 3:
                continue
        kept.append(sentence)
    text = " ".join(kept).strip()
    if "unverified_amount" in flags:
        text = (text + " " if text else "") + "I left out a figure I couldn't verify against your records."
    if "unverified_purpose" in flags and not (purpose_question and evidence.unknown_purpose):
        text = (text + " " if text else "") + ("I couldn't find a recorded purpose for some of these payments, so "
                                               "their purpose is unknown.")
    if purpose_question and evidence.unknown_purpose and not UNKNOWN_WORDS_RE.search(text):
        u = evidence.unknown_purpose
        first = u[0]
        more = f" and {len(u) - 1} other payment(s)" if len(u) > 1 else ""
        text = (text + " " if text else "") + (
            f"The purpose of {inr(first['amount_paise'])} with {first['who']} on {first['date']}{more} is not "
            f"recorded, so it's unknown. Would you like to add a note to it?")
        flags.append("unknown_purpose_added")
    return mask_sensitive(text) or "", flags


def pick_citations(evidence: Evidence, answer: str) -> list[dict]:
    cites = list(evidence.citations.values())
    mentioned = {p for m in AMOUNT_RE.finditer(answer) if (p := _to_paise(m.group(1))) is not None}
    unknown_ids = {u["id"] for u in evidence.unknown_purpose}

    def rank(c: dict) -> tuple[int, int]:
        hit = c.get("amount_paise") is not None and amount_supported(c["amount_paise"], mentioned) \
            if mentioned else False
        order = {"person": 0, "summary": 1, "transaction": 2}[c["type"]]
        return (0 if hit or c.get("id") in unknown_ids else 1, order)

    out = sorted(cites, key=rank)[:MAX_CITATIONS]
    return [{k: v for k, v in c.items() if v is not None} for c in out]


# ---------------- the loop ----------------
def _history_contents(history: list[tuple[str, str]]) -> list[dict]:
    return [{"role": "user" if role == "user" else "model", "parts": [{"text": text}]} for role, text in history]


def ask(db: Session, owner_id: uuid.UUID, question: str, client: GeminiClient,
        history: Optional[list[tuple[str, str]]] = None) -> dict[str, Any]:
    """Run the tool-calling loop. Raises GeminiError when the model is unusable."""
    today = finance.today_ist()
    purpose_q = bool(PURPOSE_Q_RE.search(question))
    evidence = Evidence()
    ctx = ToolContext(db=db, owner_id=owner_id, evidence=evidence, include_notes=purpose_q, today=today)
    for role, text in history or []:
        if role == "assistant":  # previously verified answers may be referred to again
            for m in AMOUNT_RE.finditer(text):
                p = _to_paise(m.group(1))
                if p is not None:
                    evidence.amounts.add(abs(p))
    system = SYSTEM_PROMPT.format(today=today.isoformat())
    contents = _history_contents(history or [])
    contents.append({"role": "user", "parts": [{"text": mask_sensitive(question.strip())}]})
    decls = ai_tools.declarations()

    final_text = ""
    for round_no in range(MAX_TOOL_ROUNDS + 1):
        allow_tools = round_no < MAX_TOOL_ROUNDS
        content = client.generate(contents=contents, system_instruction=system,
                                  tools=decls if allow_tools else None)
        parts = content.get("parts") or []
        calls = [p["functionCall"] for p in parts if isinstance(p, dict) and p.get("functionCall")]
        if not calls or not allow_tools:
            final_text = "".join(p.get("text", "") for p in parts
                                 if isinstance(p, dict) and not p.get("thought")).strip()
            break
        contents.append(content)  # echo the model turn verbatim (keeps thought signatures)
        responses = []
        for call in calls:
            result = ai_tools.run_tool(ctx, str(call.get("name")), call.get("args") or {})
            fr: dict[str, Any] = {"name": call.get("name"), "response": {"result": result}}
            if call.get("id"):
                fr["id"] = call["id"]
            responses.append({"functionResponse": fr})
        contents.append({"role": "user", "parts": responses})

    if not final_text:
        if not evidence.tools_used:
            raise GeminiError("no answer text")
        final_text = "I looked through your records but couldn't put together a clear answer. Try rephrasing."
    answer, flags = check_answer(final_text, evidence, purpose_q)
    if not answer:
        answer = "I couldn't find a verified answer in your records. Try asking with a person, category or month."
    return {
        "answer": answer,
        "citations": pick_citations(evidence, answer),
        "tools_used": list(evidence.tools_used),
        "flags": flags,
        "disclaimer": DISCLAIMER,
    }


# ---------------- suggestions ----------------
STATIC_SUGGESTIONS = [
    "How much did I spend on food this month?",
    "Who owes me money right now?",
    "How much can I safely spend per day?",
    "Am I over any budget?",
    "What are my upcoming bills?",
]


def suggestions(db: Session, owner_id: uuid.UUID, today: Optional[date] = None) -> list[str]:
    today = today or finance.today_ist()
    out: list[str] = []
    debtor = db.execute(select(Obligation).where(
        Obligation.owner_id == owner_id, Obligation.direction == "receivable",
        Obligation.state.in_(finance.ACTIVE_OBLIGATION_STATES)).order_by(Obligation.opened_at.desc())
    ).unique().scalars().first()
    if debtor is not None:
        out.append(f"How much does {debtor.person.display_name} owe me?")
    top = db.execute(
        select(Person.display_name, func.count(Transaction.id).label("n"))
        .join(Transaction, Transaction.person_id == Person.id)
        .where(Person.owner_id == owner_id, Transaction.owner_id == owner_id, Transaction.direction == "out")
        .group_by(Person.id, Person.display_name).order_by(func.count(Transaction.id).desc()).limit(2)
    ).all()
    last_month = (today.replace(day=1) - timedelta(days=1)).strftime("%B")
    for name, _ in top:
        q = f"What did I pay {name} for in {last_month}?"
        if q not in out:
            out.append(q)
            break
    out.extend(s for s in STATIC_SUGGESTIONS if s not in out)
    return out[:6]


# ---------------- deterministic insights (no LLM) ----------------
def insights(db: Session, owner_id: uuid.UUID, today: Optional[date] = None) -> list[dict]:
    today = today or finance.today_ist()
    cards: list[dict] = []
    m_start, m_end = finance.month_bounds(today.year, today.month)
    txs = analytics.counting_transactions(db, owner_id, m_start, finance.ist_day_start_utc(today + timedelta(days=1)))
    spent = finance.total_expense(txs)
    prev_last = today.replace(day=1) - timedelta(days=1)
    prev_day = min(today.day, prev_last.day)
    p_start, _ = finance.month_bounds(prev_last.year, prev_last.month)
    p_end = finance.ist_day_start_utc(prev_last.replace(day=prev_day) + timedelta(days=1))
    prev_spent = finance.total_expense(analytics.counting_transactions(db, owner_id, p_start, p_end))
    month = today.strftime("%B")
    if spent or prev_spent:
        if prev_spent > 0:
            pct = round(abs(spent - prev_spent) * 100 / prev_spent)
            more = spent > prev_spent
            body = (f"{inr(spent)} spent in {month} so far — {pct}% {'more' if more else 'less'} than "
                    f"{inr(prev_spent)} by day {prev_day} of {prev_last.strftime('%B')}.")
            tone = "warning" if more and pct >= 10 else "positive" if not more else "neutral"
        else:
            body = f"{inr(spent)} spent in {month} so far. Nothing was spent by this point last month."
            tone = "neutral"
        cards.append({"id": "spend_change", "kind": "spend_change", "title": "Spending pace", "body": body,
                      "amount_paise": spent, "tone": tone, "action": {"type": "reports"}})

    cat_totals: dict[Optional[uuid.UUID], int] = defaultdict(int)
    for t in txs:
        for cid, amt in analytics.expense_by_category(t):
            cat_totals[cid] += amt
    positive = [(cid, v) for cid, v in cat_totals.items() if v > 0]
    if positive and spent > 0:
        cid, v = max(positive, key=lambda x: x[1])
        name = "Uncategorized"
        if cid:
            cat = db.get(Category, cid)
            name = cat.name if cat else name
        share = round(v * 100 / spent)
        cards.append({"id": "top_category", "kind": "top_category", "title": f"Biggest category: {name}",
                      "body": f"{inr(v)} on {name} this month — {share}% of your spending.",
                      "amount_paise": v, "tone": "neutral",
                      "action": {"type": "category", "id": str(cid) if cid else None}})

    horizon = today + timedelta(days=7)
    bills = db.execute(select(RecurringItem).where(
        RecurringItem.owner_id == owner_id, RecurringItem.active.is_(True),
        RecurringItem.next_due >= today, RecurringItem.next_due <= horizon).order_by(RecurringItem.next_due)
    ).scalars().all()
    payables = [o for o in db.execute(select(Obligation).where(
        Obligation.owner_id == owner_id, Obligation.direction == "payable",
        Obligation.state.in_(finance.ACTIVE_OBLIGATION_STATES), Obligation.due_date.is_not(None),
        Obligation.due_date <= today + timedelta(days=14))).unique().scalars()]
    if bills or payables:
        total = sum(b.amount_paise for b in bills) + sum(obligation_outstanding(o) for o in payables)
        first = bills[0] if bills else None
        detail = (f"Next: {first.name} on {ai_tools.nice_date(first.next_due)}." if first
                  else f"Next: {payables[0].person.display_name} on {ai_tools.nice_date(payables[0].due_date)}.")
        n = len(bills) + len(payables)
        cards.append({"id": "upcoming_dues", "kind": "upcoming_dues", "title": "Upcoming dues",
                      "body": f"{n} due soon, {inr(total)} in total. {detail}", "amount_paise": total,
                      "tone": "warning", "action": {"type": "plan"}})

    recv: dict[uuid.UUID, int] = defaultdict(int)
    names: dict[uuid.UUID, str] = {}
    for o in db.execute(select(Obligation).where(
            Obligation.owner_id == owner_id, Obligation.direction == "receivable",
            Obligation.state.in_(finance.ACTIVE_OBLIGATION_STATES))).unique().scalars():
        out = obligation_outstanding(o)
        if out > 0:
            recv[o.person_id] += out
            names[o.person_id] = o.person.display_name
    if recv:
        total = sum(recv.values())
        pid, top = max(recv.items(), key=lambda x: x[1])
        others = len(recv) - 1
        tail = f" and {others} other{'s' if others > 1 else ''}" if others else ""
        cards.append({"id": "owed_to_you", "kind": "owed_to_you", "title": "Owed to you",
                      "body": f"{inr(total)} outstanding — {names[pid]} owes {inr(top)}{tail}.",
                      "amount_paise": total, "tone": "neutral", "action": {"type": "person", "id": str(pid)}})

    missing = [t for t in txs if t.kind == "unclassified" and t.direction == "out" and not t.note]
    if missing:
        cards.append({"id": "missing_purpose", "kind": "missing_purpose", "title": "Purpose not recorded",
                      "body": f"{len(missing)} payment{'s' if len(missing) > 1 else ''} this month "
                              f"({inr(sum(t.amount_paise for t in missing))}) have no purpose. Add one so you can "
                              f"find them later.",
                      "amount_paise": sum(t.amount_paise for t in missing), "tone": "neutral",
                      "action": {"type": "review"}})
    return cards[:5]
