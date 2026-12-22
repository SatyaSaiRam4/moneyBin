"""Late merge: the safety net that folds already-saved copies of ONE payment into a single transaction.

Runs (a) right after every captured event is saved (``merge_around``) and (b) on demand for a whole profile
(``merge_all``; ``scripts/merge_duplicate_events.py`` is its command-line door, dry-run by default).

Non-destructive, idempotent, same bookkeeping as the manual ``POST /transactions/merge``: the duplicate gets
``merged_into_id`` (so it never counts, never lists, never asks), its capture sources and events move to the
survivor (nothing about where the payment was seen is lost), empty fields on the survivor are filled from it.
No row is deleted. "These are different" / unmerge keeps working.

Rules (the same as ingest, see docs/CAPTURE.md), for two payments with the SAME direction and amount:
  * references: equal -> same payment, always; both present and different -> never merged.
  * a side without a reference: merge when the channels are different, the bank / account do not conflict, the printed
    names do not conflict and they are within 15 minutes; or, ONLY when the later one is an e-mail alert and the earlier
    holds a bank SMS (no e-mail yet) with positive bank / account evidence, within 6 hours.
  * a group is merged only when it is unambiguous (every pair compatible); otherwise it is left for the user.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import PendingQuestion, SourceEvent, Transaction, TransactionSource
from . import capture, ledger, notifications
from .common import audit

MAX_ROUNDS = 8


@dataclass
class Plan:
    keep_id: uuid.UUID
    merged_id: uuid.UUID
    reason: str  # same_reference | window | email_late
    amount_paise: int = 0
    direction: str = ""
    at: Optional[datetime] = None

    def as_json(self) -> dict:
        return {"keep_id": str(self.keep_id), "merged_id": str(self.merged_id), "reason": self.reason,
                "amount_paise": self.amount_paise, "direction": self.direction,
                "at": self.at.isoformat() if self.at else None}


@dataclass
class Facts:
    tx: Transaction
    refs: set = field(default_factory=set)
    channels: set = field(default_factory=set)
    kinds: set = field(default_factory=set)
    banks: set = field(default_factory=set)
    suffixes: set = field(default_factory=set)


def _facts(db: Session, tx: Transaction) -> Facts:
    f = Facts(tx)
    for r in [tx.reference] + [s.reference for s in db.execute(select(TransactionSource).where(
            TransactionSource.transaction_id == tx.id)).scalars()]:
        n = capture.normalize_ref(r)
        if n:
            f.refs.add(n)
    for s in db.execute(select(TransactionSource).where(TransactionSource.transaction_id == tx.id)).scalars():
        f.channels.add(capture._channel_key(s.source, s.package_name, s.app_source))
        f.kinds.add(s.source)
    f.banks, f.suffixes = capture._seen_accounts(db, tx)
    return f


def _disjoint_known(a: set, b: set) -> bool:
    return bool(a) and bool(b) and a.isdisjoint(b)


def pair_reason(a: Facts, b: Facts) -> Optional[str]:
    ta, tb = a.tx, b.tx
    if ta.direction != tb.direction or ta.amount_paise != tb.amount_paise:
        return None
    if (ta.status == "failed") != (tb.status == "failed"):
        return None
    if ta.person_id and tb.person_id and ta.person_id != tb.person_id:
        return None  # the user already named them differently
    if ta.account_id and tb.account_id and ta.account_id != tb.account_id:
        return None
    if a.refs and b.refs:
        return "same_reference" if a.refs & b.refs else None
    if a.channels & b.channels:
        return None  # one channel twice = two messages = two payments
    if _disjoint_known(a.banks, b.banks) or _disjoint_known(a.suffixes, b.suffixes):
        return None
    if capture.names_conflict(ta.counterparty_raw, tb.counterparty_raw):
        return None
    gap = abs((ta.occurred_at - tb.occurred_at).total_seconds())
    if gap <= capture.MERGE_WINDOW.total_seconds():
        return "window"
    early, late = (a, b) if ta.occurred_at <= tb.occurred_at else (b, a)
    if (gap <= capture.EMAIL_LATE_WINDOW.total_seconds() and "email" in late.kinds and "sms" not in late.kinds
            and "sms" in early.kinds and "email" not in early.kinds
            and (early.banks & late.banks or early.suffixes & late.suffixes)):
        return "email_late"
    return None


def _rank(f: Facts):
    t = f.tx
    return (0 if f.refs else 1, -len(f.channels), 0 if t.person_id else 1, 0 if t.purpose else 1, t.created_at, str(t.id))


def _close_loser_items(db: Session, owner: uuid.UUID, loser: Transaction) -> None:
    notifications.close_for_transaction(db, owner, loser.id)
    for q in db.execute(select(PendingQuestion).where(
            PendingQuestion.owner_id == owner, PendingQuestion.transaction_id == loser.id,
            PendingQuestion.state == "pending")).scalars():
        q.state, q.answered_at, q.answer = "answered", datetime.now(loser.created_at.tzinfo), {"via": "merged"}
        notifications.resolve_for_entity(db, owner, "question", q.id)


def merge_pair(db: Session, keep: Transaction, loser: Transaction, reason: str) -> Plan:
    owner = keep.owner_id
    plan = Plan(keep.id, loser.id, reason, keep.amount_paise, keep.direction, keep.occurred_at)
    for child in db.execute(select(Transaction).where(
            Transaction.owner_id == owner, Transaction.merged_into_id == loser.id)).scalars():
        child.merged_into_id = keep.id
    for src in db.execute(select(TransactionSource).where(TransactionSource.transaction_id == loser.id)).scalars():
        src.transaction_id = keep.id
    for se in db.execute(select(SourceEvent).where(SourceEvent.transaction_id == loser.id)).scalars():
        se.transaction_id = keep.id
    for f in ("reference", "counterparty_raw", "upi_id", "channel", "account_id", "person_id", "category_id",
              "purpose", "note"):
        if getattr(keep, f) is None and getattr(loser, f) is not None:
            setattr(keep, f, getattr(loser, f))
    if loser.occurred_at < keep.occurred_at and "sms" in capture._source_kinds(db, loser) \
            and "sms" not in capture._source_kinds(db, keep):
        keep.occurred_at = loser.occurred_at  # the bank SMS time is the payment time, not when the mail was notified
    if keep.status == "pending" and loser.status == "success":
        keep.status = "success"
    ref_key = loser.ref_key
    if ref_key:
        loser.ref_key = None
        db.flush()
        if keep.ref_key is None:
            keep.ref_key = ref_key
    loser.merged_into_id = keep.id
    loser.needs_review = False
    if keep.duplicate_candidate_of_id == loser.id:
        keep.duplicate_candidate_of_id = None
    loser.duplicate_candidate_of_id = None
    keep.needs_review = keep.needs_review and keep.duplicate_candidate_of_id is None and keep.person_id is None
    db.flush()
    db.expire(keep, ["sources"])
    db.expire(loser, ["sources"])
    _close_loser_items(db, owner, loser)
    ledger.sync_transaction(db, loser)
    ledger.sync_transaction(db, keep)
    audit(db, owner, "transaction", loser.id, "merge", {"merged_into_id": None},
          {"merged_into_id": str(keep.id), "reason": reason, "by": "late_merge"})
    db.flush()
    return plan


def _resolve(db: Session, txs: list[Transaction]) -> list[Plan]:
    plans: list[Plan] = []
    live = list(txs)
    for _ in range(MAX_ROUNDS):
        live = [t for t in live if t.merged_into_id is None]
        facts = [_facts(db, t) for t in live]
        n = len(facts)
        hard: list[list[int]] = [[] for _ in range(n)]
        soft: list[list[int]] = [[] for _ in range(n)]
        for i in range(n):
            for j in range(i + 1, n):
                r = pair_reason(facts[i], facts[j])
                if r == "same_reference":
                    hard[i].append(j), hard[j].append(i)
                elif r:
                    soft[i].append(j), soft[j].append(i)
        groups = _components(hard, n)
        reason = "same_reference"
        if not any(len(g) > 1 for g in groups):
            reason = "window"
            groups = [g for g in _components(soft, n) if _is_clique(g, soft)]
        merged_any = False
        for g in groups:
            if len(g) < 2:
                continue
            members = sorted((facts[i] for i in g), key=_rank)
            keep = members[0].tx
            for m in members[1:]:
                why = reason
                if reason == "window" and pair_reason(members[0], m) == "email_late":
                    why = "email_late"
                plans.append(merge_pair(db, keep, m.tx, why))
                merged_any = True
        if not merged_any:
            break
    return plans


def _components(adj: list[list[int]], n: int) -> list[list[int]]:
    seen, out = set(), []
    for s in range(n):
        if s in seen:
            continue
        stack, comp = [s], []
        seen.add(s)
        while stack:
            x = stack.pop()
            comp.append(x)
            for y in adj[x]:
                if y not in seen:
                    seen.add(y)
                    stack.append(y)
        out.append(sorted(comp))
    return out


def _is_clique(g: list[int], adj: list[list[int]]) -> bool:
    return all(set(g) - {i} <= set(adj[i]) for i in g)


def _candidates(db: Session, owner: uuid.UUID, tx: Transaction) -> list[Transaction]:
    rows = list(db.execute(select(Transaction).where(
        Transaction.owner_id == owner, Transaction.merged_into_id.is_(None),
        Transaction.amount_paise == tx.amount_paise, Transaction.direction == tx.direction,
        Transaction.source.in_(capture.CAPTURE_SOURCES),
        Transaction.occurred_at >= tx.occurred_at - capture.EMAIL_LATE_WINDOW,
        Transaction.occurred_at <= tx.occurred_at + capture.EMAIL_LATE_WINDOW,
    )).unique().scalars())
    ids = {t.id for t in rows}
    for r in _facts(db, tx).refs:
        for t in capture._find_same_ref(db, owner, r):
            if t.id not in ids and t.amount_paise == tx.amount_paise and t.direction == tx.direction:
                rows.append(t)
                ids.add(t.id)
    if tx.id not in ids:
        rows.append(tx)
    return rows


def merge_around(db: Session, owner: uuid.UUID, tx: Transaction) -> Optional[Transaction]:
    """Fold copies of ``tx`` (already saved) into one; returns the survivor ``tx`` ended up in."""
    root = capture._root(db, tx)
    if root is None or root.source not in capture.CAPTURE_SOURCES or root.merged_into_id is not None:
        return root
    _resolve(db, _candidates(db, owner, root))
    return capture._root(db, root)


def merge_all(db: Session, owner: uuid.UUID, *, dry_run: bool = True) -> list[Plan]:
    """The whole profile. ``dry_run`` (default) computes the plan inside a savepoint and rolls it back."""
    rows = list(db.execute(select(Transaction).where(
        Transaction.owner_id == owner, Transaction.merged_into_id.is_(None),
        Transaction.source.in_(capture.CAPTURE_SOURCES)).order_by(Transaction.occurred_at)).unique().scalars())
    buckets: dict[tuple, list[Transaction]] = {}
    for t in rows:
        buckets.setdefault((t.amount_paise, t.direction), []).append(t)
    plans: list[Plan] = []
    sp = db.begin_nested()
    try:
        for group in buckets.values():
            if len(group) > 1:
                plans.extend(_resolve(db, group))
    except Exception:
        sp.rollback()
        raise
    if dry_run:
        sp.rollback()
    else:
        sp.commit()
    return plans
