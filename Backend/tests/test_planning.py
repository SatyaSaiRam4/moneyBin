"""Insights & planning: C05, D04, D05, D07, D09, D10, D12, D14, D15, D16, D17, D18."""

from datetime import date, datetime, time, timedelta, timezone

import pytest

from app.services import finance, planning


# ---------------- pure rules ----------------
def test_format_inr_indian_grouping():
    assert planning.format_inr(230000) == "₹2,300"
    assert planning.format_inr(1234567800) == "₹1,23,45,678"
    assert planning.format_inr(-5050) == "₹50.50"


def test_normalize_counterparty():
    assert planning.normalize_counterparty("swiggy@icici") == "swiggy"
    assert planning.normalize_counterparty("  SWIGGY  Order 98765432 ") == "swiggy order"
    assert planning.normalize_counterparty("") is None
    assert planning.counterparty_key("x", "pid") == "person:pid"


def test_suggestion_confidence():
    assert planning.suggestion_confidence(3, 3) == 0.75
    assert planning.suggestion_confidence(1, 1) == 0.5
    assert planning.suggestion_confidence(2, 4) == 0.4
    assert planning.suggestion_confidence(0, 0) == 0.0


def test_salary_cycle_bounds_clamps_month_end():
    assert planning.salary_cycle_bounds(date(2026, 12, 11), 25) == (date(2026, 11, 25), date(2026, 12, 25))
    assert planning.salary_cycle_bounds(date(2026, 12, 25), 25) == (date(2026, 12, 25), date(2027, 1, 25))
    assert planning.salary_cycle_bounds(date(2027, 2, 28), 31) == (date(2027, 2, 28), date(2027, 3, 31))
    assert planning.salary_cycle_bounds(date(2027, 3, 5), 31) == (date(2027, 2, 28), date(2027, 3, 31))


def test_previous_period():
    assert planning.previous_period(date(2026, 12, 1), date(2027, 1, 1)) == (date(2026, 11, 1), date(2026, 12, 1))
    assert planning.previous_period(date(2026, 11, 25), date(2026, 12, 25), 25) == (
        date(2026, 10, 25), date(2026, 11, 25))
    assert planning.previous_period(date(2026, 12, 5), date(2026, 12, 12)) == (date(2026, 11, 28), date(2026, 12, 5))


def test_detect_series_monthly_weekly_and_noise():
    today = date(2026, 12, 11)
    monthly = [(date(2026, m, 5), 64900 + (m % 2) * 1000) for m in range(8, 13)]
    s = planning.detect_series(monthly, today)
    assert s and s.cadence == "monthly" and s.occurrences == 5 and s.next_due == date(2027, 1, 5)
    weekly = [(today - timedelta(days=7 * i), 20000) for i in range(4)]
    assert planning.detect_series(weekly, today).cadence == "weekly"
    # too few, irregular, or amounts too different
    assert planning.detect_series(monthly[:2], today) is None
    assert planning.detect_series([(date(2026, 12, 1), 100), (date(2026, 12, 3), 100), (date(2026, 12, 20), 100)],
                                  today) is None
    assert planning.detect_series([(date(2026, m, 5), 1000 * m * m) for m in range(8, 13)], today) is None
    # stale series
    old = [(date(2026, m, 5), 50000) for m in range(1, 6)]
    assert planning.detect_series(old, today) is None


def test_detect_salary_picks_largest_recurring_credit():
    today = date(2026, 12, 11)
    credits = [("acme", "ACME Pvt Ltd", date(2026, m, 1), 8500000, "income") for m in range(7, 13)]
    credits += [("mom", "Mom", date(2026, m, 15), 500000, "income") for m in range(7, 12)]
    credits += [("bonus", "Bonus", date(2026, 10, 1), 9000000, "income")]  # one-off
    g = planning.detect_salary(credits, today)
    assert g.key == "acme" and g.typical_amount_paise == 8500000 and g.typical_day == 1 and g.confidence == 1.0


def test_project_balance_runout():
    days, runout = planning.project_balance(10000, date(2026, 12, 11), date(2026, 12, 15), 2000,
                                            [(date(2026, 12, 13), -5000, "Rent")])
    assert [d.balance_paise for d in days] == [8000, 6000, -1000, -3000, -5000]
    assert runout == date(2026, 12, 13)
    _, never = planning.project_balance(10000, date(2026, 12, 11), date(2026, 12, 12), 100, [])
    assert never is None


def test_emi_schedule_and_change_sentence():
    assert planning.emi_last_date(date(2026, 1, 5), 12) == date(2026, 12, 5)
    assert planning.emi_remaining_installments(date(2026, 1, 5), 12, date(2026, 12, 11)) == 0
    assert planning.emi_remaining_installments(date(2026, 10, 5), 12, date(2026, 12, 11)) == 9
    assert planning.change_sentence("Food", 830000, 600000, "Swiggy") == "Food up ₹2,300 (+38%), mainly Swiggy."
    assert planning.change_sentence("Fuel", 0, 50000) == "Fuel: no spending this period (was ₹500)."
    assert planning.budget_alert_level(85, 100, 80) == "near"
    assert planning.budget_alert_level(101, 100, 80) == "exceeded"
    assert planning.budget_alert_level(10, 100, 80) is None
    assert planning.matches_recurring("netflix com", 64900, [("netflix", 64900)])
    assert not planning.matches_recurring("netflix com", 99900, [("netflix", 64900)])
    assert planning.matches_recurring("x", 1, [("x", 5000)]) and not planning.matches_recurring(None, 1, [])
    assert planning.occurrences_between(date(2026, 12, 20), "weekly", date(2026, 12, 11), date(2027, 1, 10)) == [
        date(2026, 12, 20), date(2026, 12, 27), date(2027, 1, 3), date(2027, 1, 10)]


# ---------------- API helpers ----------------
TODAY = finance.today_ist()


def at(d: date, hour: int = 12) -> str:
    return datetime.combine(d, time(hour), tzinfo=finance.IST).astimezone(timezone.utc).isoformat()


def tx(u, amount, direction="out", kind="expense", d=None, **kw):
    r = u.post("/v1/transactions", json={"amount_paise": amount, "direction": direction, "kind": kind,
                                         "occurred_at": at(d or TODAY), **kw})
    assert r.status_code == 201, r.text
    return r.json()


def cat_id(u, name):
    return next(c["id"] for c in u.get("/v1/categories").json()["items"] if c["name"] == name)


# ---------------- C05 ----------------
def test_category_learning_suggest_and_rules(user):
    food = cat_id(user, "Food")
    for i in range(3):
        t = tx(user, 25000, counterparty_raw="swiggy@icici", d=TODAY - timedelta(days=i + 1))
        assert user.patch(f"/v1/transactions/{t['id']}", json={"category_id": food}).status_code == 200
    new = tx(user, 31000, counterparty_raw="SWIGGY@icici")
    s = user.get(f"/v1/transactions/{new['id']}/category-suggestion").json()
    assert s["category_id"] == food and s["category_name"] == "Food"
    assert s["confirmations"] == 3 and s["confidence"] == 0.75
    assert "3 past confirmations" in s["basis"]
    sug = user.get("/v1/category-suggestions").json()["items"]
    assert [i["transaction"]["id"] for i in sug] == [new["id"]]
    # unknown counterparty -> no suggestion
    other = tx(user, 1000, counterparty_raw="random shop")
    assert user.get(f"/v1/transactions/{other['id']}/category-suggestion").json()["category_id"] is None
    rules = user.get("/v1/category-rules").json()
    assert rules["total"] == 1 and rules["items"][0]["confirmations"] == 3
    assert user.delete(f"/v1/category-rules/{rules['items'][0]['id']}").status_code == 204
    assert user.get(f"/v1/transactions/{new['id']}/category-suggestion").json()["category_id"] is None


def test_category_rules_are_owner_scoped(make_user):
    a, b = make_user(), make_user()
    t = tx(a, 1000, counterparty_raw="zomato", category_id=cat_id(a, "Food"))
    rid = a.get("/v1/category-rules").json()["items"][0]["id"]
    assert b.delete(f"/v1/category-rules/{rid}").status_code == 404
    assert b.get(f"/v1/transactions/{t['id']}/category-suggestion").status_code == 404
    assert b.get("/v1/category-rules").json()["total"] == 0


# ---------------- D05 ----------------
def test_planning_settings_and_salary_detection(user):
    s = user.get("/v1/planning/settings").json()
    assert s["salary_day"] is None and s["period_type"] == "month" and s["emergency_months"] == 6
    for i in range(1, 4):
        d = planning.add_months(TODAY, -i, 1)
        tx(user, 9000000, "in", "income", d=d, counterparty_raw="ACME PAYROLL")
    s = user.get("/v1/planning/settings").json()
    assert s["detected_salary"]["typical_amount_paise"] == 9000000
    assert "not confirmed" in s["detected_salary"]["note"]
    assert user.patch("/v1/planning/settings", json={"use_salary_cycle": True}).status_code == 422
    s = user.patch("/v1/planning/settings", json={"salary_day": 1, "use_salary_cycle": True}).json()
    assert s["period_type"] == "salary_cycle" and s["current_period"]["from"] == TODAY.replace(day=1).isoformat()
    d = user.get("/v1/dashboard", params={"period": "salary_cycle"}).json()
    assert d["daily_spend"][0]["date"] == TODAY.replace(day=1).isoformat()
    assert user.patch("/v1/planning/settings", json={"salary_day": 40}).status_code == 422


def test_dashboard_salary_cycle_requires_day(user):
    assert user.get("/v1/dashboard", params={"period": "salary_cycle"}).status_code == 422


# ---------------- D07 ----------------
def test_forecast_runout_and_assumptions(user):
    for i in range(1, 61):
        tx(user, 10000, d=TODAY - timedelta(days=i), counterparty_raw="cafe") if i % 6 == 0 else None
    # 10 x ₹100 over 60 days = ₹1,000 -> ₹16.66/day
    user.post("/v1/recurring", json={"name": "Rent", "amount_paise": 1500000, "cadence": "monthly",
                                     "next_due": (TODAY + timedelta(days=1)).isoformat()})
    f = user.get("/v1/forecast", params={"available_paise": 1000000}).json()
    assert f["is_estimate"] and f["balance_source"] == "user_entered"
    assert f["avg_daily_spend_paise"] == 1666
    assert f["runout_date"] == (TODAY + timedelta(days=1)).isoformat() or f["period"]["to"] <= (
        TODAY + timedelta(days=1)).isoformat()
    assert any("estimate" in a for a in f["assumptions"])
    f2 = user.get("/v1/forecast", params={"available_paise": 100000000}).json()
    assert f2["lasts_period"] and f2["runout_date"] is None


def test_forecast_without_balance_needs_input(user):
    f = user.get("/v1/forecast").json()
    assert f["needs_balance"] and f["balance_source"] == "none"
    acc = user.post("/v1/accounts", json={"type": "bank", "label": "HDFC", "opening_balance_paise": 500000}).json()
    tx(user, 100000, "in", "income", account_id=acc["id"], d=TODAY - timedelta(days=1))
    f = user.get("/v1/forecast").json()
    assert f["balance_source"] == "accounts" and f["starting_balance_paise"] == 600000


# ---------------- D09 ----------------
def test_money_leaks_detect_and_mark(user):
    for i in range(6):
        tx(user, 18000, d=TODAY - timedelta(days=i * 3 + 1), counterparty_raw="Chai Point")
    tx(user, 500000, d=TODAY - timedelta(days=2), counterparty_raw="Big TV store")
    tx(user, 18000, "out", "self_transfer", d=TODAY - timedelta(days=2), counterparty_raw="Chai Point")
    r = user.get("/v1/leaks").json()
    leak = next(i for i in r["items"] if i["merchant"] == "Chai Point")
    assert leak["reason"] == "frequent_small" and leak["count"] == 6
    assert leak["monthly_cost_paise"] == 36000 and leak["yearly_cost_paise"] == 432000
    assert all(i["merchant"] != "Big TV store" for i in r["items"])
    assert user.post("/v1/leaks/mark", json={"key": leak["key"], "verdict": "avoidable"}).status_code == 204
    r = user.get("/v1/leaks").json()
    assert r["avoidable_monthly_paise"] == 36000 and r["avoidable_yearly_paise"] == 432000
    user.post("/v1/leaks/mark", json={"key": leak["key"], "verdict": "fine"})
    r = user.get("/v1/leaks").json()
    assert r["potential_monthly_paise"] == 0 and r["items"][0]["verdict"] == "fine"


# ---------------- D10 / D12 ----------------
def test_recurring_suggestions_confirm_and_dismiss(user):
    for i in range(1, 5):
        tx(user, 64900, d=planning.add_months(TODAY, -i, TODAY.day), counterparty_raw="NETFLIX.COM")
    for i in range(1, 5):
        tx(user, 120000, d=planning.add_months(TODAY, -i, TODAY.day), counterparty_raw="Airtel broadband")
    items = user.get("/v1/recurring-suggestions").json()["items"]
    nf = next(i for i in items if i["key"] == "netflix com")
    assert nf["cadence"] == "monthly" and nf["type"] == "subscription" and nf["occurrences"] == 4
    assert nf["next_due"] >= TODAY.isoformat() and "Cancel" in nf["cancellation_tip"]
    r = user.post("/v1/recurring-suggestions/confirm", json={"key": nf["key"]})
    assert r.status_code == 201 and r.json()["type"] == "subscription" and r.json()["counterparty_key"] == "netflix com"
    air = next(i for i in items if i["name"] == "Airtel broadband")
    assert user.post("/v1/recurring-suggestions/dismiss", json={"key": air["key"]}).status_code == 204
    assert user.get("/v1/recurring-suggestions").json()["items"] == []
    assert user.post("/v1/recurring-suggestions/confirm", json={"key": "nope"}).status_code == 404


def test_upcoming_dues_emi_and_payables(user):
    emi = user.post("/v1/recurring", json={
        "name": "Car EMI", "amount_paise": 1200000, "cadence": "monthly", "type": "emi",
        "next_due": (TODAY + timedelta(days=5)).isoformat(), "principal_paise": 50000000, "tenure_months": 12,
        "start_date": planning.add_months(TODAY + timedelta(days=5), -3).isoformat()}).json()
    assert emi["type"] == "emi" and emi["tenure_months"] == 12
    p = user.post("/v1/persons", json={"display_name": "Ravi"}).json()
    user.post("/v1/obligations", json={"person_id": p["id"], "direction": "payable", "principal_paise": 300000,
                                       "due_date": (TODAY + timedelta(days=10)).isoformat()})
    user.post("/v1/recurring", json={"name": "Old", "amount_paise": 100, "next_due": TODAY.isoformat(),
                                     "active": False})
    d = user.get("/v1/upcoming-dues", params={"days": 30}).json()
    names = [i["name"] for i in d["items"]]
    assert "Car EMI" in names and "Pay back Ravi" in names and "Old" not in names
    car = next(i for i in d["items"] if i["name"] == "Car EMI")
    assert car["remaining_installments"] == 9 and car["outstanding_estimate_paise"] == 9 * 1200000
    assert d["total_paise"] == sum(i["amount_paise"] for i in d["items"])
    assert user.post("/v1/recurring", json={"name": "x", "amount_paise": 1, "next_due": TODAY.isoformat(),
                                            "type": "loan"}).status_code == 422


# ---------------- D14 ----------------
def test_compare_periods_with_explanations(user):
    food = cat_id(user, "Food")
    prev = date(2026, 10, 10)
    tx(user, 600000, d=prev, category_id=food, counterparty_raw="Zomato")
    tx(user, 600000, d=date(2026, 11, 10), category_id=food, counterparty_raw="Zomato")
    tx(user, 230000, d=date(2026, 11, 12), category_id=food, counterparty_raw="Swiggy")
    tx(user, 500000, d=date(2026, 11, 12), kind="investment")  # never spending
    c = user.get("/v1/compare", params={"month": "2026-11"}).json()
    assert c["current"]["expense_paise"] == 830000 and c["previous"]["expense_paise"] == 600000
    row = c["increases"][0]
    assert row["name"] == "Food" and row["change_paise"] == 230000 and row["top_merchant"] == "Swiggy"
    assert "Food up ₹2,300 (+38%), mainly Swiggy." in c["sentences"]
    assert user.get("/v1/compare", params={"period": "salary_cycle"}).status_code == 422
    assert user.get("/v1/compare", params={"period": "custom", "from": "2026-11-10"}).status_code == 422
    cc = user.get("/v1/compare", params={"period": "custom", "from": "2026-11-01", "to": "2026-12-01"}).json()
    assert cc["previous"]["from"] == "2026-10-01"


# ---------------- D15 ----------------
def test_emergency_fund_and_income_baseline(user):
    rent = cat_id(user, "Rent")
    for i in range(1, 4):
        d = planning.add_months(TODAY.replace(day=1), -i, 1) + timedelta(days=4)
        tx(user, 2000000, d=d, category_id=rent)
        tx(user, 300000, d=d, category_id=cat_id(user, "Shopping"))
        tx(user, 5000000 + i * 1000000, "in", "income", d=d)
    e = user.get("/v1/emergency-fund").json()
    assert e["essential_monthly_paise"] == 2000000 and e["target_paise"] == 12000000 and e["goal_id"] is None
    assert e["essential_basis"] == "essential_categories" and e["is_estimate"]
    e = user.post("/v1/emergency-fund", json={"months": 3, "saved_paise": 1500000}).json()
    assert e["months"] == 3 and e["target_paise"] == 6000000 and e["goal_id"] and e["progress"] == 0.25
    assert e["months_covered"] == 0.8
    goals = user.get("/v1/goals").json()["items"]
    assert goals[0]["goal_type"] == "emergency"
    user.post("/v1/recurring", json={"name": "Netflix", "amount_paise": 64900, "next_due": TODAY.isoformat()})
    b = user.get("/v1/income-baseline").json()
    assert b["lowest_income_paise"] == 6000000 and b["suggested_spending_budget_paise"] == 6000000 - 64900


# ---------------- D16 ----------------
def test_budget_rollover_and_sinking_fund(user):
    food = cat_id(user, "Food")
    b = user.post("/v1/budgets", json={"name": "Food", "category_id": food, "limit_paise": 1000000,
                                       "rollover": True}).json()
    assert b["rollover"] and b["carried_over_paise"] == 0  # did not exist last month
    g = user.post("/v1/goals", json={"name": "Diwali", "target_paise": 2400000, "goal_type": "sinking_fund",
                                     "monthly_contribution_paise": 200000}).json()
    assert g["goal_type"] == "sinking_fund" and g["monthly_contribution_paise"] == 200000
    assert user.patch(f"/v1/goals/{g['id']}", json={"monthly_contribution_paise": None}).json()[
        "monthly_contribution_paise"] is None
    assert user.post("/v1/goals", json={"name": "x", "target_paise": 1, "goal_type": "nope"}).status_code == 422


def test_budget_carry_previous_month(user, monkeypatch):
    from app.models import Budget
    from app.services import planning_db
    from connections import SessionLocal
    food = cat_id(user, "Food")
    b = user.post("/v1/budgets", json={"name": "Food", "category_id": food, "limit_paise": 1000000,
                                       "rollover": True}).json()
    last_month = planning.add_months(TODAY.replace(day=1), -1, 1) + timedelta(days=3)
    tx(user, 400000, d=last_month, category_id=food)
    with SessionLocal() as db:
        bud = db.get(Budget, __import__("uuid").UUID(b["id"]))
        bud.created_at = bud.created_at - timedelta(days=70)
        db.commit()
        assert planning_db.budget_carry(db, bud, TODAY) == 600000
    r = user.get("/v1/budgets").json()["items"][0]
    assert r["carried_over_paise"] == 600000 and r["effective_limit_paise"] == 1600000


# ---------------- D04 ----------------
def test_budget_alerts(user):
    food = cat_id(user, "Food")
    user.post("/v1/budgets", json={"name": "Food", "category_id": food, "limit_paise": 100000, "alert_percent": 80})
    user.post("/v1/budgets", json={"name": "All", "limit_paise": 10000000})
    assert user.get("/v1/budgets/alerts").json()["items"] == []
    tx(user, 85000, category_id=food)
    a = user.get("/v1/budgets/alerts").json()["items"]
    assert len(a) == 1 and a[0]["level"] == "near" and a[0]["percent"] == 85
    tx(user, 20000, category_id=food)
    tx(user, 50000, "out", "self_transfer", category_id=food)  # not spending
    a = user.get("/v1/budgets/alerts").json()["items"]
    assert a[0]["level"] == "exceeded" and "₹50" in a[0]["message"]


# ---------------- D17 ----------------
def test_net_worth_manual_and_calculated(user):
    bank = user.post("/v1/accounts", json={"type": "bank", "label": "SBI", "opening_balance_paise": 1000000}).json()
    card = user.post("/v1/accounts", json={"type": "credit_card", "label": "HDFC card"}).json()
    tx(user, 200000, account_id=bank["id"])
    tx(user, 300000, account_id=card["id"])
    tx(user, 50000, account_id=bank["id"], status="failed")
    p = user.post("/v1/persons", json={"display_name": "Sagar"}).json()
    tx(user, 500000, "out", "loan_given", person_id=p["id"])
    user.post("/v1/goals", json={"name": "Trip", "target_paise": 1000000, "saved_paise": 100000})
    n = user.get("/v1/net-worth").json()
    sbi = next(a for a in n["assets"] if a["label"] == "SBI")
    assert sbi["amount_paise"] == 800000 and sbi["basis"] == "calculated"
    assert next(x for x in n["liabilities"] if x["kind"] == "credit_card")["amount_paise"] == 300000
    assert next(a for a in n["assets"] if a["kind"] == "receivable")["amount_paise"] == 500000
    assert n["net_worth_paise"] == 800000 + 100000 + 500000 - 300000
    r = user.put(f"/v1/accounts/{bank['id']}/balance", json={"current_balance_paise": 4200000})
    assert r.status_code == 200 and r.json()["current_balance_paise"] == 4200000
    sbi = next(a for a in user.get("/v1/net-worth").json()["assets"] if a["label"] == "SBI")
    assert sbi["basis"] == "manual" and sbi["amount_paise"] == 4200000 and sbi["as_of"] == TODAY.isoformat()


# ---------------- D18 ----------------
def test_annual_summary(user):
    food = cat_id(user, "Food")
    p = user.post("/v1/persons", json={"display_name": "Asha"}).json()
    tx(user, 10000000, "in", "income", d=date(2025, 3, 1))
    tx(user, 2000000, d=date(2025, 3, 2), category_id=food, counterparty_raw="Swiggy")
    tx(user, 500000, d=date(2025, 7, 2), person_id=p["id"])
    tx(user, 9999999, d=date(2025, 7, 3), status="failed")
    tx(user, 700000, "out", "self_transfer", d=date(2025, 7, 3))
    a = user.get("/v1/annual-summary", params={"year": 2025}).json()
    assert a["income_paise"] == 10000000 and a["expense_paise"] == 2500000 and a["savings_rate"] == 75.0
    assert a["top_categories"][0]["name"] == "Food" and a["biggest_month"]["month"] == "2025-03"
    assert a["top_people"][0]["name"] == "Asha" and a["biggest_expense"]["amount_paise"] == 2000000
    assert len(a["months"]) == 12 and a["highlights"]
    empty = user.get("/v1/annual-summary", params={"year": 2020}).json()
    assert empty["transaction_count"] == 0 and empty["savings_rate"] is None and empty["biggest_month"] is None
