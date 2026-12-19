"""Self-transfer / wallet top-up / credit-card bill detection (A17).

Only *suggests* a kind change; the user confirms (or dismisses) in the review inbox.
Detection rules (successful, non-merged transactions not already self_transfer/card_payment and not
already reviewed):

- pair: an `out` and an `in` of the same amount within 2 days between two different own accounts
  (or, without accounts, two different apps, neither linked to a person) -> self_transfer
- own account: counterparty text names one of the user's accounts (label or last 4 digits) -> self_transfer
- wallet top-up: money out to a Paytm / PhonePe / Amazon Pay / MobiKwik wallet ("add money", "wallet") -> self_transfer
- card bill: narration mentions a credit card bill (CC, credit card, BillDesk, CRED ...) and the user has a
  credit-card account or the narration says "credit card" -> card_payment
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Account, Transaction
from .common import tx_out

LOOKBACK_DAYS = 365
PAIR_WINDOW = timedelta(days=2)
SKIP_KINDS = ("self_transfer", "card_payment")

WALLET_RE = re.compile(
    r"(?i)(paytm|phonepe|amazon ?pay|mobikwik|freecharge|airtel ?money|jio ?money)\W*.*?"
    r"(wallet|add ?money|top ?-?up|load)|(wallet ?(top ?-?up|load|recharge)|add ?money to wallet)"
)
CARD_RE = re.compile(r"(?i)(\bcc\b|credit ?card|\bcc ?bill|billdesk|bill ?desk|\bcred\b|card ?bill|card ?payment)")


def _text(t: Transaction) -> str:
    return " ".join(x for x in (t.counterparty_raw, t.note, t.source_memo) if x)


def _own_account_match(text: str, accounts: list[Account], tx_account: Optional[uuid.UUID]) -> Optional[Account]:
    low = text.lower()
    for a in accounts:
        if a.id == tx_account:
            continue
        label = (a.label or "").strip().lower()
        if len(label) >= 4 and re.search(rf"(?<![a-z0-9]){re.escape(label)}(?![a-z0-9])", low):
            return a
        digits = re.sub(r"\D", "", a.masked_number or "")
        if len(digits) >= 4 and re.search(rf"(?<!\d){digits[-4:]}(?!\d)", low) and \
                re.search(r"(?i)(a/?c|acct|account|xx|\*)", text):
            return a
    return None


def suggestions(db: Session, owner: uuid.UUID, now: Optional[datetime] = None, limit: int = 100) -> list[dict]:
    now = now or datetime.now(timezone.utc)
    txs = list(db.execute(select(Transaction).where(
        Transaction.owner_id == owner, Transaction.merged_into_id.is_(None), Transaction.status == "success",
        Transaction.kind.notin_(SKIP_KINDS), Transaction.transfer_review.is_(None),
        Transaction.occurred_at >= now - timedelta(days=LOOKBACK_DAYS),
    ).order_by(Transaction.occurred_at.desc())).unique().scalars())
    accounts = list(db.execute(select(Account).where(Account.owner_id == owner, Account.confirmation_state == "confirmed")).scalars())
    acc_by_id = {a.id: a for a in accounts}
    has_card = any(a.type == "credit_card" for a in accounts)
    out: list[dict] = []
    used: set[uuid.UUID] = set()

    def add(kind: str, rule: str, reason: str, items: list[Transaction], confidence: str) -> None:
        for t in items:
            used.add(t.id)
        out.append({
            "id": f"{rule}:" + ":".join(str(t.id) for t in items),
            "rule": rule, "suggested_kind": kind, "reason": reason, "confidence": confidence,
            "transactions": [tx_out(t).model_dump(mode="json") for t in items],
        })

    # 1. pairs (same amount out/in within 2 days)
    outs = [t for t in txs if t.direction == "out"]
    ins = [t for t in txs if t.direction == "in"]
    for o in outs:
        best = None
        for i in ins:
            if i.id in used or i.amount_paise != o.amount_paise:
                continue
            if abs(i.occurred_at - o.occurred_at) > PAIR_WINDOW:
                continue
            if o.account_id and i.account_id:
                if o.account_id == i.account_id:
                    continue
            elif not (o.person_id is None and i.person_id is None and o.app_source and i.app_source
                      and o.app_source != i.app_source and "cash" not in (o.app_source, i.app_source)):
                continue
            if best is None or abs(i.occurred_at - o.occurred_at) < abs(best.occurred_at - o.occurred_at):
                best = i
        if best is not None and o.id not in used:
            src = acc_by_id.get(o.account_id) if o.account_id else None
            dst = acc_by_id.get(best.account_id) if best.account_id else None
            where = f" from {src.label} to {dst.label}" if src and dst else ""
            add("self_transfer", "pair", f"Same amount left and arrived within 2 days{where}", [o, best], "high")

    for t in txs:
        if t.id in used:
            continue
        text = _text(t)
        if not text:
            continue
        acc = _own_account_match(text, accounts, t.account_id)
        if acc is not None:
            add("self_transfer", "own_account", f"Counterparty matches your account “{acc.label}”", [t], "medium")
        elif t.direction == "out" and WALLET_RE.search(text):
            add("self_transfer", "wallet_topup", "Looks like a wallet top-up (money stays yours)", [t], "medium")
        elif t.direction == "out" and CARD_RE.search(text) and (has_card or re.search(r"(?i)credit ?card", text)):
            add("card_payment", "card_bill", "Looks like a credit card bill payment", [t], "medium")
        if len(out) >= limit:
            break
    return out[:limit]
