"""Phase 1A: bank SMS events, bank-account detection, merge/enrichment, self-transfers, unsure events."""

import json
import os

import pytest

DEC = lambda d, h=10, m=0: f"2026-12-{d:02d}T{h:02d}:{m:02d}:00Z"  # noqa: E731
CORPUS = json.load(open(os.path.join(os.path.dirname(__file__), "fixtures", "bank_sms_corpus.json")))


def sms(key, **kw):
    ev = {"event_key": key, "source": "sms", "app_source": "bank", "package_name": "com.google.android.apps.messaging",
          "sender_header": "AD-UNIONB", "amount_paise": 100, "direction": "in", "bank_code": "UNION",
          "bank_name": "Union Bank of India", "account_suffix": "8266", "occurred_at": DEC(14),
          "parser_version": "2.0.0", "device": "motorola edge 60 fusion"}
    ev.update(kw)
    return ev


def phonepe(key, **kw):
    ev = {"event_key": key, "source": "notification", "app_source": "phonepe", "package_name": "com.phonepe.app",
          "amount_paise": 25000, "direction": "out", "occurred_at": DEC(14), "parser_version": "2.0.0"}
    ev.update(kw)
    return ev


def post(u, *events):
    r = u.post("/v1/events/batch", json={"events": list(events)})
    assert r.status_code == 200, r.text
    return r.json()


def confirm(u, code="UNION", suffix="8266", nickname=None):
    acc = next(a for a in u.get("/v1/accounts", params={"include_all": True}).json()["items"]
               if a["bank_code"] == code and a["masked_suffix"] == suffix)
    body = {"decision": "confirm"} | ({"nickname": nickname} if nickname else {})
    r = u.post(f"/v1/accounts/{acc['id']}/decision", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def expense(u):
    return u.get("/v1/dashboard", params={"month": "2026-12"}).json()["expense_paise"]


def income(u):
    return u.get("/v1/dashboard", params={"month": "2026-12"}).json()["income_paise"]


# ---------------- corpus ----------------
@pytest.mark.parametrize("case", [c for c in CORPUS if c["expect"]], ids=lambda c: c["id"])
def test_corpus_events_accepted(user, case):
    """Every parsed corpus SMS, sent with the device wire format, is accepted and keeps its fields."""
    exp = case["expect"]
    ev = {k: v for k, v in exp.items() if k in (
        "amount_paise", "direction", "account_suffix", "bank_code", "reference", "upi_id", "balance_paise",
        "status", "kind_hint", "channel", "counterparty_raw", "txn_at")}
    ev = sms(case["id"], **{"account_suffix": None, "bank_code": None, "bank_name": None, **ev})
    ev["sender_header"] = case["sender"]
    if exp.get("txn_at"):
        ev["occurred_at"] = exp["txn_at"]
    r = post(user, ev)
    if exp["direction"] == "unknown":
        assert r["accepted"] == 0 and r["needs_review"] == 1
        assert len(user.get("/v1/events/unsure").json()["items"]) == 1
        return
    assert r["accepted"] == 1, r
    t = r["transactions"][0]
    assert t["amount_paise"] == exp["amount_paise"] and t["direction"] == exp["direction"]
    assert t["source"] == "sms"
    if exp.get("reference"):
        assert t["reference"] == exp["reference"]
    if exp.get("upi_id"):
        assert t["upi_id"] == exp["upi_id"]
    if exp.get("kind_hint") in ("refund", "reversal"):
        assert t["kind"] == "refund"
    assert t["account_id"] is None  # never auto-assigned before the user confirms the account


def test_corpus_has_rejects_and_every_bank():
    banks = {c["bank"] for c in CORPUS}
    for b in ("UNION", "SBI", "HDFC", "ICICI", "AXIS", "CANARA", "BOB", "KOTAK", "PNB", "IDFC", "FEDERAL", "YES",
              "INDUSIND"):
        assert b in banks
    assert sum(1 for c in CORPUS if c["expect"] is None) >= 20


# ---------------- the Union Bank ₹1 SMS + account detection ----------------
def test_union_rs1_sms_detects_account_and_asks_once(user):
    r = post(user, sms("u1", reference="634812345678", balance_paise=123456, txn_at=DEC(14)))
    assert r["accepted"] == 1 and r["new_accounts"] == 1
    tid = r["transactions"][0]["id"]
    # pending account is not a real account yet
    assert user.get("/v1/accounts").json()["total"] == 0
    det = user.get("/v1/accounts/detected").json()["items"]
    assert len(det) == 1
    a = det[0]
    assert a["bank_code"] == "UNION" and a["bank_name"] == "Union Bank of India" and a["masked_suffix"] == "8266"
    assert a["confirmation_state"] == "pending" and a["prompt_state"] == "new"
    assert a["reported_balance_paise"] == 123456 and a["reported_balance_at"] == "2026-12-14T10:00:00Z"
    assert a["source_device"] == "motorola edge 60 fusion"
    # a second SMS from the same account does not create a second record
    r = post(user, sms("u2", amount_paise=5000, direction="out", occurred_at=DEC(15), balance_paise=118556))
    assert r["new_accounts"] == 0
    # decide later -> not asked again, still pending
    assert user.post(f"/v1/accounts/{a['id']}/decision", json={"decision": "later"}).json()["prompt_state"] == "later"
    assert user.get("/v1/accounts/detected").json()["items"] == []
    acc = confirm(user, nickname="Salary account")
    assert acc["confirmation_state"] == "confirmed" and acc["nickname"] == "Salary account"
    assert acc["reported_balance_paise"] == 118556  # latest reported balance wins
    assert acc["last_txn_at"] == DEC(15)
    # earlier captured transactions are now assigned to the account
    assert user.get(f"/v1/transactions/{tid}").json()["account_id"] == acc["id"]
    # future SMS auto-assign
    r = post(user, sms("u3", amount_paise=700, occurred_at=DEC(16)))
    assert r["transactions"][0]["account_id"] == acc["id"]
    assert user.get("/v1/accounts").json()["total"] == 1


def test_rejected_account_never_asked_again_and_skipped(user):
    post(user, sms("r1"))
    aid = user.get("/v1/accounts/detected").json()["items"][0]["id"]
    assert user.post(f"/v1/accounts/{aid}/decision", json={"decision": "reject"}).json()["confirmation_state"] == "rejected"
    r = post(user, sms("r2", amount_paise=999, occurred_at=DEC(15)))
    assert r["skipped"] == 1 and r["accepted"] == 0 and r["new_accounts"] == 0
    assert user.get("/v1/accounts/detected").json()["items"] == []
    assert user.get("/v1/accounts").json()["total"] == 0
    assert len(user.get("/v1/accounts", params={"include_all": True}).json()["items"]) == 1
    # changing mind replays the kept event (nothing lost)
    before = user.get("/v1/transactions").json()["total"]
    user.post(f"/v1/accounts/{aid}/decision", json={"decision": "confirm"})
    assert user.get("/v1/transactions").json()["total"] == before + 1


def test_tracking_off_skips_and_back_on_replays(user):
    post(user, sms("t1"))
    acc = confirm(user)
    assert user.patch(f"/v1/accounts/{acc['id']}", json={"tracking_enabled": False}).json()["tracking_enabled"] is False
    r = post(user, sms("t2", amount_paise=300, occurred_at=DEC(15)))
    assert r["skipped"] == 1
    assert user.get("/v1/transactions").json()["total"] == 1
    user.patch(f"/v1/accounts/{acc['id']}", json={"tracking_enabled": True})
    items = user.get("/v1/transactions").json()["items"]
    assert len(items) == 2 and all(t["account_id"] == acc["id"] for t in items)


def test_same_suffix_different_banks_are_different_accounts(user):
    post(user, sms("s1"), sms("s2", bank_code="SBI", sender_header="VM-SBIUPI", occurred_at=DEC(15)))
    det = user.get("/v1/accounts/detected").json()["items"]
    assert {(a["bank_code"], a["masked_suffix"]) for a in det} == {("UNION", "8266"), ("SBI", "8266")}


def test_ambiguous_confirmed_accounts_left_unassigned_for_review(user):
    for label in ("Union A", "Union B"):
        assert user.post("/v1/accounts", json={"type": "bank", "label": label, "bank_code": "union",
                                               "masked_suffix": "8266"}).status_code == 201
    r = post(user, sms("amb"))
    t = r["transactions"][0]
    assert t["account_id"] is None and t["needs_review"] is True
    assert r["new_accounts"] == 0


def test_no_account_info_creates_no_detected_record(user):
    r = post(user, sms("na", bank_code=None, account_suffix=None))
    assert r["accepted"] == 1 and r["new_accounts"] == 0


# ---------------- unknown direction ----------------
def test_unknown_direction_kept_for_user(user):
    r = post(user, sms("unk", direction="unknown", reference="R1"))
    assert r["accepted"] == 0 and r["needs_review"] == 1 and r["transactions"] == []
    items = user.get("/v1/events/unsure").json()["items"]
    assert len(items) == 1 and items[0]["amount_paise"] == 100 and items[0]["bank_name"] == "Union Bank of India"
    t = user.post(f"/v1/events/unsure/{items[0]['id']}/resolve", json={"direction": "out"})
    assert t.status_code == 200 and t.json()["direction"] == "out"
    assert user.get("/v1/events/unsure").json()["items"] == []
    assert user.post(f"/v1/events/unsure/{items[0]['id']}/resolve", json={"direction": "in"}).status_code == 409
    post(user, sms("unk2", direction="unknown", occurred_at=DEC(15)))
    eid = user.get("/v1/events/unsure").json()["items"][0]["id"]
    assert user.post(f"/v1/events/unsure/{eid}/ignore").status_code == 204
    assert user.get("/v1/events/unsure").json()["items"] == []
    assert user.get("/v1/transactions").json()["total"] == 1


# ---------------- duplicates & enrichment ----------------
def test_sms_plus_phonepe_same_ref_merge_and_enrich(user):
    r = post(user, phonepe("p1", counterparty_raw="Ramesh Kirana", reference="412345678901"))
    tid = r["transactions"][0]["id"]
    r = post(user, sms("b1", amount_paise=25000, direction="out", reference="412345678901", upi_id="ramesh@ybl",
                       balance_paise=50000, occurred_at=DEC(14, 10, 1), channel="upi"))
    assert r["accepted"] == 0 and r["duplicates"] == 1 and r["transactions"][0]["id"] == tid
    t = user.get(f"/v1/transactions/{tid}").json()
    assert t["upi_id"] == "ramesh@ybl" and t["channel"] == "upi" and t["counterparty_raw"] == "Ramesh Kirana"
    assert {s["source"] for s in t["sources"]} == {"notification", "sms"}
    assert user.get("/v1/transactions").json()["total"] == 1
    assert expense(user) == 25000


def test_window_merge_without_ref_on_one_side(user):
    r = post(user, phonepe("p2", counterparty_raw="Swiggy"))
    tid = r["transactions"][0]["id"]
    r = post(user, sms("b2", amount_paise=25000, direction="out", reference="634911223344",
                       occurred_at=DEC(14, 10, 2)))
    assert r["duplicates"] == 1 and r["transactions"][0]["id"] == tid
    t = user.get(f"/v1/transactions/{tid}").json()
    assert t["reference"] == "634911223344"  # enriched
    assert expense(user) == 25000


def test_never_merge_on_amount_alone(user):
    # outside the window
    post(user, phonepe("p3"), sms("b3", amount_paise=25000, direction="out", occurred_at=DEC(14, 10, 5)))
    # conflicting references inside the window
    post(user, phonepe("p4", reference="111111111111", occurred_at=DEC(15)),
         sms("b4", amount_paise=25000, direction="out", reference="222222222222", occurred_at=DEC(15, 10, 1)))
    # same channel twice (two SMS from the same app) inside the window
    post(user, sms("b5", amount_paise=4000, direction="out", occurred_at=DEC(16)),
         sms("b6", amount_paise=4000, direction="out", occurred_at=DEC(16, 10, 1)))
    assert user.get("/v1/transactions").json()["total"] == 6


def test_same_ref_opposite_direction_is_a_reversal_not_a_merge(user):
    post(user, sms("d1", amount_paise=50000, direction="out", reference="777777777777"))
    r = post(user, sms("d2", amount_paise=50000, direction="in", reference="777777777777", kind_hint="reversal",
                       occurred_at=DEC(14, 12)))
    assert r["accepted"] == 1 and r["transactions"][0]["kind"] == "refund"
    assert user.get("/v1/transactions").json()["total"] == 2
    assert expense(user) == 0  # debit + reversal cancel out


def test_cross_device_same_ref_unique(user):
    # the same SMS seen on two phones has different event keys but one reference
    r1 = post(user, sms("dev1", reference="UTR-999", direction="out", amount_paise=1234))
    r2 = post(user, sms("dev2", reference="utr999", direction="out", amount_paise=1234,
                        package_name="com.samsung.android.messaging"))
    assert r2["duplicates"] == 1 and r2["transactions"][0]["id"] == r1["transactions"][0]["id"]
    assert user.get("/v1/transactions").json()["total"] == 1


def test_failed_and_pending_never_count(user):
    post(user, sms("f1", amount_paise=9000, direction="out", status="failed"),
         sms("f2", amount_paise=8000, direction="out", status="pending", occurred_at=DEC(15)))
    assert expense(user) == 0
    # pending later confirmed by a second source -> counts once
    post(user, phonepe("f3", amount_paise=8000, occurred_at=DEC(15, 10, 1)))
    assert expense(user) == 8000
    assert user.get("/v1/transactions").json()["total"] == 2


def test_these_are_different_split(user):
    r = post(user, phonepe("x1", counterparty_raw="Swiggy"))
    tid = r["transactions"][0]["id"]
    post(user, sms("x2", amount_paise=25000, direction="out", reference="555555555555", upi_id="swiggy@icici",
                   occurred_at=DEC(14, 10, 1)))
    t = user.get(f"/v1/transactions/{tid}").json()
    sms_src = next(s for s in t["sources"] if s["source"] == "sms")
    assert sms_src["sender_header"] == "AD-UNIONB"
    s = user.post(f"/v1/transactions/{tid}/sources/{sms_src['id']}/split")
    assert s.status_code == 200, s.text
    kept, created = s.json()["kept"], s.json()["created"]
    assert kept["reference"] is None and kept["upi_id"] is None  # enrichment undone
    assert created["reference"] == "555555555555" and created["source"] == "sms"
    assert user.get("/v1/transactions").json()["total"] == 2
    assert expense(user) == 50000
    # a single-source payment cannot be split
    only = user.get(f"/v1/transactions/{created['id']}").json()["sources"][0]["id"]
    assert user.post(f"/v1/transactions/{created['id']}/sources/{only}/split").status_code == 409


# ---------------- self-transfers ----------------
def _two_accounts(u):
    post(u, sms("a1", amount_paise=100, occurred_at=DEC(1)),
         sms("a2", amount_paise=100, bank_code="SBI", account_suffix="4321", sender_header="VM-SBIINB", occurred_at=DEC(1)))
    confirm(u)
    confirm(u, "SBI", "4321")


def test_self_transfer_between_confirmed_accounts(user):
    _two_accounts(user)
    base_e, base_i = expense(user), income(user)
    r = post(user, sms("st1", amount_paise=200000, direction="out", occurred_at=DEC(10)),
             sms("st2", amount_paise=200000, direction="in", bank_code="SBI", account_suffix="4321",
                 sender_header="VM-SBIINB", occurred_at=DEC(10, 10, 2)))
    kinds = {t["kind"] for t in r["transactions"]}
    assert kinds == {"self_transfer"}
    assert expense(user) == base_e and income(user) == base_i
    assert user.get("/v1/transactions").json()["total"] == 4  # both legs kept


def test_self_transfer_not_applied_on_amount_alone(user):
    _two_accounts(user)
    # one leg on an unknown (pending) account -> not applied
    r = post(user, sms("n1", amount_paise=300000, direction="out", occurred_at=DEC(11)),
             sms("n2", amount_paise=300000, direction="in", bank_code="HDFC", account_suffix="1111",
                 sender_header="AX-HDFCBK", occurred_at=DEC(11, 10, 1)))
    assert {t["kind"] for t in r["transactions"]} == {"unclassified"}
    # two possible credit legs -> ambiguous -> not applied
    r = post(user, sms("n3", amount_paise=400000, direction="in", bank_code="SBI", account_suffix="4321",
                       sender_header="VM-SBIINB", occurred_at=DEC(12)),
             sms("n4", amount_paise=400000, direction="in", bank_code="SBI", account_suffix="4321",
                 sender_header="VM-SBIINB", reference="ABC", occurred_at=DEC(12, 10, 5)),
             sms("n5", amount_paise=400000, direction="out", occurred_at=DEC(12, 10, 3)))
    assert {t["kind"] for t in r["transactions"]} == {"unclassified"}


def test_old_clients_still_work(user):
    """A v1 device event (no Phase 1A fields) still ingests exactly as before."""
    r = post(user, {"event_key": "old", "source": "notification", "app_source": "gpay", "amount_paise": 500,
                    "direction": "in", "occurred_at": DEC(3), "parser_version": "1.0.0"})
    assert r["accepted"] == 1 and r["skipped"] == 0 and r["new_accounts"] == 0
