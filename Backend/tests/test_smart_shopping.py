"""Smart Shopping upgrade over the API: price priority (receipt > store > offer > manual > MRP estimate),
item and bill offers (confirmation, no double discount, one coupon), scanning the full bill into a cart,
planned vs actual ("saved" only when backed up), and payment linking without a duplicate expense."""

import uuid

from tests.test_carts import expense, item, put_cart, ts


def test_scenario5_price_priority_and_estimate(user):
    rice = item("Rice", price=50000)
    milk = item("Milk packet", price=3000, qty=2000)
    cid, r = put_cart(user, items=[rice, milk], entry_mode="voice")
    assert r.status_code == 201, r.text
    c = r.json()
    assert c["estimated_total_paise"] == 56000 and c["entry_mode"] == "voice"
    assert c["totals"]["is_estimate"] is False and c["bill_check"] is None
    # shampoo: printed MRP 350 only -> counted as an estimate, no savings
    sh = item("Shampoo", price=None, mrp_paise=35000, when=2)
    c = put_cart(user, cid, when=2, items=[sh])[1].json()
    assert c["estimated_total_paise"] == 91000
    assert c["totals"]["is_estimate"] is True and c["totals"]["estimate_paise"] == 35000
    assert c["totals"]["savings_vs_mrp_paise"] == 0
    line = next(i for i in c["items"] if i["name"] == "Shampoo")
    assert line["estimate"] is True and line["effective_price_source"] == "mrp"
    # the store's selling price 280 is confirmed -> 280 is used, saving 70 vs MRP
    sh.update(unit_price_paise=28000, price_source="store", client_updated_at=ts(3))
    c = put_cart(user, cid, when=3, items=[sh])[1].json()
    assert c["estimated_total_paise"] == 84000
    assert c["totals"]["is_estimate"] is False and c["totals"]["savings_vs_mrp_paise"] == 7000


def test_item_offers_need_confirmation_and_never_stack(user):
    chips = item("Lays", price=2000, qty=2000, offer={"kind": "buy_get", "buy": 1, "get": 1})
    cid, r = put_cart(user, items=[chips])
    c = r.json()
    assert c["estimated_total_paise"] == 4000 and c["totals"]["needs_confirm_count"] == 1
    chips.update(offer={"id": "lays-bogo", "kind": "buy_get", "buy": 1, "get": 1, "confirmed": True},
                 client_updated_at=ts(2))
    c = put_cart(user, cid, when=2, items=[chips],
                 bill_offers=[{"id": "lays-bogo", "kind": "bill_flat", "paise": 2000, "confirmed": True}])[1].json()
    assert c["estimated_total_paise"] == 2000  # one free, and the same offer is not applied again on the bill
    assert c["totals"]["bill_offers"][0]["status"] == "duplicate"
    # an offer plus a typed discount on the same item is refused
    bad = item("Soap", price=5000, discount_bps=1000, offer={"kind": "percent", "bps": 1000, "confirmed": True})
    r = put_cart(user, cid, when=3, items=[bad])[1]
    assert r.status_code == 422


def test_bill_offers_rules(user):
    offers = [{"kind": "bill_percent", "bps": 1000, "confirmed": True},
              {"kind": "coupon", "code": "SAVE50", "paise": 5000, "min_bill_paise": 5000, "confirmed": True},
              {"kind": "coupon", "code": "OTHER", "paise": 100, "confirmed": True},
              {"kind": "membership", "bps": 500}]
    cid, r = put_cart(user, items=[item(price=10000)], bill_offers=offers)
    c = r.json()
    assert c["estimated_total_paise"] == 4000
    assert [b["status"] for b in c["totals"]["bill_offers"]] == ["applied", "applied", "one_coupon_only",
                                                                 "needs_confirm"]
    r = put_cart(user, cid, when=5, bill_offers=[{"kind": "coupon", "code": " ", "paise": 1, "confirmed": True}])[1]
    assert r.status_code == 422


def _bill(items, total, **kw):
    body = {"bill_total_paise": total, "store_name": "Ratnadeep", "bill_date": "2026-12-10", "tax_paise": 0,
            "items": items, "client_updated_at": ts(30)}
    body.update(kw)
    return body


def test_apply_bill_completes_cart_and_saves_only_with_receipt(user):
    rice = item("Sona Masoori Rice 5kg", price=50000)
    milk = item("Milk packet", price=3000, qty=2000)
    cid, _ = put_cart(user, items=[rice, milk])
    new_id = str(uuid.uuid4())
    lines = [{"name": "SONA MASOORI RICE 5KG", "amount_paise": 48000, "qty_milli": 1000},
             {"cart_item_id": milk["id"], "name": "MILK 500ML", "amount_paise": 6000, "qty_milli": 2000},
             {"id": new_id, "name": "Shampoo", "amount_paise": 28000, "mrp_paise": 35000, "unit_price_paise": 28000}]
    r = user.post(f"/v1/carts/{cid}/apply-bill", json=_bill(lines, 82000))
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["matched"] == 2 and out["added"] == 1
    c = out["cart"]
    assert c["estimated_total_paise"] == 82000 and c["bill_total_paise"] == 82000
    assert c["totals"]["receipt_line_count"] == 3
    rice_out = next(i for i in c["items"] if i["id"] == rice["id"])
    assert rice_out["receipt_total_paise"] == 48000 and rice_out["effective_price_source"] == "receipt"
    # planned = 500 + 60 + 280 (new line's bill price) = 840; actual 820 -> "saved" (bill lines back it up)
    assert out["bill_check"] == {"planned_paise": 84000, "actual_paise": 82000, "difference_paise": -2000,
                                 "kind": "saved", "planned_is_estimate": False}
    # replay is idempotent: nothing added twice
    again = user.post(f"/v1/carts/{cid}/apply-bill", json=_bill(lines, 82000)).json()
    assert again["added"] == 0 and len(again["cart"]["items"]) == 3
    assert again["cart"]["estimated_total_paise"] == 82000


def test_difference_without_backing_is_not_called_savings(user):
    cid, r = put_cart(user, items=[item(price=10000)])
    assert user.post(f"/v1/carts/{cid}/reconcile", json={"bill_total_paise": 9000}).status_code == 200
    c = user.get(f"/v1/carts/{cid}").json()
    assert c["bill_check"]["difference_paise"] == -1000 and c["bill_check"]["kind"] == "less"


def test_bill_scan_after_payment_links_without_duplicate_expense(user):
    ev = {"event_key": "shop-ev-1", "source": "notification", "app_source": "phonepe", "amount_paise": 82000,
          "direction": "out", "counterparty_raw": "RATNADEEP", "occurred_at": ts(25), "parser_version": "1"}
    captured = user.post("/v1/events/batch", json={"events": [ev]}).json()["transactions"][0]
    before = expense(user)
    # a cart created from the bill alone (Scan the full bill)
    cid, r = put_cart(user, items=[], entry_mode="bill")
    assert r.status_code == 201
    lines = [{"name": "Rice", "amount_paise": 50000}, {"name": "Oil 1L", "amount_paise": 32000}]
    c = user.post(f"/v1/carts/{cid}/apply-bill", json=_bill(lines, 82000)).json()["cart"]
    assert c["estimated_total_paise"] == 82000 and len(c["items"]) == 2
    cands = user.get(f"/v1/carts/{cid}/payment-candidates", params={"amount_paise": 82000}).json()["items"]
    assert cands[0]["transaction_id"] == captured["id"]
    # recording a new payment instead is stopped by the duplicate check
    r = user.post(f"/v1/carts/{cid}/complete", json={"mode": "record", "amount_paise": 82000,
                                                     "occurred_at": ts(26)})
    assert r.status_code == 409 and r.json()["error"]["code"] == "possible_duplicate"
    r = user.post(f"/v1/carts/{cid}/complete", json={"mode": "link", "transaction_id": captured["id"]})
    assert r.status_code == 200 and expense(user) == before
    # history uses the bill's prices
    hist = user.get("/v1/carts/history/products", params={"q": "Oil"}).json()["items"]
    assert hist and hist[0]["last_price_paise"] == 32000


def test_apply_bill_validation(user):
    cid, _ = put_cart(user, items=[item()])
    r = user.post(f"/v1/carts/{cid}/apply-bill",
                  json=_bill([{"cart_item_id": str(uuid.uuid4()), "name": "x", "amount_paise": 1}], 1))
    assert r.status_code == 404
    r = user.post(f"/v1/carts/{cid}/apply-bill",
                  json=_bill([{"name": "Loose", "amount_paise": 100, "qty_milli": 1500}], 100))
    assert r.status_code == 422
    user.post(f"/v1/carts/{cid}/cancel")
    assert user.post(f"/v1/carts/{cid}/apply-bill", json=_bill([], 100)).status_code == 409
