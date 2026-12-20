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
    # a bank SMS names the user's own account: added and attached at once, never held back
    assert (t["account_id"] is not None) == bool(exp.get("account_suffix") and exp.get("bank_code"))


def test_corpus_has_rejects_and_every_bank():
    banks = {c["bank"] for c in CORPUS}
    for b in ("UNION", "SBI", "HDFC", "ICICI", "AXIS", "CANARA", "BOB", "KOTAK", "PNB", "IDFC", "FEDERAL", "YES",
              "INDUSIND"):
        assert b in banks
    assert sum(1 for c in CORPUS if c["expect"] is None) >= 20


# ---------------- the Union Bank ₹1 SMS + account detection ----------------
def test_union_rs1_sms_adds_confirmed_account_without_asking(user):
    r = post(user, sms("u1", reference="634812345678", balance_paise=123456, txn_at=DEC(14)))
    assert r["accepted"] == 1 and r["new_accounts"] == 1
    t = r["transactions"][0]
    accs = user.get("/v1/accounts").json()  # confirmed at once: visible in "All accounts"
    assert accs["total"] == 1
    a = accs["items"][0]
    assert t["account_id"] == a["id"]
    assert a["bank_code"] == "UNION" and a["bank_name"] == "Union Bank of India" and a["masked_suffix"] == "8266"
    assert a["confirmation_state"] == "confirmed" and a["prompt_state"] is None
    assert a["reported_balance_paise"] == 123456 and a["reported_balance_at"] == "2026-12-14T10:00:00Z"
    assert a["source_device"] == "motorola edge 60 fusion"
    assert user.get("/v1/accounts/detected").json()["items"] == []
    # totals include it straight away
    assert income(user) == 100
    # a second SMS from the same account does not create a second record
    r = post(user, sms("u2", amount_paise=5000, direction="out", occurred_at=DEC(15), balance_paise=118556))
    assert r["new_accounts"] == 0 and r["transactions"][0]["account_id"] == a["id"]
    assert expense(user) == 5000
    assert user.get("/v1/accounts").json()["total"] == 1
    acc = confirm(user, nickname="Salary account")  # naming it still works
    assert acc["nickname"] == "Salary account" and acc["reported_balance_paise"] == 118556


def test_added_account_notification_and_not_mine_detaches(user):
    r = post(user, sms("nm1"), sms("nm2", amount_paise=900, occurred_at=DEC(15)))
    aid = user.get("/v1/accounts").json()["items"][0]["id"]
    notes = user.get("/v1/notifications").json()["items"]
    added = [n for n in notes if n["entity_type"] == "account"]
    assert len(added) == 1 and added[0]["title_key"] == "notif.account_added.title"
    assert added[0]["action_state"] == "needed" and added[0]["params"]["label"].startswith("Union Bank")
    # more SMS from the same account: still only one notification
    post(user, sms("nm3", amount_paise=10, occurred_at=DEC(16)))
    assert len([n for n in user.get("/v1/notifications").json()["items"] if n["entity_type"] == "account"]) == 1
    # "Not mine"
    d = user.post(f"/v1/accounts/{aid}/decision", json={"decision": "reject"}).json()
    assert d["confirmation_state"] == "rejected"
    assert user.get("/v1/accounts").json()["total"] == 0
    items = user.get("/v1/transactions").json()["items"]
    assert len(items) == 3 and all(t["account_id"] is None for t in items)  # kept, detached
    n = [n for n in user.get("/v1/notifications").json()["items"] if n["entity_type"] == "account"][0]
    assert n["action_state"] == "rejected"
    # later SMS from it are kept aside, not turned into payments or a new account
    r = post(user, sms("nm4", amount_paise=77, occurred_at=DEC(17)))
    assert r["skipped"] == 1 and r["new_accounts"] == 0


def test_upi_app_notification_does_not_auto_add_accounts(user):
    r = post(user, phonepe("p1"))
    assert r["accepted"] == 1 and r["new_accounts"] == 0 and r["transactions"][0]["account_id"] is None
    assert user.get("/v1/accounts", params={"include_all": True}).json()["total"] == 0


def test_release_of_old_pending_accounts_and_held_payments(user):
    """Data left by the old ask-first flow: a pending account and payments not attached to it."""
    import uuid as _uuid
    from sqlalchemy import update
    from connections import SessionLocal
    from app.models import Account, Transaction
    from app.services import capture
    r = post(user, sms("rel1"), sms("rel2", amount_paise=4000, direction="out", occurred_at=DEC(15)))
    owner = _uuid.UUID(str(user.owner))
    db = SessionLocal()
    try:
        db.execute(update(Account).where(Account.owner_id == owner).values(
            confirmation_state="pending", prompt_state="new"))
        db.execute(update(Transaction).where(Transaction.owner_id == owner).values(account_id=None))
        db.commit()
        assert user.get("/v1/accounts").json()["total"] == 0
        assert capture.release_pending_accounts(db, owner) == 1
        db.commit()
        assert capture.release_pending_accounts(db, owner) == 0  # idempotent
    finally:
        db.close()
    accs = user.get("/v1/accounts").json()["items"]
    assert len(accs) == 1 and accs[0]["confirmation_state"] == "confirmed"
    items = user.get("/v1/transactions").json()["items"]
    assert len(items) == 2 and all(t["account_id"] == accs[0]["id"] for t in items)
    assert income(user) == 100 and expense(user) == 4000


def test_sms_and_phonepe_for_one_payment_merge_and_count_once(user):
    r = post(user, phonepe("m1", amount_paise=25000, direction="out", reference="634812340001", occurred_at=DEC(14)),
             sms("m2", amount_paise=25000, direction="out", reference="634812340001", occurred_at=DEC(14, 10, 1)))
    assert r["accepted"] == 1 and r["duplicates"] == 1
    assert expense(user) == 25000
    tx = r["transactions"][0]
    assert tx["account_id"] is not None  # the SMS brought the bank account along


def test_auto_added_accounts_are_per_user(user, make_user):
    other_user = make_user()
    post(user, sms("iso1"))
    assert user.get("/v1/accounts").json()["total"] == 1
    assert other_user.get("/v1/accounts", params={"include_all": True}).json()["total"] == 0
    r = post(other_user, sms("iso1"))  # same event key, other user: its own account
    assert r["accepted"] == 1 and r["new_accounts"] == 1
    assert other_user.get("/v1/accounts").json()["total"] == 1


def test_ambiguous_without_suffix_stays_unassigned(user):
    for label, suf in (("A", "1111"), ("B", "2222")):
        user.post("/v1/accounts", json={"type": "bank", "label": label, "bank_code": "union", "masked_suffix": suf})
    r = post(user, sms("ns", account_suffix=None))
    assert r["transactions"][0]["account_id"] is None and r["new_accounts"] == 0


def test_rejected_account_never_asked_again_and_skipped(user):
    post(user, sms("r1"))
    aid = user.get("/v1/accounts").json()["items"][0]["id"]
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
    det = user.get("/v1/accounts").json()["items"]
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
    post(user, phonepe("p3"), sms("b3", amount_paise=25000, direction="out", occurred_at=DEC(14, 10, 20)))  # beyond the 15-minute window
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
    # one leg without any bank account (a UPI-app alert) -> not applied
    r = post(user, sms("n1", amount_paise=300000, direction="out", occurred_at=DEC(11)),
             phonepe("n2", amount_paise=300000, direction="in", occurred_at=DEC(11, 10, 1)))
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


def test_migration_confirms_pending_accounts_and_attaches_payments(user):
    """The Alembic data step (e5b1c4d8a7f3) gives the same result as the runtime routine."""
    import importlib.util
    import pathlib
    import uuid as _uuid
    from sqlalchemy import text, update
    from connections import SessionLocal
    from app.models import Account, Transaction
    post(user, sms("mg1"), sms("mg2", amount_paise=4000, direction="out", occurred_at=DEC(15)))
    owner = _uuid.UUID(str(user.owner))
    db = SessionLocal()
    try:
        db.execute(update(Account).where(Account.owner_id == owner).values(
            confirmation_state="pending", prompt_state="new"))
        db.execute(update(Transaction).where(Transaction.owner_id == owner).values(account_id=None))
        db.commit()
        path = pathlib.Path(__file__).resolve().parents[1] / "alembic" / "versions" / "e5b1c4d8a7f3_confirm_sms_accounts.py"
        spec = importlib.util.spec_from_file_location("mig", path)
        mig = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mig)
        mig.op = type("Op", (), {"execute": staticmethod(lambda sql: db.execute(text(sql)))})
        mig.upgrade()
        db.commit()
    finally:
        db.close()
    accs = user.get("/v1/accounts").json()["items"]
    assert len(accs) == 1
    assert all(t["account_id"] == accs[0]["id"] for t in user.get("/v1/transactions").json()["items"])


def test_account_suffix_padding_never_creates_a_second_account(user):
    """'8266' and '08266' are the same bank account: one account, all payments on it."""
    post(user, sms("pad1", amount_paise=100, direction="out", occurred_at=DEC(1)))
    odd = sms("pad2", amount_paise=200, direction="out", occurred_at=DEC(2))
    odd["account_suffix"] = "08266"
    post(user, odd)
    accs = user.get("/v1/accounts").json()["items"]
    assert len(accs) == 1
    txns = user.get("/v1/transactions").json()["items"]
    assert len(txns) == 2 and {t["account_id"] for t in txns} == {accs[0]["id"]}


def test_migration_merges_accounts_that_differ_only_in_padding(user):
    """The Alembic step b7d2f4a9c613 merges ••08266 into ••8266 without deleting anything."""
    import importlib.util
    import pathlib
    import uuid as _uuid
    from sqlalchemy import select, text, update
    from connections import SessionLocal
    from app.models import Account, Transaction
    post(user, sms("mp1", occurred_at=DEC(1)), sms("mp2", amount_paise=300, direction="out", occurred_at=DEC(2)))
    owner = _uuid.UUID(str(user.owner))
    db = SessionLocal()
    try:
        keep = db.execute(select(Account).where(Account.owner_id == owner)).scalars().one()
        # the old situation: a second account for the same bank account, with a padded suffix and 1 payment
        dup = Account(owner_id=owner, type="bank", label="Union Bank of India ••08266", bank_code=keep.bank_code,
                      masked_suffix="08266", confirmation_state="confirmed")
        db.add(dup)
        db.flush()
        t = db.execute(select(Transaction).where(Transaction.owner_id == owner)).scalars().first()
        t.account_id = dup.id
        db.commit()
        dup_id, keep_id, tx_id = dup.id, keep.id, t.id
        path = pathlib.Path(__file__).resolve().parents[1] / "alembic" / "versions" / "b7d2f4a9c613_merge_duplicate_bank_accounts.py"
        spec = importlib.util.spec_from_file_location("mig2", path)
        mig = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mig)
        mig.op = type("Op", (), {"execute": staticmethod(lambda sql: db.execute(text(sql)))})
        mig.upgrade()
        mig.upgrade()  # idempotent
        db.commit()
        db.expire_all()
        assert db.get(Transaction, tx_id).account_id == keep_id
        d = db.get(Account, dup_id)
        assert d is not None and d.confirmation_state == "rejected"  # hidden, not deleted
        assert db.get(Account, keep_id).confirmation_state == "confirmed"
        assert db.get(Account, dup_id).masked_suffix == "8266"
    finally:
        db.close()
    assert len(user.get("/v1/accounts").json()["items"]) == 1
