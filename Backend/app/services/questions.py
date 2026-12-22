""""Needs your answer" questions: who sent / received a payment, what it was for, which way it went.

Importable by routers AND by Maya tools. Every question is tied to ONE transaction (or source event), and
an answer is always applied to that stored transaction id, so an answer can never land on the wrong payment.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import schemas
from ..errors import AppError, conflict, not_found, validation_error
from ..models import PendingQuestion, Person, SourceEvent, Transaction
from . import capture, finance, notifications, payment_notes, person_identity as pid_svc, repayments
from .common import audit, find_or_create_person, tx_out

# quick-pick purposes (keys; the app translates them). Free text is also allowed.
PURPOSES = ("food", "groceries", "rent", "bills", "travel", "shopping", "medical", "gift", "loan", "repayment",
            "salary", "family", "other")
MAX_PURPOSE = 100


@dataclass
class Answer:
    person_id: Optional[uuid.UUID] = None
    new_person_name: Optional[str] = None
    purpose: Optional[str] = None
    direction: Optional[str] = None
    bank_account: Optional[dict] = None  # {"bank_code": "hdfc", "suffix": "1234"}

    def as_json(self) -> dict:
        return {"person_id": str(self.person_id) if self.person_id else None,
                "new_person_name": (self.new_person_name or "").strip() or None,
                "purpose": (self.purpose or "").strip() or None, "direction": self.direction,
                "bank_account": self.bank_account or None}


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ---------------- creating ----------------
def ensure_question(db: Session, owner: uuid.UUID, kind: str, *, tx: Optional[Transaction] = None,
                    event: Optional[SourceEvent] = None) -> Optional[PendingQuestion]:
    """Create the pending question once. Returns None if one (in any state) already exists."""
    stmt = select(PendingQuestion).where(PendingQuestion.owner_id == owner, PendingQuestion.kind == kind)
    if tx is not None:
        stmt = stmt.where(PendingQuestion.transaction_id == tx.id)
    elif event is not None:
        stmt = stmt.where(PendingQuestion.source_event_id == event.id)
    else:
        raise ValueError("a question needs a transaction or an event")
    if db.execute(stmt).scalars().first() is not None:
        return None
    q = PendingQuestion(owner_id=owner, kind=kind, transaction_id=tx.id if tx else None,
                        source_event_id=event.id if event else None)
    db.add(q)
    db.flush()
    return q


def on_new_transaction(db: Session, owner: uuid.UUID, tx: Transaction) -> list[PendingQuestion]:
    """Questions for a freshly captured transaction. Never guesses the person."""
    out: list[PendingQuestion] = []
    if not finance.counts(tx):
        return out
    if tx.person_id is None:
        q = ensure_question(db, owner, "who", tx=tx)
        if q:
            out.append(q)
    elif tx.direction == "out" and tx.purpose is None and not tx.note and tx.category_id is None:
        q = ensure_question(db, owner, "purpose", tx=tx)
        if q:
            out.append(q)
    return out


# ---------------- reading ----------------
def _auto_close_stale(db: Session, q: PendingQuestion) -> bool:
    """A question answered through another screen (edit a payment, resolve an unsure SMS) closes itself."""
    if q.state != "pending":
        return False
    stale = False
    if q.kind == "who" and q.transaction_id:
        tx = db.get(Transaction, q.transaction_id)
        stale = tx is None or tx.person_id is not None or not finance.counts(tx)
    elif q.kind == "purpose" and q.transaction_id:
        tx = db.get(Transaction, q.transaction_id)
        stale = tx is None or bool(tx.purpose) or not finance.counts(tx)
    elif q.kind == "direction" and q.source_event_id:
        se = db.get(SourceEvent, q.source_event_id)
        stale = se is None or se.state != "unsure"
    if stale:
        q.state = "answered"
        q.answered_at = _now()
        q.answer = {"via": "other_screen"}
        notifications.resolve_for_entity(db, q.owner_id, "question", q.id)
    return stale


def view(db: Session, q: PendingQuestion) -> dict:
    d: dict = {"id": str(q.id), "kind": q.kind, "state": q.state, "transaction_id": str(q.transaction_id)
               if q.transaction_id else None, "source_event_id": str(q.source_event_id) if q.source_event_id else None,
               "created_at": q.created_at.isoformat(), "reminders_sent": q.reminders_sent,
               "answer": q.answer, "transaction": None, "event": None, "suggestions": [], "purposes": list(PURPOSES)}
    if q.transaction_id:
        tx = db.get(Transaction, q.transaction_id)
        if tx is not None:
            d["transaction"] = tx_out(tx).model_dump(mode="json", exclude={"splits", "warnings"})
            if q.kind == "who":
                d["suggestions"] = pid_svc.similar_persons(db, q.owner_id, tx.counterparty_raw)
    elif q.source_event_id:
        se = db.get(SourceEvent, q.source_event_id)
        if se is not None:
            p = se.payload or {}
            d["event"] = {"amount_paise": p.get("amount_paise"), "counterparty_raw": p.get("counterparty_raw"),
                          "occurred_at": p.get("occurred_at"), "reference": p.get("reference")}
    return d


def list_pending(db: Session, owner: uuid.UUID, kind: Optional[str] = None, limit: int = 100) -> list[PendingQuestion]:
    """Pending questions, oldest first (the "review pending" queue order)."""
    stmt = select(PendingQuestion).where(PendingQuestion.owner_id == owner, PendingQuestion.state == "pending")
    if kind:
        stmt = stmt.where(PendingQuestion.kind == kind)
    rows = list(db.execute(stmt.order_by(PendingQuestion.created_at, PendingQuestion.id).limit(limit)).scalars())
    return [q for q in rows if not _auto_close_stale(db, q)]


def get_question(db: Session, owner: uuid.UUID, qid: uuid.UUID) -> PendingQuestion:
    q = db.get(PendingQuestion, qid)
    if q is None or q.owner_id != owner:
        raise not_found("question")
    return q


# ---------------- answering ----------------
def _resolve_person(db: Session, owner: uuid.UUID, tx: Transaction, a: Answer) -> Person:
    if a.person_id:
        p = db.get(Person, a.person_id)
        if p is None or p.owner_id != owner:
            raise not_found("person")
        return p
    name = (a.new_person_name or "").strip()
    if not name:
        raise validation_error("choose a person or type a name")
    # never create a second person for an identity that is already confirmed
    existing = pid_svc.find_person_id(db, owner, upi_id=tx.upi_id)
    if existing is not None:
        p = db.get(Person, existing)
        if p is not None:
            return p
    return find_or_create_person(db, owner, name)


def _apply_who(db: Session, owner: uuid.UUID, q: PendingQuestion, tx: Transaction, a: Answer) -> dict:
    person = _resolve_person(db, owner, tx, a)
    pid_svc.link_transaction(db, owner, tx, person, action="answer_who")
    learned = pid_svc.learn_from_transaction(db, owner, person, tx, a.bank_account)
    ensure = on_new_transaction(db, owner, tx)  # asks "what was it for?" next (outgoing only)
    for nq in ensure:
        notifications.question_alert(db, owner, tx, nq)
    m = repayments.suggest_for_transaction(db, tx)
    if m is not None:
        notifications.repayment_alert(db, owner, tx, m)
    return {"person_id": str(person.id), "person_name": person.display_name, "learned": learned,
            "next_question_ids": [str(n.id) for n in ensure], "repayment_match_id": str(m.id) if m else None}


def _apply_purpose(db: Session, owner: uuid.UUID, tx: Transaction, a: Answer) -> dict:
    text = (a.purpose or "").strip()
    if not text:
        raise validation_error("say what the payment was for, or skip")
    if len(text) > MAX_PURPOSE:
        raise validation_error(f"purpose must be at most {MAX_PURPOSE} characters")
    before = {"purpose": tx.purpose}
    tx.purpose = text
    audit(db, owner, "transaction", tx.id, "answer_purpose", before, {"purpose": text})
    payment_notes.close_prompts(db, owner, tx)
    return {"purpose": text}


def _apply_direction(db: Session, owner: uuid.UUID, q: PendingQuestion, a: Answer) -> dict:
    if a.direction not in ("in", "out"):
        raise validation_error("direction must be 'in' or 'out'")
    se = db.get(SourceEvent, q.source_event_id) if q.source_event_id else None
    if se is None or se.state != "unsure":
        raise conflict("this message was already handled")
    ev = capture.resolution_event(se, a.direction)
    res = capture.ingest(db, owner, ev, se)
    if res.tx is None:
        raise conflict("this account is not tracked")
    audit(db, owner, "source_event", se.id, "resolve_direction", None, {"direction": a.direction})
    q.transaction_id = res.tx.id
    db.flush()
    for tq in on_new_transaction(db, owner, res.tx):
        notifications.question_alert(db, owner, res.tx, tq)
    return {"transaction_id": str(res.tx.id)}


def _person_by_name(db: Session, owner: uuid.UUID, name: str) -> Person:
    """The user's person with this name (any letter case, any spacing, honorifics, word order: "Mr. Gangadhar
    Bosetti" is "BOSETTI GANGADHAR"), else a new one. A merely SIMILAR name never attaches here."""
    same = pid_svc.exact_person(db, owner, name)
    return same if same is not None else find_or_create_person(db, owner, name)


def give_name(db: Session, owner: uuid.UUID, tx: Transaction, name: str, phone: Optional[str] = None, *,
              alerts: bool = True, person_id: Optional[uuid.UUID] = None) -> dict:
    """"Who was it?" given by the user on the phone (notification Name / Contact / Maya): link ``tx`` to that
    person (created when new), remember the payment's identifiers (UPI id, name as printed, the contact's phone) so
    the next payment from the same identity is recognised, and close the open "who" question + centre item.
    Idempotent; a payment that already has a person keeps it (change it from the payment page).
    ``person_id`` = the user said YES to "Is it Gangadhar?": attach to that existing person (owner-scoped, 404
    otherwise); ``name`` is then only the name as printed (remembered as that person's name identity)."""
    name = re.sub(r"\s+", " ", (name or "").strip())[:100]
    chosen: Optional[Person] = None
    if person_id is not None:
        chosen = db.get(Person, person_id)
        if chosen is None or chosen.owner_id != owner:
            raise not_found("person")
        name = name or chosen.display_name
    if not name:
        raise validation_error("type or say a name")
    if tx.person_id is not None:
        person = db.get(Person, tx.person_id)
        close_who(db, owner, tx)
        return {"person_id": str(tx.person_id), "person_name": person.display_name if person else name,
                "kept": True}
    person = chosen if chosen is not None else _person_by_name(db, owner, name)
    pid_svc.link_transaction(db, owner, tx, person, action="answer_who")
    learn = pid_svc.learn_from_transaction(db, owner, person, tx)
    if phone:
        try:
            pid_svc.add_identity(db, owner, person, "phone", phone, source="contact")
        except pid_svc.IdentityConflict:
            pass  # that number already belongs to someone else: never moved
    close_who(db, owner, tx)
    on_new_transaction(db, owner, tx)  # outgoing: "what was it for?" stays an in-app item only
    if alerts:
        m = repayments.suggest_for_transaction(db, tx)
        if m is not None:
            notifications.repayment_alert(db, owner, tx, m)
    db.flush()
    return {"person_id": str(person.id), "person_name": person.display_name, "learned": learn, "kept": False}


def close_who(db: Session, owner: uuid.UUID, tx: Transaction) -> None:
    """The payment has a person: its open "who" question and centre item are done, from any place."""
    for q in db.execute(select(PendingQuestion).where(
            PendingQuestion.owner_id == owner, PendingQuestion.transaction_id == tx.id,
            PendingQuestion.kind == "who", PendingQuestion.state == "pending")).scalars():
        q.state = "answered"
        q.answered_at = _now()
        q.answer = {"via": "name"}
        notifications.resolve_for_entity(db, owner, "question", q.id)
    notifications.close_for_transaction(db, owner, tx.id, types=("unknown_counterparty",))


def answer(db: Session, owner: uuid.UUID, qid: uuid.UUID, a: Answer, *,
           expect_transaction_id: Optional[uuid.UUID] = None) -> dict:
    """Apply an answer. Idempotent: the same answer again returns the first result; a different answer
    to an answered question is a conflict. ``expect_transaction_id`` guards callers that hold a stale list."""
    q = get_question(db, owner, qid)
    if expect_transaction_id is not None and q.transaction_id != expect_transaction_id:
        raise conflict("this question belongs to a different payment")
    payload = a.as_json()
    if q.state == "answered":
        if (q.answer or {}).get("input") == payload:
            return {"question": view(db, q), "result": (q.answer or {}).get("result", {}), "already_answered": True}
        raise conflict("this question was already answered")
    tx = db.get(Transaction, q.transaction_id) if q.transaction_id else None
    if q.kind in ("who", "purpose") and (tx is None or tx.owner_id != owner):
        raise not_found("transaction")
    if q.kind == "who":
        result = _apply_who(db, owner, q, tx, a)
    elif q.kind == "purpose":
        result = _apply_purpose(db, owner, tx, a)
    else:
        result = _apply_direction(db, owner, q, a)
    q.state = "answered"
    q.answered_at = _now()
    q.answer = {"input": payload, "result": result}
    notifications.resolve_for_entity(db, owner, "question", q.id)
    db.flush()
    return {"question": view(db, q), "result": result, "already_answered": False}


def skip(db: Session, owner: uuid.UUID, qid: uuid.UUID) -> dict:
    q = get_question(db, owner, qid)
    if q.state == "answered":
        raise conflict("this question was already answered")
    q.state = "skipped"
    q.answered_at = _now()
    notifications.resolve_for_entity(db, owner, "question", q.id, state="rejected")
    db.flush()
    return {"question": view(db, q)}


def answer_many(db: Session, owner: uuid.UUID, items: list[tuple[uuid.UUID, Optional[uuid.UUID], Optional[Answer]]]
                ) -> list[dict]:
    """Answer several questions in order. Each item is (question_id, expected_transaction_id, answer);
    ``answer=None`` skips. One failure does not stop the others; each result reports its own status."""
    results = []
    for qid, expect_tx, a in items:
        try:
            with db.begin_nested():
                r = skip(db, owner, qid) if a is None else answer(db, owner, qid, a, expect_transaction_id=expect_tx)
            results.append({"question_id": str(qid), "ok": True, **r})
        except AppError as e:
            results.append({"question_id": str(qid), "ok": False, "error": e.code, "message": e.message})
    return results
