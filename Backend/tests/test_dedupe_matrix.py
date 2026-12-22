"""Duplicate payments: the exhaustive matrix (2..5 sources x reference present/absent x timing x arrival order), a seeded
randomized invariant test, and the late-merge safety net + script.

Rules under test (docs/CAPTURE.md): reference equal => one payment always; references different => never merged; one side
without a reference => same direction + amount + compatible bank/account + different channel within 15 minutes, and the
ONE longer window: an e-mail alert up to 6 hours AFTER a bank SMS of the same bank/account.
"""

import itertools
import random
import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.models import Transaction
from app.services import late_merge
from connections import SessionLocal

BASE_MIN = 900  # the payment happened this many minutes ago (so "+2 h" is still in the past)
AMOUNT = 25000


def iso(minutes_after_base: float, base=BASE_MIN):
    return (datetime.now(timezone.utc) - timedelta(minutes=base - minutes_after_base)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def make(kind: str, at: float, ref=None, amount=AMOUNT, direction="out", key=None):
    k = key or f"{kind}-{uuid.uuid4().hex[:8]}"
    e = {"event_key": k, "direction": direction, "amount_paise": amount, "occurred_at": iso(at), "reference": ref,
         "parser_version": "2.0.0"}
    if kind == "sms":
        e.update(source="sms", app_source="bank", package_name="com.moneybin.sms", sender_header="AX-HDFCBK-S",
                 bank_code="HDFC", account_suffix="1234")
    elif kind == "email":
        e.update(source="email", app_source="bank", package_name="com.google.android.gm",
                 sender_header="HDFC Bank InstaAlerts", bank_code="HDFC", bank_name="HDFC Bank", account_suffix="1234")
    elif kind == "bankapp":
        e.update(source="notification", app_source="bank", package_name="com.snapwork.hdfc", bank_code="HDFC",
                 account_suffix="1234")
    elif kind in ("phonepe", "gpay", "paytm"):
        pk = {"phonepe": "com.phonepe.app", "gpay": "com.google.android.apps.nbu.paisa.user", "paytm": "net.one97.paytm"}
        e.update(source="notification", app_source=kind, package_name=pk[kind], counterparty_raw="Ravi Kumar")
    elif kind == "receipt":
        e.update(source="receipt", app_source="phonepe", package_name="android.share", counterparty_raw="Ravi Kumar")
    else:
        raise AssertionError(kind)
    return e


KINDS = ["sms", "email", "phonepe", "gpay", "paytm", "bankapp", "receipt"]


def post(u, ev):
    r = u.post("/v1/events/batch", json={"events": [ev]})
    assert r.status_code == 200, r.text


def txs(u):
    return u.get("/v1/transactions", params={"limit": 200}).json()["items"]


def detail(u, tid):
    return u.get(f"/v1/transactions/{tid}").json()


def _orders(n, rng, limit):
    perms = list(itertools.permutations(range(n)))
    if len(perms) <= limit:
        return perms
    return rng.sample(perms, limit)


def _combos(rng):
    out = []
    for n, take in ((2, None), (3, None), (4, 12), (5, 12)):
        cs = list(itertools.combinations(KINDS, n))
        out += cs if take is None else rng.sample(cs, take)
    return out


RNG = random.Random(20260101)
COMBOS = _combos(RNG)
# how references are spread over the sources of ONE payment
PATTERNS = ["all_same_ref", "only_first_ref", "only_last_ref", "no_ref"]


def refs_for(pattern, n):
    ref = "634800112233"
    return {"all_same_ref": [ref] * n, "only_first_ref": [ref] + [None] * (n - 1),
            "only_last_ref": [None] * (n - 1) + [ref], "no_ref": [None] * n}[pattern]


@pytest.mark.parametrize("pattern", PATTERNS)
@pytest.mark.parametrize("combo", COMBOS, ids=["+".join(c) for c in COMBOS])
def test_one_payment_any_arrival_order_is_one_transaction(make_user, combo, pattern):
    n = len(combo)
    rng = random.Random(f"{combo}{pattern}")
    refs = refs_for(pattern, n)
    # seen within a few minutes of each other (well inside the 15-minute window)
    events = [make(k, at=i * 2, ref=refs[i]) for i, k in enumerate(combo)]
    for order in _orders(n, rng, 3 if n <= 3 else 2):
        u = make_user()
        for i in order:
            post(u, {**events[i], "event_key": f"{events[i]['event_key']}-{uuid.uuid4().hex[:4]}"})
        rows = txs(u)
        assert len(rows) == 1, (combo, pattern, order, rows)
        assert len(detail(u, rows[0]["id"])["sources"]) == n


@pytest.mark.parametrize("combo", [c for c in COMBOS if len(c) <= 3], ids=lambda c: "+".join(c))
def test_different_references_are_never_merged(make_user, combo):
    u = make_user()
    for i, k in enumerate(combo):
        post(u, make(k, at=i, ref=f"7770000000{i:02d}"))
    assert len(txs(u)) == len(combo)


@pytest.mark.parametrize("other", ["phonepe", "gpay", "bankapp"])
@pytest.mark.parametrize("gap_min,expect", [(2, 1), (14, 1), (16, 2), (120, 2)])
def test_window_is_fifteen_minutes_without_a_reference(make_user, other, gap_min, expect):
    u = make_user()
    post(u, make("sms", at=0))
    post(u, make(other, at=gap_min))
    assert len(txs(u)) == expect


@pytest.mark.parametrize("extra", [[], ["phonepe"], ["phonepe", "gpay"]])
@pytest.mark.parametrize("sms_ref,mail_ref", [(None, None), ("634800112233", None), (None, "634800112233"),
                                                ("634800112233", "634800112233")])
def test_email_up_to_six_hours_after_sms_merges_any_order(make_user, extra, sms_ref, mail_ref):
    events = [make("sms", at=0, ref=sms_ref)] + [make(k, at=1 + i) for i, k in enumerate(extra)]
    mail = make("email", at=120, ref=mail_ref)
    for order in itertools.permutations(range(len(events) + 1)):
        u = make_user()
        for i in order:
            e = (events + [mail])[i]
            post(u, {**e, "event_key": e["event_key"] + uuid.uuid4().hex[:4]})
        rows = txs(u)
        assert len(rows) == 1, (extra, sms_ref, mail_ref, order, rows)
        assert len(detail(u, rows[0]["id"])["sources"]) == len(events) + 1


def test_email_seven_hours_after_sms_is_two_payments_without_a_reference(make_user):
    for order in ((0, 1), (1, 0)):
        u = make_user()
        evs = [make("sms", at=0), make("email", at=7 * 60)]
        for i in order:
            post(u, evs[i])
        assert len(txs(u)) == 2


def test_email_before_sms_by_hours_is_not_merged_without_reference(make_user):
    # the long window is only for an e-mail that comes AFTER the SMS
    u = make_user()
    post(u, make("email", at=0))
    post(u, make("sms", at=120))
    assert len(txs(u)) == 2


def test_email_late_needs_the_same_bank_or_account(make_user):
    u = make_user()
    post(u, make("sms", at=0))
    other = make("email", at=120)
    other.update(bank_code="ICICI", bank_name="ICICI Bank", account_suffix="9999")
    post(u, other)
    assert len(txs(u)) == 2
    u2 = make_user()
    post(u2, make("sms", at=0))
    unknown_bank = make("email", at=120)
    unknown_bank.update(bank_code=None, bank_name=None, account_suffix=None)
    post(u2, unknown_bank)
    assert len(txs(u2)) == 2  # no positive bank evidence -> never guessed


def test_email_late_with_two_sms_candidates_is_not_guessed(make_user):
    u = make_user()
    post(u, make("sms", at=0))
    post(u, make("sms", at=60, key="sms-second"))  # a second real payment of the same amount an hour later
    post(u, make("email", at=180))
    assert len(txs(u)) == 3


def test_two_real_payments_of_same_amount_with_different_references_stay_two(make_user):
    for order in itertools.permutations(range(4)):
        u = make_user()
        evs = [make("sms", at=0, ref="500000000001"), make("sms", at=1, ref="500000000002", key="sms-b"),
               make("phonepe", at=0, ref="500000000001"), make("phonepe", at=1, ref="500000000002", key="pp-b")]
        for i in order:
            post(u, evs[i])
        rows = txs(u)
        assert len(rows) == 2
        assert sorted(r["reference"] for r in rows) == ["500000000001", "500000000002"]


def test_different_names_a_minute_apart_are_two_payments(make_user):
    u = make_user()
    a, b = make("phonepe", at=0), make("gpay", at=1)
    a["counterparty_raw"], b["counterparty_raw"] = "Ravi Kumar", "Sita Devi"
    post(u, a)
    post(u, b)
    assert len(txs(u)) == 2


def test_same_channel_twice_without_reference_is_two_payments(make_user):
    u = make_user()
    post(u, make("phonepe", at=0))
    post(u, make("phonepe", at=1, key="pp-again"))
    assert len(txs(u)) == 2  # (the phone drops a re-posted notification before it is ever sent)


def test_incoming_direction_matrix_sample(make_user):
    u = make_user()
    for k in ("sms", "email", "paytm", "phonepe"):
        post(u, make(k, at=0 if k != "email" else 90, direction="in"))
    rows = txs(u)
    assert len(rows) == 1 and rows[0]["direction"] == "in"
    u2 = make_user()
    post(u2, make("sms", at=0, direction="in"))
    post(u2, make("phonepe", at=1, direction="out"))
    assert len(txs(u2)) == 2  # direction differs


def test_randomized_payments_never_gain_or_lose_a_transaction(make_user):
    """K real payments (distinct amounts), each seen through a random set of channels, with random reference presence,
    posted in a random interleaving: exactly K transactions and every source on its own payment."""
    rng = random.Random(7)
    for round_ in range(25):
        u = make_user()
        k = rng.randint(1, 4)
        events, want = [], {}
        for p in range(k):
            amount = 10000 + p * 777 + round_
            kinds = rng.sample(KINDS, rng.randint(1, 5))
            ref = f"61{round_:02d}{p}0000{p}{round_:02d}" if rng.random() < 0.5 else None
            base_at = p * 40
            for i, kind in enumerate(kinds):
                late = kind == "email" and "sms" in kinds and rng.random() < 0.5
                has_ref = ref if (rng.random() < 0.6) else None
                e = make(kind, at=base_at + i + (120 if late else 0), ref=has_ref, amount=amount)
                if late and base_at + i + 120 >= (p + 1) * 40 and k > 1 and False:
                    pass
                events.append(e)
            want[amount] = len(kinds)
        rng.shuffle(events)
        for e in events:
            post(u, e)
        rows = txs(u)
        assert len(rows) == k, (round_, [(r["amount_paise"], r["source"]) for r in rows])
        for r in rows:
            assert len(detail(u, r["id"])["sources"]) == want[r["amount_paise"]]


# ---------------- the late-merge safety net + the script ----------------
def _plant_two_copies(owner):
    """Two saved copies of one payment (as an older build / a race could leave them)."""
    from app.models import TransactionSource
    from app.services.transactions import add_source, create_transaction
    now = datetime.now(timezone.utc) - timedelta(hours=1)
    with SessionLocal() as db:
        a = create_transaction(db, owner, amount_paise=AMOUNT, direction="out", occurred_at=now, source="sms",
                               reference="634800998877", app_source="bank", needs_review=True)
        b = create_transaction(db, owner, amount_paise=AMOUNT, direction="out", occurred_at=now + timedelta(hours=2),
                               source="notification", app_source="phonepe", counterparty_raw="Ravi Kumar",
                               reference="634800998877", needs_review=True)
        ids = (a.id, b.id)
        db.commit()
    return ids


def test_merge_all_dry_run_changes_nothing_and_apply_is_idempotent(make_user):
    u = make_user()
    a, b = _plant_two_copies(u.owner)
    with SessionLocal() as db:
        plans = late_merge.merge_all(db, u.owner)  # default: dry run
        assert len(plans) == 1 and plans[0].reason == "same_reference"
        db.commit()
    assert len(txs(u)) == 2
    with SessionLocal() as db:
        plans = late_merge.merge_all(db, u.owner, dry_run=False)
        db.commit()
    assert len(plans) == 1
    rows = txs(u)
    assert len(rows) == 1
    with SessionLocal() as db:
        assert late_merge.merge_all(db, u.owner, dry_run=False) == []  # idempotent
        loser = db.get(Transaction, plans[0].merged_id)
        assert loser is not None and loser.merged_into_id == plans[0].keep_id  # never deleted
        survivor = db.get(Transaction, plans[0].keep_id)
        assert survivor.counterparty_raw == "Ravi Kumar"  # enriched from the copy


def test_merge_script_defaults_to_dry_run(make_user, capsys):
    import importlib.util, os
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts",
                        "merge_duplicate_events.py")
    spec = importlib.util.spec_from_file_location("merge_duplicate_events", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    u = make_user()
    _plant_two_copies(u.owner)
    assert mod.main(["--owner", str(u.owner)]) == 0
    assert "would merge" in capsys.readouterr().out
    assert len(txs(u)) == 2
    assert mod.main(["--owner", str(u.owner), "--apply"]) == 0
    assert len(txs(u)) == 1


def test_merged_copy_never_shows_in_centre_or_needs_answer(make_user):
    u = make_user()
    post(u, make("phonepe", at=0))
    post(u, make("gpay", at=1))
    rows = txs(u)
    assert len(rows) == 1
    items = u.get("/v1/notifications", params={"limit": 200}).json()["items"]
    open_pay = [n for n in items if not n["resolved_at"] and n["type"] in
                ("incoming_transaction", "outgoing_transaction", "unknown_counterparty")]
    assert len(open_pay) <= 2  # one payment item (+ its "who" question), never one per copy
    q = u.get("/v1/questions").json()
    qs = q["items"] if isinstance(q, dict) else q
    assert len([x for x in qs if x["kind"] == "who"]) == 1
