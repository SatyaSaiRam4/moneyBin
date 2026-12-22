"""One sentence -> a person's name + what it was for ("I paid to Munawar for the books purchase").
The shared corpus (tests/data/name_split_corpus.json) is also run by the app (jest) and the phone (JUnit)."""

import json
from pathlib import Path

import pytest

from app.errors import AppError
from app.services.payment_notes import parse_name_purpose, split_name_purpose
from tests.test_payment_dedupe import post, sms

CORPUS = json.loads((Path(__file__).parent / "data" / "name_split_corpus.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", CORPUS, ids=[c["input"][:30] or "blank" for c in CORPUS])
def test_corpus(case):
    name, purpose, err = parse_name_purpose(case["input"])
    assert (name, purpose, err) == (case["name"] or "", case["purpose"], case["error"])


def test_split_raises_plain_422_for_sentences():
    for text in ("I think it was something that I bought yesterday at the shop", "I paid for books", ""):
        with pytest.raises(AppError) as e:
            split_name_purpose(text)
        assert e.value.status_code == 422


def test_events_name_saves_only_the_person(user):
    post(user, sms("s1", direction="out", reference="603400000001"))
    r = user.post("/v1/events/name", json={"event_key": "s1", "name": "I paid to Munawar for the books purchase"})
    assert r.status_code == 200, r.text
    assert r.json()["person_name"] == "Munawar"
    t = user.get("/v1/transactions").json()["items"][0]
    assert t["person_id"] == r.json()["person_id"] and not t.get("purpose")
    names = [p["display_name"] for p in user.get("/v1/persons").json()["items"]]
    assert names == ["Munawar"]


def test_events_name_long_sentence_is_422_and_never_a_person(user):
    post(user, sms("s1", direction="out", reference="603400000001"))
    r = user.post("/v1/events/name", json={"event_key": "s1", "name": "I think it was something that I bought yesterday"})
    assert r.status_code == 422
    assert user.get("/v1/persons").json()["items"] == []
    assert user.get("/v1/transactions").json()["items"][0]["person_id"] is None


def test_name_card_with_sentence_proposes_name_and_purpose(user):
    post(user, sms("s1", direction="out", reference="603400000001"))
    r = user.post("/v1/maya/payment-note", json={"event_key": "s1", "kind": "name",
                                                "text": "I paid to Munawar for the books purchase"})
    assert r.status_code == 201, r.text
    f = r.json()["fields"]
    assert f["person_name"] == "Munawar" and f["purpose"] == "books purchase"
    c = user.post(f"/v1/maya/actions/{r.json()['id']}/confirm",
                  json={"idempotency_key": "k-sent-1", "source": "tap", "client_turn_id": "turn-sent-0001"})
    assert c.status_code == 200, c.text
    t = user.get("/v1/transactions").json()["items"][0]
    assert t["person_id"] and t["purpose"] == "books purchase"


def test_name_card_long_sentence_is_422(user):
    post(user, sms("s1", direction="out", reference="603400000001"))
    r = user.post("/v1/maya/payment-note", json={"event_key": "s1", "kind": "name",
                                                "text": "I think it was something that I bought yesterday at the shop"})
    assert r.status_code == 422


def test_name_by_another_user_is_not_found(user, make_user):
    post(user, sms("s1", direction="out", reference="603400000001"))
    other = make_user()
    assert other.post("/v1/events/name", json={"event_key": "s1", "name": "Munawar"}).status_code == 404
    assert other.post("/v1/maya/payment-note", json={"event_key": "s1", "kind": "name", "text": "Munawar"}).status_code == 404
    assert user.get("/v1/transactions").json()["items"][0]["person_id"] is None
