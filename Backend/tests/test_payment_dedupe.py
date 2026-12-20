"""One payment seen through several channels = ONE transaction and ONE centre item, in any arrival order.

The three real formats of the same ₹1 credit (names, references and balances sanitised):
  - Paytm alert   "Received ₹1 from <NAME>" + "Deposited in your Union Bank Of India - 8266"  (name, no reference)
  - Union SMS     "A/c *8266 Credited for Rs:1.00 ... by Mob Bk ref no <12 digits>"          (reference, no name)
  - PhonePe alert "Received ₹1 from <NAME>"                                                   (name, no reference)
Also: the "name only when missing" rules for the Notification Centre, the name given on the phone, the backlog tidy.
"""

import itertools
import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.models import Notification
from app.services import notifications as notif
from connections import SessionLocal

REF = "603412345678"


def iso(delta_min=0):
    return (datetime.now(timezone.utc) - timedelta(minutes=delta_min)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def sms(key="sms1", ref=REF, at=0, **kw):
    e = {"event_key": key, "source": "sms", "app_source": "bank", "package_name": "com.moneybin.sms",
         "sender_header": "JX-UNIONB-S", "amount_paise": 100, "direction": "in", "bank_code": "UNION",
         "bank_name": "Union Bank of India", "account_suffix": "8266", "reference": ref, "occurred_at": iso(at),
         "parser_version": "2.0.0"}
    e.update(kw)
    return e


def paytm(key="paytm1", at=0, **kw):
    e = {"event_key": key, "source": "notification", "app_source": "paytm", "package_name": "net.one97.paytm",
         "amount_paise": 100, "direction": "in", "counterparty_raw": "Test Person Alpha", "bank_code": "UNION",
         "bank_name": "Union Bank of India", "account_suffix": "8266", "occurred_at": iso(at),
         "parser_version": "2.0.0"}
    e.update(kw)
    return e


def phonepe(key="pp1", at=0, **kw):
    e = {"event_key": key, "source": "notification", "app_source": "phonepe", "package_name": "com.phonepe.app",
         "amount_paise": 100, "direction": "in", "counterparty_raw": "Test Person Alpha", "occurred_at": iso(at),
         "parser_version": "2.0.0"}
    e.update(kw)
    return e


def post(u, *events):
    r = u.post("/v1/events/batch", json={"events": list(events)})
    assert r.status_code == 200, r.text
    return r.json()


def txs(u):
    return u.get("/v1/transactions", params={"limit": 100}).json()["items"]


def items(u, type_=None, unresolved=False):
    out = u.get("/v1/notifications", params={"limit": 200}).json()["items"]
    return [n for n in out if (type_ is None or n["type"] == type_) and (not unresolved or not n["resolved_at"])]


SOURCES = {"sms": sms, "paytm": paytm, "phonepe": phonepe}


@pytest.mark.parametrize("order", list(itertools.permutations(["sms", "paytm", "phonepe"])), ids="-".join)
def test_same_payment_three_channels_any_order_is_one_payment(user, order):
    for i, name in enumerate(order):
        # the SMS may arrive minutes after the app alert (and the other way round)
        post(user, SOURCES[name](at=0 if name != "sms" else 2))
    rows = txs(user)
    assert len(rows) == 1, rows
    t = user.get(f"/v1/transactions/{rows[0]['id']}").json()
    assert len(t["sources"]) == 3
    assert t["amount_paise"] == 100 and t["reference"] == REF and t["counterparty_raw"] == "Test Person Alpha"
    # exactly one centre item for the payment, and nothing asking for a name (a name arrived)
    assert len(items(user, "incoming_transaction")) == 1
    assert items(user, "unknown_counterparty", unresolved=True) == []
    assert items(user, "missing_purpose") == []


def test_inbox_catch_up_rereading_a_captured_sms_creates_nothing(user):
    post(user, sms())
    body = post(user, sms())  # same event key: the catch-up reader re-read it
    assert body["duplicates"] == 1 and body["accepted"] == 0
    assert len(txs(user)) == 1 and len(items(user, "incoming_transaction")) == 1


def test_same_amount_twice_with_different_references_is_two_payments(user):
    post(user, sms("a", ref="603400000001", at=3), sms("b", ref="603400000002", at=1))
    assert len(txs(user)) == 2
    # their app alerts (no reference) must not collapse the two into one either
    post(user, paytm("p1", at=3))
    post(user, paytm("p2", at=1))
    rows = txs(user)
    assert len(rows) == 2, rows
    assert sorted(r["reference"] for r in rows) == ["603400000001", "603400000002"]


def test_different_references_never_merge_even_with_same_minute(user):
    post(user, sms("a", ref="603400000001"))
    post(user, sms("b", ref="603400000002", source="notification", package_name="com.google.android.apps.messaging"))
    assert len(txs(user)) == 2


def test_same_amount_far_apart_without_references_is_two_payments(user):
    post(user, paytm("p1", at=40), sms("s1", ref=None, at=0))
    assert len(txs(user)) == 2


def test_equal_references_merge_with_no_time_limit(user):
    post(user, sms("a", at=600))
    post(user, sms("b", source="notification", package_name="com.google.android.apps.messaging", at=0))
    assert len(txs(user)) == 1


def test_late_nameless_sms_then_named_paytm_alert_cancels_the_name_question(user):
    post(user, sms())
    assert len(items(user, "unknown_counterparty", unresolved=True)) == 1  # nameless: asked once
    post(user, paytm(at=1))
    rows = txs(user)
    assert len(rows) == 1 and rows[0]["counterparty_raw"] == "Test Person Alpha"
    assert items(user, "unknown_counterparty", unresolved=True) == []  # the name arrived: item closed


def test_a_named_payment_gets_no_name_item_and_no_purpose_item(user):
    post(user, paytm(direction="out"))
    assert items(user, "unknown_counterparty") == [] and items(user, "missing_purpose") == []
    # it is still a "needs your answer" question in the app (person), but no centre item for it
    assert [q["kind"] for q in user.get("/v1/questions").json()["items"]] == ["who"]


def test_old_catch_up_payment_never_creates_a_name_item(user):
    post(user, sms(at=60 * 30))  # 30 hours old: inbox catch-up
    assert items(user, "unknown_counterparty") == []


def test_nameless_payment_one_item_and_unread_count_is_unresolved_only(user):
    post(user, sms())
    assert len(items(user, "unknown_counterparty", unresolved=True)) == 1
    first = user.get("/v1/notifications").json()["unread_count"]
    assert first == 3  # the payment line + "who was it?" + "Added Union ••8266"
    n = items(user, "unknown_counterparty")[0]
    p = user.post("/v1/persons", json={"display_name": "Munawar"}).json()
    r = user.post(f"/v1/notifications/{n['id']}/action", json={"action": "answer", "person_id": p["id"]})
    assert r.status_code == 200, r.text
    assert user.get("/v1/notifications/unread-count").json()["unread_count"] == 2


# ---------------- the name given on the phone ----------------
def test_events_name_links_the_person_and_closes_the_item(user):
    post(user, sms())
    r = user.post("/v1/events/name", json={"event_key": "sms1", "name": "munawar", "phone": "+91 98765 43210"})
    assert r.status_code == 200, r.text
    assert r.json()["person_name"] == "munawar" and r.json()["kept"] is False
    t = txs(user)[0]
    assert t["person_id"] == r.json()["person_id"]
    assert items(user, "unknown_counterparty", unresolved=True) == []
    ids = user.get(f"/v1/persons/{t['person_id']}/identities").json()["items"]
    assert {i["kind"] for i in ids} == {"phone"}
    # same words again: nothing changes, no second person
    again = user.post("/v1/events/name", json={"event_key": "sms1", "name": "Munawar"})
    assert again.json()["kept"] is True and len(user.get("/v1/persons").json()["items"]) == 1
    # the next payment from the same name is recognised via the existing person (case-insensitive reuse)
    post(user, sms("sms2", ref="603499999999", at=0))
    r2 = user.post("/v1/events/name", json={"event_key": "sms2", "name": "MUNAWAR"})
    assert r2.json()["person_id"] == r.json()["person_id"]


def test_events_name_404_before_upload_and_name_rides_with_the_event(user):
    assert user.post("/v1/events/name", json={"event_key": "later", "name": "Ravi"}).status_code == 404
    out = post(user, sms("later", person_name="Ravi", person_phone="9876543210"))
    t = out["transactions"][0]
    assert t["person_id"] is not None
    assert items(user, "unknown_counterparty") == []  # named at upload: nothing to ask
    assert user.get(f"/v1/persons/{t['person_id']}").json()["display_name"] == "Ravi"


def test_maya_name_card_name_and_purpose(user):
    user.post("/v1/categories", json={"name": "Food"})
    post(user, sms(direction="out", reference="603400000009"))
    r = user.post("/v1/maya/payment-note", json={"event_key": "sms1", "text": "Munawar for lunch", "kind": "name"})
    assert r.status_code == 201, r.text
    card = r.json()
    assert card["fields"]["person_name"] == "Munawar" and card["fields"]["purpose"] == "food"
    assert txs(user)[0]["person_id"] is None  # nothing saved before the user says yes
    c = user.post(f"/v1/maya/actions/{card['id']}/confirm", json={"idempotency_key": "k-name-1", "source": "tap", "client_turn_id": "turn-0001-xyz"})
    assert c.status_code == 200, c.text
    t = txs(user)[0]
    assert t["person_id"] and t["purpose"] == "food"
    assert items(user, "unknown_counterparty", unresolved=True) == []


# ---------------- clean-up of the old backlog ----------------
def _row_ids(owner):
    with SessionLocal() as db:
        return db.query(Notification).filter(Notification.owner_id == owner).count()


def test_tidy_closes_duplicates_old_items_and_answered_ones(user):
    from app.models import Notification as N
    post(user, sms())
    owner = user.owner
    with SessionLocal() as db:
        base = db.query(N).filter(N.owner_id == owner, N.type == "incoming_transaction").one()
        # a duplicate of the same payment (another transaction id), an old item, and a purpose item
        for i, (typ, age) in enumerate([("incoming_transaction", 0), ("incoming_transaction", 80), ("missing_purpose", 0)]):
            db.add(N(owner_id=owner, type=typ, title_key="t", body_key="b", params=dict(base.params, transaction_id=None),
                     dedupe_key=f"txn:{uuid.uuid4()}:{typ}" if i == 0 else f"legacy:{i}", action_state="needed" if typ == "missing_purpose" else "none",
                     created_at=base.created_at - timedelta(hours=age) if age else base.created_at + timedelta(minutes=1)))
        db.commit()
        closed = notif.tidy(db, owner)
        db.commit()
        assert closed == 3
        assert notif.tidy(db, owner) == 0  # idempotent
        open_ = db.query(N).filter(N.owner_id == owner, N.resolved_at.is_(None)).all()
        assert {n.type for n in open_} >= {"incoming_transaction"}
        assert not [n for n in open_ if n.dedupe_key.startswith("legacy:")]
        assert len([n for n in open_ if n.type == "incoming_transaction"]) == 1  # the original stays
    assert _row_ids(owner) >= 4  # nothing was deleted
