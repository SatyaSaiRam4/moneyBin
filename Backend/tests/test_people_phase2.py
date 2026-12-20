"""Phase 2: confirmed identities, pending questions, repayment matching, Notification Centre."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import text

from connections import engine

DEC = lambda d, h=10, m=0: f"2026-12-{d:02d}T{h:02d}:{m:02d}:00Z"  # noqa: E731


def now_iso(minutes_ago=0):
    return (datetime.now(timezone.utc) - timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def ev(key, **kw):
    e = {"event_key": key, "source": "notification", "app_source": "phonepe", "package_name": "com.phonepe.app",
         "amount_paise": 25000, "direction": "out", "occurred_at": DEC(14), "parser_version": "2.0.0"}
    e.update(kw)
    return e


def post(u, *events):
    r = u.post("/v1/events/batch", json={"events": list(events)})
    assert r.status_code == 200, r.text
    return r.json()


def qs(u, kind=None):
    r = u.get("/v1/questions", params={"kind": kind} if kind else None)
    assert r.status_code == 200, r.text
    return r.json()["items"]


def notes(u, **params):
    r = u.get("/v1/notifications", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def person(u, name, **ident):
    p = u.post("/v1/persons", json={"display_name": name}).json()
    for kind, value in ident.items():
        r = u.post(f"/v1/persons/{p['id']}/identities", json={"kind": kind, "value": value})
        assert r.status_code == 201, r.text
    return p


def sagar_paid_me(u, key, amount=50000, day=15, **kw):
    return post(u, ev(key, direction="in", amount_paise=amount, occurred_at=DEC(day), counterparty_raw="SAGAR K",
                      upi_id="sagar@ybl", **kw))["transactions"][0]


# ---------------- identities ----------------
def test_confirmed_upi_identity_auto_links_and_asks_nothing(user):
    p = person(user, "Sagar", upi_id="Sagar@YBL")
    tx = sagar_paid_me(user, "k1")
    assert tx["person_id"] == p["id"]
    assert qs(user, "who") == []
    n = notes(user)["items"]
    assert [x["type"] for x in n] == ["incoming_transaction"]


def test_confirmed_name_identity_links_but_similar_name_only_suggests(user):
    p = person(user, "Sagar K", name_alias="SAGAR  K")
    assert post(user, ev("a", direction="in", counterparty_raw="Sagar K"))["transactions"][0]["person_id"] == p["id"]
    # a similar name with no confirmed identity: not linked, not merged, only suggested
    q = person(user, "Ravi Teja")
    other = post(user, ev("b", direction="in", counterparty_raw="Ravi Tej", amount_paise=777))["transactions"][0]
    assert other["person_id"] is None
    items = qs(user, "who")
    assert len(items) == 1 and items[0]["transaction_id"] == other["id"]
    assert [s["person_id"] for s in items[0]["suggestions"]] == [q["id"]]
    assert len(user.get("/v1/persons").json()["items"]) == 2  # nothing created, nothing merged


def test_no_assumption_without_identity(user):
    person(user, "Sagar", upi_id="sagar@ybl")
    sagar_paid_me(user, "k1")
    nameless = post(user, ev("k2", direction="in", amount_paise=999))["transactions"][0]
    assert nameless["person_id"] is None  # the previous person is never assumed
    assert [q["transaction_id"] for q in qs(user, "who")] == [nameless["id"]]


def test_identity_learned_from_answer_and_never_duplicated(user):
    t1 = sagar_paid_me(user, "k1")
    assert t1["person_id"] is None
    q = qs(user, "who")[0]
    r = user.post(f"/v1/questions/{q['id']}/answer", json={"new_person_name": "Sagar", "transaction_id": t1["id"]})
    assert r.status_code == 200, r.text
    res = r.json()["result"]
    kinds = {(x["kind"], x["value"]) for x in res["learned"]}
    assert ("upi_id", "sagar@ybl") in kinds and ("name_alias", "sagar k") in kinds
    pid = res["person_id"]
    # the next payment from that UPI id links on its own
    t2 = sagar_paid_me(user, "k2", day=16)
    assert t2["person_id"] == pid
    # a new question answered with a different typed name still lands on the confirmed person
    t3 = post(user, ev("k3", direction="in", counterparty_raw="Someone", upi_id="x@ok"))["transactions"][0]
    user.post(f"/v1/persons/{pid}/identities", json={"kind": "upi_id", "value": "x@ok"})
    t4 = post(user, ev("k4", direction="in", counterparty_raw="Other Name", upi_id="y@ok"))["transactions"][0]
    q4 = [q for q in qs(user, "who") if q["transaction_id"] == t4["id"]][0]
    user.post(f"/v1/persons/{pid}/identities", json={"kind": "upi_id", "value": "y@ok"})
    r = user.post(f"/v1/questions/{q4['id']}/answer", json={"new_person_name": "Totally New"})
    assert r.json()["result"]["person_id"] == pid  # confirmed identity wins: no duplicate person
    assert t3["person_id"] is None
    assert len(user.get("/v1/persons").json()["items"]) == 1


def test_identity_belongs_to_one_person(user):
    a = person(user, "A", upi_id="a@ybl")
    b = user.post("/v1/persons", json={"display_name": "B"}).json()
    r = user.post(f"/v1/persons/{b['id']}/identities", json={"kind": "upi_id", "value": "A@ybl"})
    assert r.status_code == 409 and r.json()["error"]["details"]["person_id"] == a["id"]
    r = user.post(f"/v1/persons/{b['id']}/identities", json={"kind": "phone", "value": "+91 98765 43210"})
    assert r.status_code == 201 and r.json()["value"] == "9876543210"
    r = user.post(f"/v1/persons/{b['id']}/identities", json={"kind": "bank_account", "value": "XXXX1234",
                                                            "bank_code": "HDFC"})
    assert r.status_code == 201 and r.json()["value"] == "hdfc:1234"


def test_edit_person_in_transaction_learns_identity(user):
    tx = sagar_paid_me(user, "k1")
    p = user.post("/v1/persons", json={"display_name": "Sagar"}).json()
    assert user.patch(f"/v1/transactions/{tx['id']}", json={"person_id": p["id"]}).status_code == 200
    idents = user.get(f"/v1/persons/{p['id']}/identities").json()["items"]
    assert "sagar@ybl" in {i["value"] for i in idents}
    assert sagar_paid_me(user, "k2", day=16)["person_id"] == p["id"]
    assert qs(user, "who") == []  # the answered-elsewhere question closed itself


def test_merge_moves_identities_and_unmerge_restores(user):
    a = person(user, "A", upi_id="a@ybl")
    b = person(user, "B", upi_id="b@ybl")
    assert user.post(f"/v1/persons/{a['id']}/merge", json={"other_id": b["id"]}).status_code == 200
    assert {i["value"] for i in user.get(f"/v1/persons/{a['id']}/identities").json()["items"]} == {"a@ybl", "b@ybl"}
    merge = user.get(f"/v1/persons/{a['id']}/merges").json()["items"][0]
    r = user.post(f"/v1/persons/{a['id']}/unmerge", json={"merge_id": merge["id"]})
    assert r.status_code == 200, r.text
    restored = r.json()["restored_person_id"]
    assert {i["value"] for i in user.get(f"/v1/persons/{restored}/identities").json()["items"]} == {"b@ybl"}
    assert {i["value"] for i in user.get(f"/v1/persons/{a['id']}/identities").json()["items"]} == {"a@ybl"}


# ---------------- questions ----------------
def test_unknown_counterparty_gets_question_and_stays_recorded(user):
    # a payment with NO name at all: the centre asks who it was (a printed name would answer it)
    tx = post(user, ev("k1", direction="out", occurred_at=now_iso()))["transactions"][0]
    assert tx["person_id"] is None
    assert [q["kind"] for q in qs(user)] == ["who"]
    n = [x for x in notes(user)["items"] if x["type"] == "unknown_counterparty"]
    assert len(n) == 1 and n[0]["action_state"] == "needed" and n[0]["entity_type"] == "question"
    assert n[0]["maya_link"] == f"moneytrack://maya?context={n[0]['id']}"


def test_unknown_direction_stays_out_of_totals_until_answered(user):
    e = ev("sms1", source="sms", app_source="bank", direction="unknown", amount_paise=4200)
    out = post(user, e)
    assert out["needs_review"] == 1 and out["transactions"] == []
    q = qs(user, "direction")[0]
    inc0 = user.get("/v1/dashboard", params={"month": "2026-12"}).json()
    assert inc0["income_paise"] == 0 and inc0["expense_paise"] == 0
    r = user.post(f"/v1/questions/{q['id']}/answer", json={"direction": "out"})
    assert r.status_code == 200, r.text
    assert user.get("/v1/dashboard", params={"month": "2026-12"}).json()["expense_paise"] == 4200
    assert user.get("/v1/events/unsure").json()["items"] == []


def test_pending_questions_sequence_each_answer_maps_to_its_transaction(user):
    txs = [post(user, ev(f"k{i}", direction="out", amount_paise=1000 * (i + 1), counterparty_raw=f"Shop{i}",
                         occurred_at=DEC(10 + i)))["transactions"][0] for i in range(3)]
    queue = user.get("/v1/questions/queue").json()["items"]
    assert [q["transaction_id"] for q in queue] == [t["id"] for t in txs]  # oldest first
    assert [q["position"] for q in queue] == [1, 2, 3]
    people = [user.post("/v1/persons", json={"display_name": n}).json() for n in ("P0", "P1", "P2")]
    # a stale/mismatched transaction id is refused and nothing is written
    bad = user.post(f"/v1/questions/{queue[0]['id']}/answer",
                    json={"person_id": people[0]["id"], "transaction_id": txs[1]["id"]})
    assert bad.status_code == 409
    assert user.get(f"/v1/transactions/{txs[0]['id']}").json()["person_id"] is None
    body = {"items": [
        {"question_id": queue[0]["id"], "transaction_id": txs[0]["id"], "person_id": people[0]["id"]},
        {"question_id": queue[1]["id"], "transaction_id": txs[2]["id"], "person_id": people[1]["id"]},  # wrong tx
        {"question_id": queue[2]["id"], "skip": True},
    ]}
    res = user.post("/v1/questions/answers", json=body).json()
    assert [r["ok"] for r in res["results"]] == [True, False, True]
    got = lambda t: user.get(f"/v1/transactions/{t['id']}").json()["person_id"]  # noqa: E731
    assert got(txs[0]) == people[0]["id"] and got(txs[1]) is None and got(txs[2]) is None
    # idempotent: same answer again is fine, a different one conflicts
    same = user.post(f"/v1/questions/{queue[0]['id']}/answer", json={"person_id": people[0]["id"]})
    assert same.status_code == 200 and same.json()["already_answered"] is True
    diff = user.post(f"/v1/questions/{queue[0]['id']}/answer", json={"person_id": people[1]["id"]})
    assert diff.status_code == 409
    # skipped one is gone from the queue; the failed one is still waiting
    assert [q["transaction_id"] for q in user.get("/v1/questions/queue").json()["items"]] == [
        txs[1]["id"], *[q["transaction_id"] for q in qs(user, "purpose")]]


def test_purpose_question_quick_pick_free_text_and_skip(user):
    p = person(user, "Ravi", upi_id="ravi@ybl")
    t1 = post(user, ev("k1", direction="out", upi_id="ravi@ybl", counterparty_raw="Ravi"))["transactions"][0]
    t2 = post(user, ev("k2", direction="out", upi_id="ravi@ybl", counterparty_raw="Ravi", amount_paise=999))[
        "transactions"][0]
    assert t1["person_id"] == p["id"]
    items = qs(user, "purpose")
    assert len(items) == 2 and "food" in items[0]["purposes"]
    r = user.post(f"/v1/questions/{items[0]['id']}/answer", json={"purpose": "food"})
    assert r.status_code == 200
    assert user.get(f"/v1/transactions/{t1['id']}").json()["purpose"] == "food"
    assert user.post(f"/v1/questions/{items[1]['id']}/skip").status_code == 200
    assert qs(user, "purpose") == []
    assert user.post(f"/v1/questions/{items[1]['id']}/answer", json={"purpose": ""}).status_code == 422
    prof = user.get(f"/v1/persons/{p['id']}/profile").json()
    assert prof["purposes"] == [{"purpose": "food", "count": 1, "total_paise": 25000}]
    assert t2["person_id"] == p["id"]


def _age_question_reminders(qid_where=""):
    with engine.begin() as c:
        c.execute(text("UPDATE pending_questions SET created_at = created_at - interval '5 days', "
                       "last_reminded_at = last_reminded_at - interval '5 days'"))


def test_reminders_stop_after_the_limit(user):
    post(user, ev("k1", direction="out", occurred_at=now_iso()))
    assert user.get("/v1/notifications/preferences").json()["purpose_reminder_limit"] == 3
    for _ in range(6):
        _age_question_reminders()
        user.post("/v1/notifications/check")
    n = [x for x in notes(user, limit=200)["items"] if x["type"] == "unknown_counterparty"]
    assert len(n) == 1 + 3  # the original alert + 3 reminders, then they stop
    assert qs(user)[0]["reminders_sent"] == 3
    user.put("/v1/notifications/preferences", json={"purpose_reminder_limit": 5})
    _age_question_reminders()
    user.post("/v1/notifications/check")
    assert len([x for x in notes(user, limit=200)["items"] if x["type"] == "unknown_counterparty"]) == 5


# ---------------- repayments ----------------
def _owed(u, person_id, amount=200000, direction="receivable", **kw):
    r = u.post("/v1/obligations", json={"person_id": person_id, "direction": direction, "principal_paise": amount,
                                        "category": "friend", **kw})
    assert r.status_code == 201, r.text
    return r.json()


def _income(u):
    return u.get("/v1/dashboard", params={"month": "2026-12"}).json()["income_paise"]


def test_repayment_suggest_confirm_partial_multiple_and_unmatch(user):
    p = person(user, "Sagar", upi_id="sagar@ybl")
    ob = _owed(user, p["id"], 200000)
    t1 = sagar_paid_me(user, "r1", 50000)
    sug = user.get("/v1/repayments/suggestions").json()["items"]
    assert len(sug) == 1 and sug[0]["amount_paise"] == 50000 and sug[0]["person_name"] == "Sagar"
    # nothing assumed yet: still owed in full, and the payment is not yet a repayment
    assert user.get(f"/v1/obligations/{ob['id']}").json()["outstanding_paise"] == 200000
    note = [x for x in notes(user)["items"] if x["type"] == "possible_repayment"][0]
    assert note["params"]["owed_paise"] == 200000 and note["action_state"] == "needed"
    assert _income(user) == 50000
    # confirm through the notification (no second transaction is created)
    r = user.post(f"/v1/notifications/{note['id']}/action", json={"action": "confirm"})
    assert r.status_code == 200, r.text
    assert r.json()["notification"]["action_state"] == "done"
    got = user.get(f"/v1/obligations/{ob['id']}").json()
    assert got["outstanding_paise"] == 150000 and got["allocated_paise"] == 50000 and got["state"] == "open"
    assert user.get(f"/v1/transactions/{t1['id']}").json()["kind"] == "repayment_received"
    assert _income(user) == 0  # not double counted as income
    assert user.get("/v1/transactions", params={"limit": 50}).json()["total"] == 1
    # a second payment: partial again
    t2 = sagar_paid_me(user, "r2", 70000, day=16)
    m2 = user.get("/v1/repayments/suggestions").json()["items"][0]
    assert m2["transaction"]["id"] == t2["id"]
    assert user.post(f"/v1/repayments/{m2['id']}/confirm", json={"amount_paise": 60000}).status_code == 200
    assert user.get(f"/v1/obligations/{ob['id']}").json()["outstanding_paise"] == 90000
    hist = user.get(f"/v1/obligations/{ob['id']}/repayments").json()
    assert [h["amount_paise"] for h in hist["items"]] == [60000, 50000] and hist["remaining_paise"] == 90000
    # confirming twice changes nothing
    assert user.post(f"/v1/repayments/{m2['id']}/confirm").status_code == 200
    assert user.get(f"/v1/obligations/{ob['id']}").json()["outstanding_paise"] == 90000
    # wrongly matched: undo gives the amount back and the payment its old kind
    assert user.post(f"/v1/repayments/{m2['id']}/undo").status_code == 200
    assert user.get(f"/v1/obligations/{ob['id']}").json()["outstanding_paise"] == 150000
    assert user.get(f"/v1/transactions/{t2['id']}").json()["kind"] == "unclassified"
    assert user.get(f"/v1/transactions/{t1['id']}").json()["kind"] == "repayment_received"
    assert user.post(f"/v1/repayments/{m2['id']}/confirm").status_code == 409  # undone is final
    # full settlement completes the obligation
    t3 = sagar_paid_me(user, "r3", 150000, day=17)
    m3 = user.get("/v1/repayments/suggestions").json()["items"][0]
    assert m3["transaction"]["id"] == t3["id"]
    user.post(f"/v1/repayments/{m3['id']}/confirm")
    assert user.get(f"/v1/obligations/{ob['id']}").json()["state"] == "settled"
    done = user.get("/v1/money/receive", params={"status": "completed"}).json()
    assert [i["status"] for i in done["items"]] == ["completed"]
    # profile shows the repayment history and the cleared balance
    prof = user.get(f"/v1/persons/{p['id']}/profile").json()
    assert prof["summary"]["receivable_outstanding_paise"] == 0
    assert len(prof["repayment_history"]) == 2


def test_rejected_suggestion_is_not_asked_again_and_other_directions_not_matched(user):
    p = person(user, "Sagar", upi_id="sagar@ybl")
    _owed(user, p["id"], 100000, direction="payable")  # I owe him: his payment to me is NOT a repayment
    sagar_paid_me(user, "r1", 5000)
    assert user.get("/v1/repayments/suggestions").json()["items"] == []
    _owed(user, p["id"], 100000)
    t = sagar_paid_me(user, "r2", 5000, day=16)
    m = user.get("/v1/repayments/suggestions").json()["items"][0]
    assert user.post(f"/v1/repayments/{m['id']}/reject").status_code == 200
    assert user.get("/v1/repayments/suggestions").json()["items"] == []
    assert user.get(f"/v1/transactions/{t['id']}").json()["kind"] == "unclassified"
    # paying him (out) matches the payable
    user.post("/v1/events/batch", json={"events": [ev("o1", upi_id="sagar@ybl", counterparty_raw="SAGAR K",
                                                       amount_paise=30000, occurred_at=DEC(18))]})
    s = user.get("/v1/repayments/suggestions").json()["items"]
    assert len(s) == 1 and s[0]["obligation"]["direction"] == "payable"


def test_no_suggestion_for_unknown_person(user):
    p = person(user, "Sagar", upi_id="sagar@ybl")
    _owed(user, p["id"])
    post(user, ev("z", direction="in", amount_paise=50000))  # no identity at all
    assert user.get("/v1/repayments/suggestions").json()["items"] == []


def test_answering_who_can_trigger_a_repayment_suggestion(user):
    p = user.post("/v1/persons", json={"display_name": "Sagar"}).json()
    _owed(user, p["id"])
    sagar_paid_me(user, "w1", 50000)
    assert user.get("/v1/repayments/suggestions").json()["items"] == []
    q = qs(user, "who")[0]
    user.post(f"/v1/questions/{q['id']}/answer", json={"person_id": p["id"]})
    assert len(user.get("/v1/repayments/suggestions").json()["items"]) == 1
    assert any(x["type"] == "possible_repayment" for x in notes(user)["items"])


# ---------------- notifications ----------------
def test_one_transaction_never_alerts_twice(user):
    e = ev("dup1", direction="in", occurred_at=now_iso())
    post(user, e)
    post(user, e)  # same event re-sent
    # same payment seen again from another channel (same reference) merges, no new alert
    post(user, ev("dup2", direction="in", source="sms", app_source="bank",
                  package_name="com.google.android.apps.messaging", occurred_at=now_iso(0)))
    types = sorted(x["type"] for x in notes(user, limit=200)["items"])
    assert types == ["incoming_transaction", "unknown_counterparty"]
    user.post("/v1/notifications/check")
    user.post("/v1/notifications/check")
    assert len(notes(user, limit=200)["items"]) == 2


def test_notification_read_actions_and_preferences(user):
    post(user, ev("n1", direction="out", occurred_at=now_iso()), ev("n2", direction="out", amount_paise=500,
                                                                  occurred_at=now_iso()))
    data = notes(user)
    assert data["unread_count"] == 4
    first = data["items"][0]
    assert user.post(f"/v1/notifications/{first['id']}/read").json()["read_at"]
    assert user.get("/v1/notifications/unread-count").json()["unread_count"] == 3
    assert len(notes(user, unread=True)["items"]) == 3
    # complete the missing info inline from the notification
    unk = [x for x in notes(user)["items"] if x["type"] == "unknown_counterparty"][0]
    p = user.post("/v1/persons", json={"display_name": "Shopkeeper"}).json()
    r = user.post(f"/v1/notifications/{unk['id']}/action", json={"action": "answer", "person_id": p["id"]})
    assert r.status_code == 200, r.text
    assert r.json()["notification"]["action_state"] == "done" and r.json()["notification"]["read_at"]
    assert user.post(f"/v1/notifications/{unk['id']}/action", json={"action": "confirm"}).status_code == 422
    assert user.post("/v1/notifications/read-all").json()["unread_count"] == 0
    assert notes(user)["unread_count"] == 0
    # switch a type off: no new alerts of it
    r = user.put("/v1/notifications/preferences", json={"types": {"outgoing_transaction": False}})
    assert r.json()["types"]["outgoing_transaction"] is False and r.json()["types"]["incoming_transaction"] is True
    post(user, ev("n3", direction="out", amount_paise=700, occurred_at=now_iso()))
    assert not [x for x in notes(user, limit=200)["items"] if x["type"] == "outgoing_transaction"
                and x["params"]["amount_paise"] == 700]
    assert user.put("/v1/notifications/preferences", json={"types": {"nope": True}}).status_code == 422


def test_scheduled_checks_create_due_alerts_once(user):
    p = user.post("/v1/persons", json={"display_name": "Anil"}).json()
    soon = (datetime.now(timezone.utc) + timedelta(days=1)).date().isoformat()
    past = (datetime.now(timezone.utc) - timedelta(days=10)).date().isoformat()
    _owed(user, p["id"], 10000, due_date=soon)
    _owed(user, p["id"], 20000, direction="payable", due_date=past)
    user.post("/v1/recurring", json={"name": "Netflix", "amount_paise": 19900, "cadence": "monthly",
                                     "next_due": soon, "type": "subscription"})
    r = user.post("/v1/notifications/check").json()
    assert r["created"] == 3
    types = sorted(x["type"] for x in notes(user)["items"])
    assert types == ["collection_reminder", "overdue_payment", "subscription_reminder"]
    assert user.post("/v1/notifications/check").json()["created"] == 0
    lst = user.get("/v1/money/pay").json()
    assert lst["items"][0]["is_overdue"] is True and lst["overdue_paise"] == 20000
    assert lst["regular_due_soon"][0]["name"] == "Netflix"


def test_money_lists_and_categories(user):
    p = user.post("/v1/persons", json={"display_name": "Anil"}).json()
    _owed(user, p["id"], 10000, note="lunch")
    r = user.post("/v1/obligations", json={"person_id": p["id"], "direction": "receivable", "principal_paise": 5000,
                                           "category": "bogus"})
    assert r.status_code == 422
    out = user.get("/v1/money/receive", params={"category": "friend"}).json()
    assert out["total_outstanding_paise"] == 10000
    assert out["items"][0]["reason"] == "lunch" and out["items"][0]["remaining_paise"] == 10000
    assert user.get("/v1/money/receive", params={"category": "family"}).json()["items"] == []


# ---------------- isolation ----------------
def test_cross_user_isolation(make_user):
    a, b = make_user(), make_user()
    pa = person(a, "Sagar", upi_id="sagar@ybl")
    ob = _owed(a, pa["id"])
    sagar_paid_me(a, "i1", 50000)
    post(a, ev("i2", direction="out", counterparty_raw="Mystery"))
    q = qs(a, "who")[0]
    n = notes(a)["items"][0]
    m = a.get("/v1/repayments/suggestions").json()["items"][0]
    ident = a.get(f"/v1/persons/{pa['id']}/identities").json()["items"][0]
    for method, path, body in [
        ("post", f"/v1/questions/{q['id']}/answer", {"person_id": pa["id"]}),
        ("post", f"/v1/questions/{q['id']}/skip", None),
        ("get", f"/v1/notifications/{n['id']}", None),
        ("post", f"/v1/notifications/{n['id']}/read", None),
        ("post", f"/v1/notifications/{n['id']}/action", {"action": "dismiss"}),
        ("post", f"/v1/repayments/{m['id']}/confirm", None),
        ("post", f"/v1/repayments/{m['id']}/reject", None),
        ("post", f"/v1/repayments/{m['id']}/undo", None),
        ("get", f"/v1/obligations/{ob['id']}/repayments", None),
        ("get", f"/v1/persons/{pa['id']}/identities", None),
        ("post", f"/v1/persons/{pa['id']}/identities", {"kind": "phone", "value": "9876543210"}),
        ("delete", f"/v1/persons/{pa['id']}/identities/{ident['id']}", None),
        ("get", f"/v1/persons/{pa['id']}/profile", None),
        ("get", f"/v1/persons/{pa['id']}/similar", None),
    ]:
        r = getattr(b, method)(path, **({"json": body} if body is not None else {}))
        assert r.status_code == 404, (method, path, r.status_code, r.text)
    # B's own lists are empty and B cannot answer with A's person
    pb_tx = post(b, ev("b1", direction="out", occurred_at=now_iso()))["transactions"][0]
    qb = qs(b)[0]
    assert qb["transaction_id"] == pb_tx["id"]
    assert b.post(f"/v1/questions/{qb['id']}/answer", json={"person_id": pa["id"]}).status_code == 404
    assert b.get("/v1/repayments/suggestions").json()["items"] == []
    assert b.get("/v1/money/receive").json()["items"] == []
    assert notes(b)["unread_count"] == 2
    assert b.post("/v1/notifications/read-all").json()["marked"] == 2
    assert notes(a)["unread_count"] > 0  # A's alerts untouched
    # B's identical UPI id is its own: no cross-user linking
    assert sagar_paid_me(b, "b2")["person_id"] is None


def test_profile_has_everything(user):
    p = person(user, "Sagar", upi_id="sagar@ybl", phone="9876543210")
    sagar_paid_me(user, "p1", 30000)
    prof = user.get(f"/v1/persons/{p['id']}/profile", params={"from": "2026-12-01", "to": "2026-12-31"}).json()
    assert prof["summary"]["total_received_paise"] == 30000
    assert {i["kind"] for i in prof["identities"]} == {"upi_id", "phone"}
    assert prof["payment_apps"][0]["app_source"] == "phonepe"
    assert set(prof) >= {"bank_accounts", "group_expenses", "repayment_history", "purposes"}
    sim = person(user, "Sagar Kumar")
    assert [s["person_id"] for s in user.get(f"/v1/persons/{p['id']}/similar").json()["items"]] == [sim["id"]]
