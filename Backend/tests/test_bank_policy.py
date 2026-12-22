"""Bank SMS-alert policies: the "above" comparison, validation, API, isolation, Maya answers (en/te/hi)."""

import uuid
from datetime import date, datetime, timedelta, timezone

import pytest

from connections import SessionLocal

from app.services import bank_policy as bp

BEFORE, AFTER = date(2026, 12, 31), date(2027, 1, 1)
AMOUNTS = [100, 10000, 20000, 20001, 49900, 50000, 50001, 50100]  # Rs 1,100,200,200.01,499,500,500.01,501


def pol(bank_id):
    return next(p for p in bp.bundled_policies() if p["bank_id"] == bank_id)


# ---------------- pure comparison ----------------
@pytest.mark.parametrize("paise", AMOUNTS)
def test_canara_outgoing_above_200_incoming_above_500(paise):
    p = pol("CANARA")
    out = bp.sms_expectation(p, "out", paise, AFTER)
    inn = bp.sms_expectation(p, "in", paise, AFTER)
    assert out["threshold_paise"] == 20000 and inn["threshold_paise"] == 50000
    assert out["above"] == (paise > 20000) and inn["above"] == (paise > 50000)
    assert out["state"] == ("expected" if paise > 20000 else "may_not_send")
    assert inn["state"] == ("expected" if paise > 50000 else "may_not_send")


@pytest.mark.parametrize("paise", AMOUNTS)
@pytest.mark.parametrize("bank", ["HDFC", "ICICI", "AXIS", "IOB", "CUB", "JKB", "AIRTELPB", "SURYODAY", "SVC",
                                  "SBI", "BOB", "KOTAK"])
def test_every_other_bank_is_strictly_above_500(bank, paise):
    p = pol(bank)
    for d in ("in", "out"):
        e = bp.sms_expectation(p, d, paise, date(2027, 2, 1))
        assert e["threshold_paise"] == 50000 and e["above"] == (paise > 50000)


def test_500_exactly_is_not_above_and_500_01_is():
    p = pol("ICICI")
    assert bp.sms_expectation(p, "out", 50000, AFTER)["above"] is False
    assert bp.sms_expectation(p, "out", 50001, AFTER)["above"] is True


def test_upcoming_policy_is_never_active_before_its_date():
    for bank, eff in [("CANARA", date(2027, 1, 1)), ("ICICI", date(2027, 1, 7)), ("AXIS", date(2027, 1, 15)),
                      ("IOB", date(2027, 1, 17)), ("CUB", date(2027, 1, 18)), ("JKB", date(2027, 1, 20))]:
        p = pol(bank)
        assert p["effective_date"] == eff
        before = bp.sms_expectation(p, "out", 99999, eff - timedelta(days=1))
        on = bp.sms_expectation(p, "out", 99999, eff)
        assert before["active"] is False and before["state"] == "upcoming"
        assert on["active"] is True and on["state"] == "expected"


def test_unconfirmed_date_is_never_active():
    p = pol("INDUSIND")
    assert p["status"] == "unconfirmed" and p["effective_date"] is None
    e = bp.sms_expectation(p, "out", 99999, date(2030, 1, 1))
    assert e["active"] is False and e["state"] == "unknown_date"


def test_rbi_fallback_is_labelled_and_not_bank_specific():
    p = pol("SBI")
    assert p["status"] == "rbi_fallback" and p["effective_date"] == date(2027, 1, 1)
    e = bp.sms_expectation(p, "out", 60000, AFTER)
    assert e["bank_specific"] is False
    assert "RBI" in p["source_note"]


def test_verified_rows_are_exact():
    exp = {"CANARA": (20000, 50000, "2027-01-01"), "HDFC": (50000, 50000, "2027-01-01"),
           "AIRTELPB": (50000, 50000, "2027-01-01"), "SURYODAY": (50000, 50000, "2027-01-01"),
           "SVC": (50000, 50000, "2027-01-01"), "ICICI": (50000, 50000, "2027-01-07"),
           "AXIS": (50000, 50000, "2027-01-15"), "IOB": (50000, 50000, "2027-01-17"),
           "CUB": (50000, 50000, "2027-01-18"), "JKB": (50000, 50000, "2027-01-20"),
           "INDUSIND": (50000, 50000, None)}
    for bid, (o, i, eff) in exp.items():
        p = pol(bid)
        assert (p["out_threshold_paise"], p["in_threshold_paise"]) == (o, i)
        assert (p["effective_date"].isoformat() if p["effective_date"] else None) == eff
        assert p["status"] == ("unconfirmed" if eff is None else "verified")
    verified = {p["bank_id"] for p in bp.bundled_policies() if p["status"] == "verified"}
    assert verified == set(exp) - {"INDUSIND"}


def test_canara_products_debit_credit():
    p = pol("CANARA")
    assert bp.threshold_for(p, "out", "debit") == 20000 and bp.threshold_for(p, "out", "credit") == 50000


def test_threshold_helper_rejects_bad_direction():
    with pytest.raises(ValueError):
        bp.threshold_for(pol("SBI"), "sideways")


# ---------------- search ----------------
def test_search_name_and_abbreviation():
    rows = bp.bundled_policies()
    assert bp.search(rows, "sbi")[0]["bank_id"] == "SBI"
    assert bp.search(rows, "hdfc")[0]["bank_id"] == "HDFC"
    assert bp.search(rows, "J&K")[0]["bank_id"] == "JKB"
    assert bp.search(rows, "canara bank")[0]["bank_id"] == "CANARA"
    assert bp.search(rows, "baroda")[0]["bank_id"] == "BOB"
    assert bp.search(rows, "zzzz") == []
    assert len(bp.search(rows, "")) == len(rows)


# ---------------- validation ----------------
def good():
    return {"banks": [{"id": "ABC", "name": "ABC Bank", "short_names": ["ABC"], "kind": "private",
                       "out_threshold_paise": 50000, "in_threshold_paise": 50000, "effective_date": "2027-01-01",
                       "status": "verified"}]}


def test_validate_accepts_good_and_rejects_bad():
    rows, errs = bp.validate_set(good())
    assert not errs and rows[0]["bank_id"] == "ABC"
    for mutate in (lambda d: d["banks"][0].update(out_threshold_paise=500.5),
                   lambda d: d["banks"][0].update(out_threshold_paise="500"),
                   lambda d: d["banks"][0].update(status="maybe"),
                   lambda d: d["banks"][0].update(effective_date="1/1/27"),
                   lambda d: d["banks"][0].update(effective_date=None),
                   lambda d: d["banks"][0].update(id="a b"),
                   lambda d: d["banks"].append(dict(d["banks"][0])),
                   lambda d: d.update(banks=[])):
        d = good()
        mutate(d)
        assert bp.validate_set(d)[1], d


def test_bundled_file_is_valid_and_has_unique_ids():
    rows, errs = bp.validate_set(bp.load_bundled())
    assert not errs and len({r["bank_id"] for r in rows}) == len(rows) >= 40


@pytest.fixture
def db_session():
    db = SessionLocal()
    yield db
    db.rollback()
    db.close()


# ---------------- API ----------------
def test_banks_list_and_search(user):
    r = user.get("/v1/banks").json()
    assert r["version"] >= 1 and len(r["banks"]) >= 40
    c = next(b for b in r["banks"] if b["id"] == "CANARA")
    assert c["out_threshold_paise"] == 20000 and c["in_threshold_paise"] == 50000
    assert c["status"] == "verified" and c["effective_date"] == "2027-01-01"
    assert [b["id"] for b in user.get("/v1/banks", params={"q": "sbi"}).json()["banks"]][0] == "SBI"


def test_active_is_computed_at_runtime_not_stored(user, monkeypatch):
    from app.services import finance
    monkeypatch.setattr(finance, "today_ist", lambda now=None: date(2026, 12, 22))
    r = {b["id"]: b for b in user.get("/v1/banks").json()["banks"]}
    assert r["CANARA"]["active"] is False
    monkeypatch.setattr(finance, "today_ist", lambda now=None: date(2027, 1, 8))
    r = {b["id"]: b for b in user.get("/v1/banks").json()["banks"]}
    assert r["CANARA"]["active"] is True and r["ICICI"]["active"] is True and r["AXIS"]["active"] is False
    assert r["INDUSIND"]["active"] is False


def test_policy_since_version(user):
    full = user.get("/v1/banks/policy").json()
    assert full["changed"] is True and full["banks"]
    same = user.get("/v1/banks/policy", params={"since_version": full["version"]}).json()
    assert same == {"version": full["version"], "changed": False, "banks": []}
    assert user.get("/v1/banks/policy", params={"since_version": -1}).status_code == 422


def test_selected_banks_roundtrip_and_isolation(make_user):
    a, b = make_user(), make_user()
    assert a.get("/v1/me/banks").json()["banks"] == []
    r = a.put("/v1/me/banks", json={"bank_ids": ["canara", "SBI", "SBI"]})
    assert r.status_code == 200
    assert [x["id"] for x in r.json()["banks"]] == ["CANARA", "SBI"]
    assert b.get("/v1/me/banks").json()["banks"] == []
    b.put("/v1/me/banks", json={"bank_ids": ["AXIS"]})
    assert [x["id"] for x in a.get("/v1/me/banks").json()["banks"]] == ["CANARA", "SBI"]
    a.put("/v1/me/banks", json={"bank_ids": ["SBI"]})
    assert [x["id"] for x in a.get("/v1/me/banks").json()["banks"]] == ["SBI"]
    a.put("/v1/me/banks", json={"bank_ids": []})
    assert a.get("/v1/me/banks").json()["banks"] == []
    assert [x["id"] for x in b.get("/v1/me/banks").json()["banks"]] == ["AXIS"]


def test_unknown_bank_rejected_and_nothing_saved(user):
    user.put("/v1/me/banks", json={"bank_ids": ["SBI"]})
    r = user.put("/v1/me/banks", json={"bank_ids": ["SBI", "NOPE"]})
    assert r.status_code == 422
    assert [x["id"] for x in user.get("/v1/me/banks").json()["banks"]] == ["SBI"]


def test_banks_require_login(client):
    for method, path in [("get", "/v1/banks"), ("get", "/v1/banks/policy"), ("get", "/v1/me/banks"),
                         ("get", "/v1/events/coverage")]:
        assert getattr(client, method)(path).status_code == 401


def test_publish_new_version_is_idempotent_and_versioned(db_session):
    db = db_session
    base = bp.ensure_seeded(db)
    banks, _ = bp.validate_set(bp.load_bundled())
    assert bp.publish(db, banks, "same") == base            # unchanged content: no new version
    changed = [dict(b) for b in banks]
    changed[0] = {**changed[0], "out_threshold_paise": 12300}
    v = bp.publish(db, changed, "edit")
    assert v == base + 1
    assert next(p for p in bp.policies(db, v) if p["bank_id"] == changed[0]["bank_id"])["out_threshold_paise"] == 12300
    assert next(p for p in bp.policies(db, base) if p["bank_id"] == changed[0]["bank_id"])[
        "out_threshold_paise"] != 12300
    db.rollback()


def test_app_offline_asset_matches_backend_seed():
    import json
    import os
    path = os.path.join(os.path.dirname(__file__), "..", "..", "moneybin", "src", "assets", "bankPolicies.json")
    asset = json.load(open(path, encoding="utf-8"))
    rows = bp.bundled_policies()
    assert [b["id"] for b in asset["banks"]] == [r["bank_id"] for r in rows]
    for a, r in zip(asset["banks"], rows):
        assert (a["out_threshold_paise"], a["in_threshold_paise"], a["status"], a["effective_date"]) == (
            r["out_threshold_paise"], r["in_threshold_paise"], r["status"],
            r["effective_date"].isoformat() if r["effective_date"] else None)
