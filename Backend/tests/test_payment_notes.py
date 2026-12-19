"""'What was it for?' without opening the app: note on the event, notification reply, Maya card, centre item."""

import uuid

DEC = lambda d, h=10, m=0: f"2026-12-{d:02d}T{h:02d}:{m:02d}:00Z"  # noqa: E731
TAP = {"source": "tap", "client_turn_id": "tap-turn-0001"}


def sms(key, **kw):
    ev = {"event_key": key, "source": "sms", "app_source": "bank", "package_name": "com.google.android.apps.messaging",
          "sender_header": "AD-UNIONB", "amount_paise": 100, "direction": "out", "bank_code": "UNION",
          "bank_name": "Union Bank of India", "account_suffix": "8266", "occurred_at": DEC(14),
          "parser_version": "2.0.0", "counterparty_raw": "BOSET", "reference": "634812345678"}
    ev.update(kw)
    return ev


def post(u, *events):
    r = u.post("/v1/events/batch", json={"events": list(events)})
    assert r.status_code == 200, r.text
    return r.json()


def tx_of(u, tid):
    return u.get(f"/v1/transactions/{tid}").json()


def centre(u):
    return [n for n in u.get("/v1/notifications").json()["items"] if n["type"] == "missing_purpose"]


def test_event_note_by_key_saves_purpose_and_category(user):
    user.post("/v1/categories", json={"name": "Food"})
    tid = post(user, sms("k1"))["transactions"][0]["id"]
    assert tx_of(user, tid)["purpose"] is None
    r = user.post("/v1/events/note", json={"event_key": "k1", "text": "lunch"})
    assert r.status_code == 200, r.text
    assert r.json()["purpose"] == "food" and r.json()["category_name"] == "Food"
    t = tx_of(user, tid)
    assert t["purpose"] == "food" and t["category_name"] == "Food"
    # the same words again change nothing
    assert user.post("/v1/events/note", json={"event_key": "k1", "text": "lunch"}).status_code == 200


def test_unknown_words_become_the_purpose_text(user):
    tid = post(user, sms("k2"))["transactions"][0]["id"]
    r = user.post("/v1/events/note", json={"event_key": "k2", "text": "  Ravi's   school fees  "})
    assert r.json()["purpose"] == "Ravi's school fees" and r.json()["quick_pick"] is False
    assert tx_of(user, tid)["purpose"] == "Ravi's school fees"


def test_telugu_and_hindi_quick_picks(user):
    a = post(user, sms("k3a", reference="111111111111"))["transactions"][0]["id"]
    b = post(user, sms("k3b", reference="222222222222", amount_paise=200))["transactions"][0]["id"]
    assert user.post("/v1/events/note", json={"event_key": "k3a", "text": "భోజనం"}).json()["purpose"] == "food"
    assert user.post("/v1/events/note", json={"event_key": "k3b", "text": "किराया"}).json()["purpose"] == "rent"
    assert tx_of(user, a)["purpose"] == "food" and tx_of(user, b)["purpose"] == "rent"


def test_note_before_upload_is_404_then_travels_with_the_event(user):
    assert user.post("/v1/events/note", json={"event_key": "later", "text": "tea"}).status_code == 404
    ev = sms("later", purpose="tea")
    out = post(user, ev)
    t = tx_of(user, out["transactions"][0]["id"])
    assert t["purpose"] == "food"
    # a payment that already has its purpose gets no prompt in the centre, and no question
    assert centre(user) == []
    assert user.get("/v1/questions", params={"kind": "purpose"}).json()["items"] == []


def test_purpose_on_a_merged_second_alert(user):
    first = post(user, sms("m1", reference=None, counterparty_raw=None))
    tid = first["transactions"][0]["id"]
    phonepe = {"event_key": "m2", "source": "notification", "app_source": "phonepe", "package_name": "com.phonepe.app",
               "amount_paise": 100, "direction": "out", "occurred_at": DEC(14, 10, 1), "parser_version": "2.0.0",
               "purpose": "petrol"}
    out = post(user, phonepe)
    assert out["duplicates"] == 1
    assert tx_of(user, tid)["purpose"] == "travel"


def _known_person_paid(user, key, **kw):
    """A payment to a confirmed person: the 'what for' question is asked straight away (one centre item)."""
    p = user.post("/v1/persons", json={"display_name": "Boset"}).json()
    assert user.post(f"/v1/persons/{p['id']}/identities", json={"kind": "name_alias", "value": "BOSET"}
                     ).status_code == 201
    return post(user, sms(key, **kw))["transactions"][0]["id"]


def test_centre_item_once_per_payment_and_closes_from_the_note(user):
    tid = _known_person_paid(user, "c1")
    post(user, sms("c1"))  # re-upload: same event
    items = centre(user)
    assert len(items) == 1 and items[0]["action_state"] == "needed"
    assert items[0]["params"]["transaction_id"] == tid
    user.post("/v1/events/note", json={"event_key": "c1", "text": "rent"})
    items = centre(user)
    assert len(items) == 1 and items[0]["action_state"] == "done" and items[0]["resolved_at"]


def test_centre_item_closes_when_purpose_is_set_on_another_screen(user):
    tid = _known_person_paid(user, "c2")
    assert centre(user)[0]["action_state"] == "needed"
    assert user.patch(f"/v1/transactions/{tid}", json={"purpose": "gift"}).status_code == 200
    assert centre(user)[0]["action_state"] == "done"


def test_centre_item_closes_through_the_question_answer(user):
    tid = post(user, sms("c3"))["transactions"][0]["id"]
    qs = user.get("/v1/questions").json()["items"]
    who = next(q for q in qs if q["transaction_id"] == tid and q["kind"] == "who")
    r = user.post(f"/v1/questions/{who['id']}/answer", json={"new_person_name": "Boset"})
    assert r.status_code == 200, r.text
    pq = next(q for q in user.get("/v1/questions", params={"kind": "purpose"}).json()["items"]
              if q["transaction_id"] == tid)
    assert user.post(f"/v1/questions/{pq['id']}/answer", json={"purpose": "bills"}).status_code == 200
    assert len(centre(user)) == 1 and centre(user)[0]["action_state"] == "done"


def test_note_is_private_to_the_owner(make_user):
    a, b = make_user(), make_user()
    post(a, sms("p1"))
    assert b.post("/v1/events/note", json={"event_key": "p1", "text": "food"}).status_code == 404
    tid = post(a, sms("p2", reference="999999999999"))["transactions"][0]["id"]
    assert b.post("/v1/events/note", json={"transaction_id": tid, "text": "food"}).status_code == 404
    assert tx_of(a, tid)["purpose"] is None


def test_note_validation(user):
    post(user, sms("v1"))
    assert user.post("/v1/events/note", json={"text": "food"}).status_code == 422
    assert user.post("/v1/events/note", json={"event_key": "v1", "text": "   "}).status_code in (400, 422)


def test_maya_card_for_the_payment_then_confirm(user):
    user.post("/v1/categories", json={"name": "Food"})
    tid = _known_person_paid(user, "y1")
    r = user.post("/v1/maya/payment-note", json={"event_key": "y1", "text": "dinner", "lang": "en"})
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["kind"] == "correct_transaction" and "Food" in p["summary"]
    assert tx_of(user, tid)["purpose"] is None  # nothing saved before Yes
    c = user.post(f"/v1/maya/actions/{p['id']}/confirm", json={**TAP, "idempotency_key": "idem-" + uuid.uuid4().hex})
    assert c.status_code == 200 and c.json()["status"] == "done", c.text
    t = tx_of(user, tid)
    assert t["purpose"] == "food" and t["category_name"] == "Food"
    assert centre(user)[0]["action_state"] == "done"


def test_maya_card_no_is_not_saved(user):
    tid = post(user, sms("y2"))["transactions"][0]["id"]
    p = user.post("/v1/maya/payment-note", json={"transaction_id": tid, "text": "gift"}).json()
    assert user.post(f"/v1/maya/actions/{p['id']}/cancel").json()["status"] == "cancelled"
    assert tx_of(user, tid)["purpose"] is None


def test_maya_card_needs_an_existing_payment(user):
    assert user.post("/v1/maya/payment-note", json={"event_key": "nope", "text": "food"}).status_code == 404
