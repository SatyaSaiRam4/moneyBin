"""Name + purpose chain: card -> /maya/payment-note -> confirm -> the payment's person + purpose.
Atomic (both or nothing), idempotent (double tap, replay, offline-queue retry), one Person per typed name
(any letter case / spacing), the purpose never in the person's name, a merged copy's answer lands on the survivor."""

import uuid

from tests.test_payment_dedupe import post, sms, paytm

SENTENCE = "I paid to Munawar for the books purchase"


def persons(u):
    return [p["display_name"] for p in u.get("/v1/persons").json()["items"]]


def tx(u, tid=None):
    items = u.get("/v1/transactions").json()["items"]
    return items[0] if tid is None else next(t for t in items if t["id"] == tid)


def propose(u, key, text, kind="name"):
    r = u.post("/v1/maya/payment-note", json={"event_key": key, "kind": kind, "text": text})
    assert r.status_code == 201, r.text
    return r.json()


def confirm(u, action_id, idem):
    return u.post(f"/v1/maya/actions/{action_id}/confirm",
                  json={"idempotency_key": "idem-" + idem + "-0001", "source": "tap", "client_turn_id": "turn-" + uuid.uuid4().hex[:10]})


def test_sentence_name_and_purpose_land_in_their_own_fields(user):
    post(user, sms("s1", direction="out", reference="603400000001"))
    p = propose(user, "s1", SENTENCE)
    assert confirm(user, p["id"], "chain-1").status_code == 200
    t = tx(user)
    assert t["person_name"] == "Munawar" and t["purpose"] == "books purchase"
    assert "books" not in t["person_name"].lower()
    assert persons(user) == ["Munawar"]


def test_confirm_twice_and_replay_change_nothing(user):
    post(user, sms("s1", direction="out", reference="603400000001"))
    p = propose(user, "s1", SENTENCE)
    first = confirm(user, p["id"], "chain-2")
    again = confirm(user, p["id"], "chain-2")  # same idempotency key: double tap
    assert first.status_code == 200 and again.status_code == 200
    assert persons(user) == ["Munawar"]
    t = tx(user)
    # a brand-new proposal with the same words (offline queue retried later): still ONE person, same purpose
    p2 = propose(user, "s1", SENTENCE)
    confirm(user, p2["id"], "chain-2b")
    assert persons(user) == ["Munawar"]
    assert tx(user)["person_id"] == t["person_id"] and tx(user)["purpose"] == "books purchase"


def test_name_stage_then_purpose_stage(user):
    post(user, sms("s1", direction="out", reference="603400000001"))
    p = propose(user, "s1", "Munawar")
    assert p["fields"]["person_name"] == "Munawar" and not p["fields"].get("purpose")
    assert confirm(user, p["id"], "chain-3a").status_code == 200
    assert tx(user)["purpose"] is None and tx(user)["person_name"] == "Munawar"
    q = propose(user, "s1", "books", kind="purpose")
    assert confirm(user, q["id"], "chain-3b").status_code == 200
    t = tx(user)
    assert t["purpose"] == "books" and t["person_name"] == "Munawar"
    assert persons(user) == ["Munawar"]


def test_typed_name_matches_an_existing_person_ignoring_case_and_spaces(user):
    user.post("/v1/persons", json={"display_name": "Munawar Khan"})
    for i, typed in enumerate(["munawar khan", "  MUNAWAR   KHAN ", "Munawar  Khan"]):
        post(user, sms(f"s{i}", direction="out", reference=f"60340000010{i}", amount_paise=100 + i))
        r = user.post("/v1/events/name", json={"event_key": f"s{i}", "name": typed, "phone": "9876543210"})
        assert r.status_code == 200, r.text
    assert persons(user) == ["Munawar Khan"]
    ids = {t["person_id"] for t in user.get("/v1/transactions").json()["items"]}
    assert len(ids) == 1


def test_events_name_twice_is_idempotent(user):
    post(user, sms("s1", direction="out", reference="603400000001"))
    a = user.post("/v1/events/name", json={"event_key": "s1", "name": "Ravi"}).json()
    b = user.post("/v1/events/name", json={"event_key": "s1", "name": "ravi"}).json()
    assert a["person_id"] == b["person_id"] and persons(user) == ["Ravi"]
    assert b["kept"] is True


def test_name_given_for_a_merged_copy_lands_on_the_surviving_payment(user):
    post(user, sms("s1", reference=None, direction="in", counterparty_raw=None))
    out = post(user, {**paytm("p1", at=1), "counterparty_raw": None, "direction": "in"})
    rows = user.get("/v1/transactions").json()["items"]
    assert len(rows) == 1
    # the phone names the payment by the key of the (merged) second sighting
    r = user.post("/v1/events/name", json={"event_key": "p1", "name": "Munawar"})
    assert r.status_code == 200, r.text
    rows = user.get("/v1/transactions").json()["items"]
    assert len(rows) == 1 and rows[0]["person_name"] == "Munawar"
    n = user.post("/v1/events/note", json={"event_key": "p1", "text": "books"})
    assert n.status_code == 200
    assert user.get("/v1/transactions").json()["items"][0]["purpose"] == "books"
    assert persons(user) == ["Munawar"]


def test_name_after_a_late_merge_goes_to_the_survivor(user):
    """Two copies saved apart, folded by the safety net: the loser's event key still names the survivor."""
    from datetime import datetime, timedelta, timezone
    from app.models import SourceEvent
    from app.services import late_merge
    from app.services.transactions import add_source, create_transaction
    from connections import SessionLocal
    now = datetime.now(timezone.utc) - timedelta(minutes=30)
    with SessionLocal() as db:
        a = create_transaction(db, user.owner, amount_paise=500, direction="out", occurred_at=now, source="sms",
                               reference="634800777001", app_source="bank")
        b = create_transaction(db, user.owner, amount_paise=500, direction="out", occurred_at=now, source="notification",
                               reference="634800777001", app_source="phonepe")
        se = SourceEvent(owner_id=user.owner, event_key="loser-key", source="notification", payload={}, transaction_id=b.id)
        db.add(se)
        db.flush()
        add_source(db, b, source="notification", app_source="phonepe", source_event_id=se.id)
        db.commit()
        late_merge.merge_all(db, user.owner, dry_run=False)
        db.commit()
    r = user.post("/v1/events/name", json={"event_key": "loser-key", "name": "Munawar"})
    assert r.status_code == 200, r.text
    items = user.get("/v1/transactions").json()["items"]
    assert len(items) == 1 and items[0]["person_name"] == "Munawar"
