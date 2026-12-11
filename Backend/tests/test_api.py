import uuid
from datetime import datetime, timedelta, timezone

import pytest

DEC = lambda d, h=10: f"2026-12-{d:02d}T{h:02d}:00:00Z"  # noqa: E731


def tx(u, **body):
    body.setdefault("occurred_at", DEC(1))
    r = u.post("/v1/transactions", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_auth_required(client):
    r = client.get("/v1/me")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"
    r = client.get("/v1/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert r.status_code == 401


def test_health_and_ready(client):
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/v1/ready").json() == {"status": "ready", "database": "ok"}


def test_me_and_seeded_categories(user):
    r = user.get("/v1/me")
    assert r.status_code == 200
    body = r.json()
    assert body["user_id"] == str(user.owner)
    assert body["profile"]["timezone"] == "Asia/Kolkata"
    cats = user.get("/v1/categories").json()
    names = {c["name"] for c in cats["items"]}
    assert {"Food", "Groceries", "Petrol", "Salary", "Other"} <= names
    assert cats["total"] == 16
    r = user.patch("/v1/me", json={"display_name": "Satya"})
    assert r.json()["profile"]["display_name"] == "Satya"


def test_validation_error_shape(user):
    r = user.post("/v1/transactions", json={"amount_paise": -5, "direction": "out", "occurred_at": DEC(1)})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"


def test_sagar_acceptance(user):
    p = user.post("/v1/persons", json={"display_name": "Sagar"}).json()
    pid = p["id"]
    tx(user, amount_paise=500000, direction="out", kind="loan_given", person_id=pid, app_source="paytm",
       occurred_at=DEC(1))
    tx(user, amount_paise=200000, direction="out", kind="expense", person_id=pid, occurred_at=DEC(3))
    tx(user, amount_paise=300000, direction="in", kind="repayment_received", person_id=pid, occurred_at=DEC(5))
    tx(user, amount_paise=150000, direction="out", kind="gift_given", person_id=pid, occurred_at=DEC(7))
    tx(user, amount_paise=300000, direction="in", kind="gift_received", person_id=pid, occurred_at=DEC(9))
    s = user.get(f"/v1/persons/{pid}/summary").json()
    assert s["total_sent_paise"] == 850000
    assert s["total_received_paise"] == 600000
    assert s["net_outgoing_paise"] == 250000
    assert s["receivable_outstanding_paise"] == 200000
    assert s["payable_outstanding_paise"] == 0
    assert s["transaction_count"] == 5
    assert len(s["obligations"]) == 1
    ob = s["obligations"][0]
    assert ob["principal_paise"] == 500000 and ob["allocated_paise"] == 300000 and ob["state"] == "open"
    # gifts / expenses do not create obligations
    assert user.get("/v1/obligations", params={"person_id": pid}).json()["total"] == 1
    # dashboard: expense = 2000 + 1500, income = 3000 (gift_received); loans/repayments excluded
    d = user.get("/v1/dashboard", params={"month": "2026-12"}).json()
    assert d["expense_paise"] == 350000
    assert d["income_paise"] == 300000
    assert d["receivable_paise"] == 200000
    assert d["period"]["from"] == "2026-11-30T18:30:00Z"
    assert len(d["daily_spend"]) == 31


def test_partial_repayments_fifo_and_settle(user):
    pid = user.post("/v1/persons", json={"display_name": "Ravi"}).json()["id"]
    tx(user, amount_paise=100000, direction="out", kind="loan_given", person_id=pid, occurred_at=DEC(1))
    tx(user, amount_paise=50000, direction="out", kind="loan_given", person_id=pid, occurred_at=DEC(2))
    tx(user, amount_paise=40000, direction="in", kind="repayment_received", person_id=pid, occurred_at=DEC(3))
    obs = sorted(user.get("/v1/obligations", params={"person_id": pid}).json()["items"],
                 key=lambda o: o["principal_paise"], reverse=True)
    assert [o["outstanding_paise"] for o in obs] == [60000, 50000]
    tx(user, amount_paise=80000, direction="in", kind="repayment_received", person_id=pid, occurred_at=DEC(4))
    obs = sorted(user.get("/v1/obligations", params={"person_id": pid}).json()["items"],
                 key=lambda o: o["principal_paise"], reverse=True)
    assert [o["outstanding_paise"] for o in obs] == [0, 30000]
    assert [o["state"] for o in obs] == ["settled", "open"]
    # overpayment: excess remains unallocated
    tx(user, amount_paise=100000, direction="in", kind="repayment_received", person_id=pid, occurred_at=DEC(5))
    s = user.get(f"/v1/persons/{pid}/summary").json()
    assert s["receivable_outstanding_paise"] == 0
    assert all(o["state"] == "settled" for o in s["obligations"])


def test_loan_taken_payable_and_write_off(user):
    pid = user.post("/v1/persons", json={"display_name": "Anil"}).json()["id"]
    tx(user, amount_paise=70000, direction="in", kind="loan_taken", person_id=pid)
    tx(user, amount_paise=20000, direction="out", kind="repayment_made", person_id=pid, occurred_at=DEC(2))
    s = user.get(f"/v1/persons/{pid}/summary").json()
    assert s["payable_outstanding_paise"] == 50000
    oid = s["obligations"][0]["id"]
    r = user.patch(f"/v1/obligations/{oid}", json={"state": "write_off"})
    assert r.status_code == 200 and r.json()["state"] == "written_off"
    assert user.get(f"/v1/persons/{pid}/summary").json()["payable_outstanding_paise"] == 0


def test_failed_and_pending_excluded(user):
    pid = user.post("/v1/persons", json={"display_name": "Meena"}).json()["id"]
    tx(user, amount_paise=10000, direction="out", kind="expense", person_id=pid, status="failed")
    tx(user, amount_paise=20000, direction="out", kind="loan_given", person_id=pid, status="pending")
    tx(user, amount_paise=30000, direction="out", kind="expense", person_id=pid)
    s = user.get(f"/v1/persons/{pid}/summary").json()
    assert s["total_sent_paise"] == 30000
    assert s["receivable_outstanding_paise"] == 0
    d = user.get("/v1/dashboard", params={"month": "2026-12"}).json()
    assert d["expense_paise"] == 30000


def test_self_transfer_not_spending(user):
    tx(user, amount_paise=1000000, direction="out", kind="self_transfer")
    tx(user, amount_paise=5000, direction="out", kind="expense")
    d = user.get("/v1/dashboard", params={"month": "2026-12"}).json()
    assert d["expense_paise"] == 5000
    r = user.get("/v1/reports", params={"from": "2026-12-01", "to": "2026-12-31", "group_by": "day"}).json()
    assert r["expense_paise"] == 5000


def test_cross_user_isolation(make_user):
    a, b = make_user(), make_user()
    t = tx(a, amount_paise=1000, direction="out", kind="expense")
    assert b.get(f"/v1/transactions/{t['id']}").status_code == 404
    assert b.patch(f"/v1/transactions/{t['id']}", json={"note": "x"}).status_code == 404
    assert b.delete(f"/v1/transactions/{t['id']}").status_code == 404
    assert b.get("/v1/transactions").json()["total"] == 0
    r = b.get(f"/v1/transactions/{t['id']}")
    assert r.json()["error"]["code"] == "not_found"
    pid = a.post("/v1/persons", json={"display_name": "X"}).json()["id"]
    assert b.get(f"/v1/persons/{pid}/summary").status_code == 404
    # cannot attach B's transaction to A's person
    assert b.post("/v1/transactions", json={"amount_paise": 1, "direction": "out", "occurred_at": DEC(1),
                                            "person_id": pid}).status_code == 404


def _event(key, **kw):
    ev = {"event_key": key, "source": "notification", "app_source": "phonepe", "amount_paise": 25000,
          "direction": "out", "counterparty_raw": "sagar@okaxis", "occurred_at": DEC(6), "parser_version": "1"}
    ev.update(kw)
    return ev


def test_events_idempotent_and_reference_dedup(user):
    r = user.post("/v1/events/batch", json={"events": [_event("k1", reference="UTR123")]}).json()
    assert r["accepted"] == 1 and r["duplicates"] == 0
    tid = r["transactions"][0]["id"]
    assert r["transactions"][0]["needs_review"] is True  # no confirmed alias
    # same event again -> duplicate
    r = user.post("/v1/events/batch", json={"events": [_event("k1", reference="UTR123")]}).json()
    assert r["accepted"] == 0 and r["duplicates"] == 1 and r["transactions"][0]["id"] == tid
    # bank notification with same reference -> linked to existing tx
    r = user.post("/v1/events/batch", json={"events": [_event("bank-1", app_source="bank", reference="UTR123",
                                                               counterparty_raw="SAGAR K")]}).json()
    assert r["accepted"] == 0 and r["duplicates"] == 1 and r["transactions"][0]["id"] == tid
    lst = user.get("/v1/transactions").json()
    assert lst["total"] == 1
    from connections import SessionLocal
    from app.models import TransactionSource
    with SessionLocal() as db:
        n = db.query(TransactionSource).filter(TransactionSource.transaction_id == uuid.UUID(tid)).count()
    assert n == 2


def test_events_near_duplicate_flagged_not_merged_and_far_apart_kept(user):
    r = user.post("/v1/events/batch", json={"events": [
        _event("a"), _event("b", occurred_at="2026-12-06T10:05:00Z"),  # 5 min later -> candidate
        _event("c", occurred_at="2026-12-06T15:00:00Z"),  # far apart -> genuine
    ]}).json()
    assert r["accepted"] == 3
    txs = {t["occurred_at"]: t for t in user.get("/v1/transactions").json()["items"]}
    assert len(txs) == 3
    inbox = user.get("/v1/reconciliation").json()
    assert len(inbox["duplicate_candidates"]) == 1
    pair = inbox["duplicate_candidates"][0]
    assert {pair["a"]["occurred_at"], pair["b"]["occurred_at"]} == {"2026-12-06T10:00:00Z", "2026-12-06T10:05:00Z"}
    # merge them; totals count once
    keep, drop = pair["a"]["id"], pair["b"]["id"]
    m = user.post("/v1/transactions/merge", json={"keep_id": keep, "merge_id": drop})
    assert m.status_code == 200
    assert user.get("/v1/transactions").json()["total"] == 2
    assert user.get("/v1/dashboard", params={"month": "2026-12"}).json()["expense_paise"] == 50000
    u = user.post(f"/v1/transactions/{drop}/unmerge")
    assert u.status_code == 200 and u.json()["merged_into_id"] is None
    assert user.get("/v1/transactions").json()["total"] == 3


def test_two_genuine_same_amount_payments_far_apart(user):
    tx(user, amount_paise=9900, direction="out", kind="expense", occurred_at=DEC(2, 9))
    tx(user, amount_paise=9900, direction="out", kind="expense", occurred_at=DEC(2, 18))
    assert user.get("/v1/transactions").json()["total"] == 2
    assert user.get("/v1/dashboard", params={"month": "2026-12"}).json()["expense_paise"] == 19800


def test_alias_auto_match(user):
    p = user.post("/v1/persons", json={"display_name": "Sagar"}).json()
    user.post(f"/v1/persons/{p['id']}/aliases", json={"alias_type": "upi_id", "value": "sagar@okaxis", "confirmed": True})
    user.post(f"/v1/persons/{p['id']}/aliases", json={"alias_type": "name", "value": "SAGAR K", "confirmed": False})
    r = user.post("/v1/events/batch", json={"events": [_event("m1"), _event("m2", counterparty_raw="SAGAR K",
                                                                            occurred_at=DEC(8))]}).json()
    t1, t2 = r["transactions"]
    assert t1["person_id"] == p["id"] and t1["needs_review"] is False
    assert t2["person_id"] is None and t2["needs_review"] is True


CSV = (
    "Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance\n"
    "01/12/26,UPI-SAGAR,REF001,01/12/26,\"5,000.00\",,\"1,00,000.00\"\n"
    "02/12/26,SWIGGY,,02/12/26,450.50,,\"99,549.50\"\n"
    "02/12/26,SWIGGY,,02/12/26,450.50,,\"99,099.00\"\n"
    "05/12/26,SALARY,REF002,05/12/26,,\"1,23,456.78\",\"2,22,555.78\"\n"
    "xx/12/26,BROKEN,,,,,\n"
)


def _upload(u, content=CSV, name="stmt.csv"):
    return u.post("/v1/imports", files={"file": (name, content.encode(), "text/csv")})


def test_csv_import_twice_no_duplicates(user):
    r = _upload(user)
    assert r.status_code == 201, r.text
    imp = r.json()
    assert imp["row_count"] == 5 and imp["error_count"] == 1 and imp["duplicate_count"] == 0
    assert imp["rows"][3]["data"]["amount_paise"] == 12345678
    c = user.post(f"/v1/imports/{imp['id']}/confirm", json={"skip_rows": []})
    assert c.status_code == 200 and c.json()["status"] == "confirmed"
    assert user.get("/v1/transactions").json()["total"] == 4  # both identical Swiggy rows kept
    assert user.post(f"/v1/imports/{imp['id']}/confirm", json={}).status_code == 409

    imp2 = _upload(user).json()
    assert imp2["duplicate_count"] == 4
    user.post(f"/v1/imports/{imp2['id']}/confirm", json={"skip_rows": []})
    lst = user.get("/v1/transactions").json()
    assert lst["total"] == 4
    assert {t["source"] for t in lst["items"]} == {"csv_import"}
    d = user.get("/v1/dashboard", params={"month": "2026-12"}).json()
    assert d["expense_paise"] == 500000 + 45050 * 2
    assert d["income_paise"] == 12345678


def test_csv_skip_rows_and_reference_link(user):
    # existing notification tx with REF001 -> csv row is a duplicate of it
    user.post("/v1/events/batch", json={"events": [_event("n1", amount_paise=500000, reference="REF001",
                                                           occurred_at="2026-12-01T05:00:00Z")]})
    imp = _upload(user).json()
    assert imp["rows"][0]["duplicate_of_id"] is not None
    user.post(f"/v1/imports/{imp['id']}/confirm", json={"skip_rows": [2, 3]})
    assert user.get("/v1/transactions").json()["total"] == 2  # notification tx + salary


def test_csv_rejects_non_csv(user):
    r = _upload(user, name="stmt.pdf")
    assert r.status_code == 400 and r.json()["error"]["code"] == "bad_request"


def test_splits_and_audit(user):
    cats = {c["name"]: c["id"] for c in user.get("/v1/categories").json()["items"]}
    t = tx(user, amount_paise=10000, direction="out", kind="purchase")
    bad = user.put(f"/v1/transactions/{t['id']}/splits", json=[{"category_id": cats["Food"], "amount_paise": 5000}])
    assert bad.status_code == 422
    ok = user.put(f"/v1/transactions/{t['id']}/splits", json=[
        {"category_id": cats["Food"], "amount_paise": 6000}, {"category_id": cats["Groceries"], "amount_paise": 4000}])
    assert ok.status_code == 200 and len(ok.json()["splits"]) == 2
    rep = user.get("/v1/reports", params={"from": "2026-12-01", "to": "2026-12-31", "group_by": "category"}).json()
    assert {r["label"]: r["total_paise"] for r in rep["rows"]} == {"Food": 6000, "Groceries": 4000}
    p = user.patch(f"/v1/transactions/{t['id']}", json={"note": "weekly shop", "category_id": cats["Groceries"]})
    assert p.status_code == 200 and p.json()["category_name"] == "Groceries"
    assert user.delete(f"/v1/transactions/{t['id']}").status_code == 204
    from connections import SessionLocal
    from app.models import AuditEvent
    with SessionLocal() as db:
        actions = {a.action for a in db.query(AuditEvent).filter(AuditEvent.owner_id == user.owner)}
    assert {"create", "splits", "update", "delete"} <= actions


def test_kind_change_rebuilds_obligation(user):
    pid = user.post("/v1/persons", json={"display_name": "Kiran"}).json()["id"]
    t = tx(user, amount_paise=10000, direction="out", kind="expense", person_id=pid)
    assert user.get(f"/v1/persons/{pid}/summary").json()["receivable_outstanding_paise"] == 0
    user.patch(f"/v1/transactions/{t['id']}", json={"kind": "loan_given"})
    assert user.get(f"/v1/persons/{pid}/summary").json()["receivable_outstanding_paise"] == 10000
    user.patch(f"/v1/transactions/{t['id']}", json={"kind": "gift_given"})
    assert user.get(f"/v1/persons/{pid}/summary").json()["receivable_outstanding_paise"] == 0


def test_manual_settlement_limits(user):
    pid = user.post("/v1/persons", json={"display_name": "Om"}).json()["id"]
    ob = user.post("/v1/obligations", json={"person_id": pid, "direction": "receivable", "principal_paise": 5000}).json()
    t = tx(user, amount_paise=3000, direction="in", kind="income", person_id=pid)
    r = user.post(f"/v1/obligations/{ob['id']}/settlements", json={"transaction_id": t["id"], "amount_paise": 4000})
    assert r.status_code == 422
    r = user.post(f"/v1/obligations/{ob['id']}/settlements", json={"transaction_id": t["id"], "amount_paise": 3000})
    assert r.status_code == 201 and r.json()["outstanding_paise"] == 2000


def test_safe_to_spend(user):
    r = user.get("/v1/safe-to-spend", params={"available_paise": 3000000, "essentials_paise": 500000,
                                              "savings_paise": 0, "buffer_paise": 0})
    assert r.status_code == 200
    b = r.json()
    assert b["remaining_days"] >= 1
    assert b["safe_daily_paise"] == max(0, 3000000 - 500000 - b["obligations_paise"]) // b["remaining_days"]
    r = user.get("/v1/safe-to-spend", params={"available_paise": 0, "essentials_paise": 100})
    assert r.json()["safe_daily_paise"] == 0


def test_export_masks_upi(user):
    pid = user.post("/v1/persons", json={"display_name": "Sagar"}).json()["id"]
    tx(user, amount_paise=12345, direction="out", kind="expense", person_id=pid, counterparty_raw="sagar123@okaxis")
    r = user.post("/v1/exports", json={"type": "person", "person_id": pid, "format": "csv"})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert "sa****@okaxis" in r.text and "sagar123@okaxis" not in r.text
    assert "123.45" in r.text


def test_crud_misc(user):
    a = user.post("/v1/accounts", json={"type": "bank", "label": "HDFC", "masked_number": "XX1234"})
    assert a.status_code == 201
    g = user.post("/v1/goals", json={"name": "Trip", "target_paise": 100000}).json()
    g = user.post(f"/v1/goals/{g['id']}/contribute", json={"amount_paise": 2500}).json()
    assert g["saved_paise"] == 2500
    b = user.post("/v1/budgets", json={"name": "All", "period": "monthly", "limit_paise": 1000000})
    assert b.status_code == 201 and b.json()["spent_paise"] == 0
    rec = user.post("/v1/recurring", json={"name": "Rent", "amount_paise": 1500000, "cadence": "monthly",
                                           "next_due": "2026-12-28"})
    assert rec.status_code == 201
    assert user.post("/v1/consents", json={"scope": "ai", "granted": True, "version": "1"}).status_code == 201
    assert user.post("/v1/devices", json={"token": "abc", "platform": "android"}).status_code == 201
    assert user.post("/v1/support", json={"type": "bug", "message": "hi"}).status_code == 201
    assert user.delete("/v1/account").json() == {"status": "scheduled"}
