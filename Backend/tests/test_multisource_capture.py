"""Multi-source capture: bank SMS, payment-app / bank-app notification, bank e-mail alert, shared receipt.

One payment seen through any of them is ONE transaction (reference first; then bank + account + amount + direction +
time window; never on the amount alone), every source is kept on it, amounts are never rejected for being small,
and an alert with no amount becomes a review item (no transaction).
"""

import itertools
from datetime import datetime, timedelta, timezone

import pytest

from connections import SessionLocal
from app.models import SourceEvent, Transaction

REF = "634812345678"


def iso(delta_min=0):
    return (datetime.now(timezone.utc) - timedelta(minutes=delta_min)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def ev(key, source, app="bank", pkg=None, at=0, **kw):
    e = {"event_key": key, "source": source, "app_source": app, "package_name": pkg, "amount_paise": 100,
         "direction": "out", "occurred_at": iso(at), "parser_version": "2.0.0"}
    e.update(kw)
    return e


def sms(key="sms", **kw):
    kw.setdefault("reference", REF)
    kw.setdefault("bank_code", "HDFC")
    kw.setdefault("account_suffix", "1234")
    return ev(key, "sms", pkg="android.sms.direct", sender_header="AX-HDFCBK-S", **kw)


def email(key="mail", **kw):
    kw.setdefault("reference", REF)
    kw.setdefault("bank_code", "HDFC")
    kw.setdefault("bank_name", "HDFC Bank")
    kw.setdefault("account_suffix", "1234")
    return ev(key, "email", pkg="com.google.android.gm", sender_header="HDFC Bank InstaAlerts", **kw)


def phonepe(key="pp", **kw):
    kw.setdefault("counterparty_raw", "Ravi Kumar")
    return ev(key, "notification", app="phonepe", pkg="com.phonepe.app", **kw)


def bankapp(key="yono", **kw):
    return ev(key, "notification", app="bank", pkg="com.snapwork.hdfc", **kw)


def receipt(key="rcpt", **kw):
    return ev(key, "receipt", app="phonepe", pkg="android.share", **kw)


def post(u, *events):
    r = u.post("/v1/events/batch", json={"events": list(events)})
    assert r.status_code == 200, r.text
    return r.json()


def txs(u):
    return u.get("/v1/transactions", params={"limit": 100}).json()["items"]


def detail(u, tid):
    return u.get(f"/v1/transactions/{tid}").json()


@pytest.mark.parametrize("order", list(itertools.permutations(["sms", "email", "phonepe"])), ids="-".join)
def test_sms_email_and_phonepe_same_reference_is_one_payment_in_any_order(user, order):
    makers = {"sms": sms, "email": email, "phonepe": lambda **k: phonepe(reference=REF, **k)}
    for name in order:
        post(user, makers[name]())
    rows = txs(user)
    assert len(rows) == 1, rows
    t = detail(user, rows[0]["id"])
    assert sorted(s["source"] for s in t["sources"]) == ["email", "notification", "sms"]
    assert {s["package_name"] for s in t["sources"]} == {"android.sms.direct", "com.google.android.gm", "com.phonepe.app"}
    assert t["reference"] == REF and t["counterparty_raw"] == "Ravi Kumar"


@pytest.mark.parametrize("order", list(itertools.permutations(["sms", "email", "phonepe", "bankapp", "receipt"]))[::9],
                         ids="-".join)
def test_five_sources_one_reference_one_payment(user, order):
    makers = {"sms": sms, "email": email, "phonepe": lambda **k: phonepe(reference=REF, **k),
              "bankapp": lambda **k: bankapp(reference=REF, **k), "receipt": lambda **k: receipt(reference=REF, **k)}
    for name in order:
        post(user, makers[name]())
    rows = txs(user)
    assert len(rows) == 1, rows
    assert len(detail(user, rows[0]["id"])["sources"]) == 5


def test_email_only_capture(user):
    body = post(user, email())
    assert body["accepted"] == 1
    rows = txs(user)
    assert len(rows) == 1 and rows[0]["source"] == "email"
    t = detail(user, rows[0]["id"])
    assert t["sources"][0]["source"] == "email" and t["sources"][0]["package_name"] == "com.google.android.gm"


def test_notification_only_and_receipt_only_capture(user):
    post(user, phonepe("a", at=60, amount_paise=500), receipt("b", at=0, amount_paise=700))
    rows = {r["amount_paise"]: r for r in txs(user)}
    assert rows[500]["source"] == "notification" and rows[700]["source"] == "receipt"


def test_two_ten_rupee_payments_with_different_references_stay_two(user):
    post(user, email("a", amount_paise=1000, reference="634800000001"),
         sms("b", amount_paise=1000, reference="634800000002"))
    post(user, phonepe("c", amount_paise=1000, reference="634800000001"))
    rows = txs(user)
    assert len(rows) == 2
    assert sorted(len(detail(user, r["id"])["sources"]) for r in rows) == [1, 2]


def test_no_references_same_minute_different_banks_are_two_payments(user):
    post(user, sms("a", reference=None, at=1))
    post(user, email("b", reference=None, bank_code="ICICI", bank_name="ICICI Bank", account_suffix=None, at=0))
    assert len(txs(user)) == 2


def test_no_references_same_bank_inside_the_window_is_one_payment(user):
    post(user, sms("a", reference=None, at=3))
    post(user, email("b", reference=None, account_suffix=None, at=0))
    rows = txs(user)
    assert len(rows) == 1 and len(detail(user, rows[0]["id"])["sources"]) == 2


def test_no_references_different_account_suffix_is_two_payments(user):
    post(user, sms("a", reference=None, at=1))
    post(user, email("b", reference=None, account_suffix="9999", at=0))
    assert len(txs(user)) == 2


def test_two_emails_without_references_are_two_payments(user):
    post(user, email("a", reference=None, at=2), email("b", reference=None, at=0))
    assert len(txs(user)) == 2


def test_email_hours_after_sms_merges_only_with_the_same_reference(user):
    post(user, sms("a", at=300))
    post(user, email("b", at=0))  # 5 hours later, same reference
    assert len(txs(user)) == 1


def test_email_hours_after_sms_without_reference_merges_within_six_hours(user):
    # the one long window: a bank e-mail notified hours after the bank SMS, same bank + account, no reference conflict
    post(user, sms("a", reference=None, at=300))
    post(user, email("b", reference=None, at=0))
    assert len(txs(user)) == 1


def test_email_more_than_six_hours_after_sms_is_not_merged(user):
    post(user, sms("a", reference=None, at=7 * 60))
    post(user, email("b", reference=None, at=0))
    assert len(txs(user)) == 2


def test_offline_queue_resend_is_harmless(user):
    batch = [email("e1"), sms("s1"), phonepe("p1", reference=REF)]
    first = post(user, *batch)
    again = post(user, *batch)
    assert first["accepted"] == 1 and again["accepted"] == 0 and again["duplicates"] == 3
    assert len(txs(user)) == 1


def test_multiple_banks_incoming_and_outgoing(user):
    post(user, sms("a", reference="634800000011", direction="out", amount_paise=20000),
         email("b", reference="634800000012", direction="in", amount_paise=20000, bank_code="ICICI",
               bank_name="ICICI Bank", account_suffix="5678"))
    rows = txs(user)
    assert sorted((r["direction"], r["source"]) for r in rows) == [("in", "email"), ("out", "sms")]


@pytest.mark.parametrize("paise", [100, 10000, 20000, 20001, 49900, 50000, 50001, 50100])
@pytest.mark.parametrize("maker", ["sms", "email", "phonepe", "receipt"])
def test_no_amount_is_rejected_for_being_small(user, maker, paise):
    e = {"sms": sms, "email": email, "phonepe": phonepe, "receipt": receipt}[maker](amount_paise=paise, reference=None)
    body = post(user, e)
    assert body["accepted"] == 1
    assert [r["amount_paise"] for r in txs(user)] == [paise]


def test_unknown_source_is_refused(user):
    r = user.post("/v1/events/batch", json={"events": [ev("x", "whatsapp")]})
    assert r.status_code == 422


def test_amount_is_required_unless_review_item(user):
    r = user.post("/v1/events/batch", json={"events": [email("x", amount_paise=None)]})
    assert r.status_code == 422
    r = user.post("/v1/events/batch", json={"events": [email("y", amount_paise=0)]})
    assert r.status_code == 422


# ---- review items ------------------------------------------------------------------------------------------------
def review(key="rv", **kw):
    e = ev(key, "email", pkg="com.google.android.gm", amount_paise=None, direction="unknown", bank_code="HDFC",
           bank_name="HDFC Bank", review_only=True)
    e.update(kw)
    return e


def test_alert_without_amount_is_a_review_item_not_a_transaction(user):
    body = post(user, review())
    assert body["accepted"] == 0 and body["needs_review"] == 1
    assert txs(user) == []
    assert user.get("/v1/events/unsure").json()["items"] == []
    items = user.get("/v1/notifications", params={"limit": 50}).json()["items"]
    assert [n["title_key"] for n in items] == ["notif.email_review.title"]
    with SessionLocal() as db:
        se = db.query(SourceEvent).filter(SourceEvent.owner_id == user.owner).one()
        assert se.state == "review" and se.transaction_id is None
        assert "body" not in se.payload and se.payload.get("amount_paise") is None  # nulls are not stored
    # same alert again: still one item
    post(user, review())
    assert len(user.get("/v1/notifications", params={"limit": 50}).json()["items"]) == 1


def test_review_item_with_printed_amount_asks_in_or_out_and_resolves(user):
    post(user, receipt("r1", amount_paise=25000, direction="unknown", review_only=True))
    assert txs(user) == []
    unsure = user.get("/v1/events/unsure").json()["items"]
    assert len(unsure) == 1 and unsure[0]["amount_paise"] == 25000
    r = user.post(f"/v1/events/unsure/{unsure[0]['id']}/resolve", json={"direction": "out"})
    assert r.status_code == 200, r.text
    rows = txs(user)
    assert len(rows) == 1 and rows[0]["amount_paise"] == 25000 and rows[0]["source"] == "receipt"


def test_data_isolation_between_owners(user, make_user):
    other_user = make_user()
    post(user, email())
    assert txs(other_user) == []
    post(other_user, email())
    assert len(txs(user)) == 1 and len(txs(other_user)) == 1
