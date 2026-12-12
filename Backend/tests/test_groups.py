"""Groups & shared expenses (E01-E07, B12): split maths, authorization, balances, invites, household."""

import pytest

from app.services import groups as gsvc
from app.services import splits

DEC = lambda d, h=10: f"2026-12-{d:02d}T{h:02d}:00:00Z"  # noqa: E731


# ---------------- pure split / balance rules ----------------
def test_equal_split_distributes_remainder_deterministically():
    assert splits.compute_split(10000, "equal", [None] * 3) == [3334, 3333, 3333]
    assert splits.compute_split(10001, "equal", [None] * 3) == [3334, 3334, 3333]
    assert sum(splits.compute_split(99999, "equal", [None] * 7)) == 99999


def test_percent_and_shares_sum_exactly():
    owed = splits.compute_split(10000, "percent", [3333, 3333, 3334])
    assert sum(owed) == 10000 and owed == [3333, 3333, 3334]
    owed = splits.compute_split(100, "shares", [1, 1, 1])
    assert owed == [34, 33, 33]
    assert splits.compute_split(1000, "shares", [2, 1, 1]) == [500, 250, 250]
    with pytest.raises(splits.SplitError):
        splits.compute_split(1000, "percent", [5000, 4000])
    with pytest.raises(splits.SplitError):
        splits.compute_split(1000, "shares", [0, 0])


def test_exact_split_must_match():
    assert splits.compute_split(1000, "exact", [600, 400]) == [600, 400]
    with pytest.raises(splits.SplitError):
        splits.compute_split(1000, "exact", [600, 399])


def test_simplify_debts_minimizes_transfers():
    # A owes B 10, B owes C 10 -> A pays C directly
    net = splits.net_balances([("A", "B", 10), ("B", "C", 10)])
    assert splits.simplify_debts({k: v for k, v in net.items() if v}) == [("A", "C", 10)]
    assert splits.pairwise_transfers([("A", "B", 10), ("B", "C", 10)]) == [("A", "B", 10), ("B", "C", 10)]
    # settlement cancels debt
    assert splits.pairwise_transfers([("A", "B", 10), ("B", "A", 4)]) == [("A", "B", 6)]
    net = {"A": -30, "B": -20, "C": 25, "D": 25}
    out = splits.simplify_debts(net)
    assert len(out) <= 3 and sum(a for _, _, a in out) == 50


def test_invite_token_signature():
    import uuid
    iid = uuid.uuid4()
    tok = gsvc.invite_token(iid)
    assert gsvc.parse_invite_token(tok) == iid
    assert gsvc.parse_invite_token(tok[:-2] + ("AA" if not tok.endswith("AA") else "BB")) is None
    assert gsvc.parse_invite_token("garbage") is None


# ---------------- API ----------------
def mk_group(u, **body):
    body.setdefault("name", "Goa trip")
    body.setdefault("type", "trip")
    r = u.post("/v1/groups", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def members_by_name(g):
    return {m["display_name"]: m["id"] for m in g["members"]}


def join(owner, other, gid, member_id=None, role="member"):
    body = {"role": role}
    if member_id:
        body["member_id"] = member_id
    inv = owner.post(f"/v1/groups/{gid}/invites", json=body)
    assert inv.status_code == 201, inv.text
    inv = inv.json()
    assert inv["url"] == f"moneytrack://join/{inv['token']}"
    r = other.post("/v1/groups/join", json={"token": inv["token"]})
    assert r.status_code == 200, r.text
    return r.json()


def test_group_crud_and_non_member_404(make_user):
    a, b = make_user(), make_user()
    g = mk_group(a, members=[{"display_name": "Ravi"}, {"display_name": "Meena"}])
    assert g["icon_letter"] == "G" and g["my_role"] == "owner" and g["member_count"] == 3
    assert g["currency"] == "INR" and g["my_balance_paise"] == 0
    gid = g["id"]
    # non-member sees nothing, and gets 404 (not 403) everywhere
    assert b.get("/v1/groups").json() == []
    for path in ("", "/expenses", "/balances", "/activity", "/report", "/export"):
        r = b.get(f"/v1/groups/{gid}{path}")
        assert r.status_code == 404, path
        assert r.json()["error"]["code"] == "not_found"
    assert b.post(f"/v1/groups/{gid}/expenses", json={"description": "x", "amount_paise": 100}).status_code == 404
    assert b.patch(f"/v1/groups/{gid}", json={"name": "hack"}).status_code == 404
    # edit + archive
    r = a.patch(f"/v1/groups/{gid}", json={"name": "Goa 2026", "icon_letter": "g2"})
    assert r.status_code == 200 and r.json()["name"] == "Goa 2026" and r.json()["icon_letter"] == "G2"
    r = a.patch(f"/v1/groups/{gid}", json={"archived": True})
    assert r.json()["archived"] is True
    assert a.get("/v1/groups").json() == []
    assert len(a.get("/v1/groups?include_archived=true").json()) == 1
    r = a.post(f"/v1/groups/{gid}/expenses", json={"description": "x", "amount_paise": 100})
    assert r.status_code == 409
    a.patch(f"/v1/groups/{gid}", json={"archived": False})
    assert a.post("/v1/groups", json={"name": "Bad", "type": "party"}).status_code == 422


def test_expense_splits_and_balances(user):
    g = mk_group(user, members=[{"display_name": "Ravi"}, {"display_name": "Meena"}])
    gid, ids = g["id"], members_by_name(g)
    me = g["my_member_id"]
    # equal split of ₹100 in 3 -> 33.34 / 33.33 / 33.33, I paid
    r = user.post(f"/v1/groups/{gid}/expenses", json={"description": "Dinner", "amount_paise": 10000,
                                                      "occurred_at": DEC(2), "category_name": "Food"})
    assert r.status_code == 201, r.text
    e = r.json()
    assert [p["owed_paise"] for p in e["parts"]] == [3334, 3333, 3333]
    assert sum(p["owed_paise"] for p in e["parts"]) == 10000
    assert e["status"] == "confirmed"  # placeholders don't need to confirm
    # Ravi paid a taxi of ₹300 split by shares 2:1 between Ravi and Meena
    r = user.post(f"/v1/groups/{gid}/expenses", json={
        "description": "Taxi", "amount_paise": 30000, "split_method": "shares",
        "splits": [{"member_id": ids["Ravi"], "value": 2}, {"member_id": ids["Meena"], "value": 1}],
        "payers": [{"member_id": ids["Ravi"], "amount_paise": 30000}]})
    assert r.status_code == 201, r.text
    # validation: percent must total 100%, exact must equal, payers must equal
    bad = user.post(f"/v1/groups/{gid}/expenses", json={
        "description": "x", "amount_paise": 1000, "split_method": "percent",
        "splits": [{"member_id": me, "value": 5000}, {"member_id": ids["Ravi"], "value": 4000}]})
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "validation_error"
    bad = user.post(f"/v1/groups/{gid}/expenses", json={
        "description": "x", "amount_paise": 1000, "split_method": "exact",
        "splits": [{"member_id": me, "value": 500}, {"member_id": ids["Ravi"], "value": 499}]})
    assert bad.status_code == 422
    bad = user.post(f"/v1/groups/{gid}/expenses", json={
        "description": "x", "amount_paise": 1000, "payers": [{"member_id": me, "amount_paise": 900}]})
    assert bad.status_code == 422
    # multiple payers, exact split
    r = user.post(f"/v1/groups/{gid}/expenses", json={
        "description": "Hotel", "amount_paise": 60000, "split_method": "exact",
        "splits": [{"member_id": me, "value": 20000}, {"member_id": ids["Ravi"], "value": 20000},
                   {"member_id": ids["Meena"], "value": 20000}],
        "payers": [{"member_id": me, "amount_paise": 30000}, {"member_id": ids["Meena"], "amount_paise": 30000}]})
    assert r.status_code == 201, r.text

    b = user.get(f"/v1/groups/{gid}/balances").json()
    net = {m["display_name"]: m["net_paise"] for m in b["members"]}
    # me: paid 10000+30000, owed 3334+20000 ; Ravi: paid 30000, owed 3333+20000+20000
    # Meena: paid 30000, owed 3333+10000+20000
    assert net == {next(m["display_name"] for m in b["members"] if m["is_me"]): 16666, "Ravi": -13333, "Meena": -3333}
    assert sum(net.values()) == 0
    assert b["simplified"] is True and len(b["transfers"]) == 2
    raw = user.get(f"/v1/groups/{gid}/balances?simplify=false").json()
    assert raw["simplified"] is False
    assert sum(t["amount_paise"] for t in raw["transfers"]) >= sum(t["amount_paise"] for t in b["transfers"])

    # partial settlement: Ravi pays me 10000
    r = user.post(f"/v1/groups/{gid}/settlements", json={"from_member_id": ids["Ravi"], "to_member_id": me,
                                                        "amount_paise": 10000})
    assert r.status_code == 201
    b = user.get(f"/v1/groups/{gid}/balances").json()
    assert b["my_net_paise"] == 6666
    assert {m["display_name"]: m["net_paise"] for m in b["members"]}["Ravi"] == -3333
    # can't remove Ravi while he owes
    r = user.delete(f"/v1/groups/{gid}/members/{ids['Ravi']}")
    assert r.status_code == 409 and r.json()["error"]["details"]["balance_paise"] == -3333

    rep = user.get(f"/v1/groups/{gid}/report").json()
    assert rep["total_spend_paise"] == 100000 and rep["expense_count"] == 3 and rep["settlement_paise"] == 10000
    assert {c["label"] for c in rep["by_category"]} == {"Food", "Uncategorized"}
    csv_r = user.get(f"/v1/groups/{gid}/export")
    assert csv_r.status_code == 200 and csv_r.headers["content-type"].startswith("text/csv")
    lines = csv_r.text.strip().splitlines()
    assert lines[0].startswith("date,type,description") and "Ravi paid" in lines[0]
    assert any(",payment," in ln for ln in lines) and lines[-1].startswith("balance,")

    acts = user.get(f"/v1/groups/{gid}/activity").json()
    actions = [a["action"] for a in acts["items"]]
    assert actions[0] == "settlement_added" and actions[-1] == "group_created"
    assert actions.count("expense_added") == 3


def test_invites_roles_confirmations_and_disputes(make_user, client):
    owner, friend, stranger = make_user(), make_user(), make_user()
    g = mk_group(owner, name="Flat 4B", type="roommates", members=[{"display_name": "Sagar"}])
    gid, ids = g["id"], members_by_name(g)
    # members cannot create invites; strangers cannot preview a bad token
    inv = owner.post(f"/v1/groups/{gid}/invites", json={"member_id": ids["Sagar"]}).json()
    prev = friend.get(f"/v1/groups/invites/{inv['token']}")
    assert prev.status_code == 200 and prev.json()["member_name"] == "Sagar" and prev.json()["already_member"] is False
    assert friend.get("/v1/groups/invites/AAAAAAAAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB").status_code == 404
    page = client.get(f"/j/{inv['token']}")
    assert page.status_code == 200 and "Open in MoneyTrack" in page.text and "Flat 4B" not in page.text
    assert client.get("/j/not-a-token").status_code == 404

    joined = friend.post("/v1/groups/join", json={"token": inv["token"]})
    assert joined.status_code == 200
    jg = joined.json()
    assert jg["my_member_id"] == ids["Sagar"] and jg["my_role"] == "member"
    assert any(m["is_registered"] and m["display_name"] == "Sagar" for m in jg["members"])
    # single-use for bound invites
    assert stranger.post("/v1/groups/join", json={"token": inv["token"]}).status_code == 409
    assert stranger.get(f"/v1/groups/{gid}").status_code == 404

    # member permissions
    assert friend.post(f"/v1/groups/{gid}/invites", json={}).status_code == 403
    assert friend.patch(f"/v1/groups/{gid}", json={"name": "x"}).status_code == 403
    assert friend.post(f"/v1/groups/{gid}/members", json={"display_name": "X"}).status_code == 403
    assert friend.delete(f"/v1/groups/{gid}/members/{g['my_member_id']}").status_code == 403

    # owner adds an expense -> friend must confirm
    e = owner.post(f"/v1/groups/{gid}/expenses", json={"description": "Electricity", "amount_paise": 240000}).json()
    assert e["status"] == "pending"
    fe = friend.get(f"/v1/groups/{gid}/expenses/{e['id']}").json()
    assert fe["my_confirmation"] == "pending" and fe["can_edit"] is False and fe["my_owed_paise"] == 120000
    assert friend.get(f"/v1/groups/{gid}").json()["pending_confirmation_count"] == 1
    # friend cannot edit/delete owner's expense
    assert friend.patch(f"/v1/groups/{gid}/expenses/{e['id']}", json={"amount_paise": 1}).status_code == 403
    assert friend.delete(f"/v1/groups/{gid}/expenses/{e['id']}").status_code == 403
    # owner's own part needs no confirmation
    assert owner.post(f"/v1/groups/{gid}/expenses/{e['id']}/confirm").status_code == 400
    # dispute -> correction -> confirm
    d = friend.post(f"/v1/groups/{gid}/expenses/{e['id']}/dispute", json={"reason": "Bill was 2,000"})
    assert d.status_code == 200 and d.json()["status"] == "disputed"
    fixed = owner.patch(f"/v1/groups/{gid}/expenses/{e['id']}", json={"amount_paise": 200000})
    assert fixed.status_code == 200, fixed.text
    fixed = fixed.json()
    assert fixed["status"] == "pending" and [p["owed_paise"] for p in fixed["parts"]] == [100000, 100000]
    c = friend.post(f"/v1/groups/{gid}/expenses/{e['id']}/confirm")
    assert c.json()["status"] == "confirmed"
    acts = [a["action"] for a in owner.get(f"/v1/groups/{gid}/activity").json()["items"]]
    assert acts[:4] == ["expense_confirmed", "expense_updated", "expense_disputed", "expense_added"]
    upd = next(a for a in owner.get(f"/v1/groups/{gid}/activity").json()["items"] if a["action"] == "expense_updated")
    assert upd["details"]["before"]["amount_paise"] == 240000 and upd["details"]["after"]["amount_paise"] == 200000

    # friend adds own expense (members can add) and can edit it
    fe2 = friend.post(f"/v1/groups/{gid}/expenses", json={"description": "Milk", "amount_paise": 6000})
    assert fe2.status_code == 201 and fe2.json()["can_edit"] is True
    assert friend.patch(f"/v1/groups/{gid}/expenses/{fe2.json()['id']}", json={"description": "Milk + eggs"}).status_code == 200
    # friend may record a payment they are part of, but not between others
    me_owner = g["my_member_id"]
    assert friend.post(f"/v1/groups/{gid}/settlements", json={
        "from_member_id": ids["Sagar"], "to_member_id": me_owner, "amount_paise": 50000}).status_code == 201
    extra = owner.post(f"/v1/groups/{gid}/members", json={"display_name": "Guest"}).json()
    assert friend.post(f"/v1/groups/{gid}/settlements", json={
        "from_member_id": extra["id"], "to_member_id": me_owner, "amount_paise": 100}).status_code == 403
    # roles: only owner promotes
    assert owner.patch(f"/v1/groups/{gid}/members/{ids['Sagar']}", json={"role": "admin"}).json()["members"][1]["role"] == "admin"
    assert friend.post(f"/v1/groups/{gid}/invites", json={}).status_code == 201  # admin can invite
    assert friend.post(f"/v1/groups/{gid}/invites", json={"role": "admin"}).status_code == 403
    # open invite: a third person joins as a new member
    open_inv = owner.post(f"/v1/groups/{gid}/invites", json={}).json()
    s = stranger.post("/v1/groups/join", json={"token": open_inv["token"]})
    assert s.status_code == 200 and s.json()["member_count"] == 4
    # joining twice is idempotent
    assert stranger.post("/v1/groups/join", json={"token": open_inv["token"]}).status_code == 200


def test_linked_transaction_counts_only_my_share(user):
    """E03: a ₹3,000 dinner I paid, split 3 ways, counts as ₹1,000 of my spending."""
    food = next(c for c in user.get("/v1/categories").json()["items"] if c["name"] == "Food")
    tx = user.post("/v1/transactions", json={"amount_paise": 300000, "direction": "out", "kind": "expense",
                                             "category_id": food["id"], "occurred_at": DEC(4)}).json()
    other = user.post("/v1/transactions", json={"amount_paise": 50000, "direction": "out", "kind": "expense",
                                                "occurred_at": DEC(4)}).json()
    before = user.get("/v1/dashboard?month=2026-12").json()
    assert before["expense_paise"] == 350000
    budget = user.post("/v1/budgets", json={"name": "Food", "period": "monthly", "category_id": food["id"],
                                            "limit_paise": 500000}).json()

    g = mk_group(user, members=[{"display_name": "Ravi"}, {"display_name": "Meena"}])
    gid = g["id"]
    r = user.post(f"/v1/groups/{gid}/expenses", json={"description": "Dinner", "transaction_id": tx["id"]})
    assert r.status_code == 201, r.text
    e = r.json()
    assert e["amount_paise"] == 300000 and e["transaction_id"] == tx["id"] and e["category_name"] == "Food"
    assert e["my_paid_paise"] == 300000 and e["my_owed_paise"] == 100000
    # linking twice is a conflict; foreign transactions are 404; payers cannot be overridden
    assert user.post(f"/v1/groups/{gid}/expenses", json={"description": "x", "transaction_id": tx["id"]}).status_code == 409
    assert user.post(f"/v1/groups/{gid}/expenses", json={
        "description": "x", "transaction_id": other["id"], "amount_paise": 60000}).status_code == 422

    dash = user.get("/v1/dashboard?month=2026-12").json()
    assert dash["expense_paise"] == 150000  # 1,000 share + 500 unlinked
    assert dash["top_categories"][0]["total_paise"] == 100000
    rep = user.get("/v1/reports?from=2026-12-01&to=2026-12-31&group_by=category").json()
    assert rep["expense_paise"] == 150000
    assert user.get("/v1/budgets").json()["items"][0]["spent_paise"] == 100000 and budget
    day = next(d for d in dash["daily_spend"] if d["date"] == "2026-12-04")
    assert day["total_paise"] == 150000
    # partial link: ₹200 of the ₹500 txn shared with Ravi equally -> personal = 500 - 200 + 100 = 400
    ids = members_by_name(g)
    r = user.post(f"/v1/groups/{gid}/expenses", json={
        "description": "Snacks", "transaction_id": other["id"], "amount_paise": 20000,
        "splits": [{"member_id": g["my_member_id"]}, {"member_id": ids["Ravi"]}]})
    assert r.status_code == 201, r.text
    assert user.get("/v1/dashboard?month=2026-12").json()["expense_paise"] == 140000
    # deleting the group expense restores the full amount
    assert user.delete(f"/v1/groups/{gid}/expenses/{e['id']}").status_code == 204
    assert user.get("/v1/dashboard?month=2026-12").json()["expense_paise"] == 340000


def test_household_shared_budget_and_privacy(make_user):
    mom, kid = make_user(), make_user()
    g = mk_group(mom, name="Home", type="family", monthly_budget_paise=5000000, members=[{"display_name": "Kid"}])
    gid = g["id"]
    join(mom, kid, gid, members_by_name(g)["Kid"])
    kt = kid.post("/v1/transactions", json={"amount_paise": 80000, "direction": "out", "kind": "expense",
                                           "note": "secret gift for mom", "occurred_at": DEC(5)}).json()
    private = kid.post("/v1/transactions", json={"amount_paise": 99900, "direction": "out", "kind": "expense",
                                                "occurred_at": DEC(5)}).json()
    # mom cannot share kid's transaction
    assert mom.post(f"/v1/groups/{gid}/shared-transactions", json={"transaction_id": kt["id"]}).status_code == 404
    r = kid.post(f"/v1/groups/{gid}/shared-transactions", json={"transaction_id": kt["id"]})
    assert r.status_code == 201, r.text
    mom.post(f"/v1/groups/{gid}/expenses", json={"description": "Groceries", "amount_paise": 300000,
                                                "occurred_at": DEC(6)})
    h = mom.get(f"/v1/groups/{gid}/household?month=2026-12").json()
    assert h["budget_paise"] == 5000000 and h["spent_paise"] == 380000 and h["remaining_paise"] == 4620000
    assert len(h["items"]) == 1
    item = h["items"][0]
    assert item["amount_paise"] == 80000 and item["note"] is None and item["transaction_id"] is None
    assert item["is_mine"] is False and item["member_name"] == "Kid"
    assert all(i["amount_paise"] != private["amount_paise"] for i in h["items"])
    # note visible only when the sharer opts in
    kid.post(f"/v1/groups/{gid}/shared-transactions", json={"transaction_id": kt["id"], "include_note": True})
    assert mom.get(f"/v1/groups/{gid}/household?month=2026-12").json()["items"][0]["note"] == "secret gift for mom"
    # unshare
    assert mom.delete(f"/v1/groups/{gid}/shared-transactions/{kt['id']}").status_code == 404
    assert kid.delete(f"/v1/groups/{gid}/shared-transactions/{kt['id']}").status_code == 204
    assert mom.get(f"/v1/groups/{gid}/household?month=2026-12").json()["items"] == []
    # non-family groups have no household mode
    trip = mk_group(mom)
    assert mom.get(f"/v1/groups/{trip['id']}/household").status_code == 400


def test_shared_ledger_with_person(make_user):
    me, sagar = make_user(), make_user()
    p = me.post("/v1/persons", json={"display_name": "Sagar"}).json()
    r = me.post("/v1/groups/shared-ledger", json={"person_id": p["id"]})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["created"] is True and body["group"]["member_count"] == 2
    assert body["group"]["person_id"] == p["id"] and body["invite"]["member_name"] == "Sagar"
    again = me.post("/v1/groups/shared-ledger", json={"person_id": p["id"]}).json()
    assert again["created"] is False and again["group"]["id"] == body["group"]["id"]
    # another user's person is 404
    assert sagar.post("/v1/groups/shared-ledger", json={"person_id": p["id"]}).status_code == 404
    j = sagar.post("/v1/groups/join", json={"token": again["invite"]["token"]})
    assert j.status_code == 200 and j.json()["person_id"] is None  # Sagar never sees my Person id
    assert me.post("/v1/groups/shared-ledger", json={"person_id": p["id"]}).status_code == 409


def test_member_leave_and_remove(make_user):
    a, b = make_user(), make_user()
    g = mk_group(a, members=[{"display_name": "Temp"}])
    gid = g["id"]
    temp = members_by_name(g)["Temp"]
    r = a.delete(f"/v1/groups/{gid}/members/{temp}")
    assert r.status_code == 200 and r.json()["member_count"] == 1
    assert a.delete(f"/v1/groups/{gid}/members/{g['my_member_id']}").status_code == 400  # owner can't leave
    join(a, b, gid)
    bm = next(m["id"] for m in b.get(f"/v1/groups/{gid}").json()["members"] if m["is_me"])
    assert b.delete(f"/v1/groups/{gid}/members/{bm}").status_code == 204
    assert b.get(f"/v1/groups/{gid}").status_code == 404
