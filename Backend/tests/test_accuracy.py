"""Accuracy, data integrity and privacy features (A09/A13/A15/A17/A18/B05/B10/B11/F06/F07 + bug fixes)."""

import uuid
from datetime import datetime, timedelta, timezone

from fpdf import FPDF
from fpdf.enums import EncryptionMethod
from sqlalchemy import text

from connections import engine

DEC = lambda d, h=10: f"2026-12-{d:02d}T{h:02d}:00:00Z"  # noqa: E731


def tx(u, **body):
    body.setdefault("occurred_at", DEC(1))
    r = u.post("/v1/transactions", json=body)
    assert r.status_code in (200, 201), r.text
    return r.json()


def upload(u, content: bytes, name="stmt.csv", **form):
    ctype = "application/pdf" if name.endswith(".pdf") else "text/csv"
    return u.post("/v1/imports", files={"file": (name, content, ctype)}, data=form)


# ---------------- A13 offline idempotency ----------------
def test_client_id_makes_create_idempotent(user):
    body = {"amount_paise": 25000, "direction": "out", "occurred_at": DEC(2), "client_id": "offline-abc-123"}
    r1 = user.post("/v1/transactions", json=body)
    r2 = user.post("/v1/transactions", json=body)
    assert r1.status_code == 201 and r2.status_code == 200
    assert r1.json()["id"] == r2.json()["id"] and r2.json()["client_id"] == "offline-abc-123"
    assert user.get("/v1/transactions").json()["total"] == 1


def test_client_id_is_per_owner(make_user):
    a, b = make_user(), make_user()
    body = {"amount_paise": 100, "direction": "out", "occurred_at": DEC(2), "client_id": "same-key-0001"}
    assert a.post("/v1/transactions", json=body).status_code == 201
    assert b.post("/v1/transactions", json=body).status_code == 201


# ---------------- bug: manual settlements survive edits ----------------
def test_manual_settlement_preserved_on_edit(user):
    pid = user.post("/v1/persons", json={"display_name": "Ravi"}).json()["id"]
    tx(user, amount_paise=100000, direction="out", kind="loan_given", person_id=pid)
    ob = user.get("/v1/obligations", params={"person_id": pid}).json()["items"][0]
    pay = tx(user, amount_paise=30000, direction="in", kind="income", occurred_at=DEC(3))
    r = user.post(f"/v1/obligations/{ob['id']}/settlements", json={"transaction_id": pay["id"], "amount_paise": 30000})
    assert r.status_code == 201 and r.json()["outstanding_paise"] == 70000
    # editing the note/category/amount upward keeps the manual allocation
    r = user.patch(f"/v1/transactions/{pay['id']}", json={"amount_paise": 40000, "note": "cash back"})
    assert r.status_code == 200 and r.json()["warnings"] == []
    assert user.get(f"/v1/obligations/{ob['id']}").json()["outstanding_paise"] == 70000
    # status change -> no longer valid: removed with a warning
    r = user.patch(f"/v1/transactions/{pay['id']}", json={"status": "failed"})
    assert r.status_code == 200 and len(r.json()["warnings"]) == 1
    assert "manual settlement" in r.json()["warnings"][0]
    assert user.get(f"/v1/obligations/{ob['id']}").json()["outstanding_paise"] == 100000


def test_manual_plus_auto_allocation_recomputed(user):
    pid = user.post("/v1/persons", json={"display_name": "Asha"}).json()["id"]
    tx(user, amount_paise=50000, direction="out", kind="loan_given", person_id=pid, occurred_at=DEC(1))
    tx(user, amount_paise=50000, direction="out", kind="loan_given", person_id=pid, occurred_at=DEC(2))
    obs = user.get("/v1/obligations", params={"person_id": pid}).json()["items"]
    newer = max(obs, key=lambda o: o["created_at"])
    rep = tx(user, amount_paise=20000, direction="in", kind="income", occurred_at=DEC(3))
    user.post(f"/v1/obligations/{newer['id']}/settlements", json={"transaction_id": rep["id"], "amount_paise": 20000})
    # turning it into a repayment of 60k: manual 20k to the newer loan stays, 40k auto-FIFO to the oldest
    r = user.patch(f"/v1/transactions/{rep['id']}", json={"kind": "repayment_received", "person_id": pid,
                                                           "amount_paise": 60000})
    assert r.status_code == 200 and r.json()["warnings"] == []
    by_id = {o["id"]: o for o in user.get("/v1/obligations", params={"person_id": pid}).json()["items"]}
    assert by_id[newer["id"]]["allocated_paise"] == 20000
    older = [o for i, o in by_id.items() if i != newer["id"]][0]
    assert older["allocated_paise"] == 40000


# ---------------- bug: failed CSV import record ----------------
def test_unparseable_csv_creates_failed_import(user):
    r = upload(user, b"hello,world\nfoo,bar\n")
    assert r.status_code == 201
    body = r.json()
    assert body["status"] == "failed" and "header" in body["error_message"] and body["rows"] == []
    assert user.get(f"/v1/imports/{body['id']}").json()["status"] == "failed"
    assert user.post(f"/v1/imports/{body['id']}/confirm", json={}).status_code == 409


# ---------------- A04 PDF statements ----------------
def _table_pdf() -> bytes:
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=9)
    pdf.cell(0, 6, "Statement of account", new_x="LMARGIN", new_y="NEXT")
    with pdf.table() as t:
        t.row(("Date", "Narration", "Chq./Ref.No.", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"))
        t.row(("01/12/2026", "UPI-SWIGGY", "PREF1", "450.50", "", "9549.50"))
        t.row(("02/12/2026", "SALARY ACME", "PREF2", "", "50000.00", "59549.50"))
    return bytes(pdf.output())


def _text_pdf(password=None) -> bytes:
    pdf = FPDF()
    if password:
        pdf.set_encryption(owner_password="o" + password, user_password=password,
                           encryption_method=EncryptionMethod.AES_128)
    pdf.add_page()
    pdf.set_font("Helvetica", size=10)
    for line in ("Account statement", "Opening Balance 10,000.00", "01/12/2026 UPI/SWIGGY/1234 450.50 9,549.50",
                 "03/12/2026 NEFT ACME SALARY 50,000.00 59,549.50"):
        pdf.cell(0, 6, line, new_x="LMARGIN", new_y="NEXT")
    return bytes(pdf.output())


def test_pdf_table_statement_import(user):
    r = upload(user, _table_pdf(), "hdfc.pdf")
    assert r.status_code == 201, r.text
    imp = r.json()
    assert imp["source_type"] == "pdf" and imp["status"] == "preview" and imp["row_count"] == 2
    assert [(x["data"]["amount_paise"], x["data"]["direction"]) for x in imp["rows"]] == [(45050, "out"),
                                                                                         (5000000, "in")]
    user.post(f"/v1/imports/{imp['id']}/confirm", json={})
    assert {t["source"] for t in user.get("/v1/transactions").json()["items"]} == {"pdf_import"}


def test_pdf_password_protected(user):
    content = _text_pdf("s3cret")
    r = upload(user, content, "locked.pdf")
    assert r.status_code == 400 and r.json()["error"]["details"]["reason"] == "password_required"
    r = upload(user, content, "locked.pdf", password="wrong")
    assert r.status_code == 400 and r.json()["error"]["details"]["reason"] == "password_incorrect"
    r = upload(user, content, "locked.pdf", password="s3cret")
    assert r.status_code == 201 and r.json()["row_count"] == 2
    assert [x["data"]["direction"] for x in r.json()["rows"]] == ["out", "in"]


def test_pdf_not_really_pdf_rejected(user):
    assert upload(user, b"Date,Amount\n", "x.pdf").status_code == 400


# ---------------- A09 statement reconciliation ----------------
STMT = (b"Date,Narration,Ref No,Withdrawal Amt,Deposit Amt\n"
        b"01/12/2026,UPI-SWIGGY,R1,450.00,\n"
        b"02/12/2026,AMAZON PAY,R2,1200.00,\n"
        b"03/12/2026,ZOMATO ORDER,R3,300.00,\n"
        b"04/12/2026,SALARY,R4,,50000.00\n")


def test_statement_reconciliation(user):
    acc = user.post("/v1/accounts", json={"type": "bank", "label": "HDFC"}).json()["id"]
    tx(user, amount_paise=45000, direction="out", occurred_at=DEC(1), account_id=acc, note="swiggy")
    tx(user, amount_paise=35000, direction="out", occurred_at=DEC(3), account_id=acc, counterparty_raw="Zomato")
    extra = tx(user, amount_paise=9900, direction="out", occurred_at=DEC(2), account_id=acc, note="not in bank")
    imp = upload(user, STMT, account_id=acc).json()
    assert imp["account_id"] == acc
    # keep only the salary row as new; skip amazon so it is "missing in app"
    user.post(f"/v1/imports/{imp['id']}/confirm", json={"skip_rows": [2, 3]})
    rep = user.get(f"/v1/reconciliation/statement/{imp['id']}").json()
    s = rep["summary"]
    assert s["statement_rows"] == 4 and s["matched"] == 2
    assert [m["row_number"] for m in rep["missing_in_app"]] == [2]
    assert [t["id"] for t in rep["missing_in_statement"]] == [extra["id"]]
    assert rep["amount_mismatches"][0]["row_number"] == 3
    assert rep["amount_mismatches"][0]["difference_paise"] == -5000
    lst = user.get("/v1/reconciliation/statements").json()["items"]
    assert lst[0]["gap_count"] == 3
    # one-tap add
    r = user.post(f"/v1/reconciliation/statement/{imp['id']}/add", json={"row_numbers": [2]})
    assert r.status_code == 200 and r.json()["created_count"] == 1 and r.json()["missing_in_app"] == []
    assert user.post(f"/v1/reconciliation/statement/{imp['id']}/add", json={"row_numbers": [1]}).status_code == 422
    r = user.post("/v1/reconciliation/flag", json={"transaction_ids": [extra["id"]]})
    assert r.json()["flagged"] == 1


def test_reconciliation_other_user_404(make_user):
    a, b = make_user(), make_user()
    imp = upload(a, STMT).json()
    assert b.get(f"/v1/reconciliation/statement/{imp['id']}").status_code == 404


# ---------------- A17 transfers ----------------
def test_transfer_suggestions_and_confirm(user):
    hdfc = user.post("/v1/accounts", json={"type": "bank", "label": "HDFC Savings", "masked_number": "XX1234"}).json()
    sbi = user.post("/v1/accounts", json={"type": "bank", "label": "SBI"}).json()
    user.post("/v1/accounts", json={"type": "credit_card", "label": "Amex"})
    o = tx(user, amount_paise=500000, direction="out", occurred_at=DEC(1), account_id=hdfc["id"])
    i = tx(user, amount_paise=500000, direction="in", occurred_at=DEC(2), account_id=sbi["id"])
    w = tx(user, amount_paise=20000, direction="out", occurred_at=DEC(5), counterparty_raw="Paytm wallet add money")
    c = tx(user, amount_paise=150000, direction="out", occurred_at=DEC(6), counterparty_raw="BILLDESK CC PAYMENT")
    own = tx(user, amount_paise=7000, direction="out", occurred_at=DEC(7), account_id=sbi["id"],
             counterparty_raw="IMPS to A/c XX1234")
    other = tx(user, amount_paise=999, direction="out", occurred_at=DEC(8), counterparty_raw="Chai stall")
    items = user.get("/v1/transfers/suggestions").json()["items"]
    rules = {s["rule"]: s for s in items}
    assert set(rules) == {"pair", "wallet_topup", "card_bill", "own_account"}
    assert {t["id"] for t in rules["pair"]["transactions"]} == {o["id"], i["id"]}
    assert rules["card_bill"]["suggested_kind"] == "card_payment"
    assert rules["own_account"]["transactions"][0]["id"] == own["id"]
    assert other["id"] not in {t["id"] for s in items for t in s["transactions"]}
    # never silently relabelled
    assert user.get(f"/v1/transactions/{o['id']}").json()["kind"] == "unclassified"
    r = user.post("/v1/transfers/suggestions/confirm", json={"transaction_ids": [o["id"], i["id"]]})
    assert {t["kind"] for t in r.json()["transactions"]} == {"self_transfer"}
    user.post("/v1/transfers/suggestions/confirm", json={"transaction_ids": [c["id"]], "kind": "card_payment"})
    user.post("/v1/transfers/suggestions/dismiss", json={"transaction_ids": [w["id"]]})
    left = {s["rule"] for s in user.get("/v1/transfers/suggestions").json()["items"]}
    assert left == {"own_account"}
    d = user.get("/v1/dashboard", params={"month": "2026-12"}).json()
    assert d["expense_paise"] == 20000 + 7000 + 999  # transfer + card bill no longer spending


# ---------------- A18 health ----------------
def test_health_score(user):
    h = user.get("/v1/accuracy/health").json()
    assert h["score"] == 100 and h["total_transactions"] == 0 and h["grade"] == "excellent"
    tx(user, amount_paise=1000, direction="out", kind="loan_given")  # no person
    tx(user, amount_paise=2000, direction="out")
    h = user.get("/v1/accuracy/health").json()
    by = {i["key"]: i for i in h["items"]}
    assert by["unknown_person"]["count"] == 1 and by["uncategorized"]["count"] == 1
    assert by["missing_notes"]["count"] == 2
    assert h["score"] < 100 and len(h["explanation"]) >= 2
    assert by["duplicates"]["link"] == {"screen": "Review", "tab": "duplicates"}


# ---------------- A15 balance history ----------------
def test_balance_history(user):
    acc = user.post("/v1/accounts", json={"type": "bank", "label": "HDFC", "opening_balance_paise": 100000}).json()
    tx(user, amount_paise=20000, direction="out", occurred_at=DEC(1), account_id=acc["id"])
    tx(user, amount_paise=50000, direction="in", occurred_at=DEC(3), account_id=acc["id"])
    tx(user, amount_paise=7000, direction="out", occurred_at=DEC(3), account_id=acc["id"], status="failed")
    tx(user, amount_paise=1000, direction="out", occurred_at=DEC(3))  # no account
    r = user.get(f"/v1/accounts/{acc['id']}/balance-history", params={"from": "2026-11-30", "to": "2026-12-04"})
    assert r.status_code == 200
    h = r.json()
    assert [p["balance_paise"] for p in h["points"]] == [100000, 80000, 80000, 130000, 130000]
    assert h["current_balance_paise"] == 130000 and h["start_balance_paise"] == 100000
    r = user.get(f"/v1/accounts/{acc['id']}/balance-history", params={"from": "2026-12-02", "to": "2026-12-02"})
    assert r.json()["start_balance_paise"] == 80000
    assert user.get(f"/v1/accounts/{acc['id']}/balance-history", params={"from": "x"}).status_code == 400


# ---------------- B05 unmerge ----------------
def test_person_merge_and_unmerge(user):
    a = user.post("/v1/persons", json={"display_name": "Sagar"}).json()
    b = user.post("/v1/persons", json={"display_name": "Sagar K", "note": "college",
                                       "aliases": [{"alias_type": "upi_id", "value": "sagar@okaxis",
                                                    "confirmed": True}]}).json()
    t1 = tx(user, amount_paise=1000, direction="out", person_id=a["id"])
    t2 = tx(user, amount_paise=5000, direction="out", kind="loan_given", person_id=b["id"])
    user.post(f"/v1/persons/{a['id']}/merge", json={"other_id": b["id"]})
    merged = user.get(f"/v1/persons/{a['id']}").json()
    assert merged["note"] == "college" and len(merged["aliases"]) == 1
    merges = user.get(f"/v1/persons/{a['id']}/merges").json()["items"]
    assert len(merges) == 1 and merges[0]["merged_name"] == "Sagar K" and merges[0]["moved_transaction_count"] == 1
    r = user.post(f"/v1/persons/{a['id']}/unmerge", json={"merge_id": merges[0]["id"]})
    assert r.status_code == 200 and r.json()["restored_person_id"] == b["id"]
    restored = user.get(f"/v1/persons/{b['id']}").json()
    assert restored["display_name"] == "Sagar K" and restored["aliases"][0]["value"] == "sagar@okaxis"
    assert user.get(f"/v1/transactions/{t2['id']}").json()["person_id"] == b["id"]
    assert user.get(f"/v1/transactions/{t1['id']}").json()["person_id"] == a["id"]
    kept = user.get(f"/v1/persons/{a['id']}").json()
    assert kept["note"] is None and kept["aliases"] == []
    assert user.get("/v1/obligations", params={"person_id": b["id"]}).json()["total"] == 1
    assert user.post(f"/v1/persons/{a['id']}/unmerge", json={"merge_id": merges[0]["id"]}).status_code == 409
    assert user.get(f"/v1/persons/{a['id']}/merges").json()["items"] == []


# ---------------- B10 person PDF ----------------
def test_person_pdf_export_link(user, client):
    p = user.post("/v1/persons", json={"display_name": "Meera",
                                       "aliases": [{"alias_type": "upi_id", "value": "meera99@okhdfc",
                                                    "confirmed": True}]}).json()
    tx(user, amount_paise=150000, direction="out", kind="gift_given", person_id=p["id"], note="paid meera99@okhdfc")
    tx(user, amount_paise=5000, direction="out", kind="loan_given", person_id=p["id"])
    r = user.post("/v1/exports", json={"type": "person", "person_id": p["id"], "format": "pdf",
                                       "hide_gift_amounts": True, "hide_notes": False})
    assert r.status_code == 200, r.text
    link = r.json()
    assert link["path"].startswith("/v1/exports/") and link["filename"].endswith(".pdf")
    assert any("Gift amounts hidden" in i for i in link["includes"])
    pdf = client.get(link["path"])  # no auth header: the signed token is the credential
    assert pdf.status_code == 200 and pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF")
    assert client.get("/v1/exports/not-a-token").status_code == 410
    assert user.post("/v1/exports", json={"type": "transactions", "format": "pdf"}).status_code == 422


# ---------------- F06 / F07 export + restore ----------------
def test_full_export_and_restore(make_user):
    src, dst = make_user(), make_user()
    acc = src.post("/v1/accounts", json={"type": "bank", "label": "HDFC"}).json()
    cat = src.post("/v1/categories", json={"name": "Pets"}).json()
    food = {c["name"]: c["id"] for c in src.get("/v1/categories").json()["items"]}["Food"]
    p = src.post("/v1/persons", json={"display_name": "Ravi"}).json()
    loan = tx(src, amount_paise=10000, direction="out", kind="loan_given", person_id=p["id"], account_id=acc["id"])
    rep = tx(src, amount_paise=4000, direction="in", kind="repayment_received", person_id=p["id"])
    t3 = tx(src, amount_paise=999, direction="out", category_id=cat["id"])
    tx(src, amount_paise=500, direction="out", category_id=food)
    src.post("/v1/transactions/merge", json={"keep_id": t3["id"], "merge_id": rep["id"]})  # self refs
    src.post("/v1/goals", json={"name": "Trip", "target_paise": 100000})
    r = src.post("/v1/exports", json={"type": "all", "format": "json"})
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/json")
    doc = r.json()
    assert doc["format"] == "moneytrack-export" and doc["counts"]["transactions"] == 4
    assert "token_hash" not in r.text and "password_hash" not in r.text

    res = dst.post("/v1/account/restore", json=doc)
    assert res.status_code == 200, res.text
    assert res.json()["counts"]["transactions"] == 4
    txs = dst.get("/v1/transactions", params={"include_merged": True}).json()["items"]
    assert len(txs) == 4 and not ({t["id"] for t in txs} & {loan["id"], rep["id"]})
    merged = [t for t in txs if t["merged_into_id"]]
    assert len(merged) == 1 and merged[0]["merged_into_id"] in {t["id"] for t in txs}
    cats = {c["name"] for c in dst.get("/v1/categories").json()["items"]}
    assert "Pets" in cats and len(cats) == 17
    obs = dst.get("/v1/obligations").json()["items"]
    assert len(obs) == 1 and obs[0]["principal_paise"] == 10000
    assert dst.get("/v1/goals").json()["items"][0]["name"] == "Trip"
    # not empty any more -> refuse
    again = dst.post("/v1/account/restore", json=doc)
    assert again.status_code == 409 and again.json()["error"]["details"]["reason"] == "account_not_empty"
    assert dst.post("/v1/account/restore", json={"format": "other"}).status_code == 422
    # link delivery
    link = src.post("/v1/exports", json={"type": "all", "format": "json", "delivery": "link"}).json()
    assert link["path"].startswith("/v1/exports/")


# ---------------- deletion ----------------
def _owned_rows(owner) -> int:
    with engine.connect() as c:
        return c.execute(text("SELECT (SELECT count(*) FROM transactions WHERE owner_id=:o)"
                              " + (SELECT count(*) FROM profiles WHERE owner_id=:o)"
                              " + (SELECT count(*) FROM deletion_requests WHERE owner_id=:o)"), {"o": owner}).scalar()


def test_deletion_schedule_cancel_and_purge(make_user):
    u = make_user()
    tx(u, amount_paise=100, direction="out")
    assert u.get("/v1/account/deletion").json()["status"] == "none"
    u.delete("/v1/account")
    st = u.get("/v1/account/deletion").json()
    assert st["status"] == "scheduled"
    when = datetime.fromisoformat(st["scheduled_for"].replace("Z", "+00:00"))
    assert timedelta(days=6, hours=23) < when - datetime.now(timezone.utc) <= timedelta(days=7)
    assert u.post("/v1/account/cancel-deletion").json()["status"] == "cancelled"
    assert u.get("/v1/account/deletion").json()["status"] == "none"

    # purge runs for requests whose date has passed (startup job)
    u.delete("/v1/account")
    with engine.begin() as c:
        c.execute(text("UPDATE deletion_requests SET scheduled_for = now() - interval '1 minute' "
                       "WHERE owner_id = :o AND status = 'scheduled'"), {"o": u.owner})
    from app.services.portability import purge_due
    from connections import SessionLocal
    with SessionLocal() as db:
        assert purge_due(db) >= 1
        assert purge_due(db) == 0  # idempotent
    assert _owned_rows(u.owner) == 0


def test_delete_now_removes_user_and_tokens(client):
    email = f"del-{uuid.uuid4().hex[:8]}@example.com"
    from app.models import User
    from app.services import passwords, tokens
    from connections import SessionLocal
    with SessionLocal() as db:
        user = User(email=email, password_hash=passwords.hash_password("password123"), email_verified=True)
        db.add(user)
        db.commit()
        db.refresh(user)
        uid = user.id
        access = tokens.issue_access_token(user, recent_auth=True)
        stale = tokens.issue_access_token(user)  # a refreshed token: no recent sign-in (Phase 1B gate)
    h = {"Authorization": f"Bearer {access}"}
    assert client.post("/v1/transactions", headers=h, json={"amount_paise": 100, "direction": "out",
                                                           "occurred_at": DEC(1)}).status_code == 201
    assert client.post("/v1/account/delete-now", headers=h, json={"confirm": "nope"}).status_code == 422
    r = client.post("/v1/account/delete-now", headers={"Authorization": f"Bearer {stale}"}, json={"confirm": "DELETE"})
    assert r.status_code == 403 and r.json()["error"]["code"] == "reauth_required"
    assert client.post("/v1/account/delete-now", headers=h, json={"confirm": "DELETE"}).json() == {"status": "deleted"}
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM users WHERE id=:u"), {"u": uid}).scalar() == 0
    assert _owned_rows(uid) == 0
    # the still-unexpired access token cannot resurrect the account
    assert client.get("/v1/me", headers=h).status_code == 401
    assert _owned_rows(uid) == 0


# ---------------- B11 settlement share links ----------------
def test_share_link_confirm_dispute_and_revoke(user, client):
    user.patch("/v1/me", json={"display_name": "Satya"})
    p = user.post("/v1/persons", json={"display_name": "Kiran"}).json()
    tx(user, amount_paise=250000, direction="out", kind="loan_given", person_id=p["id"])
    link = user.post(f"/v1/persons/{p['id']}/share-links").json()
    assert link["state"] == "active" and link["url"].endswith(link["path"])
    page = client.get(link["path"])
    assert page.status_code == 200 and "You owe Satya" in page.text and "₹2,500" in page.text
    assert "default-src 'none'" in page.headers["content-security-policy"]
    r = client.post(f"{link['path']}/respond", data={"action": "dispute", "note": "I paid 500 already"})
    assert r.status_code == 200 and "dispute was sent" in r.text
    ob = user.get("/v1/obligations", params={"person_id": p["id"]}).json()["items"][0]
    assert ob["counterparty_status"] == "disputed" and ob["counterparty_note"] == "I paid 500 already"
    links = user.get(f"/v1/persons/{p['id']}/share-links").json()["items"]
    assert links[0]["response"] == "disputed" and "token" not in links[0]
    assert user.delete(f"/v1/share-links/{link['id']}").status_code == 204
    assert client.get(link["path"]).status_code == 410
    assert client.post(f"{link['path']}/respond", data={"action": "confirm"}).status_code == 410
    assert client.get("/s/unknown-token").status_code == 410


# ---------------- security ----------------
def test_security_headers_and_body_limit(user, client):
    r = user.get("/v1/me")
    assert r.headers["x-content-type-options"] == "nosniff" and r.headers["x-frame-options"] == "DENY"
    assert r.headers["cache-control"] == "no-store"
    big = b"x" * (6 * 1024 * 1024 + 10)
    r = user.post("/v1/imports", files={"file": ("a.csv", big, "text/csv")})
    assert r.status_code == 413 and r.json()["error"]["code"] == "payload_too_large"


def test_token_bucket():
    from app.security import TokenBucket
    b = TokenBucket(3, 60.0)
    assert [b.take("k", now=0.0) for _ in range(3)] == [0.0, 0.0, 0.0]
    assert b.take("k", now=0.0) > 0
    assert b.take("other", now=0.0) == 0.0
    assert b.take("k", now=20.0) == 0.0  # one token refilled after 20 s


def test_rate_limit_auth_endpoints(client, monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    ip = {"X-Forwarded-For": f"10.9.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}"}
    codes = [client.get("/v1/auth/config", headers=ip).status_code for _ in range(11)]
    assert codes[:10] == [200] * 10 and codes[10] == 429
    r = client.get("/v1/auth/config", headers=ip)
    assert r.json()["error"]["code"] == "rate_limited" and int(r.headers["retry-after"]) >= 1
    # other clients are unaffected
    assert client.get("/v1/auth/config", headers={"X-Forwarded-For": "10.200.1.1"}).status_code == 200
