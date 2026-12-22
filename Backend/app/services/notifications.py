"""Notification Centre: create (deduplicated), list, read, resolve, scheduled checks.

Text is NOT rendered on the server: a row carries i18n keys + params and the app renders it in the user's
language, masking amounts and names when privacy mode is on. Push (Firebase) is blocked on credentials.
"""

from __future__ import annotations

import logging
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Iterable, Optional

from sqlalchemy import case, func, select, update as sa_update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from ..models import (
    NOTIFICATION_TYPES, Account, DeviceToken, Notification, NotificationPref, NotificationSettings, Obligation,
    PendingQuestion, RecurringItem, SourceEvent, Transaction,
)
from . import finance
from .common import obligation_outstanding

log = logging.getLogger("moneytrack.notifications")

DUE_SOON_DAYS = 3
REMIND_EVERY = timedelta(days=1)
STALE_CAPTURE = timedelta(days=3)
DEFAULT_REMINDER_LIMIT = 3
NAME_ASK_MAX_AGE = timedelta(hours=24)
STALE_ITEM = timedelta(days=2)
PAYMENT_ITEM_TYPES = ("incoming_transaction", "outgoing_transaction", "unknown_counterparty", "missing_purpose")


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ---------------- preferences ----------------
def prefs_map(db: Session, owner: uuid.UUID) -> dict[str, bool]:
    rows = db.execute(select(NotificationPref).where(NotificationPref.owner_id == owner)).scalars()
    saved = {r.type: r.enabled for r in rows}
    return {t: saved.get(t, True) for t in NOTIFICATION_TYPES}


def set_prefs(db: Session, owner: uuid.UUID, changes: dict[str, bool]) -> dict[str, bool]:
    for t, enabled in changes.items():
        if t not in NOTIFICATION_TYPES:
            continue
        row = db.execute(select(NotificationPref).where(
            NotificationPref.owner_id == owner, NotificationPref.type == t)).scalar_one_or_none()
        if row is None:
            db.add(NotificationPref(owner_id=owner, type=t, enabled=enabled))
        else:
            row.enabled = enabled
    db.flush()
    return prefs_map(db, owner)


def reminder_limit(db: Session, owner: uuid.UUID) -> int:
    row = db.execute(select(NotificationSettings).where(NotificationSettings.owner_id == owner)).scalar_one_or_none()
    return row.purpose_reminder_limit if row else DEFAULT_REMINDER_LIMIT


def set_reminder_limit(db: Session, owner: uuid.UUID, limit: int) -> int:
    row = db.execute(select(NotificationSettings).where(NotificationSettings.owner_id == owner)).scalar_one_or_none()
    if row is None:
        db.add(NotificationSettings(owner_id=owner, purpose_reminder_limit=limit))
    else:
        row.purpose_reminder_limit = limit
    db.flush()
    return limit


# ---------------- create ----------------
def notify(db: Session, owner: uuid.UUID, type_: str, *, dedupe_key: str, params: Optional[dict] = None,
           entity_type: Optional[str] = None, entity_id: Optional[uuid.UUID] = None,
           action_needed: bool = False, title_key: Optional[str] = None,
           body_key: Optional[str] = None) -> Optional[Notification]:
    """Create one notification unless ``dedupe_key`` already exists for this user (or the type is switched off).

    Returns the new row, or None when it was a duplicate / disabled.
    """
    if type_ not in NOTIFICATION_TYPES:
        raise ValueError(f"unknown notification type {type_}")
    if not prefs_map(db, owner).get(type_, True):
        return None
    values = dict(
        owner_id=owner, type=type_, title_key=title_key or f"notif.{type_}.title",
        body_key=body_key or f"notif.{type_}.body", params=params or {}, entity_type=entity_type,
        entity_id=entity_id, dedupe_key=dedupe_key, action_state="needed" if action_needed else "none",
    )
    stmt = pg_insert(Notification).values(**values).on_conflict_do_nothing(
        index_elements=["owner_id", "dedupe_key"]).returning(Notification.id)
    new_id = db.execute(stmt).scalar_one_or_none()
    if new_id is None:
        return None
    return db.get(Notification, new_id)


def resolve_for_entity(db: Session, owner: uuid.UUID, entity_type: str, entity_id: uuid.UUID,
                       state: str = "done") -> int:
    """Mark every open notification about an entity as handled (and read)."""
    now = _now()
    res = db.execute(sa_update(Notification).where(
        Notification.owner_id == owner, Notification.entity_type == entity_type,
        Notification.entity_id == entity_id, Notification.resolved_at.is_(None),
        Notification.action_state == "needed",
    ).values(resolved_at=now, action_state=state, read_at=func.coalesce(Notification.read_at, now)))
    return res.rowcount or 0


# ---------------- read side ----------------
def unread_count(db: Session, owner: uuid.UUID) -> int:
    return db.execute(select(func.count()).select_from(Notification).where(
        Notification.owner_id == owner, Notification.read_at.is_(None),
        Notification.resolved_at.is_(None))).scalar_one()


def mark_read(db: Session, owner: uuid.UUID, nid: uuid.UUID) -> Optional[Notification]:
    n = db.get(Notification, nid)
    if n is None or n.owner_id != owner:
        return None
    if n.read_at is None:
        n.read_at = _now()
    return n


def mark_all_read(db: Session, owner: uuid.UUID) -> int:
    res = db.execute(sa_update(Notification).where(
        Notification.owner_id == owner, Notification.read_at.is_(None)).values(read_at=_now()))
    return res.rowcount or 0


# ---------------- ingest hook ----------------
def _tx_params(tx: Transaction) -> dict:
    return {"amount_paise": tx.amount_paise, "direction": tx.direction,
            "person_name": tx.person.display_name if tx.person else None,
            "counterparty": tx.counterparty_raw, "transaction_id": str(tx.id),
            "app_source": tx.app_source}


def wants_name(tx: Transaction, now: Optional[datetime] = None) -> bool:
    """A "who was it?" centre item is worth showing only for a fresh payment that has NO name at all: the name
    printed on the alert, or a person already linked, answers it. Old (catch-up / imported) payments never ask."""
    if tx.person_id is not None or (tx.counterparty_raw or "").strip():
        return False
    return ((now or _now()) - tx.occurred_at) <= NAME_ASK_MAX_AGE


def question_alert(db: Session, owner: uuid.UUID, tx: Transaction, q: PendingQuestion) -> Optional[Notification]:
    """Centre item for an open question. "Who" only for a nameless fresh payment; "what was it for?" stays a
    "needs your answer" question in the app and never becomes a centre item or a push (too noisy)."""
    if q.kind != "who" or not wants_name(tx):
        return None
    return notify(db, owner, "unknown_counterparty", dedupe_key=f"txn:{tx.id}:unknown_counterparty",
                  params=_tx_params(tx), entity_type="question", entity_id=q.id, action_needed=True)


def close_for_transaction(db: Session, owner: uuid.UUID, tx_id: uuid.UUID,
                          types: Optional[tuple[str, ...]] = None) -> int:
    """Close (resolve + read) the centre items of ONE transaction: it was merged away, or answered elsewhere."""
    now = _now()
    stmt = sa_update(Notification).where(
        Notification.owner_id == owner, Notification.resolved_at.is_(None),
        Notification.dedupe_key.like(f"txn:{tx_id}:%"))
    if types:
        stmt = stmt.where(Notification.type.in_(types))
    res = db.execute(stmt.values(resolved_at=now, read_at=func.coalesce(Notification.read_at, now),
                                 action_state=case((Notification.action_state == "needed", "done"),
                                                   else_=Notification.action_state)))
    return res.rowcount or 0


def tidy(db: Session, owner: uuid.UUID, now: Optional[datetime] = None) -> int:
    """Idempotent clean-up of one user's centre (also run once by a migration for everybody):
    close items of merged-away payments, "who" items whose payment now has a name or person, "what was it for?"
    items (no longer created), exact duplicates (same type, amount and direction within 15 minutes: keep the
    first), and payment items older than 2 days. Nothing is deleted: the rows stay, read and resolved."""
    now = now or _now()
    closed = 0
    rows = list(db.execute(select(Notification).where(
        Notification.owner_id == owner, Notification.resolved_at.is_(None)).order_by(
        Notification.created_at, Notification.id)).scalars())
    seen: list[tuple[str, int, str, datetime]] = []
    for n in rows:
        p = n.params or {}
        why = None
        if n.type in PAYMENT_ITEM_TYPES and now - n.created_at > STALE_ITEM:
            why = "old"
        elif n.type == "missing_purpose":
            why = "purpose"
        elif n.type in ("incoming_transaction", "outgoing_transaction", "unknown_counterparty"):
            tx = None
            try:
                tx = db.get(Transaction, uuid.UUID(str(p.get("transaction_id")))) if p.get("transaction_id") else None
            except ValueError:
                tx = None
            if tx is not None and tx.merged_into_id is not None:
                why = "merged"
            elif n.type == "unknown_counterparty" and tx is not None and not wants_name(tx, now):
                why = "named"
            elif p.get("amount_paise") is not None and n.dedupe_key.startswith("txn:"):
                key = (n.type, int(p["amount_paise"]), str(p.get("direction") or ""))
                if any(k[:3] == key and abs((n.created_at - k[3]).total_seconds()) <= 900 for k in seen):
                    why = "duplicate"
                else:
                    seen.append((*key, n.created_at))
        if why:
            n.resolved_at, n.read_at = now, n.read_at or now
            if n.action_state == "needed":
                n.action_state = "done"
            closed += 1
    db.flush()
    return closed


def repayment_alert(db: Session, owner: uuid.UUID, tx: Transaction, m) -> Optional[Notification]:
    ob = db.get(Obligation, m.obligation_id)
    return notify(db, owner, "possible_repayment", dedupe_key=f"txn:{tx.id}:possible_repayment",
                  params={**_tx_params(tx), "match_amount_paise": m.amount_paise,
                          "owed_paise": obligation_outstanding(ob) if ob else None,
                          "obligation_id": str(m.obligation_id)},
                  entity_type="repayment_match", entity_id=m.id, action_needed=True)


def on_transaction(db: Session, owner: uuid.UUID, tx: Transaction) -> list[Notification]:
    """Alerts for one NEW captured transaction. Each is keyed by ``txn:<id>:<type>`` so a transaction
    never alerts twice (re-sent events, merges and retries are harmless)."""
    from . import questions, repayments  # local import: these modules use this one

    made: list[Notification] = []
    if tx.status == "success" and tx.merged_into_id is None:
        t = "incoming_transaction" if tx.direction == "in" else "outgoing_transaction"
        n = notify(db, owner, t, dedupe_key=f"txn:{tx.id}:{t}", params=_tx_params(tx),
                   entity_type="transaction", entity_id=tx.id)
        if n:
            made.append(n)
        for q in questions.on_new_transaction(db, owner, tx):
            n = question_alert(db, owner, tx, q)
            if n:
                made.append(n)
        m = repayments.suggest_for_transaction(db, tx)
        if m is not None:
            n = repayment_alert(db, owner, tx, m)
            if n:
                made.append(n)
    return made


def on_ingest(db: Session, owner: uuid.UUID, created: Iterable[Transaction],
              unsure: Iterable[SourceEvent] = (), new_accounts: int = 0,
              auto_accounts: Iterable[Account] = (), review_items: Iterable[SourceEvent] = ()) -> int:
    """Called by ``POST /events/batch`` after the events are stored. Never breaks ingestion."""
    from . import questions

    count = 0
    try:
        with db.begin_nested():
            for tx in created:
                count += len(on_transaction(db, owner, tx))
            for se in unsure:
                q = questions.ensure_question(db, owner, "direction", event=se)
                if q is not None:
                    p = se.payload or {}
                    n = notify(db, owner, "unknown_counterparty", dedupe_key=f"evt:{se.id}:unknown_direction",
                               title_key="notif.unknown_direction.title", body_key="notif.unknown_direction.body",
                               params={"amount_paise": p.get("amount_paise"), "counterparty": p.get("counterparty_raw")},
                               entity_type="question", entity_id=q.id, action_needed=True)
                    count += int(n is not None)
            for se in review_items:  # an e-mail alert with no amount: tell the user, create nothing
                p = se.payload or {}
                n = notify(db, owner, "tracking_problem", dedupe_key=f"evt:{se.id}:email_review",
                           title_key="notif.email_review.title", body_key="notif.email_review.body",
                           params={"source": se.source, "bank_name": p.get("bank_name"),
                                   "occurred_at": p.get("occurred_at")},
                           entity_type="source_event", entity_id=se.id)
                count += int(n is not None)
            for acc in auto_accounts:  # added without asking: informational, with a "Not mine" action
                n = notify(db, owner, "new_bank_account", dedupe_key=f"acct:{acc.id}:added",
                           title_key="notif.account_added.title", body_key="notif.account_added.body",
                           params={"label": acc.label}, entity_type="account", entity_id=acc.id,
                           action_needed=True)
                count += int(n is not None)
            if new_accounts:
                for acc in db.execute(select(Account).where(
                        Account.owner_id == owner, Account.confirmation_state == "pending",
                        Account.prompt_state == "new")).scalars():
                    n = notify(db, owner, "new_bank_account", dedupe_key=f"acct:{acc.id}:new_bank_account",
                               params={"label": acc.label}, entity_type="account", entity_id=acc.id,
                               action_needed=True)
                    count += int(n is not None)
    except Exception:  # pragma: no cover - alerts are best effort
        log.exception("notification generation failed")
    return count


# ---------------- scheduled checks ----------------
def _days_label(due: date, today: date) -> int:
    return (due - today).days


def run_checks(db: Session, owner: uuid.UUID, today: Optional[date] = None) -> dict:
    """Lightweight checks the app calls when it opens. Idempotent (every alert is dedupe-keyed)."""
    today = today or finance.today_ist()
    created = 0
    tidy(db, owner)

    def add(*a, **kw):
        nonlocal created
        created += int(notify(db, owner, *a, **kw) is not None)

    soon = today + timedelta(days=DUE_SOON_DAYS)
    # money to receive / money to pay
    for ob in db.execute(select(Obligation).where(
            Obligation.owner_id == owner, Obligation.state.in_(tuple(finance.ACTIVE_OBLIGATION_STATES)),
            Obligation.due_date.is_not(None), Obligation.due_date <= soon)).unique().scalars():
        left = obligation_outstanding(ob)
        if left <= 0:
            continue
        overdue = ob.due_date < today
        t = ("collection_reminder" if ob.direction == "receivable"
             else "overdue_payment" if overdue else "upcoming_payment")
        add(t, dedupe_key=f"ob:{ob.id}:{t}:{ob.due_date.isoformat()}",
            params={"amount_paise": left, "person_name": ob.person.display_name if ob.person else None,
                    "due_date": ob.due_date.isoformat(), "days": _days_label(ob.due_date, today),
                    "overdue": overdue, "direction": ob.direction},
            entity_type="obligation", entity_id=ob.id)
    # regular payments (bills, EMIs, subscriptions, card bills)
    for r in db.execute(select(RecurringItem).where(
            RecurringItem.owner_id == owner, RecurringItem.active.is_(True),
            RecurringItem.next_due <= soon)).scalars():
        t = {"emi": "emi_reminder", "subscription": "subscription_reminder"}.get(r.type, "bill_reminder")
        add(t, dedupe_key=f"rec:{r.id}:{r.next_due.isoformat()}",
            params={"name": r.name, "amount_paise": r.amount_paise, "due_date": r.next_due.isoformat(),
                    "days": _days_label(r.next_due, today), "overdue": r.next_due < today},
            entity_type="recurring", entity_id=r.id)
    # questions still waiting for an answer: remind (at most once a day) until the limit is reached
    limit = reminder_limit(db, owner)
    now = _now()
    for q in db.execute(select(PendingQuestion).where(
            PendingQuestion.owner_id == owner, PendingQuestion.state == "pending",
            PendingQuestion.kind == "who", PendingQuestion.reminders_sent < limit,
            PendingQuestion.transaction_id.is_not(None)).order_by(PendingQuestion.created_at)).scalars():
        last = q.last_reminded_at or q.created_at
        if now - last < REMIND_EVERY:
            continue
        tx = db.get(Transaction, q.transaction_id)
        if tx is None or not wants_name(tx):
            continue
        t = "unknown_counterparty"
        n = notify(db, owner, t, dedupe_key=f"q:{q.id}:remind:{q.reminders_sent + 1}", params=_tx_params(tx),
                   title_key=f"notif.{t}.title", body_key=f"notif.{t}.body",
                   entity_type="question", entity_id=q.id, action_needed=True)
        q.reminders_sent += 1
        q.last_reminded_at = now
        created += int(n is not None)
    # a phone that should be capturing payments but has gone quiet
    for d in db.execute(select(DeviceToken).where(
            DeviceToken.owner_id == owner, DeviceToken.capture_enabled.is_(True),
            DeviceToken.revoked_at.is_(None), DeviceToken.last_seen_at.is_not(None),
            DeviceToken.last_seen_at < now - STALE_CAPTURE)).scalars():
        add("tracking_problem", dedupe_key=f"dev:{d.id}:stale:{d.last_seen_at.date().isoformat()}",
            params={"device": d.name or d.model}, entity_type="device", entity_id=d.id)
    db.flush()
    return {"created": created, "unread_count": unread_count(db, owner)}
