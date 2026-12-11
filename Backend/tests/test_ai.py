"""AI assistant: mocked Gemini transport (function calls, then final text)."""

import json

import httpx
import pytest

from app.services import ai_assistant, ai_tools, gemini
from app.services.ai_tools import Evidence, inr, mask_sensitive

DEC = lambda d, h=10: f"2026-12-{d:02d}T{h:02d}:00:00Z"  # noqa: E731
NOV = lambda d, h=10: f"2026-11-{d:02d}T{h:02d}:00:00Z"  # noqa: E731


def tx(u, **body):
    body.setdefault("occurred_at", DEC(1))
    r = u.post("/v1/transactions", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def allow_ai(u, granted=True):
    r = u.post("/v1/consents", json={"scope": "ai", "granted": granted, "version": "ai-v1"})
    assert r.status_code == 201


class FakeGemini:
    """Scripted generateContent responses; records every request body."""

    def __init__(self, script):
        self.script = list(script)
        self.requests = []
        self.headers = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(json.loads(request.content))
        self.headers.append(dict(request.headers))
        assert request.url.path.endswith(":generateContent")
        step = self.script.pop(0) if self.script else {"text": "Done."}
        if isinstance(step, int):
            return httpx.Response(step, json={"error": {"message": "boom"}})
        if "calls" in step:
            parts = [{"functionCall": {"name": n, "args": a}} for n, a in step["calls"]]
        else:
            parts = [{"text": step["text"]}]
        return httpx.Response(200, json={"candidates": [{"content": {"role": "model", "parts": parts}}]})

    def payload(self) -> str:
        return json.dumps(self.requests, ensure_ascii=False)


@pytest.fixture
def fake(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.delenv("GEMINI_MODEL", raising=False)

    def install(script):
        f = FakeGemini(script)
        gemini.set_transport(httpx.MockTransport(f))
        return f

    yield install
    gemini.set_transport(None)


# ---------------- pure helpers ----------------
def test_inr_indian_grouping():
    assert inr(0) == "₹0"
    assert inr(500000) == "₹5,000"
    assert inr(12345678) == "₹1,23,456.78"
    assert inr(10000000000) == "₹10,00,00,000"
    assert inr(-150) == "-₹1.50"


def test_mask_sensitive():
    s = mask_sensitive("Paid ravi.k@okaxis and 9876543210, acct 123456789012")
    assert "ravi.k@okaxis" not in s and "ra****@okaxis" in s
    assert "9876543210" not in s and "3210" in s
    assert "123456789012" not in s


def test_check_answer_removes_unverified_amount_and_purpose():
    ev = Evidence()
    ev.absorb({"amount_paise": 50000, "purpose": "category: Food", "counterparty": "Ravi"})
    text, flags = ai_assistant.check_answer(
        "You paid Ravi ₹500 for food. You also paid ₹9,999 last week. You paid Ravi for rent.", ev, False)
    assert "₹500" in text and "9,999" not in text and "rent" not in text
    assert "unverified_amount" in flags and "unverified_purpose" in flags


# ---------------- endpoints ----------------
def test_consent_required(user, fake):
    fake([{"text": "hi"}])
    r = user.post("/v1/ai/ask", json={"question": "How much did I spend?"})
    assert r.status_code == 403 and r.json()["error"]["code"] == "consent_required"
    allow_ai(user)
    allow_ai(user, granted=False)  # latest consent wins: revoked
    r = user.post("/v1/ai/ask", json={"question": "How much did I spend?"})
    assert r.status_code == 403


def test_unavailable_without_key(user, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    allow_ai(user)
    r = user.post("/v1/ai/ask", json={"question": "hello"})
    assert r.status_code == 503 and r.json()["error"]["code"] == "ai_unavailable"
    s = user.get("/v1/ai/suggestions").json()
    assert s["available"] is False and s["consent_granted"] is True and s["items"]


def test_upstream_error_is_503(user, fake):
    allow_ai(user)
    fake([500])
    r = user.post("/v1/ai/ask", json={"question": "hello"})
    assert r.status_code == 503 and r.json()["error"]["code"] == "ai_unavailable"


def test_ask_food_tool_loop_and_citations(user, fake):
    allow_ai(user)
    food = next(c for c in user.get("/v1/categories").json()["items"] if c["name"] == "Food")
    t1 = tx(user, amount_paise=45000, direction="out", kind="expense", category_id=food["id"], occurred_at=DEC(2))
    tx(user, amount_paise=30000, direction="out", kind="expense", category_id=food["id"], occurred_at=DEC(3))
    f = fake([
        {"calls": [("get_category_spend", {"category": "food", "from": "2026-12-01", "to": "2026-12-31"})]},
        {"text": "You spent ₹750 on Food in December, across 2 payments. The biggest was ₹450."},
    ])
    r = user.post("/v1/ai/ask", json={"question": "How much did I spend on food this month?"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert "₹750" in body["answer"] and "₹450" in body["answer"]
    assert body["tools_used"] == ["get_category_spend"]
    assert any(c["type"] == "transaction" and c["id"] == t1["id"] for c in body["citations"])
    assert body["disclaimer"]
    # second request carried the tool result back as a functionResponse
    second = f.requests[1]["contents"]
    fr = second[-1]["parts"][0]["functionResponse"]
    assert fr["name"] == "get_category_spend" and fr["response"]["result"]["spent_paise"] == 75000
    assert f.headers[0]["x-goog-api-key"] == "test-key"
    assert f.requests[0]["tools"][0]["functionDeclarations"]
    # history stored, deletable
    hist = user.get("/v1/ai/history", params={"conversation_id": body["conversation_id"]}).json()["items"]
    assert [m["role"] for m in hist] == ["user", "assistant"]
    assert user.delete("/v1/ai/history").json()["deleted"] == 2
    assert user.get("/v1/ai/history").json()["items"] == []


def test_model_cannot_invent_amounts(user, fake):
    allow_ai(user)
    tx(user, amount_paise=45000, direction="out", kind="expense", occurred_at=DEC(2))
    fake([
        {"calls": [("get_period_summary", {})]},
        {"text": "You spent ₹450 this month. That is ₹12,000 less than usual."},
    ])
    body = user.post("/v1/ai/ask", json={"question": "How much did I spend this month?"}).json()
    assert "₹450" in body["answer"] and "12,000" not in body["answer"]


def test_person_scoping_between_users(make_user, fake):
    a, b = make_user(), make_user()
    allow_ai(a)
    allow_ai(b)
    pb = b.post("/v1/persons", json={"display_name": "Sagar"}).json()
    tx(b, amount_paise=500000, direction="out", kind="loan_given", person_id=pb["id"])
    f = fake([
        {"calls": [("get_person_summary", {"name": "Sagar"}), ("search_transactions", {"query": "Sagar"}),
                   ("get_obligations", {"state": "open"})]},
        {"text": "I couldn't find anyone named Sagar in your records."},
    ])
    body = a.post("/v1/ai/ask", json={"question": "How much does Sagar owe me?"}).json()
    results = [p["functionResponse"]["response"]["result"] for p in f.requests[1]["contents"][-1]["parts"]]
    assert results[0]["found"] is False
    assert results[1]["transactions"] == []
    assert results[2]["obligations"] == [] and results[2]["total_owed_to_you_paise"] == 0
    assert "5,000" not in f.payload() and pb["id"] not in f.payload()
    assert body["citations"] == []


def test_sagar_owes_and_ambiguous_person(user, fake):
    allow_ai(user)
    s = user.post("/v1/persons", json={"display_name": "Sagar Reddy"}).json()
    tx(user, amount_paise=500000, direction="out", kind="loan_given", person_id=s["id"])
    tx(user, amount_paise=200000, direction="in", kind="repayment_received", person_id=s["id"], occurred_at=DEC(4))
    f = fake([
        {"calls": [("get_person_summary", {"name": "sagar"})]},
        {"text": "Sagar Reddy owes you ₹3,000."},
    ])
    body = user.post("/v1/ai/ask", json={"question": "How much does Sagar owe me?"}).json()
    result = f.requests[1]["contents"][-1]["parts"][0]["functionResponse"]["response"]["result"]
    assert result["they_owe_you_paise"] == 300000 and result["they_owe_you"] == "₹3,000"
    assert body["answer"] == "Sagar Reddy owes you ₹3,000."
    assert body["citations"][0] == {"type": "person", "id": s["id"], "label": "Sagar Reddy", "amount_paise": 300000}

    user.post("/v1/persons", json={"display_name": "Ravi Kumar"})
    user.post("/v1/persons", json={"display_name": "Ravi Teja"})
    f = fake([{"calls": [("get_person_summary", {"name": "Ravi"})]}, {"text": "Which Ravi: Ravi Kumar or Ravi Teja?"}])
    user.post("/v1/ai/ask", json={"question": "How much did I pay Ravi?"})
    result = f.requests[1]["contents"][-1]["parts"][0]["functionResponse"]["response"]["result"]
    assert result["ambiguous"] is True
    assert {c["name"] for c in result["candidates"]} == {"Ravi Kumar", "Ravi Teja"}


def test_unknown_purpose_is_stated_not_invented(user, fake):
    allow_ai(user)
    ravi = user.post("/v1/persons", json={"display_name": "Ravi"}).json()
    t = tx(user, amount_paise=120000, direction="out", person_id=ravi["id"], occurred_at=NOV(14),
           counterparty_raw="ravi99@okicici")
    f = fake([
        {"calls": [("get_person_summary", {"name": "Ravi", "from": "2026-11-01", "to": "2026-11-30"})]},
        # model tries to invent a purpose
        {"text": "In November you paid Ravi ₹1,200 for groceries."},
    ])
    body = user.post("/v1/ai/ask", json={"question": "What did I pay Ravi for in November?"}).json()
    result = f.requests[1]["contents"][-1]["parts"][0]["functionResponse"]["response"]["result"]
    assert result["transactions"][0]["purpose"] == ai_tools.UNKNOWN_PURPOSE
    assert "groceries" not in body["answer"].lower()
    assert "unknown" in body["answer"].lower()
    assert any(c.get("id") == t["id"] for c in body["citations"])


def test_recorded_note_is_used_for_purpose_questions_only(user, fake):
    allow_ai(user)
    ravi = user.post("/v1/persons", json={"display_name": "Ravi"}).json()
    tx(user, amount_paise=80000, direction="out", person_id=ravi["id"], occurred_at=NOV(10), note="cricket kit")
    f = fake([{"calls": [("get_person_summary", {"name": "Ravi"})]},
              {"text": "You paid Ravi ₹800 for the cricket kit on 10 Nov."}])
    body = user.post("/v1/ai/ask", json={"question": "What did I pay Ravi for?"}).json()
    assert "cricket kit" in body["answer"]
    assert "cricket kit" in f.payload()
    f = fake([{"calls": [("get_person_summary", {"name": "Ravi"})]}, {"text": "You paid Ravi ₹800 in total."}])
    user.post("/v1/ai/ask", json={"question": "How much did I send Ravi?"})
    assert "cricket kit" not in f.payload()


def test_upi_ids_masked_in_payload(user, fake):
    allow_ai(user)
    tx(user, amount_paise=99900, direction="out", counterparty_raw="shopkeeper.raju@okhdfcbank",
       reference="UTR998877665544", occurred_at=DEC(5))
    f = fake([{"calls": [("search_transactions", {"query": "raju"})]}, {"text": "One payment of ₹999 on 5 Dec."}])
    r = user.post("/v1/ai/ask", json={"question": "Did I pay raju@okhdfcbank?"})
    assert r.status_code == 200
    payload = f.payload()
    assert "shopkeeper.raju@okhdfcbank" not in payload and "raju@okhdfcbank" not in payload
    assert "sh****@okhdfcbank" in payload
    assert "UTR998877665544" not in payload
    assert str(user.owner) not in payload


def test_max_tool_rounds(user, fake):
    allow_ai(user)
    f = fake([{"calls": [("get_budgets", {})]}] * 7 + [{"text": "You have no budgets."}])
    body = user.post("/v1/ai/ask", json={"question": "Budgets?"}).json()
    assert len(f.requests) == 6  # 5 tool rounds + 1 forced final answer without tools
    assert "tools" not in f.requests[-1]
    assert body["tools_used"] == ["get_budgets"]


def test_daily_cap(user, fake, monkeypatch):
    allow_ai(user)
    monkeypatch.setenv("AI_DAILY_LIMIT", "2")
    fake([{"text": "One."}, {"text": "Two."}, {"text": "Three."}])
    assert user.post("/v1/ai/ask", json={"question": "a"}).status_code == 200
    assert user.post("/v1/ai/ask", json={"question": "b"}).status_code == 200
    r = user.post("/v1/ai/ask", json={"question": "c"})
    assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited"
    assert r.json()["error"]["details"]["retry_after"] > 0


def test_all_tools_run(user, fake):
    allow_ai(user)
    user.post("/v1/budgets", json={"name": "Month", "period": "monthly", "limit_paise": 2000000})
    user.post("/v1/recurring", json={"name": "Netflix", "amount_paise": 64900, "cadence": "monthly",
                                     "next_due": "2026-12-20"})
    ctx = ai_tools.ToolContext(db=None, owner_id=user.owner, evidence=Evidence())  # type: ignore[arg-type]
    from connections import SessionLocal
    with SessionLocal() as db:
        ctx.db = db
        for name in ai_tools.TOOLS:
            args = {"category": "Food"} if name == "get_category_spend" else {"name": "x"} \
                if name == "get_person_summary" else {}
            out = ai_tools.run_tool(ctx, name, args)
            assert "error" not in out, (name, out)
        assert ai_tools.run_tool(ctx, "get_period_summary", {"from": "bad"})["error"]
        assert ai_tools.run_tool(ctx, "delete_everything", {})["error"]
        assert ai_tools.run_tool(ctx, "get_recurring", {})["monthly_equivalent"] == "₹649"


def test_insights_and_suggestions(user):
    s = user.post("/v1/persons", json={"display_name": "Sagar"}).json()
    tx(user, amount_paise=500000, direction="out", kind="loan_given", person_id=s["id"], occurred_at=NOV(5))
    tx(user, amount_paise=25000, direction="out", occurred_at=DEC(1))
    items = user.get("/v1/ai/insights").json()["items"]
    kinds = {i["kind"] for i in items}
    assert "owed_to_you" in kinds
    owed = next(i for i in items if i["kind"] == "owed_to_you")
    assert "₹5,000" in owed["body"] and owed["action"]["id"] == s["id"]
    assert 1 <= len(items) <= 5
    sug = user.get("/v1/ai/suggestions").json()["items"]
    assert "How much does Sagar owe me?" in sug
