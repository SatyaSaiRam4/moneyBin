"""``What was it for?`` notes on one payment: from the phone's notification (typed), from Maya (spoken), or
sent with the captured event itself.

Free text goes through the same matching the rest of the app uses: a quick-pick purpose (Food, Rent, ... in
English / Telugu / Hindi), then one of the user's own categories by name, else the text stays as the
payment's purpose. Everything is keyed to ONE stored transaction, so a note can never land on another payment.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from typing import Optional

from sqlalchemy import select, update as sa_update
from sqlalchemy.orm import Session

from ..errors import not_found, validation_error
from ..models import Category, Notification, PendingQuestion, SourceEvent, Transaction
from . import finance
from .ai_tools import match_category
from .common import audit
from .questions import MAX_PURPOSE, PURPOSES

# a few everyday words per quick-pick (English / Telugu / Hindi, plain forms and common spellings)
SYNONYMS: dict[str, tuple[str, ...]] = {
    "food": ("food", "lunch", "dinner", "breakfast", "tiffin", "snack", "snacks", "tea", "coffee", "meal",
             "restaurant", "swiggy", "zomato", "biryani", "భోజనం", "టిఫిన్", "టీ", "కాఫీ", "ఫుడ్", "खाना", "नाश्ता",
             "चाय", "भोजन", "फूड"),
    "groceries": ("groceries", "grocery", "vegetables", "veggies", "milk", "kirana", "కిరాణా", "కూరగాయలు", "పాలు",
                  "सब्ज़ी", "सब्जी", "राशन", "दूध", "किराना"),
    "rent": ("rent", "house rent", "అద్దె", "किराया"),
    "bills": ("bill", "bills", "electricity", "recharge", "current bill", "water bill", "wifi", "బిల్లు",
              "కరెంట్", "రీఛార్జ్", "बिल", "बिजली", "रिचार्ज"),
    "travel": ("travel", "petrol", "diesel", "fuel", "auto", "cab", "uber", "ola", "bus", "train", "ticket",
               "ప్రయాణం", "పెట్రోల్", "ఆటో", "यात्रा", "पेट्रोल", "टिकट"),
    "shopping": ("shopping", "clothes", "amazon", "flipkart", "షాపింగ్", "బట్టలు", "शॉपिंग", "कपड़े"),
    "medical": ("medical", "medicine", "medicines", "doctor", "hospital", "pharmacy", "మందులు", "డాక్టర్",
                "ఆసుపత్రి", "दवा", "दवाई", "डॉक्टर", "अस्पताल"),
    "gift": ("gift", "present", "birthday", "బహుమతి", "గిఫ్ట్", "तोहफा", "गिफ्ट", "उपहार"),
    "loan": ("loan", "lent", "borrowed", "అప్పు", "ఋణం", "उधार", "कर्ज", "लोन"),
    "repayment": ("repayment", "repaid", "returned", "paid back", "తిరిగి", "वापस"),
    "salary": ("salary", "pay", "wages", "జీతం", "वेतन", "सैलरी", "तनख्वाह"),
    "family": ("family", "home", "mom", "dad", "parents", "కుటుంబం", "ఇంటికి", "परिवार", "घर"),
}


@dataclass
class Interpreted:
    purpose: str                       # quick-pick key ("food") or the user's own words
    quick_pick: bool
    category: Optional[Category] = None


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s\u0900-\u097f\u0c00-\u0c7f]", " ", text or "")).strip().lower()


def clean(text: Optional[str]) -> str:
    t = re.sub(r"\s+", " ", (text or "").strip())
    if not t:
        raise validation_error("say what the payment was for, or skip")
    return t[:MAX_PURPOSE]


def _quick_pick(n: str) -> Optional[str]:
    words = set(n.split())
    for key in PURPOSES:
        if n == key:
            return key
        for w in SYNONYMS.get(key, ()):
            if n == w or (w.isascii() and " " not in w and w in words) or (not w.isascii() and w in n):
                return key
    return None


def interpret(db: Session, owner: uuid.UUID, text: str) -> Interpreted:
    t = clean(text)
    key = _quick_pick(_norm(t))
    cats = list(db.execute(select(Category).where(Category.owner_id == owner)).scalars())
    if key is not None:
        return Interpreted(key, True, match_category(cats, key) if key != "other" else None)
    return Interpreted(t, False, match_category(cats, t))


# --- name + purpose from one sentence. KEEP IN SYNC with moneybin/src/quickpay/cardLogic.ts (splitNamePurpose) and
# android .../quickpay/NameParse.kt: the three share tests/data/name_split_corpus.json (byte-identical copies).
_LEAD_PATTERNS = (
    r"^(?:i\s+)?(?:paid|sent|gave)(?:\s+money)?(?:\s+to)?\s+",
    r"^(?:i\s+)?(?:received|got)(?:\s+money)?(?:\s+from)?\s+",
    r"^(?:it\s+was|it's|its|this\s+is|this\s+was|that\s+was)(?:\s+(?:from|to|by))?\s+",
    r"^(?:from|to|by)\s+",
    r"^(?:నేను|ఇది|మైనే|मैंने|ये|यह|वो)\s+",
)
_LEAD_RES = [re.compile(p, re.I) for p in _LEAD_PATTERNS]
_TRAIL_VERB = re.compile(r"\s+(?:ఇచ్చాను|పంపాను|చెల్లించాను|दिया|दिए|दिये|भेजा|भेजे)$")
_ARTICLES = re.compile(r"^(?:the|a|an|my|some|his|her|our|your)\s+", re.I)
_EN_MARKERS = {"for", "about", "regarding"}
_POSTPOS = {"కి", "కు", "ను", "को", "से", "ने", "ki", "ko"}
# "Shekhar sent on rupee": a verb of giving / receiving AFTER the name ends the name; the words after it are dropped
# unless they hold a purpose marker ("for X" / కోసం / के लिए).
_VERBS = {"sent", "send", "sends", "paid", "pays", "pay", "gave", "give", "gives", "transferred", "transfer",
          "received", "got", "పంపాడు", "పంపింది", "ఇచ్చాడు", "ఇచ్చింది", "ఇచ్చాను", "పంపాను", "చెల్లించాను",
          "भेजा", "भेजे", "दिया", "दिए", "दिये"}
_AUX = {"has", "have", "had"}
_PAY_BRANDS = {"amazon", "google", "phone", "samsung", "apple", "airtel", "jio", "whatsapp", "bhim", "mobikwik"}
# amounts are never part of a name or a purpose: 500, ₹500, rs.500, 500/-, "one rupee", "500 rs", "on rupee"
_AMOUNT_RE = re.compile(r"^(?:₹|rs\.?|inr)?[0-9][0-9,]*(?:\.[0-9]+)?(?:/-|rs\.?|₹)?$")
_AMOUNT_WORDS = {"₹", "rs", "rs.", "inr", "rupee", "rupees", "rupaye", "rupaya", "rupay", "rupiya", "on", "one", "two",
                 "three", "four", "five", "six", "seven", "eight", "nine", "ten", "hundred", "thousand", "lakh",
                 "lakhs", "రూపాయి", "రూపాయలు", "रुपये", "रुपए", "रुपया", "रूपये"}
MAX_NAME_WORDS = 6
MAX_NAME_CHARS = 40


def _indic_marker(tokens: list[str]) -> Optional[tuple[int, int]]:
    """(start, length) of the first Telugu / Hindi "for / about" marker: కోసం, గురించి, के लिए, के लिये, के बारे में, लिए."""
    for i, tk in enumerate(tokens):
        if tk in ("కోసం", "గురించి", "लिए", "लिये"):
            return i, 1
        if tk == "के" and i + 1 < len(tokens):
            if tokens[i + 1] in ("लिए", "लिये"):
                return i, 2
            if tokens[i + 1:i + 3] == ["बारे", "में"]:
                return i, 3
    return None


def _key(tk: str) -> str:
    return tk.lower().strip(",.!?")


def _is_amount(tk: str) -> bool:
    k = _key(tk)
    return k in _AMOUNT_WORDS or bool(_AMOUNT_RE.match(k))


def _verb_at(tokens: list[str]) -> Optional[tuple[int, int]]:
    """(name end, index after the verb) of the first giving / receiving verb after the first word, else None."""
    for i in range(1, len(tokens)):
        k = _key(tokens[i])
        if k in _VERBS and not (k in ("pay", "pays") and _key(tokens[i - 1]) in _PAY_BRANDS):
            start = i - 1 if i > 1 and _key(tokens[i - 1]) in _AUX else i
            return start, i + 1
    return None


def _split_marker(tokens: list[str]) -> tuple[list[str], list[str], Optional[str]]:
    """(name words, purpose words, marker kind "en" / "indic" / None) around the first "for / about" marker."""
    for i, tk in enumerate(tokens):
        if _key(tk) in _EN_MARKERS:
            return tokens[:i], tokens[i + 1:], "en"
    m = _indic_marker(tokens)
    if m is None:
        return tokens, [], None
    after = tokens[m[0] + m[1]:]
    head = tokens[:m[0]]
    for j, tk in enumerate(head):                             # "X కి <purpose> కోసం": the purpose sits before the marker
        if tk in _POSTPOS and j > 0:
            return head[:j], head[j + 1:], "indic"
    return head, after, "indic"                               # "X కోసం <purpose>": it follows the marker


def _trim_amounts(words: list[str]) -> list[str]:
    while words and _is_amount(words[0]):
        words = words[1:]
    while words and _is_amount(words[-1]):
        words = words[:-1]
    return words


def parse_name_purpose(text: str) -> tuple[str, Optional[str], Optional[str]]:
    """One sentence -> (name, purpose, error). error is None, "empty" (no name) or "long" (too long to be a name:
    never store a sentence as a person's name)."""
    t = re.sub(r"\s+", " ", (text or "").strip())
    t = re.sub(r"[.,!?।]+$", "", t).strip()
    for _ in range(4):
        before = t
        for rx in _LEAD_RES:
            t = rx.sub("", t, count=1)
        if t == before:
            break
    t = _TRAIL_VERB.sub("", t)
    tokens = t.split(" ") if t else []
    verb = _verb_at(tokens)
    if verb is None:
        head, rest, _ = _split_marker(tokens)
    else:                                                     # "Ravi sent 500 for rent": the name ends at the verb
        head, rest, kind = _split_marker(tokens[:verb[0]])
        if kind is None:
            before_m, rest, kind = _split_marker(tokens[verb[1]:])
            if kind is None:
                rest = []                                     # "Shekhar sent on rupee": no purpose in it
            elif kind == "indic" and not _trim_amounts(rest):
                rest = before_m                               # "రవి పంపాడు పుస్తకాల కోసం"
    head = _trim_amounts(head)                                # "రవి 500 పంపాడు", "राम ने 500 भेजे"
    if len(head) > 1 and head[-1] in _POSTPOS:
        head = head[:-1]
    name = re.sub(r"[\s.,!?]+$", "", " ".join(head)).strip()
    purpose = " ".join(rest).strip()
    while True:
        p2 = _ARTICLES.sub("", purpose, count=1)
        if p2 == purpose:
            break
        purpose = p2
    purpose = " ".join(_trim_amounts(purpose.strip(" .,!?").split(" "))).strip(" .,!?") if purpose else ""
    if not name:
        return "", None, "empty"
    if len(name.split(" ")) > MAX_NAME_WORDS or len(name) > MAX_NAME_CHARS:
        return "", None, "long"
    if name == name.lower() and name != name.upper():
        name = " ".join(w[:1].upper() + w[1:] for w in name.split(" "))
    return name, (purpose[:MAX_PURPOSE] if purpose else None), None


def looks_like_sentence(name: str) -> bool:
    """A saved name holding a giving / receiving verb after its first word ("Shekhar sent on rupee")."""
    return _verb_at(re.sub(r"\s+", " ", (name or "").strip()).split(" ")) is not None


def split_name_purpose(text: str) -> tuple[str, Optional[str]]:
    """"I paid to Munawar for the books purchase" -> ("Munawar", "books purchase"); "Munawar" -> ("Munawar", None).
    A sentence that is not a name 422s with a plain message (never saved as a name)."""
    name, purpose, err = parse_name_purpose(text)
    if err == "long":
        raise validation_error("that is too long for a name; say just the name, like “Munawar for books”")
    if err:
        raise validation_error("say or type a name")
    return name, purpose


def purpose_known(tx: Transaction) -> bool:
    return bool(tx.purpose) or bool((tx.note or "").strip()) or tx.category_id is not None


def close_prompts(db: Session, owner: uuid.UUID, tx: Transaction) -> None:
    """The payment has its purpose: its open question and Notification Centre item are done (from ANY place)."""
    now = finance_now()
    for q in db.execute(select(PendingQuestion).where(
            PendingQuestion.owner_id == owner, PendingQuestion.transaction_id == tx.id,
            PendingQuestion.kind == "purpose", PendingQuestion.state == "pending")).scalars():
        q.state = "answered"
        q.answered_at = now
        q.answer = {"via": "note"}
    db.execute(sa_update(Notification).where(
        Notification.owner_id == owner, Notification.dedupe_key == f"txn:{tx.id}:missing_purpose",
        Notification.resolved_at.is_(None)).values(
        resolved_at=now, action_state="done", read_at=now))


def finance_now():
    from datetime import datetime, timezone
    return datetime.now(timezone.utc)


def sweep_missing_purpose(db: Session, owner: uuid.UUID) -> int:
    """Close "What was it for?" items whose payment got its purpose somewhere else (edit screen, Maya, rules)."""
    rows = list(db.execute(select(Notification).where(
        Notification.owner_id == owner, Notification.type == "missing_purpose",
        Notification.dedupe_key.like("txn:%:missing_purpose"), Notification.resolved_at.is_(None))).scalars())
    done = 0
    for n in rows:
        try:
            tx = db.get(Transaction, uuid.UUID(str((n.params or {}).get("transaction_id"))))
        except ValueError:
            tx = None
        if tx is None or not finance.counts(tx) or purpose_known(tx):
            now = finance_now()
            n.resolved_at, n.action_state, n.read_at = now, "done", n.read_at or now
            done += 1
    return done


def find_by_event(db: Session, owner: uuid.UUID, event_key: str) -> Transaction:
    se = db.execute(select(SourceEvent).where(
        SourceEvent.owner_id == owner, SourceEvent.event_key == event_key)).scalar_one_or_none()
    if se is None or se.transaction_id is None:
        raise not_found("payment")
    tx = db.get(Transaction, se.transaction_id)
    while tx is not None and tx.merged_into_id is not None:   # a merged copy: the note goes on the real payment
        tx = db.get(Transaction, tx.merged_into_id)
    if tx is None or tx.owner_id != owner:
        raise not_found("payment")
    return tx


def apply_note(db: Session, owner: uuid.UUID, tx: Transaction, text: str) -> dict:
    """Save the user's words as the payment's purpose (and category when they name one). Idempotent."""
    it = interpret(db, owner, text)
    before = {"purpose": tx.purpose, "category_id": str(tx.category_id) if tx.category_id else None}
    tx.purpose = it.purpose[:MAX_PURPOSE]
    if it.category is not None and tx.category_id is None:
        tx.category_id = it.category.id
    db.flush()
    audit(db, owner, "transaction", tx.id, "answer_purpose", before,
          {"purpose": tx.purpose, "category_id": str(tx.category_id) if tx.category_id else None})
    close_prompts(db, owner, tx)
    return {"transaction_id": str(tx.id), "purpose": tx.purpose, "quick_pick": it.quick_pick,
            "category_id": str(tx.category_id) if tx.category_id else None,
            "category_name": (it.category.name if it.category is not None and tx.category_id == it.category.id
                              else tx.category.name if tx.category else None)}
