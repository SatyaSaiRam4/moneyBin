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


_FOR = re.compile(r"\s+(?:for|about|కోసం|के लिए|के लिये)\s+", re.I)
_LEAD = re.compile(r"^(?:it\s+was|it's|its|this\s+is|from|to|by|ఇది|ये|यह)\s+", re.I)


def split_name_purpose(text: str) -> tuple[str, Optional[str]]:
    """"Munawar for food" -> ("Munawar", "food"); "Munawar" -> ("Munawar", None). The name is what comes first."""
    t = re.sub(r"\s+", " ", (text or "").strip())
    t = _LEAD.sub("", t)
    parts = _FOR.split(t, maxsplit=1)
    name = re.sub(r"[.,!?]+$", "", parts[0].strip())
    purpose = parts[1].strip(" .,!?") if len(parts) > 1 and parts[1].strip(" .,!?") else None
    if not name:
        raise validation_error("say or type a name")
    if name.islower():
        name = name.title()
    return name[:100], (purpose[:MAX_PURPOSE] if purpose else None)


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
