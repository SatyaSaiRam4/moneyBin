""""Is it Gangadhar?": a name that is only SIMILAR to an existing person is asked about, never attached by itself.

The shared corpus (tests/data/person_match_corpus.json) is also run by the phone (JUnit, NameMatch.kt); jest checks
that the three copies are byte-identical.
"""

import json
import uuid
from pathlib import Path

import pytest

from app.services.person_identity import compare_names, name_tokens, phonetic, rank_people
from tests.test_maya import TAP, chat  # noqa: F401
from tests.test_payment_dedupe import post, sms, txs

CORPUS = json.loads((Path(__file__).parent / "data" / "person_match_corpus.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", CORPUS, ids=[f"{c['a']}~{c['b']}" or "blank" for c in CORPUS])
def test_corpus(case):
    assert compare_names(case["a"], case["b"]) == (case["kind"], case["score"])
    assert compare_names(case["b"], case["a"]) == (case["kind"], case["score"])  # symmetric


def test_corpus_has_the_owner_cases():
    got = {(c["a"], c["b"]): c["kind"] for c in CORPUS}
    assert got[("Gangadhar", "Gangadharam")] == "similar"  # may be suggested, never auto-attached
    assert got[("Ravi", "Ravi Kumar")] == "similar"
    assert got[("Ravi Kumar", "Ravi Teja")] == "none"
    assert got[("Munawar Gait", "MUNAWAR  GAIT")] == "exact"
    assert got[("Shekar", "Sekhar")] == "similar"
    assert got[("shekar Ad", "Shekar")] == "similar"
    assert got[("BOSETTI GANGADHAR", "Gangadhar Bosetti")] == "exact"


def test_normalising():
    assert name_tokens("Mr. B.  GANGADHAR garu") == ["b", "gangadhar"]
    assert name_tokens("Sri") == ["sri"]  # only an honorific: kept
    assert phonetic("sreenivas") == phonetic("srinivas")
    assert phonetic("sekhar") == phonetic("shekar")


def test_rank_people_exact_wins_alone_and_similar_is_ranked():
    people = [("p1", "Gangadhar", []), ("p2", "Gangadharam", []), ("p3", "Ravi Kumar", ["ravi k"])]
    r = rank_people("Gangadhar", people)
    assert [x["person_id"] for x in r] == ["p1"] and r[0]["kind"] == "exact"
    r = rank_people("BOSETTI GANGADHAR", people)
    assert [x["person_id"] for x in r] == ["p1", "p2"] and {x["kind"] for x in r} == {"similar"}
    assert rank_people("Ravi K", people)[0]["kind"] == "exact"  # a name the user confirmed earlier
    assert rank_people("Ravi Teja", people) == []


# ---------------- server: /events/name with person_id ----------------
def _person(u, name):
    r = u.post("/v1/persons", json={"display_name": name})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_events_name_with_person_id_attaches_to_that_person_and_learns_the_printed_name(user):
    pid = _person(user, "Gangadhar")
    post(user, sms("s1", counterparty_raw="BOSETTI GANGADHAR"))
    assert txs(user)[0]["person_id"] is None  # a similar name never attaches by itself
    r = user.post("/v1/events/name", json={"event_key": "s1", "name": "BOSETTI GANGADHAR", "person_id": pid})
    assert r.status_code == 200, r.text
    assert r.json()["person_id"] == pid and r.json()["person_name"] == "Gangadhar" and not r.json()["kept"]
    assert txs(user)[0]["person_id"] == pid
    # idempotent
    again = user.post("/v1/events/name", json={"event_key": "s1", "name": "BOSETTI GANGADHAR", "person_id": pid})
    assert again.status_code == 200 and again.json()["kept"] is True and again.json()["person_id"] == pid
    # the printed name is now one of Gangadhar's names: the next payment from it is linked automatically
    names = user.get("/v1/persons/names").json()["items"]
    assert names == [{"id": pid, "name": "Gangadhar", "aliases": ["bosetti gangadhar"]}]
    post(user, sms("s2", ref="603400000099", counterparty_raw="BOSETTI GANGADHAR"))
    linked = [t for t in txs(user) if t["person_id"] == pid]
    assert len(linked) == 2
    assert [p["display_name"] for p in user.get("/v1/persons").json()["items"]] == ["Gangadhar"]


def test_events_name_person_id_of_another_user_is_404(user, make_user):
    other = make_user()
    theirs = _person(other, "Gangadhar")
    post(user, sms("s1", counterparty_raw="BOSETTI GANGADHAR"))
    r = user.post("/v1/events/name", json={"event_key": "s1", "name": "BOSETTI GANGADHAR", "person_id": theirs})
    assert r.status_code == 404
    assert txs(user)[0]["person_id"] is None
    r = user.post("/v1/events/name", json={"event_key": "s1", "name": "X", "person_id": str(uuid.uuid4())})
    assert r.status_code == 404


def test_events_name_same_name_in_another_order_attaches_to_the_existing_person(user):
    pid = _person(user, "BOSETTI GANGADHAR")
    post(user, sms("s1"))
    r = user.post("/v1/events/name", json={"event_key": "s1", "name": "Mr. Gangadhar Bosetti"})
    assert r.status_code == 200 and r.json()["person_id"] == pid
    assert len(user.get("/v1/persons").json()["items"]) == 1


def test_events_name_similar_name_is_a_new_person(user):
    pid = _person(user, "Gangadhar")
    post(user, sms("s1"))
    r = user.post("/v1/events/name", json={"event_key": "s1", "name": "Gangadharam"})
    assert r.status_code == 200 and r.json()["person_id"] != pid


def test_person_names_is_owner_scoped(user, make_user):
    _person(user, "Mine")
    other = make_user()
    _person(other, "Theirs")
    assert [p["name"] for p in user.get("/v1/persons/names").json()["items"]] == ["Mine"]
    assert [p["name"] for p in other.get("/v1/persons/names").json()["items"]] == ["Theirs"]


# ---------------- the Maya card: "shekar" when "Shekar Ad" exists ----------------
def _name_card(u, key, text):
    r = u.post("/v1/maya/payment-note", json={"event_key": key, "text": text, "kind": "name"})
    assert r.status_code == 201, r.text
    return r.json()


def test_maya_name_card_offers_similar_people_and_a_choice_attaches_to_that_person(user):
    pid = _person(user, "Shekar Ad")
    post(user, sms("s1", direction="out"))
    card = _name_card(user, "s1", "shekar")
    assert card["summary"] == "Is it Shekar Ad?"
    assert card["fields"]["person_choices"] == [{"person_id": pid, "person_name": "Shekar Ad"}]
    assert card["fields"]["person_name"] == "Shekar"
    r = user.post(f"/v1/maya/actions/{card['id']}/confirm",
                  json={"idempotency_key": str(uuid.uuid4()), "changes": {"person_id": pid}, **TAP})
    assert r.status_code == 200, r.text
    assert txs(user)[0]["person_id"] == pid
    assert [p["display_name"] for p in user.get("/v1/persons").json()["items"]] == ["Shekar Ad"]


def test_maya_name_card_someone_new_keeps_the_said_name(user):
    pid = _person(user, "Shekar Ad")
    post(user, sms("s1", direction="out"))
    card = _name_card(user, "s1", "shekar")
    r = user.post(f"/v1/maya/actions/{card['id']}/confirm", json={"idempotency_key": str(uuid.uuid4()), **TAP})
    assert r.status_code == 200, r.text
    t = txs(user)[0]
    assert t["person_id"] and t["person_id"] != pid
    assert sorted(p["display_name"] for p in user.get("/v1/persons").json()["items"]) == ["Shekar", "Shekar Ad"]


def test_maya_name_card_choice_of_another_users_person_is_404(user, make_user):
    _person(user, "Shekar Ad")
    theirs = _person(make_user(), "Shekar Ad")
    post(user, sms("s1", direction="out"))
    card = _name_card(user, "s1", "shekar")
    r = user.post(f"/v1/maya/actions/{card['id']}/confirm",
                  json={"idempotency_key": str(uuid.uuid4()), "changes": {"person_id": theirs}, **TAP})
    assert r.status_code == 404
    assert txs(user)[0]["person_id"] is None


def test_maya_name_card_exact_name_uses_the_person_without_asking(user):
    pid = _person(user, "Shekar")
    post(user, sms("s1", direction="out"))
    card = _name_card(user, "s1", "shekar garu for food")
    assert "person_choices" not in card["fields"]
    assert card["fields"]["person_id"] == pid and card["fields"]["person_name"] == "Shekar"
    assert card["summary"].startswith("Record this payment as Shekar")


def test_maya_name_card_nobody_similar_is_a_plain_card(user):
    _person(user, "Ravi Teja")
    post(user, sms("s1", direction="out"))
    card = _name_card(user, "s1", "Ravi Kumar")
    assert "person_choices" not in card["fields"] and card["summary"] == "Record this payment as Ravi Kumar?"


# ---------------- in-app Maya chat ----------------
@pytest.mark.parametrize("words,said", [("I paid 500 cash to sekhar", "sekhar"), ("paid shekar 500", "shekar")])
def test_chat_similar_name_asks_is_it_before_any_card(user, words, said):
    _person(user, "Shekar Ad")
    b = chat(user, words).json()
    assert b["route"] == "clarify" and b["proposals"] == []
    assert b["reply"] == "Is it Shekar Ad?"
    assert b["clarification"] == {"slot": "person", "choices": [
        {"label": "Shekar Ad", "value": "Shekar Ad"}, {"label": "Someone new", "value": {"new": said}}]}
    # "Shekar Ad": the card is for that person
    pick = chat(user, words, choice={"slot": "person", "value": "Shekar Ad"}).json()
    f = pick["proposals"][0]["fields"]
    assert f["person_name"] == "Shekar Ad" and f["new_person"] is False
    # "Someone new": the card keeps the said name as a new person (asked once, never again)
    new = chat(user, words, choice={"slot": "person", "value": {"new": said}}).json()
    f = new["proposals"][0]["fields"]
    assert f["new_person"] is True and f["person_name"].lower() == said


def test_chat_full_name_or_exact_person_is_not_asked(user):
    _person(user, "Shekar Ad")
    b = chat(user, "paid shekar ad 500").json()
    assert b["route"] == "fast" and b["proposals"][0]["fields"]["person_name"] == "Shekar Ad"
    _person(user, "Ravi")
    b = chat(user, "paid ravi 200").json()
    assert b["route"] == "fast" and b["proposals"][0]["fields"]["person_name"] == "Ravi"


def test_chat_te_hi_is_it():
    from app.services import maya_text
    assert maya_text.is_it("te", ["Shekar Ad"]) == "Shekar Ad నా?"
    assert maya_text.is_it("hi", ["Shekar Ad"]) == "क्या यह Shekar Ad है?"
    assert maya_text.someone_new("hi") == "कोई नया"
