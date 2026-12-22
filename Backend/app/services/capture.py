"""Captured-payment ingest (Phase 1A): bank-account matching, duplicate merge + enrichment, self-transfers.

Rules (see docs/CAPTURE.md):

- Idempotent per ``event_key`` (unique on source_events).
- Account matching uses (bank_code, account suffix). The last digits alone are never assumed unique:
  two confirmed accounts with the same key -> unassigned + needs review. An unknown key creates ONE
  pending "new account detected" record (asked once). Rejected accounts / accounts with tracking off
  keep the event (state "skipped") but create no transaction; confirming / re-enabling replays them.
- Merge into an existing transaction only on reliable evidence:
    * same normalized reference + same direction + same amount, or
    * same direction + amount within MERGE_WINDOW, compatible accounts, no conflicting references, and a
      different capture channel (an SMS never merges with another SMS from the same app; two separate
      real payments each send their own SMS). Never on amount alone; ambiguous -> review instead.
  Later sources enrich empty fields and record what they filled (undone by "these are different").
- Cross-device duplicates: ``transactions.ref_key`` ("<direction>:<REF>") is unique per owner.
- Self-transfer: a debit on one confirmed own account + a credit of the same amount on a different
  confirmed own account within SELF_TRANSFER_WINDOW (exactly one candidate) -> both legs kind
  ``self_transfer``. Anything weaker is left to the suggestions inbox (transfers.py).
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import schemas
from ..models import Account, SourceEvent, Transaction, TransactionSource
from . import ledger, notifications, payment_notes
from .banks import bank_name, normalize_code
from .transactions import add_source, create_transaction, match_person_by_alias

# One payment seen through several channels (bank SMS, PhonePe / Paytm / GPay alert, inbox catch-up). The SMS can
# arrive minutes after the app alert (or before it), so the window is wide; the REFERENCE rule keeps it safe:
# equal references merge with no time limit, different references never merge (see docs/CAPTURE.md).
MERGE_WINDOW = timedelta(minutes=15)
# The ONE longer window: a bank e-mail alert is often delivered/notified hours after the bank SMS. It may join an
# existing payment that already has a bank SMS up to 6 hours earlier, only with positive bank/account evidence, no
# reference conflict, exactly one candidate, and no e-mail already on that payment (docs/CAPTURE.md).
EMAIL_LATE_WINDOW = timedelta(hours=6)
NEAREST_MARGIN_S = 60
DUPLICATE_WINDOW = timedelta(minutes=10)  # near-duplicates outside the merge rule -> review
SELF_TRANSFER_WINDOW = timedelta(minutes=30)
CAPTURE_SOURCES = ("notification", "sms", "email", "receipt")
ENRICHABLE = ("counterparty_raw", "reference", "upi_id", "channel")


@dataclass
class Outcome:
    tx: Optional[Transaction] = None
    created: bool = False
    merged: bool = False
    skipped: bool = False
    unsure: bool = False
    new_account: bool = False
    auto_account: Optional[Account] = None  # added without asking (bank SMS): tell the user, offer "Not mine"
    review: bool = False
    review_item: bool = False  # an alert with no amount: surfaced as a review item, never a transaction
    extra: list[Transaction] = field(default_factory=list)


def normalize_ref(ref: Optional[str]) -> Optional[str]:
    if not ref:
        return None
    r = re.sub(r"[^A-Za-z0-9]", "", ref).upper()
    return r or None


def _root(db: Session, tx: Optional[Transaction]) -> Optional[Transaction]:
    seen = 0
    while tx is not None and tx.merged_into_id is not None and seen < 10:
        tx = db.get(Transaction, tx.merged_into_id)
        seen += 1
    return tx


def _channel_key(source: str, package_name: Optional[str], app_source: Optional[str]) -> str:
    return f"{source}:{package_name or app_source or ''}"


# ---------------- accounts ----------------
def _accounts_for(db: Session, owner: uuid.UUID, code: str, suffix: str) -> list[Account]:
    return list(db.execute(select(Account).where(
        Account.owner_id == owner, Account.bank_code == code, Account.masked_suffix == suffix,
    ).order_by(Account.created_at)).scalars())


@dataclass
class AccountMatch:
    account: Optional[Account] = None  # the matched record (any state)
    assign: Optional[Account] = None   # confirmed + unique -> transactions go here
    state: str = "none"                # none | confirmed | ambiguous | pending | rejected
    created: bool = False
    auto_added: bool = False           # created already confirmed because a bank SMS named it


def auto_confirm_ok(ev: schemas.EventIn) -> bool:
    """A bank SMS that got past the phone's bank-sender gate was sent to the user's own number, so the
    account it names is theirs. UPI-app notifications carry no bank account and never auto-confirm."""
    return ev.source == "sms" and bool(normalize_code(ev.bank_code)) and bool(ev.account_suffix)


def confirm_auto(db: Session, acc: Account) -> None:
    acc.confirmation_state, acc.prompt_state = "confirmed", None
    db.flush()
    assign_past(db, acc)


def match_account(db: Session, owner: uuid.UUID, ev: schemas.EventIn) -> AccountMatch:
    code, suffix = normalize_code(ev.bank_code), ev.account_suffix
    if not code or not suffix:
        return AccountMatch()
    accs = _accounts_for(db, owner, code, suffix)
    confirmed = [a for a in accs if a.confirmation_state == "confirmed"]
    if len(confirmed) == 1:
        return AccountMatch(confirmed[0], confirmed[0], "confirmed")
    if len(confirmed) > 1:
        return AccountMatch(None, None, "ambiguous")
    rejected = [a for a in accs if a.confirmation_state == "rejected"]
    if rejected:
        return AccountMatch(rejected[0], None, "rejected")
    pending = [a for a in accs if a.confirmation_state == "pending"]
    if pending:
        if auto_confirm_ok(ev):
            confirm_auto(db, pending[0])
            return AccountMatch(pending[0], pending[0], "confirmed")
        return AccountMatch(pending[0], None, "pending")
    name = bank_name(code, ev.bank_name) or code
    auto = auto_confirm_ok(ev)
    acc = Account(
        owner_id=owner, type="bank", label=f"{name} ••{suffix}"[:200], masked_number=f"XX{suffix}",
        bank_code=code, masked_suffix=suffix,
        confirmation_state="confirmed" if auto else "pending", prompt_state=None if auto else "new",
        detected_at=datetime.now(timezone.utc), source_device=ev.device,
    )
    db.add(acc)
    db.flush()
    if auto:
        return AccountMatch(acc, acc, "confirmed", created=True, auto_added=True)
    return AccountMatch(acc, None, "pending", created=True)


def _touch_account(acc: Account, ev: schemas.EventIn) -> None:
    if ev.status == "success" and (acc.last_txn_at is None or ev.occurred_at > acc.last_txn_at):
        acc.last_txn_at = ev.occurred_at
    if ev.balance_paise is not None and (acc.reported_balance_at is None or ev.occurred_at >= acc.reported_balance_at):
        acc.reported_balance_paise = ev.balance_paise
        acc.reported_balance_at = ev.occurred_at
    if acc.source_device is None and ev.device:
        acc.source_device = ev.device


# ---------------- merging ----------------
def _source_keys(db: Session, tx: Transaction) -> set[str]:
    keys = set()
    for s in db.execute(select(TransactionSource).where(TransactionSource.transaction_id == tx.id)).scalars():
        keys.add(_channel_key(s.source, s.package_name, s.app_source))
    return keys


def _accounts_compatible(tx: Transaction, assign: Optional[Account]) -> bool:
    return tx.account_id is None or assign is None or tx.account_id == assign.id


def _seen_accounts(db: Session, tx: Transaction) -> tuple[set[str], set[str]]:
    """(bank codes, account suffixes) this payment has been seen with: its account and every source event."""
    banks: set[str] = set()
    suffixes: set[str] = set()
    if tx.account_id is not None:
        a = db.get(Account, tx.account_id)
        if a is not None:
            if a.bank_code:
                banks.add(a.bank_code)
            if a.masked_suffix:
                suffixes.add(a.masked_suffix)
    for code, suffix in db.execute(select(SourceEvent.bank_code, SourceEvent.account_suffix).join(
            TransactionSource, TransactionSource.source_event_id == SourceEvent.id).where(
            TransactionSource.transaction_id == tx.id)).all():
        if code:
            banks.add(code)
        if suffix:
            suffixes.add(suffix)
    return banks, suffixes


def _banks_compatible(db: Session, tx: Transaction, ev: schemas.EventIn) -> bool:
    """An e-mail / receipt / bank-app alert may name the bank or the account without a confirmed account: two different
    banks, or two different account numbers, are never one payment, even when the amount and the minute are equal."""
    code = normalize_code(ev.bank_code)
    if not code and not ev.account_suffix:
        return True
    banks, suffixes = _seen_accounts(db, tx)
    if code and banks and code not in banks:
        return False
    if ev.account_suffix and suffixes and ev.account_suffix not in suffixes:
        return False
    return True


_NAME_STOP = {"mr", "mrs", "ms", "shri", "smt", "sri", "m", "s", "the", "and", "to", "from", "by"}


def _name_tokens(name: Optional[str]) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", (name or "").lower()) if len(w) > 1 and w not in _NAME_STOP}


def names_conflict(a: Optional[str], b: Optional[str]) -> bool:
    """Two printed names that share no word ("Ravi Kumar" vs "Sita Devi") are two different counterparties, so
    two same-amount alerts a minute apart are two payments. A missing name never conflicts (SMS print none)."""
    ta, tb = _name_tokens(a), _name_tokens(b)
    return bool(ta) and bool(tb) and ta.isdisjoint(tb)


def _source_kinds(db: Session, tx: Transaction) -> set[str]:
    return {s.source for s in db.execute(select(TransactionSource).where(
        TransactionSource.transaction_id == tx.id)).scalars()}


def _bank_evidence(db: Session, tx: Transaction, ev: schemas.EventIn) -> bool:
    """POSITIVE evidence that the event and the payment are about the same bank / account (not just "no conflict")."""
    banks, suffixes = _seen_accounts(db, tx)
    code = normalize_code(ev.bank_code)
    return bool((code and code in banks) or (ev.account_suffix and ev.account_suffix in suffixes))


def _email_late_candidates(db: Session, owner: uuid.UUID, ev: schemas.EventIn, ref: Optional[str],
                           assign: Optional[Account]) -> list[Transaction]:
    """E-mail alert hours after the bank SMS of the same payment (see EMAIL_LATE_WINDOW). Never the other way round."""
    if ev.source != "email":
        return []
    rows = db.execute(select(Transaction).where(
        Transaction.owner_id == owner, Transaction.merged_into_id.is_(None),
        Transaction.amount_paise == ev.amount_paise, Transaction.direction == ev.direction,
        Transaction.source.in_(CAPTURE_SOURCES),
        Transaction.occurred_at >= ev.occurred_at - EMAIL_LATE_WINDOW,
        Transaction.occurred_at <= ev.occurred_at,
    )).unique().scalars()
    out = []
    for t in rows:
        if (t.status == "failed") != (ev.status == "failed"):
            continue
        if ref and t.reference and normalize_ref(t.reference) != ref:
            continue
        if not _accounts_compatible(t, assign) or not _banks_compatible(db, t, ev) or not _bank_evidence(db, t, ev):
            continue
        if names_conflict(t.counterparty_raw, ev.counterparty_raw):
            continue
        kinds = _source_kinds(db, t)
        if "sms" not in kinds or "email" in kinds:
            continue
        out.append(t)
    return out


def _find_same_ref(db: Session, owner: uuid.UUID, ref: str) -> list[Transaction]:
    rows = list(db.execute(select(Transaction).where(
        Transaction.owner_id == owner, Transaction.reference.is_not(None),
    ).where(Transaction.reference.ilike(f"%{ref[-6:]}%"))).unique().scalars())
    out, seen = [], set()
    for t in rows:
        if normalize_ref(t.reference) != ref:
            continue
        r = _root(db, t)
        if r is not None and r.id not in seen:
            seen.add(r.id)
            out.append(r)
    return out


def _window_candidates(db: Session, owner: uuid.UUID, ev: schemas.EventIn, ref: Optional[str],
                       assign: Optional[Account]) -> list[Transaction]:
    rows = db.execute(select(Transaction).where(
        Transaction.owner_id == owner, Transaction.merged_into_id.is_(None),
        Transaction.amount_paise == ev.amount_paise, Transaction.direction == ev.direction,
        Transaction.source.in_(CAPTURE_SOURCES),
        Transaction.occurred_at >= ev.occurred_at - MERGE_WINDOW,
        Transaction.occurred_at <= ev.occurred_at + MERGE_WINDOW,
    )).unique().scalars()
    key = _channel_key(ev.source, ev.package_name, ev.app_source)
    out = []
    for t in rows:
        if (t.status == "failed") != (ev.status == "failed"):
            continue
        if ref and t.reference and normalize_ref(t.reference) != ref:
            continue  # conflicting references -> different payments
        if not _accounts_compatible(t, assign) or not _banks_compatible(db, t, ev):
            continue
        if key in _source_keys(db, t):
            continue  # same channel twice is two messages -> two payments
        if names_conflict(t.counterparty_raw, ev.counterparty_raw):
            continue  # two different names a minute apart are two payments
        out.append(t)
    return out


def _enrich(db: Session, tx: Transaction, ev: schemas.EventIn, ref: Optional[str], assign: Optional[Account],
            se: SourceEvent) -> dict:
    filled: dict = {}
    values = {"counterparty_raw": ev.counterparty_raw, "reference": ev.reference.strip() if ev.reference else None,
              "upi_id": ev.upi_id, "channel": ev.channel}
    for f in ENRICHABLE:
        if getattr(tx, f) is None and values[f]:
            setattr(tx, f, values[f])
            filled[f] = values[f]
    if tx.account_id is None and assign is not None:
        tx.account_id = assign.id
        filled["account_id"] = str(assign.id)
    if ev.purpose and not payment_notes.purpose_known(tx):
        payment_notes.apply_note(db, tx.owner_id, tx, ev.purpose)
    if ev.source == "sms" and ev.occurred_at < tx.occurred_at and "sms" not in _source_kinds(db, tx):
        tx.occurred_at = ev.occurred_at  # a bank SMS is the truest payment time (a mail may be notified hours later)
    if tx.status == "pending" and ev.status != "pending":
        filled["status_from"] = tx.status
        tx.status = ev.status
    if tx.person_id is None and ev.counterparty_raw:
        pid = match_person_by_alias(db, tx.owner_id, ev.upi_id or ev.counterparty_raw)
        if pid is not None:
            tx.person_id = pid
            filled["person_id"] = str(pid)
    if ref and tx.ref_key is None and "reference" in filled:
        try:
            with db.begin_nested():
                tx.ref_key = f"{tx.direction}:{ref}"
                db.flush()
        except IntegrityError:
            tx.ref_key = None
    db.flush()
    src = add_source(db, tx, source=ev.source, app_source=ev.app_source, reference=ev.reference,
                     source_event_id=se.id)
    src.package_name = ev.package_name
    src.sender_header = ev.sender_header
    src.enriched_fields = filled or None
    se.transaction_id = tx.id
    db.flush()
    if "status_from" in filled or "person_id" in filled or "account_id" in filled:
        ledger.sync_transaction(db, tx)
    if "counterparty_raw" in filled or "person_id" in filled:
        # a later source brought the name: the "who was it?" centre item is answered (the phone cancels its own)
        notifications.close_for_transaction(db, tx.owner_id, tx.id, types=("unknown_counterparty",))
    return filled


def resolution_event(se: SourceEvent, direction: str) -> schemas.EventIn:
    """The stored event with the user's answer: a review item that had its amount printed becomes a normal event."""
    return schemas.EventIn.model_validate({**(se.payload or {}), "direction": direction, "review_only": False})


def _kind_for(ev: schemas.EventIn) -> str:
    if ev.direction == "in" and ev.kind_hint in ("refund", "reversal"):
        return "refund"
    return "unclassified"


def _create(db: Session, owner: uuid.UUID, ev: schemas.EventIn, ref: Optional[str], assign: Optional[Account],
            se: SourceEvent, review: bool) -> Transaction:
    reference = ev.reference.strip() if ev.reference else None
    pid = match_person_by_alias(db, owner, ev.upi_id) if ev.upi_id else None
    pid = pid or match_person_by_alias(db, owner, ev.counterparty_raw)
    candidate = None
    if not review:
        stmt = select(Transaction).where(
            Transaction.owner_id == owner, Transaction.merged_into_id.is_(None),
            Transaction.amount_paise == ev.amount_paise, Transaction.direction == ev.direction,
            Transaction.occurred_at >= ev.occurred_at - DUPLICATE_WINDOW,
            Transaction.occurred_at <= ev.occurred_at + DUPLICATE_WINDOW,
        )
        stmt = stmt.where(Transaction.counterparty_raw == ev.counterparty_raw) if ev.counterparty_raw \
            else stmt.where(Transaction.counterparty_raw.is_(None))
        candidate = db.execute(stmt.order_by(Transaction.occurred_at)).unique().scalars().first()
    tx = create_transaction(
        db, owner, amount_paise=ev.amount_paise, direction=ev.direction, occurred_at=ev.occurred_at,
        source=ev.source, kind=_kind_for(ev), status=ev.status, person_id=pid, account_id=assign.id if assign else None,
        reference=reference, counterparty_raw=ev.counterparty_raw, app_source=ev.app_source,
        needs_review=review or pid is None or candidate is not None,
        duplicate_candidate_of_id=candidate.id if candidate else None, source_event_id=se.id,
    )
    tx.upi_id = ev.upi_id
    tx.channel = ev.channel
    if ev.purpose:
        payment_notes.apply_note(db, owner, tx, ev.purpose)
    for s in tx.sources:
        s.package_name = ev.package_name
        s.sender_header = ev.sender_header
    if ref:
        tx.ref_key = f"{ev.direction}:{ref}"
    db.flush()
    se.transaction_id = tx.id
    return tx


def ingest(db: Session, owner: uuid.UUID, ev: schemas.EventIn, se: SourceEvent, *, replay: bool = False) -> Outcome:
    """Apply one captured event. ``se`` is its (already flushed) SourceEvent.

    A name the user gave on the phone (notification "Name" / "Contact" / Maya) before the event was uploaded
    rides along as ``person_name`` and is applied to the payment (never over a person already linked)."""
    out = _ingest(db, owner, ev, se, replay=replay)
    if out.tx is not None and (out.created or out.merged) and not out.skipped:
        _late_merge(db, owner, out)
    if out.tx is not None and ev.person_name and out.tx.person_id is None:
        from . import questions  # local: questions imports this module
        try:
            with db.begin_nested():
                questions.give_name(db, owner, out.tx, ev.person_name, ev.person_phone, alerts=False)
        except Exception:  # noqa: BLE001 - a bad name never loses the payment itself
            pass
    return out


def _late_merge(db: Session, owner: uuid.UUID, out: Outcome) -> None:
    """Safety net after saving: fold any already-saved copy of the same payment into one (non-destructive, idempotent)."""
    from . import late_merge  # local: late_merge imports this module
    try:
        with db.begin_nested():
            survivor = late_merge.merge_around(db, owner, out.tx)
    except Exception:  # noqa: BLE001 - the safety net never loses the payment itself
        return
    if survivor is not None and survivor.id != out.tx.id:
        if out.created:
            out.created, out.merged = False, True
        out.tx = survivor


def _ingest(db: Session, owner: uuid.UUID, ev: schemas.EventIn, se: SourceEvent, *, replay: bool = False) -> Outcome:
    out = Outcome()
    se.bank_code = normalize_code(ev.bank_code)
    se.account_suffix = ev.account_suffix
    m = match_account(db, owner, ev)
    out.new_account = m.created
    out.auto_account = m.account if (m.created and m.auto_added) else None
    if m.account is not None and m.state != "rejected":
        _touch_account(m.account, ev)
    if m.state == "rejected" or (m.assign is not None and not m.assign.tracking_enabled):
        se.state = "skipped"
        out.skipped = True
        return out
    if ev.review_only:
        # clearly about a transaction, but too thin to read: a review item (no amount) or, when the amount was printed,
        # the normal "money in or out?" question. Never a transaction on its own.
        se.state = "unsure" if ev.amount_paise else "review"
        out.unsure, out.review_item = bool(ev.amount_paise), not ev.amount_paise
        return out
    if ev.direction == "unknown":
        se.state = "unsure"
        out.unsure = True
        return out
    se.state = None
    ref = normalize_ref(ev.reference)
    review = m.state == "ambiguous"

    # 1. same reference
    if ref:
        same = [t for t in _find_same_ref(db, owner, ref) if t.direction == ev.direction]
        exact = [t for t in same if t.amount_paise == ev.amount_paise and _accounts_compatible(t, m.assign)]
        if len(exact) >= 1:
            _enrich(db, exact[0], ev, ref, m.assign, se)
            out.tx, out.merged = exact[0], True
            return out
        if same:
            review = True  # same reference but different amount/account: let the user look
            ref = None     # do not claim the reference key

    # 2. tight window on a different channel
    cands = _window_candidates(db, owner, ev, ref, m.assign)
    if len(cands) > 1:
        # several same-amount payments within the window (e.g. a Rs 1 test sent twice): take the one clearly
        # nearest in time (>= 60 s nearer than the next); otherwise do not guess, keep it apart for review
        ranked = sorted(cands, key=lambda t: abs((t.occurred_at - ev.occurred_at).total_seconds()))
        gap = lambda t: abs((t.occurred_at - ev.occurred_at).total_seconds())  # noqa: E731
        if gap(ranked[1]) - gap(ranked[0]) >= NEAREST_MARGIN_S:
            cands = ranked[:1]
    if not cands:
        cands = _email_late_candidates(db, owner, ev, ref, m.assign)  # exactly one, or nothing
        cands = [t for t in cands if _channel_key(ev.source, ev.package_name, ev.app_source) not in _source_keys(db, t)]
    if len(cands) == 1:
        _enrich(db, cands[0], ev, ref, m.assign, se)
        out.tx, out.merged = cands[0], True
        _self_transfer(db, cands[0], out)
        return out
    if len(cands) > 1:
        review = True

    # 3. new transaction (ref_key unique guards concurrent devices)
    try:
        with db.begin_nested():
            tx = _create(db, owner, ev, ref, m.assign, se, review)
    except IntegrityError:
        same = [t for t in _find_same_ref(db, owner, ref) if t.direction == ev.direction] if ref else []
        if not same:
            raise
        _enrich(db, same[0], ev, ref, m.assign, se)
        out.tx, out.merged = same[0], True
        return out
    out.tx, out.created, out.review = tx, True, tx.needs_review
    _self_transfer(db, tx, out)
    return out


# ---------------- self-transfers ----------------
def _confirmed_own(db: Session, account_id: Optional[uuid.UUID]) -> bool:
    if account_id is None:
        return False
    a = db.get(Account, account_id)
    return a is not None and a.confirmation_state == "confirmed"


def _self_transfer(db: Session, tx: Transaction, out: Optional[Outcome] = None) -> Optional[Transaction]:
    if tx.kind != "unclassified" or tx.status != "success" or tx.merged_into_id is not None:
        return None
    if not _confirmed_own(db, tx.account_id) or tx.transfer_review is not None:
        return None
    other_dir = "in" if tx.direction == "out" else "out"
    rows = [t for t in db.execute(select(Transaction).where(
        Transaction.owner_id == tx.owner_id, Transaction.merged_into_id.is_(None), Transaction.id != tx.id,
        Transaction.direction == other_dir, Transaction.amount_paise == tx.amount_paise,
        Transaction.status == "success", Transaction.kind == "unclassified", Transaction.transfer_review.is_(None),
        Transaction.account_id.is_not(None), Transaction.account_id != tx.account_id,
        Transaction.occurred_at >= tx.occurred_at - SELF_TRANSFER_WINDOW,
        Transaction.occurred_at <= tx.occurred_at + SELF_TRANSFER_WINDOW,
    )).unique().scalars() if _confirmed_own(db, t.account_id)]
    # a shared reference across legs narrows it down; otherwise exactly one candidate is required
    ref = normalize_ref(tx.reference)
    if ref and len(rows) > 1:
        rows = [t for t in rows if normalize_ref(t.reference) == ref] or rows
    if len(rows) != 1:
        return None
    peer = rows[0]
    for a, b in ((tx, peer), (peer, tx)):
        a.kind = "self_transfer"
        a.transfer_review = "auto"
        a.transfer_peer_id = b.id
        a.needs_review = False if a.person_id is None and a.duplicate_candidate_of_id is None else a.needs_review
    db.flush()
    ledger.sync_transaction(db, tx)
    ledger.sync_transaction(db, peer)
    if out is not None:
        out.extra.append(peer)
    return peer


# ---------------- replay / account decisions ----------------
def replay_skipped(db: Session, owner: uuid.UUID, code: str, suffix: str) -> list[Transaction]:
    """Turn events kept as "skipped" (rejected account / tracking off) into transactions."""
    made = []
    for se in db.execute(select(SourceEvent).where(
            SourceEvent.owner_id == owner, SourceEvent.bank_code == code, SourceEvent.account_suffix == suffix,
            SourceEvent.state == "skipped").order_by(SourceEvent.created_at)).scalars().all():
        try:
            ev = schemas.EventIn.model_validate(se.payload)
        except Exception:  # noqa: BLE001 - malformed old payload stays skipped
            continue
        res = ingest(db, owner, ev, se, replay=True)
        if res.tx is not None:
            made.append(res.tx)
    return made


def assign_past(db: Session, acc: Account) -> list[Transaction]:
    """After confirming an account: attach earlier unassigned captured transactions with its (bank, suffix)."""
    if not acc.bank_code or not acc.masked_suffix:
        return []
    if len([a for a in _accounts_for(db, acc.owner_id, acc.bank_code, acc.masked_suffix)
            if a.confirmation_state == "confirmed"]) != 1:
        return []
    done = []
    for se in db.execute(select(SourceEvent).where(
            SourceEvent.owner_id == acc.owner_id, SourceEvent.bank_code == acc.bank_code,
            SourceEvent.account_suffix == acc.masked_suffix, SourceEvent.transaction_id.is_not(None))).scalars():
        tx = _root(db, db.get(Transaction, se.transaction_id))
        if tx is not None and tx.account_id is None:
            tx.account_id = acc.id
            done.append(tx)
    db.flush()
    for tx in done:
        _self_transfer(db, tx)
    return done


def split_source(db: Session, tx: Transaction, src: TransactionSource) -> Transaction:
    """"These are different": move one capture source out into its own transaction."""
    se = db.get(SourceEvent, src.source_event_id) if src.source_event_id else None
    if se is None:
        raise ValueError("this source cannot be separated")
    ev = schemas.EventIn.model_validate(se.payload)
    if ev.direction == "unknown":
        raise ValueError("this source cannot be separated")
    for f, v in (src.enriched_fields or {}).items():
        if f in ENRICHABLE and getattr(tx, f) == v:
            setattr(tx, f, None)
            if f == "reference":
                tx.ref_key = None
        elif f == "account_id" and str(tx.account_id) == v:
            tx.account_id = None
        elif f == "person_id" and str(tx.person_id) == v:
            tx.person_id = None
        elif f == "status_from":
            tx.status = v
    db.delete(src)
    db.flush()
    m = match_account(db, tx.owner_id, ev)
    new = create_transaction(
        db, tx.owner_id, amount_paise=ev.amount_paise, direction=ev.direction, occurred_at=ev.occurred_at,
        source=ev.source, kind=_kind_for(ev), status=ev.status, account_id=m.assign.id if m.assign else None,
        reference=ev.reference.strip() if ev.reference else None, counterparty_raw=ev.counterparty_raw,
        app_source=ev.app_source, needs_review=False, source_event_id=se.id,
    )
    new.upi_id, new.channel = ev.upi_id, ev.channel
    for s in new.sources:
        s.package_name, s.sender_header = ev.package_name, ev.sender_header
    se.transaction_id = new.id
    if tx.duplicate_candidate_of_id == new.id:
        tx.duplicate_candidate_of_id = None
    db.flush()
    ledger.sync_transaction(db, tx)
    return new


def release_pending_accounts(db: Session, owner: Optional[uuid.UUID] = None) -> int:
    """One-time / idempotent: confirm accounts left "pending" by the old ask-first flow and let their
    transactions attach. Ambiguous (suffix shared by several confirmed accounts) is left alone."""
    stmt = select(Account).where(Account.confirmation_state == "pending", Account.bank_code.is_not(None),
                                 Account.masked_suffix.is_not(None))
    if owner is not None:
        stmt = stmt.where(Account.owner_id == owner)
    n = 0
    for acc in db.execute(stmt).scalars().all():
        confirm_auto(db, acc)
        if acc.tracking_enabled:
            replay_skipped(db, acc.owner_id, acc.bank_code, acc.masked_suffix)
        n += 1
    return n


def detach_account(db: Session, acc: Account) -> int:
    """"Not mine": the account's transactions are kept but no longer belong to it."""
    rows = list(db.execute(select(Transaction).where(
        Transaction.owner_id == acc.owner_id, Transaction.account_id == acc.id)).unique().scalars())
    for tx in rows:
        tx.account_id = None
    db.flush()
    return len(rows)
