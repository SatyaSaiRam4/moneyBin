"""Pure rules for shared expenses: splitting paise exactly, balances and debt simplification.

No database access. Everything is integer paise; remainders are distributed deterministically
(largest fractional remainder first, ties broken by input order) so splits always sum exactly.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Hashable, Iterable, Optional, Sequence

PERCENT_TOTAL = 10000  # percentages are given in basis points: 100% = 10000


class SplitError(ValueError):
    pass


def allocate(amount_paise: int, weights: Sequence[int]) -> list[int]:
    """Split ``amount_paise`` proportionally to ``weights`` so the parts sum exactly to the amount.

    Each part gets floor(amount * w / W); the leftover paise go one each to the parts with the
    largest fractional remainder (ties: earlier position first).
    """
    if amount_paise < 0:
        raise SplitError("amount must not be negative")
    if not weights or any(w < 0 for w in weights):
        raise SplitError("weights must be non-negative")
    total = sum(weights)
    if total <= 0:
        raise SplitError("weights must not all be zero")
    base = [amount_paise * w // total for w in weights]
    rems = [amount_paise * w % total for w in weights]
    leftover = amount_paise - sum(base)
    order = sorted(range(len(weights)), key=lambda i: (-rems[i], i))
    for i in order[:leftover]:
        base[i] += 1
    return base


def compute_split(amount_paise: int, method: str, values: Sequence[Optional[int]]) -> list[int]:
    """Owed paise per participant, in input order.

    - equal: values ignored
    - exact: values are paise and must sum exactly to the amount
    - percent: values are basis points and must sum to 10000
    - shares: values are positive share counts
    """
    n = len(values)
    if n == 0:
        raise SplitError("at least one participant is required")
    if method == "equal":
        return allocate(amount_paise, [1] * n)
    if any(v is None or v < 0 for v in values):
        raise SplitError(f"every participant needs a non-negative value for a '{method}' split")
    vals = [int(v) for v in values]  # type: ignore[arg-type]
    if method == "exact":
        if sum(vals) != amount_paise:
            raise SplitError(f"exact amounts sum to {sum(vals)} paise, expected {amount_paise}")
        return vals
    if method == "percent":
        if sum(vals) != PERCENT_TOTAL:
            raise SplitError(f"percentages sum to {sum(vals) / 100:g}%, expected 100%")
        return allocate(amount_paise, vals)
    if method == "shares":
        if sum(vals) <= 0:
            raise SplitError("shares must not all be zero")
        return allocate(amount_paise, vals)
    raise SplitError(f"unknown split method: {method}")


# ---------------- balances ----------------
Edge = tuple[Hashable, Hashable]


def expense_edges(parts: Iterable[tuple[Hashable, int, int]]) -> dict[Edge, int]:
    """Who owes whom for ONE expense, given (member, paid, owed) rows.

    Each member's net = paid - owed. Debtors are matched to creditors in input order. Returns
    {(debtor, creditor): paise}.
    """
    debtors: list[list] = []
    creditors: list[list] = []
    for member, paid, owed in parts:
        net = paid - owed
        if net < 0:
            debtors.append([member, -net])
        elif net > 0:
            creditors.append([member, net])
    edges: dict[Edge, int] = defaultdict(int)
    i = j = 0
    while i < len(debtors) and j < len(creditors):
        take = min(debtors[i][1], creditors[j][1])
        edges[(debtors[i][0], creditors[j][0])] += take
        debtors[i][1] -= take
        creditors[j][1] -= take
        if debtors[i][1] == 0:
            i += 1
        if creditors[j][1] == 0:
            j += 1
    return dict(edges)


def pairwise_transfers(edges: Iterable[tuple[Hashable, Hashable, int]]) -> list[tuple[Hashable, Hashable, int]]:
    """Net raw debts per pair. Input/outputs are (from_debtor, to_creditor, paise).

    A settlement "A paid B x" is passed as the debt (B, A, x): it cancels A's debt to B.
    Output is sorted by amount desc then by key repr for determinism.
    """
    pair: dict[frozenset, dict] = {}
    for a, b, amt in edges:
        if a == b or amt == 0:
            continue
        key = frozenset((a, b))
        d = pair.setdefault(key, defaultdict(int))
        d[(a, b)] += amt
    out = []
    for key, d in pair.items():
        a, b = sorted(key, key=str)
        net = d.get((a, b), 0) - d.get((b, a), 0)
        if net > 0:
            out.append((a, b, net))
        elif net < 0:
            out.append((b, a, -net))
    return sorted(out, key=lambda t: (-t[2], str(t[0]), str(t[1])))


def net_balances(edges: Iterable[tuple[Hashable, Hashable, int]]) -> dict[Hashable, int]:
    """Net per member from debts (from owes to): positive = is owed money."""
    net: dict[Hashable, int] = defaultdict(int)
    for a, b, amt in edges:
        net[a] -= amt
        net[b] += amt
    return dict(net)


def simplify_debts(net: dict[Hashable, int], order: Optional[Sequence[Hashable]] = None) -> list[tuple[Hashable, Hashable, int]]:
    """Settle net balances with few transfers: repeatedly pay the largest creditor from the largest debtor.

    Produces at most n-1 transfers. ``order`` breaks ties deterministically (default: sorted by str).
    """
    if sum(net.values()) != 0:
        raise SplitError("balances do not sum to zero")
    rank = {m: i for i, m in enumerate(order or sorted(net, key=str))}
    debt = {m: -v for m, v in net.items() if v < 0}
    cred = {m: v for m, v in net.items() if v > 0}
    out = []
    while debt and cred:
        d = min(debt, key=lambda m: (-debt[m], rank.get(m, 0)))
        c = min(cred, key=lambda m: (-cred[m], rank.get(m, 0)))
        take = min(debt[d], cred[c])
        out.append((d, c, take))
        debt[d] -= take
        cred[c] -= take
        if debt[d] == 0:
            del debt[d]
        if cred[c] == 0:
            del cred[c]
    return out
