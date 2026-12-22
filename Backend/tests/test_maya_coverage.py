"""Maya + Bank Tracking Coverage: deterministic understanding (en/te/hi), answers from real data, no raw private
text ever reaches the model."""

import json
from datetime import date, datetime, timezone

import pytest

from app.services import maya_nlu
from tests.test_maya import allow_ai, chat, tx  # noqa: F401
from tests.test_maya import fake  # noqa: F401

TODAY = date(2026, 12, 22)


def parse(t):
    return maya_nlu.parse(t, [], TODAY)


# ---------------- understanding ----------------
CASES = [
    # (text, intent, tool, args subset)
    ("Why was my ₹100 payment not tracked?", "explain_untracked", "explain_untracked", {"amount_rupees": 100}),
    ("why is my 100 rupees payment not showing", "explain_untracked", "explain_untracked", {"amount_rupees": 100}),
    ("My ₹100 payment was not captured", "explain_untracked", "explain_untracked", {"amount_rupees": 100}),
    ("What is my bank's SMS alert limit?", "bank_limit", "bank_policy", {}),
    ("what is the sms limit of Canara Bank", "bank_limit", "bank_policy", {"bank": "CANARA"}),
    ("HDFC sms alert limit", "bank_limit", "bank_policy", {"bank": "HDFC"}),
    ("Is email tracking enabled?", "tracking_state", "tracking_status", {"kind": "email"}),
    ("is my sms tracking on", "tracking_state", "tracking_status", {"kind": "sms"}),
    ("is phonepe notification tracking working", "tracking_state", "tracking_status", {"kind": "payments"}),
    ("When was my last transaction captured?", "last_capture", "tracking_status", {}),
    ("when did you last capture a payment", "last_capture", "tracking_status", {}),
    # Telugu
    ("నా ₹100 చెల్లింపు ఎందుకు ట్రాక్ కాలేదు?", "explain_untracked", "explain_untracked", {"amount_rupees": 100}),
    ("నా బ్యాంక్ SMS అలర్ట్ లిమిట్ ఎంత?", "bank_limit", "bank_policy", {}),
    ("ఈమెయిల్ ట్రాకింగ్ ఆన్ ఉందా?", "tracking_state", "tracking_status", {"kind": "email"}),
    ("నా చివరి లావాదేవీ ఎప్పుడు క్యాప్చర్ అయింది?", "last_capture", "tracking_status", {}),
    # Hindi
    ("मेरा ₹100 का पेमेंट ट्रैक क्यों नहीं हुआ?", "explain_untracked", "explain_untracked", {"amount_rupees": 100}),
    ("मेरे बैंक की SMS अलर्ट सीमा क्या है?", "bank_limit", "bank_policy", {}),
    ("क्या ईमेल ट्रैकिंग चालू है?", "tracking_state", "tracking_status", {"kind": "email"}),
    ("मेरा आखिरी लेनदेन कब कैप्चर हुआ?", "last_capture", "tracking_status", {}),
]


@pytest.mark.parametrize("text,intent,tool,args", CASES)
def test_phrases(text, intent, tool, args):
    p = parse(text)
    assert (p.intent, p.tool, p.route) == (intent, tool, "fast"), p
    for k, v in args.items():
        assert p.args.get(k) == v, p.args


def test_add_missing_payment_still_goes_to_the_add_flow():
    p = parse("Add my missing ₹50 tea payment")
    assert p.intent == "add_cash" and p.args.get("amount_rupees") == 50
    assert p.tool == "propose_cash_transaction" or p.clarify  # never saved without confirmation


@pytest.mark.parametrize("text", ["how much did I spend today", "open tracking", "what is my budget limit",
                                  "show my last transaction", "who owes me money"])
def test_existing_intents_are_untouched(text):
    assert parse(text).intent not in ("bank_limit", "tracking_state", "last_capture", "explain_untracked")


# ---------------- answers from real data ----------------
_N = [0]


def cap(u, paise, direction="out", source="sms", when=None, app_source=None):
    """A captured payment through the real ingest endpoint (the API itself only makes manual entries)."""
    _N[0] += 1
    ev = {"event_key": f"cov-{_N[0]}-{paise}", "source": source, "app_source": app_source, "parser_version": "t",
          "direction": direction, "amount_paise": paise, "occurred_at": when or datetime.now(timezone.utc).isoformat(),
          "reference": f"REF{_N[0]}{paise}", "counterparty_raw": "SHOP"}
    r = u.post("/v1/events/batch", json={"events": [ev]})
    assert r.status_code == 200 and r.json()["accepted"] == 1, r.text


def ask(u, text, **kw):
    r = chat(u, text, **kw)
    assert r.status_code == 200, r.text
    return r.json()


def test_bank_limit_needs_chosen_banks(user):
    j = ask(user, "What is my bank's SMS alert limit?")
    assert j["route"] == "fast" and "bank_policy" in j["tools_used"]
    assert "haven't chosen" in j["reply"] and j["navigate"] == {"screen": "TrackingCheck"}


def test_bank_limit_canara_exact_and_upcoming(user):
    user.put("/v1/me/banks", json={"bank_ids": ["CANARA"]})
    j = ask(user, "What is my bank's SMS alert limit?")
    r = j["reply"]
    assert "₹200" in r and "₹500" in r and "1 January 2027" in r
    assert "from 1 January 2027" in r and "since" not in r      # upcoming is never presented as active
    assert "PhonePe" in r and "email" in r


def test_bank_limit_rbi_fallback_is_labelled(user):
    user.put("/v1/me/banks", json={"bank_ids": ["SBI"]})
    r = ask(user, "What is my bank's SMS alert limit?")["reply"]
    assert "RBI rule" in r and "no limit of its own" in r and "₹500" in r
    assert "guarantee" not in r.lower() or "never" in r.lower()


def test_bank_limit_unconfirmed_date(user):
    user.put("/v1/me/banks", json={"bank_ids": ["INDUSIND"]})
    r = ask(user, "what is my sms alert limit")["reply"]
    assert "not confirmed" in r and "₹500" in r


def test_bank_limit_named_bank_without_selection(user):
    r = ask(user, "what is the sms limit of Axis Bank")["reply"]
    assert "Axis Bank" in r and "₹500" in r and "15 January 2027" in r


def test_bank_limit_active_after_date(user, monkeypatch):
    from app.services import finance
    monkeypatch.setattr(finance, "today_ist", lambda now=None: date(2027, 2, 1))
    user.put("/v1/me/banks", json={"bank_ids": ["CANARA"]})
    assert "since 1 January 2027" in ask(user, "What is my bank's SMS alert limit?")["reply"]


def test_bank_limit_telugu_and_hindi(user):
    user.put("/v1/me/banks", json={"bank_ids": ["CANARA"]})
    te = ask(user, "నా బ్యాంక్ SMS అలర్ట్ లిమిట్ ఎంత?", lang="te")["reply"]
    hi = ask(user, "मेरे बैंक की SMS अलर्ट सीमा क्या है?", lang="hi")["reply"]
    assert "₹200" in te and "₹500" in te and "జనవరి" in te
    assert "₹200" in hi and "₹500" in hi and "जनवरी" in hi


STATE = {"email": {"permitted": True, "enabled": True, "last_capture_at": None},
         "sms": {"permitted": False, "enabled": True, "last_capture_at": None},
         "payments": {"permitted": True, "enabled": False, "last_capture_at": None}}


def test_email_tracking_state_from_the_phone(user):
    on = ask(user, "Is email tracking enabled?", capture_state=STATE)["reply"]
    assert "Email tracking is on" in on and "not your whole mailbox" in on
    off = ask(user, "Is email tracking enabled?",
              capture_state={"email": {"permitted": True, "enabled": False}})
    assert "is off" in off["reply"] and off["navigate"] == {"screen": "TrackingCheck"}
    perm = ask(user, "is my sms tracking on", capture_state=STATE)["reply"]
    assert "needs permission" in perm
    pay = ask(user, "is phonepe notification tracking on", capture_state=STATE)["reply"]
    assert "is off" in pay


def test_tracking_state_unknown_without_phone_state(user):
    r = ask(user, "Is email tracking enabled?")["reply"]
    assert "can't see" in r                                     # the server never guesses permissions


def test_capture_state_is_validated(user):
    r = chat(user, "Is email tracking enabled?", capture_state={"email": {"permitted": True, "enabled": True,
                                                                           "raw": "SMS text"}})
    assert r.status_code == 422
    r = chat(user, "Is email tracking enabled?", capture_state={"voice": {"permitted": True, "enabled": True}})
    assert r.status_code == 422


def test_last_capture_uses_real_records(user):
    assert "haven't captured any payment" in ask(user, "When was my last transaction captured?")["reply"]
    cap(user, 12300, "out", "sms")
    tx(user, amount_paise=500, direction="out")
    r = ask(user, "When was my last transaction captured?")["reply"]
    assert "last captured payment" in r and "SMS" in r              # manual entries are not "captured"


def test_last_capture_is_per_user(make_user):
    a, b = make_user(), make_user()
    cap(a, 12300)
    assert "haven't captured any payment" in ask(b, "When was my last transaction captured?")["reply"]


def test_explain_untracked_below_threshold(user):
    user.put("/v1/me/banks", json={"bank_ids": ["CANARA", "SBI"]})
    j = ask(user, "Why was my ₹100 payment not tracked?", capture_state=STATE)
    r = j["reply"]
    assert "can't find a ₹100 payment" in r and "can't be sure" in r
    assert "Canara Bank's SMS rule starts on 1 January 2027" in r          # upcoming: nothing promised
    assert "State Bank of India has no limit of its own" in r and "RBI rule starts" in r
    assert "PhonePe" in r and "add it for you" in r
    assert "SMS tracking is off or not allowed" in r
    assert j["tools_used"] == ["explain_untracked"]


def test_explain_untracked_after_policy_start(user, monkeypatch):
    from app.services import finance
    monkeypatch.setattr(finance, "today_ist", lambda now=None: date(2027, 1, 10))
    user.put("/v1/me/banks", json={"bank_ids": ["CANARA", "SBI"]})
    r = ask(user, "Why was my ₹100 payment not tracked?")["reply"]
    assert "Canara Bank may not send an SMS at or below ₹200" in r
    assert "State Bank of India has no limit of its own" in r and "at or below ₹500" in r
    r = ask(user, "Why was my ₹499 payment not tracked?")["reply"]
    assert "Canara Bank should send an SMS above ₹200, but delivery is never guaranteed" in r
    assert "may not send" not in r.split("Canara")[1].split(".")[0]


def test_explain_untracked_finds_the_payment(user):
    cap(user, 10000, "out", "notification", app_source="phonepe")
    r = ask(user, "Why was my ₹100 payment not tracked?")["reply"]
    assert "I can see a ₹100 payment in your records" in r and "payment app alert" in r


def test_explain_untracked_never_creates_anything(user):
    ask(user, "Why was my ₹100 payment not tracked?")
    assert user.get("/v1/transactions").json()["items"] == [] if "items" in user.get("/v1/transactions").json() \
        else user.get("/v1/transactions").json() == []


def test_explain_untracked_isolated_between_users(make_user):
    a, b = make_user(), make_user()
    cap(a, 10000)
    assert "can't find a ₹100 payment" in ask(b, "Why was my ₹100 payment not tracked?")["reply"]


def test_explain_untracked_telugu_hindi(user):
    user.put("/v1/me/banks", json={"bank_ids": ["CANARA"]})
    te = ask(user, "నా ₹100 చెల్లింపు ఎందుకు ట్రాక్ కాలేదు?", lang="te")["reply"]
    hi = ask(user, "मेरा ₹100 का पेमेंट ट्रैक क्यों नहीं हुआ?", lang="hi")["reply"]
    assert "₹100" in te and "ఖచ్చితంగా" in te and "PhonePe" in te
    assert "₹100" in hi and "पक्का" in hi and "PhonePe" in hi


def test_add_missing_tea_payment_is_a_proposal_not_a_save(user):
    j = ask(user, "Add my missing ₹50 tea payment")
    assert j["proposals"] and j["proposals"][0]["kind"] == "create_cash_transaction"
    assert j["proposals"][0]["fields"].get("amount_paise") == 5000
    assert user.get("/v1/transactions").json() in ([], {"items": []}) or not user.get("/v1/transactions").json().get("items")


# ---------------- smallest seen ----------------
def test_coverage_endpoint(make_user):
    a, b = make_user(), make_user()
    for amt, d, src in [(10000, "out", "sms"), (5000, "out", "notification"), (70000, "in", "sms")]:
        cap(a, amt, d, src)
    tx(a, amount_paise=100, direction="in")
    cap(b, 100, "out")
    c = a.get("/v1/events/coverage").json()
    assert c["by_source"]["sms"]["count"] == 2 and c["by_source"]["sms"]["min_out_paise"] == 10000
    assert c["by_source"]["sms"]["min_in_paise"] == 70000
    assert c["by_source"]["notification"]["min_out_paise"] == 5000
    assert c["by_source"]["email"]["count"] == 0 and c["by_source"]["email"]["min_in_paise"] is None
    assert c["min_out_paise"] == 5000 and c["min_in_paise"] == 100       # manual counts as "seen", not captured
    assert c["last_capture_at"] is not None and c["note"] == "smallest_seen_is_not_a_bank_limit"
    assert b.get("/v1/events/coverage").json()["min_out_paise"] == 100


def test_coverage_empty(user):
    c = user.get("/v1/events/coverage").json()
    assert c["last_capture_at"] is None and c["min_in_paise"] is None and c["min_out_paise"] is None


# ---------------- the model never sees raw private text ----------------
def test_model_gets_only_the_question_and_tool_results(user, fake):
    from app.models import SourceEvent
    from connections import SessionLocal
    allow_ai(user)
    RAW = "SECRETRAWSMS Rs.100 debited from A/c XX1234 to VPA friend@okaxis OTP 998877"
    cap(user, 10000)
    with SessionLocal() as db:
        db.add(SourceEvent(owner_id=user.owner, event_key="k1", source="sms",
                           payload={"raw_text": RAW, "body": RAW}))
        db.commit()
    user.put("/v1/me/banks", json={"bank_ids": ["CANARA"]})
    f = fake([{"calls": [("explain_untracked", {"amount_rupees": 100}), ("tracking_status", {}),
                         ("bank_policy", {})]}, {"text": "Please check Tracking."}])
    r = chat(user, "Why was my 100 rupees payment not tracked? phone 9876543210",
             capture_state={"sms": {"permitted": True, "enabled": True}})
    assert r.status_code == 200
    blob = f.payload()
    assert "SECRETRAWSMS" not in blob and "998877" not in blob and "friend@okaxis" not in blob
    first = f.requests[0]["contents"][-1]["parts"][0]["text"]
    assert "9876543210" not in first                                   # existing masking still applies
    results = f.tool_results()
    assert len(results) == 3 and all("raw_text" not in json.dumps(x) for x in results)


def test_new_tools_are_declared_for_the_model():
    from app.services import maya_tools
    names = {d["name"] for d in maya_tools.declarations()}
    assert {"bank_policy", "tracking_status", "explain_untracked"} <= names
    for n in ("bank_policy", "tracking_status", "explain_untracked"):
        assert maya_tools.REGISTRY[n].kind == "read"      # never mutating


# ---------------- capture accepts every amount identically (no threshold rejection) ----------------
@pytest.mark.parametrize("paise", [100, 10000, 20000, 20001, 49900, 50000, 50001, 50100])
def test_capture_ingest_never_rejects_by_amount(user, paise):
    rupees = f"{paise // 100}.{paise % 100:02d}"
    ev = {"event_key": f"amt-{paise}", "source": "sms", "parser_version": "t", "direction": "out", "amount_paise": paise,
          "occurred_at": datetime.now(timezone.utc).isoformat(), "reference": f"REF{paise}",
          "counterparty_raw": "SHOP"}
    r = user.post("/v1/events/batch", json={"events": [ev]})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["accepted"] == 1 and j["skipped"] == 0, (rupees, j)
