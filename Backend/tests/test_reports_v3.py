"""Financial Reports: savings, spending (by type/person/bank/app), account filter, downloads."""

from .test_api import DEC, tx

Q = {"from": "2026-12-01", "to": "2026-12-31"}


def _setup(user):
    a = user.post("/v1/accounts", json={"type": "bank", "label": "Union", "bank_code": "UNION",
                                         "masked_suffix": "8266"}).json()["id"]
    c = user.post("/v1/accounts", json={"type": "cash", "label": "Wallet"}).json()["id"]
    pid = user.post("/v1/persons", json={"display_name": "Ravi"}).json()["id"]
    tx(user, amount_paise=500000, direction="in", kind="income", account_id=a)
    tx(user, amount_paise=100000, direction="out", kind="expense", account_id=a, person_id=pid, app_source="phonepe")
    tx(user, amount_paise=40000, direction="out", kind="expense", account_id=c, app_source="cash", occurred_at=DEC(3))
    tx(user, amount_paise=900000, direction="out", kind="self_transfer", account_id=a)  # never counts
    tx(user, amount_paise=70000, direction="out", kind="expense", account_id=a, status="failed")
    return a, c, pid


def test_savings_matches_dashboard_and_excludes_self_transfer(user):
    _setup(user)
    s = user.get("/v1/reports/savings", params=Q).json()
    d = user.get("/v1/dashboard", params={"month": "2026-12"}).json()
    assert s["income_paise"] == d["income_paise"] == 500000
    assert s["expense_paise"] == d["expense_paise"] == 140000
    assert s["left_over_paise"] == 360000 and s["savings_percent"] == 72
    assert len(s["months"]) == 6 and s["months"][-1] == {"month": "2026-12", "income_paise": 500000,
                                                         "expense_paise": 140000}
    assert s["bank_balances"] == []


def test_savings_account_filter_and_no_income(user):
    a, c, _ = _setup(user)
    cash = user.get("/v1/reports/savings", params={**Q, "account_id": "cash"}).json()
    assert cash["expense_paise"] == 40000 and cash["income_paise"] == 0 and cash["savings_percent"] is None
    bank = user.get("/v1/reports/savings", params={**Q, "account_id": a}).json()
    assert bank["income_paise"] == 500000 and bank["expense_paise"] == 100000
    assert user.get("/v1/reports/savings", params={**Q, "account_id": "nope"}).status_code == 422


def test_savings_expected_and_reported_balance(user):
    pid = user.post("/v1/persons", json={"display_name": "Anil"}).json()["id"]
    tx(user, amount_paise=70000, direction="out", kind="loan_given", person_id=pid)
    s = user.get("/v1/reports/savings", params=Q).json()
    assert s["expected_paise"] == 70000 and s["expense_paise"] == 0  # a loan is not spending


def test_spending_groups(user):
    a, c, pid = _setup(user)
    by = lambda g, **k: user.get("/v1/reports/spending", params={**Q, "group_by": g, **k}).json()  # noqa: E731
    app = by("app")
    assert {r["label"]: r["total_paise"] for r in app["rows"]} == {"PhonePe": 100000, "Cash": 40000}
    assert sum(r["percent"] for r in app["rows"]) in (99, 100, 101)
    assert app["expense_paise"] == 140000
    bank = by("bank")
    assert [r["total_paise"] for r in bank["rows"]] == [100000, 40000]
    person = by("person")
    assert person["rows"][0]["key"] == pid and person["rows"][0]["label"] == "Ravi"
    cat = by("category")
    assert sum(r["total_paise"] for r in cat["rows"]) == 140000
    assert [b["amount_paise"] for b in cat["biggest"]] == [100000, 40000]
    only_cash = by("category", account_id="cash")
    assert only_cash["expense_paise"] == 40000


def test_spending_previous_period(user):
    tx(user, amount_paise=20000, direction="out", kind="expense", occurred_at="2026-11-10T10:00:00Z")
    tx(user, amount_paise=50000, direction="out", kind="expense")
    r = user.get("/v1/reports/spending", params={"from": "2026-12-01", "to": "2026-12-31"}).json()
    assert r["expense_paise"] == 50000 and r["previous"]["expense_paise"] == 20000


def test_export_csv_pdf_scopes(user, client):
    a, c, pid = _setup(user)
    def link(**body):
        r = user.post("/v1/reports/export", json={"from": "2026-12-01", "to": "2026-12-31", **body})
        assert r.status_code == 200, r.text
        return r.json()
    l = link(scope="all", format="csv")
    assert "not a bank statement" in l["note"]
    body = client.get(l["path"]).text  # no bearer: the signed token is the credential
    assert body.startswith("date,time,direction") and body.count("\n") == 6  # header + 5 (failed and self-transfer rows are listed)
    only_app = client.get(link(scope="app", scope_id="cash", format="csv")["path"]).text
    assert only_app.count("\n") == 2
    acc = client.get(link(scope="account", scope_id=a, format="csv")["path"]).text
    assert acc.count("\n") == 5
    pdf = client.get(link(scope="all", format="pdf")["path"])
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    ppdf = client.get(link(scope="person", scope_id=pid, format="pdf")["path"])
    assert ppdf.content.startswith(b"%PDF")
    assert user.post("/v1/reports/export", json={"scope": "person", "format": "csv"}).status_code == 422
    assert client.get("/v1/reports/download/garbage").status_code == 410
