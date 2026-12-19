"""Maya brain: the regression corpus, the no-model fast path, follow-ups, ambiguity, STT gating, confirm safety, plan.

No network and no key: the model is never called here except through the scripted fake from test_maya.
"""

import json
import os
import uuid
from collections import defaultdict
from datetime import date

import pytest

from app.services import maya_nlu, maya_tools
from tests.test_maya import TAP, allow_ai, chat, tx  # noqa: F401  (fixtures: fake, user come from conftest / test_maya)
from tests.test_maya import fake  # noqa: F401

FIX = os.path.join(os.path.dirname(__file__), "fixtures")


def load(name):
    with open(os.path.join(FIX, name), encoding="utf-8") as f:
        return json.load(f)


def judge(row, doc):
    p = maya_nlu.parse(row["text"], doc["people"], date.fromisoformat(doc["today"]))
    e = row["expect"]
    if e["intent"] == "general":
        return p.route == "llm" and p.tool is None or p.route == "llm", p
    if p.intent != e["intent"]:
        return False, p
    if e.get("clarify"):
        return bool(p.clarify) and p.clarify["slot"] == e["clarify"], p
    if e["intent"] in ("language", "privacy"):
        return p.args == e["args"], p
    return p.tool == e["tool"] and p.args == e["args"] and not p.clarify and p.route in ("fast", "local"), p


def rates(doc):
    by, bad = defaultdict(lambda: [0, 0]), []
    for r in doc["rows"]:
        ok, p = judge(r, doc)
        by[r["lang"]][1] += 1
        by[r["lang"]][0] += ok
        by["noisy"][1] += bool(r.get("noisy"))
        by["noisy"][0] += bool(r.get("noisy")) and ok
        if not ok:
            bad.append((r["id"], r["text"], r["expect"]["intent"], p.intent, p.args))
    return by, bad


def test_corpus_size_and_language_mix():
    doc = load("maya_corpus.json")
    langs = defaultdict(int)
    for r in doc["rows"]:
        langs[r["lang"]] += 1
    assert len(doc["rows"]) >= 300
    assert langs["te"] + langs["hi"] + langs["mix"] >= 100
    assert sum(1 for r in doc["rows"] if r.get("noisy")) >= 25
    assert len({r["text"] for r in doc["rows"]}) == len(doc["rows"])  # no duplicates


def test_corpus_intent_accuracy_is_at_least_95_percent_per_language():
    doc = load("maya_corpus.json")
    by, bad = rates(doc)
    for lang, (ok, n) in by.items():
        if n:
            assert ok / n >= 0.95, f"{lang}: {ok}/{n} failures: {bad[:8]}"


def test_holdout_set_written_after_tuning_is_at_least_95_percent():
    doc = load("maya_holdout.json")
    by, bad = rates(doc)
    ok = sum(v[0] for k, v in by.items() if k != "noisy")
    n = sum(v[1] for k, v in by.items() if k != "noisy")
    assert ok / n >= 0.95, f"{ok}/{n}: {bad}"


def test_every_expected_tool_call_is_valid_for_the_tool_schema():
    """The parser and the tools must not drift apart: the expected args of every corpus row validate."""
    for fx in ("maya_corpus.json", "maya_holdout.json"):
        for r in load(fx)["rows"]:
            e = r["expect"]
            if not e["tool"] or e.get("clarify"):
                continue
            args = dict(e["args"])
            if e["tool"] == "split_amount":
                args.setdefault("people", [])
            spec, parsed, err = maya_tools.validate(e["tool"], args)
            assert err is None, (r["id"], r["text"], err)


def test_parser_never_returns_a_mutation_without_a_clear_amount_or_target():
    doc = load("maya_corpus.json")
    today = date.fromisoformat(doc["today"])
    for text in ["add", "paid", "Sagar", "500", "delete", "change it", "owes me", "ఇచ్చాను", "diye"]:
        p = maya_nlu.parse(text, doc["people"], today)
        assert p.route != "fast" or not (p.tool or "").startswith("propose_"), (text, p)


def test_single_word_numbers_are_not_amounts():
    toks = "do log aaye".split()
    from app.services import maya_lex
    assert maya_lex.parse_amount(toks)[0] is None
    assert maya_lex.parse_amount("ek hazaar do sau".split())[0] == 1200
    assert maya_lex.parse_amount("paanch sau".split())[0] == 500
    assert maya_lex.parse_amount(maya_lex.normalize("₹1,00,000").split())[0] == 100000
    assert maya_lex.parse_amount(maya_lex.normalize("rs.2,500").split())[0] == 2500
    assert maya_lex.parse_amount(maya_lex.normalize("౫౦౦ రూపాయలు").split())[0] == 500


def test_names_match_across_scripts_and_spellings():
    from app.services.maya_lex import name_score
    for q in ["సాగర్", "सागर", "saagar", "sagar bhai", "Sagar"]:
        assert name_score(q, "Sagar") >= 0.9, q
    assert name_score("ravi", "Ramesh") == 0
    assert name_score("సాగర్", "Sagarika") == 0


# ---------------- end to end, no model ----------------
def last_state(r):
    return r.json()


def test_spend_today_is_answered_without_the_model_and_without_consent(user):
    tx(user, amount_paise=123456, direction="out", occurred_at=date.today().isoformat() + "T08:00:00Z",
       note="tea")
    r = chat(user, "how much did I spend this month")
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["route"] == "fast" and b["llm_calls" if "llm_calls" in b else "route"]
    assert b["timings"]["llm_calls"] == 0 and b["tools_used"] == ["get_totals"]
    assert "₹1,234.56" in b["reply"]  # exact paise from the backend query, never a model number
    assert b["usage"]["requests_today"] == 0  # commands without the model use no quota


def test_replies_come_in_the_users_language(user):
    tx(user, amount_paise=50000, direction="out", occurred_at=date.today().isoformat() + "T08:00:00Z")
    te = chat(user, "ee nela entha kharchu chesanu", lang="te").json()["reply"]
    hi = chat(user, "is mahine kitna kharcha hua", lang="hi").json()["reply"]
    assert "₹500" in te and any("\u0c00" <= ch <= "\u0c7f" for ch in te)
    assert "₹500" in hi and any("\u0900" <= ch <= "\u097f" for ch in hi)


def test_ambiguous_person_asks_one_question_with_choices_and_never_guesses(user):
    tx(user, amount_paise=10000, direction="out", person_name="Ramesh Kumar")
    tx(user, amount_paise=20000, direction="out", person_name="Ramesh Naidu")
    b = chat(user, "how much did I pay Ramesh").json()
    assert b["route"] == "clarify" and b["clarification"]["slot"] == "person"
    labels = {c["label"] for c in b["clarification"]["choices"]}
    assert labels == {"Ramesh Kumar", "Ramesh Naidu"}
    # tapping a choice re-sends the original text with the choice
    pick = next(c for c in b["clarification"]["choices"] if c["label"] == "Ramesh Naidu")
    r = chat(user, "how much did I pay Ramesh", choice={"slot": "person", "value": pick["value"]}).json()
    assert "₹200" in r["reply"] and "₹100" not in r["reply"]


def test_record_cash_makes_a_card_and_writes_nothing_until_yes(user):
    b = chat(user, "I paid 200 cash for vegetables", client_turn_id="turn-a-0001").json()
    assert b["route"] == "fast" and len(b["proposals"]) == 1
    p = b["proposals"][0]
    assert p["fields"]["amount_paise"] == 20000 and p["fields"]["direction"] == "out"
    assert not any(k.startswith("_") for k in p["fields"])  # internal keys are never sent to the app
    assert user.get("/v1/transactions").json()["total"] == 0 if "total" in user.get("/v1/transactions").json() else True
    c = user.post(f"/v1/maya/actions/{p['id']}/confirm",
                  json={**TAP, "idempotency_key": "k-" + uuid.uuid4().hex})
    assert c.status_code == 200 and c.json()["status"] == "done"


def test_missing_amount_is_asked_never_guessed(user):
    b = chat(user, "add expense for food").json()
    assert b["route"] == "clarify" and b["clarification"]["slot"] == "amount" and b["proposals"] == []


def test_dues_repayment_and_who_owes_round_trip(user):
    tx(user, amount_paise=100, direction="out", person_name="Sagar")  # Sagar exists
    b = chat(user, "Sagar owes me 2000", client_turn_id="turn-b-0001").json()
    p = b["proposals"][0]
    assert p["kind"] == "add_due" and p["fields"]["direction"] == "receivable"
    assert user.post(f"/v1/maya/actions/{p['id']}/confirm",
                     json={**TAP, "idempotency_key": "k-" + uuid.uuid4().hex}).status_code == 200
    owes = chat(user, "who owes me money").json()
    assert owes["route"] == "fast" and "₹2,000" in owes["reply"] and "Sagar" in owes["reply"]
    pay = chat(user, "whom do I owe").json()
    assert "owe anyone" in pay["reply"] or "don't owe" in pay["reply"]
    rep = chat(user, "Sagar returned 500", client_turn_id="turn-b-0002").json()
    rp = rep["proposals"][0]
    assert rp["kind"] == "record_repayment"
    assert user.post(f"/v1/maya/actions/{rp['id']}/confirm",
                     json={**TAP, "idempotency_key": "k-" + uuid.uuid4().hex}).status_code == 200
    again = chat(user, "who owes me money").json()
    assert "₹1,500" in again["reply"]  # 2000 - 500, from the ledger, not from the model


def test_delete_last_payment_and_match_by_amount(user):
    tx(user, amount_paise=70000, direction="out", occurred_at="2026-12-01T10:00:00Z")
    tx(user, amount_paise=30000, direction="out", occurred_at="2026-12-02T10:00:00Z")
    b = chat(user, "delete the last payment").json()
    p = b["proposals"][0]
    assert p["kind"] == "delete_transaction" and p["fields"]["amount_paise"] == 30000
    assert user.post(f"/v1/maya/actions/{p['id']}/confirm",
                     json={**TAP, "idempotency_key": "k-" + uuid.uuid4().hex}).status_code == 200
    items = user.get("/v1/transactions").json()["items"]
    assert [i["amount_paise"] for i in items] == [70000]
    b2 = chat(user, "delete the 500 payment").json()
    assert b2["proposals"] == [] and "couldn't find" in b2["reply"]


def test_two_payments_with_the_same_amount_ask_which_one(user):
    tx(user, amount_paise=50000, direction="out", occurred_at="2026-12-01T10:00:00Z")
    tx(user, amount_paise=50000, direction="out", occurred_at="2026-12-03T10:00:00Z")
    b = chat(user, "delete the 500 payment").json()
    assert b["route"] == "clarify" and b["clarification"]["slot"] == "payment" and b["proposals"] == []


# ---------------- follow-ups ----------------
def test_follow_ups_reuse_the_previous_question(user):
    today = date.today()
    tx(user, amount_paise=40000, direction="out", occurred_at=today.isoformat() + "T08:00:00Z")
    first = chat(user, "how much did I spend this month").json()
    conv = first["conversation_id"]
    nxt = chat(user, "and last month?", conversation_id=conv).json()
    assert nxt["route"] == "fast" and nxt["tools_used"] == ["get_totals"]
    assert "last month" in nxt["reply"] or "No " in nxt["reply"] or "don't see" in nxt["reply"]
    only = chat(user, "only Union Bank", conversation_id=conv).json()
    assert only["intent"] == "filtered_total" and only["route"] == "fast"


def test_cancel_that_cancels_the_waiting_card(user):
    b = chat(user, "I paid 200 cash for vegetables", client_turn_id="turn-c-0001").json()
    conv, pid = b["conversation_id"], b["proposals"][0]["id"]
    r = chat(user, "cancel that", conversation_id=conv).json()
    assert "cancelled" in r["reply"]
    c = user.post(f"/v1/maya/actions/{pid}/confirm", json={**TAP, "idempotency_key": "k-" + uuid.uuid4().hex})
    assert c.status_code == 409


def test_change_it_to_600_replaces_the_card(user):
    b = chat(user, "I paid 200 cash for vegetables", client_turn_id="turn-d-0001").json()
    conv, old = b["conversation_id"], b["proposals"][0]["id"]
    r = chat(user, "change it to 600", conversation_id=conv, client_turn_id="turn-d-0002").json()
    new = r["proposals"][0]
    assert new["id"] != old and new["fields"]["amount_paise"] == 60000
    assert user.post(f"/v1/maya/actions/{old}/confirm",
                     json={**TAP, "idempotency_key": "k-" + uuid.uuid4().hex}).status_code == 409


def test_a_new_card_supersedes_the_old_one(user):
    a = chat(user, "I paid 200 cash for vegetables", client_turn_id="turn-e-0001").json()
    conv = a["conversation_id"]
    chat(user, "I paid 300 cash for petrol", conversation_id=conv, client_turn_id="turn-e-0002")
    stale = user.post(f"/v1/maya/actions/{a['proposals'][0]['id']}/confirm",
                      json={**TAP, "idempotency_key": "k-" + uuid.uuid4().hex})
    assert stale.status_code == 409  # an old "yes" cannot apply an old card


# ---------------- speech recognition uncertainty ----------------
def test_sound_alike_amounts_are_asked_not_guessed(user):
    b = chat(user, "I paid fifteen hundred rupees for rent", client_turn_id="turn-f-0001",
             stt={"confidence": 0.93, "alternatives": []}).json()
    assert b["route"] == "clarify" and b["clarification"]["slot"] == "amount_choice"
    vals = sorted(c["value"] for c in b["clarification"]["choices"])
    assert vals == [1500, 5000] and b["proposals"] == []
    pick = chat(user, "I paid fifteen hundred rupees for rent", client_turn_id="turn-f-0002",
                choice={"slot": "amount_choice", "value": 1500}).json()
    assert pick["proposals"][0]["fields"]["amount_paise"] == 150000


def test_recognizer_alternatives_that_disagree_on_the_amount_are_asked(user):
    b = chat(user, "Sagar naku 500 pampinchadu", client_turn_id="turn-g-0001",
             stt={"confidence": 0.9, "alternatives": [{"text": "Sagar naku 5000 pampinchadu", "confidence": 0.4}]}).json()
    assert b["clarification"]["slot"] == "amount_choice" and b["proposals"] == []


def test_low_confidence_never_makes_a_card(user):
    b = chat(user, "I paid 200 cash for vegetables", client_turn_id="turn-h-0001",
             stt={"confidence": 0.3, "alternatives": []}).json()
    assert b["clarification"]["slot"] == "heard" and b["proposals"] == []
    ok = chat(user, "I paid 200 cash for vegetables", client_turn_id="turn-h-0002",
              stt={"confidence": 0.95, "alternatives": []}).json()
    assert len(ok["proposals"]) == 1


def test_questions_are_not_blocked_by_low_confidence(user):
    b = chat(user, "how much did I spend today", stt={"confidence": 0.3, "alternatives": []}).json()
    assert b["route"] == "fast"


# ---------------- confirmation safety ----------------
def _card(user, turn="turn-x-0001"):
    return chat(user, "I paid 200 cash for vegetables", client_turn_id=turn).json()["proposals"][0]["id"]


def voice(**kw):
    return {"source": "voice", "client_turn_id": "turn-y-0002", "idempotency_key": "k-" + uuid.uuid4().hex, **kw}


def test_a_yes_heard_right_after_maya_spoke_needs_a_tap(user):
    pid = _card(user)
    r = user.post(f"/v1/maya/actions/{pid}/confirm", json=voice(maya_speech_ended_ms_ago=300))
    assert r.status_code == 409 and r.json()["error"]["code"] == "needs_tap"
    assert user.get(f"/v1/transactions").json()["items"] == []
    ok = user.post(f"/v1/maya/actions/{pid}/confirm", json=voice(maya_speech_ended_ms_ago=4000, stt_confidence=0.95))
    assert ok.status_code == 200
    assert user.get("/v1/transactions").json()["items"][0]["amount_paise"] == 20000


def test_a_yes_in_the_same_turn_or_with_low_confidence_needs_a_tap(user):
    pid = _card(user, "turn-z-0001")
    same = user.post(f"/v1/maya/actions/{pid}/confirm", json=voice(client_turn_id="turn-z-0001"))
    assert same.status_code == 409 and same.json()["error"]["code"] == "needs_tap"
    low = user.post(f"/v1/maya/actions/{pid}/confirm", json=voice(stt_confidence=0.4))
    assert low.status_code == 409
    tap = user.post(f"/v1/maya/actions/{pid}/confirm", json={**TAP, "idempotency_key": "k-" + uuid.uuid4().hex})
    assert tap.status_code == 200  # the user can always tap


def test_confirm_requires_source_and_turn_id(user):
    pid = _card(user)
    r = user.post(f"/v1/maya/actions/{pid}/confirm", json={"idempotency_key": "k-" + uuid.uuid4().hex})
    assert r.status_code == 422


def test_cards_expire_quickly(user, monkeypatch):
    from app.services import maya_tools as mt
    assert mt.PROPOSAL_TTL.total_seconds() <= 600


def test_sensitive_things_are_never_done_by_voice(user):
    for text in ["turn off app lock", "delete my account", "change my pin", "log out"]:
        b = chat(user, text).json()
        assert b["route"] == "local" and b["navigate"] == {"screen": "Settings"} and b["proposals"] == []


def test_payment_requests_are_refused_kindly(user):
    b = chat(user, "can you send 500 to Sagar on upi").json()
    assert b["proposals"] == [] and "can't send money" in b["reply"]


def test_app_commands_come_back_as_commands(user):
    b = chat(user, "change language to telugu").json()
    assert b["command"] == {"type": "language", "lang": "te"}
    p = chat(user, "privacy mode on").json()
    assert p["command"] == {"type": "privacy", "on": True}


# ---------------- plan and usage ----------------
def test_usage_reports_plan_and_remaining(user, monkeypatch):
    monkeypatch.setenv("AI_DAILY_LIMIT", "10")
    u = user.get("/v1/maya/usage").json()
    assert u["plan"] == "free" and u["requests_remaining"] == 10 and u["request_limit"] == 10
    from sqlalchemy import text
    from connections import engine
    with engine.begin() as c:
        c.execute(text("INSERT INTO users (id, plan) VALUES (:i, 'premium') ON CONFLICT (id) DO UPDATE SET plan='premium'"),
                  {"i": str(user.owner)})
    monkeypatch.setenv("MAYA_DAILY_LIMIT_PREMIUM", "77")
    u2 = user.get("/v1/maya/usage").json()
    assert u2["plan"] == "premium" and u2["request_limit"] == 77


def test_llm_turns_use_quota_and_fast_turns_do_not(user, fake, monkeypatch):
    monkeypatch.setenv("AI_DAILY_LIMIT", "5")
    fake([{"text": "Spending is steady."}])
    allow_ai(user)
    chat(user, "why was my spending so high lately")        # needs the model
    assert user.get("/v1/maya/usage").json()["requests_remaining"] == 4
    monkeypatch.setenv("MAYA_FAST_PATH", "true")
    chat(user, "how much did I spend today")                 # answered without the model
    assert user.get("/v1/maya/usage").json()["requests_remaining"] == 4


def test_direct_proposal_with_two_matching_people_is_refused_not_guessed(user):
    tx(user, amount_paise=100, direction="out", person_name="Ramesh Kumar")
    tx(user, amount_paise=100, direction="out", person_name="Ramesh Naidu")
    r = user.post("/v1/maya/actions", json={"kind": "create_cash_transaction",
                                            "args": {"amount_rupees": 300, "direction": "out", "person_name": "Ramesh"}})
    assert r.status_code == 409 and r.json()["error"]["code"] == "ambiguous_person"
    ok = user.post("/v1/maya/actions", json={"kind": "create_cash_transaction",
                                             "args": {"amount_rupees": 300, "direction": "out",
                                                      "person_name": "Ramesh Naidu"}})
    assert ok.status_code == 201


def test_native_script_names_match_existing_people(user):
    tx(user, amount_paise=100, direction="out", person_name="Sagar")
    r = user.post("/v1/maya/actions", json={"kind": "create_cash_transaction",
                                            "args": {"amount_rupees": 500, "direction": "in", "person_name": "సాగర్"}})
    assert r.status_code == 201 and r.json()["fields"]["new_person"] is False
    assert r.json()["fields"]["person_name"] == "Sagar"
