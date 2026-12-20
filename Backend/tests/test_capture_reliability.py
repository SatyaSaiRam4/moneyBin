"""No payment lost, none counted twice: GPay/PhonePe/Paytm + SMS duplicates, single-channel capture,
offline retries (whole or half batches), and the same event arriving for two different accounts."""

from datetime import datetime, timedelta, timezone


def iso(delta_min=0):
    return (datetime.now(timezone.utc) - timedelta(minutes=delta_min)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def app_event(key, app="gpay", pkg="com.google.android.apps.nbu.paisa.user", amount=45000, direction="out",
              at=1, **kw):
    e = {"event_key": key, "source": "notification", "app_source": app, "package_name": pkg,
         "amount_paise": amount, "direction": direction, "counterparty_raw": "Test Shop", "occurred_at": iso(at),
         "parser_version": "2.0.0"}
    e.update(kw)
    return e


def sms_event(key, ref="634800077001", amount=45000, direction="out", at=0, **kw):
    e = {"event_key": key, "source": "sms", "app_source": "bank", "package_name": "com.moneybin.sms",
         "sender_header": "AD-UNIONB", "amount_paise": amount, "direction": direction, "bank_code": "UNION",
         "bank_name": "Union Bank of India", "account_suffix": "8266", "reference": ref, "occurred_at": iso(at),
         "parser_version": "2.0.0"}
    e.update(kw)
    return e


def post(u, *events):
    r = u.post("/v1/events/batch", json={"events": list(events)})
    assert r.status_code == 200, r.text
    return r.json()


def txs(u):
    return u.get("/v1/transactions", params={"limit": 100}).json()["items"]


def test_gpay_alert_and_bank_sms_debit_are_one_payment(user):
    post(user, app_event("g1"))
    post(user, sms_event("s1"))
    rows = txs(user)
    assert len(rows) == 1 and rows[0]["amount_paise"] == 45000 and rows[0]["direction"] == "out"
    assert user.get(f"/v1/transactions/{rows[0]['id']}").json()["reference"] == "634800077001"


def test_sms_only_payment_is_kept(user):
    r = post(user, sms_event("only-sms"))
    assert r["accepted"] == 1
    assert len(txs(user)) == 1


def test_app_alert_only_payment_is_kept(user):
    r = post(user, app_event("only-app", app="phonepe", pkg="com.phonepe.app"))
    assert r["accepted"] == 1
    assert len(txs(user)) == 1


def test_phone_reboot_resends_everything_nothing_is_doubled(user):
    batch = [app_event("r1", at=5), sms_event("r2", ref="634800077002", amount=9900, at=4),
             app_event("r3", app="paytm", pkg="net.one97.paytm", amount=1200, direction="in", at=3)]
    first = post(user, *batch)
    again = post(user, *batch)
    assert first["accepted"] == 3
    assert again["accepted"] == 0 and again["duplicates"] == 3
    assert len(txs(user)) == 3


def test_half_delivered_batch_retried_completes_without_doubling(user):
    a, b, c = (sms_event(f"h{i}", ref=f"63480007710{i}", amount=1000 * (i + 1), at=i + 1) for i in range(3))
    post(user, a)  # connection dropped after the first one was saved
    r = post(user, a, b, c)  # the phone retries the whole batch
    assert r["accepted"] == 2 and r["duplicates"] == 1
    assert sorted(t["amount_paise"] for t in txs(user)) == [1000, 2000, 3000]


def test_same_payment_in_one_batch_is_one_payment(user):
    r = post(user, app_event("b1"), sms_event("b2"))
    assert len(txs(user)) == 1
    assert r["accepted"] + r["duplicates"] >= 2


def test_two_real_payments_with_same_amount_both_survive(user):
    post(user, sms_event("t1", ref="634800088001", at=30), sms_event("t2", ref="634800088002", at=2))
    assert len(txs(user)) == 2


def test_another_profile_with_the_same_event_key_gets_its_own_payment(make_user):
    a, b = make_user(), make_user()
    ev = sms_event("shared-key")
    assert post(a, ev)["accepted"] == 1
    assert post(b, ev)["accepted"] == 1  # keys are per owner: signing in as someone else never hides a payment
    assert len(txs(a)) == 1 and len(txs(b)) == 1
    assert txs(a)[0]["id"] != txs(b)[0]["id"]


def test_failed_payment_is_not_counted_as_spending(user):
    post(user, sms_event("f1", status="failed", ref="634800099001"))
    d = user.get("/v1/dashboard", params={"month": datetime.now(timezone.utc).strftime("%Y-%m")}).json()
    assert d["expense_paise"] == 0
