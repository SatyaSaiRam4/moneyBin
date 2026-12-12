"""Smart Cart: idempotent sync, soft delete + undo, money rules over the API, ownership, payment linking,
duplicate-expense prevention, never-an-expense, price history, Open Food Facts proxy (mocked: no network),
bill reconciliation, export / restore / purge."""

import json
import uuid
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from sqlalchemy import delete

from app.models import Product
from app.routers.carts import compare_bill
from app.services import barcodes, portability, product_lookup
from connections import SessionLocal

T0 = datetime(2026, 12, 10, 10, 0, tzinfo=timezone.utc)


def ts(minutes=0, seconds=0):
    return (T0 + timedelta(minutes=minutes, seconds=seconds)).isoformat().replace("+00:00", "Z")


def item(name="Amul Butter 100g", price=5600, qty=1000, unit="pc", when=1, **kw):
    body = {"id": kw.pop("id", str(uuid.uuid4())), "name": name, "unit": unit, "qty_milli": qty,
            "unit_price_paise": price, "client_updated_at": ts(when)}
    body.update(kw)
    return body


def put_cart(u, cart_id=None, when=0, items=None, **kw):
    cart_id = cart_id or str(uuid.uuid4())
    body = {"store_name": "Ratnadeep", "budget_paise": 200000, "warn_percent": 80, "client_updated_at": ts(when),
            "started_at": ts(0)}
    body.update(kw)
    if items is not None:
        body["items"] = items
    return cart_id, u.put(f"/v1/carts/{cart_id}", json=body)


@pytest.fixture
def off(monkeypatch):
    """Mock Open Food Facts. Tests set ``off.responses[barcode]``; every call is recorded. No network."""
    class Off:
        responses: dict = {}
        calls: list = []

    o = Off()
    o.responses, o.calls = {}, []

    def handler(request: httpx.Request):
        code = request.url.path.rsplit("/", 1)[-1].removesuffix(".json")
        o.calls.append({"code": code, "ua": request.headers.get("user-agent"), "url": str(request.url),
                        "headers": dict(request.headers)})
        r = o.responses.get(code)
        if r is None:
            return httpx.Response(200, json={"status": 0, "status_verbose": "product not found"})
        if isinstance(r, Exception):
            raise r
        if isinstance(r, httpx.Response):
            return r
        return httpx.Response(200, json=r)

    product_lookup.set_transport(httpx.MockTransport(handler))
    monkeypatch.setenv("PRODUCT_LOOKUP_ENABLED", "true")
    yield o
    product_lookup.set_transport(None)


def clear_products(*codes):
    with SessionLocal() as db:
        db.execute(delete(Product).where(Product.barcode.in_(codes)))
        db.commit()


# ---------------- pure helpers ----------------
def test_barcode_validation():
    assert barcodes.check_digit_ok("4006381333931")          # EAN-13
    assert not barcodes.check_digit_ok("4006381333932")
    assert barcodes.check_digit_ok("8901063010031")          # Indian EAN-13 (890 prefix)
    assert barcodes.check_digit_ok("96385074")               # EAN-8
    assert barcodes.check_digit_ok("036000291452")           # UPC-A
    assert barcodes.expand_upce("04252614") == "042100005264"  # UPC-E, last digit 4 rule... see app tests
    assert barcodes.expand_upce("01234565") == "012345000065"
    assert barcodes.normalize_gtin("036000291452") == "0036000291452"
    assert barcodes.normalize_gtin("01234565", "upc_e") == "0012345000065"
    assert barcodes.normalize_gtin("96385074") == "96385074"
    assert barcodes.normalize_gtin("00012345600012") == "0012345600012"  # GTIN-14 with leading 0
    for bad in ("", "abc", "4006381333932", "12345", "https://x.test", "8901063010031 ; drop", "1" * 20):
        assert barcodes.normalize_gtin(bad) is None


def test_off_parsing_is_strict():
    info = product_lookup.parse_off("8901063010031", {"status": 1, "product": {
        "product_name": "  Parle-G\x00 Gold \n Biscuits ", "brands": "Parle, Parle Products",
        "quantity": "1 kg", "image_front_small_url": "http://images.openfoodfacts.org/x.jpg",
        "price": 9999, "prices": [{"price": 10}]}})
    assert info.found and info.name == "Parle-G Gold Biscuits" and info.brand == "Parle"
    assert info.image_url is None  # not https -> dropped
    assert not hasattr(info, "price")
    assert product_lookup.clean_image("https://static.openfoodfacts.org/a.jpg")
    assert product_lookup.clean_image("https://evil.example/openfoodfacts.org.jpg") is None
    assert product_lookup.clean_image("https://openfoodfacts.org.evil.example/a.jpg") is None
    assert not product_lookup.parse_off("1", {"status": 0}).found
    assert not product_lookup.parse_off("1", {"status": 1, "product": {"brands": "x"}}).found  # no name
    with pytest.raises(product_lookup.LookupUnavailable):
        product_lookup.parse_off("1", ["not", "an", "object"])


def test_compare_bill_matching():
    cart = [{"id": "a", "name": "Amul Butter 100g", "line_total_paise": 5600},
            {"id": "b", "name": "Tomato", "line_total_paise": 3000},
            {"id": "c", "name": "Surf Excel 1kg", "line_total_paise": 14000}]
    bill = [{"name": "AMUL BUTTER 100G", "amount_paise": 5800}, {"name": "SURF EXCEL EASY WASH 1KG",
                                                                "amount_paise": 14000},
            {"name": "CARRY BAG", "amount_paise": 500}]
    r = compare_bill(cart, bill)
    assert {(m["cart_item_id"], m["difference_paise"]) for m in r["matched"]} == {("a", 200), ("c", 0)}
    assert [c["cart_item_id"] for c in r["only_in_cart"]] == ["b"]
    assert [b["name"] for b in r["only_on_bill"]] == ["CARRY BAG"]


# ---------------- sync ----------------
def test_create_with_items_totals_and_idempotent_replay(user):
    items = [item("Amul Butter 100g", 5600, 2000, mrp_paise=5800, barcode="8901262150019", barcode_format="ean_13"),
             item("Tomato", 4000, 750, unit="kg"),
             item("Unknown snack", None),  # price unknown: listed, adds nothing
             item("Detergent", 10000, gst_bps=1800, tax_inclusive=False)]
    cid, r = put_cart(user, items=items)
    assert r.status_code == 201, r.text
    c = r.json()
    t = c["totals"]
    assert (t["total_paise"], t["unpriced_count"], t["piece_count"], t["weighted_count"]) == (11200 + 3000 + 11800, 1, 4, 1)
    assert c["estimated_total_paise"] == 26000 and c["item_count"] == 4 and c["version"] == 1
    assert t["budget_state"] == "ok" and t["remaining_budget_paise"] == 200000 - 26000
    assert t["savings_vs_mrp_paise"] == 400
    # exact replay (offline retry) -> nothing changes, same version
    _, again = put_cart(user, cid, items=items)
    assert again.status_code == 200 and again.json()["version"] == 1
    assert again.json()["estimated_total_paise"] == 26000
    assert len(user.get(f"/v1/carts/{cid}").json()["items"]) == 4


def test_last_writer_wins_and_out_of_order_replays(user):
    iid = str(uuid.uuid4())
    cid, r = put_cart(user, items=[item(id=iid, price=1000, when=5)])
    assert r.json()["estimated_total_paise"] == 1000
    # newer edit (qty 3)
    r = user.put(f"/v1/carts/{cid}/items/{iid}", json=item(id=iid, price=1000, qty=3000, when=10))
    assert r.status_code == 200 and r.json()["applied"] and r.json()["cart"]["estimated_total_paise"] == 3000
    # an older edit arriving late is ignored
    r = user.put(f"/v1/carts/{cid}/items/{iid}", json=item(id=iid, price=1000, qty=2000, when=7))
    assert r.status_code == 200 and not r.json()["applied"]
    assert r.json()["cart"]["estimated_total_paise"] == 3000
    # stale cart header ignored, newer applied
    put_cart(user, cid, when=-5, store_name="Old name")
    assert user.get(f"/v1/carts/{cid}").json()["store_name"] == "Ratnadeep"
    put_cart(user, cid, when=20, store_name="DMart", budget_paise=3300, warn_percent=90)
    c = user.get(f"/v1/carts/{cid}").json()
    assert c["store_name"] == "DMart" and c["totals"]["budget_state"] == "warning"  # 3000 >= 90% of 3300


def test_delete_and_undo(user):
    a, b = str(uuid.uuid4()), str(uuid.uuid4())
    cid, _ = put_cart(user, items=[item(id=a, price=1000), item(id=b, price=2500)])
    r = user.delete(f"/v1/carts/{cid}/items/{a}")
    assert r.status_code == 200 and r.json()["item"]["deleted"] is True
    assert r.json()["cart"]["estimated_total_paise"] == 2500
    assert [i["id"] for i in user.get(f"/v1/carts/{cid}").json()["items"]] == [b]
    assert len(user.get(f"/v1/carts/{cid}", params={"include_deleted": True}).json()["items"]) == 2
    # undo = upsert again with deleted=false and a newer timestamp
    later = (datetime.now(timezone.utc) + timedelta(seconds=5)).isoformat()
    r = user.put(f"/v1/carts/{cid}/items/{a}", json=item(id=a, price=1000) | {"client_updated_at": later})
    assert r.json()["applied"] and r.json()["cart"]["estimated_total_paise"] == 3500
    # soft delete through the batch sync too
    later2 = (datetime.now(timezone.utc) + timedelta(seconds=9)).isoformat()
    _, r = put_cart(user, cid, items=[item(id=b, price=2500, deleted=True) | {"client_updated_at": later2}])
    assert r.json()["estimated_total_paise"] == 1000
    assert user.delete(f"/v1/carts/{cid}/items/{uuid.uuid4()}").status_code == 404


@pytest.mark.parametrize("bad", [
    {"unit_price_paise": "45"}, {"unit_price_paise": 45.5}, {"qty_milli": 1500}, {"qty_milli": 0},
    {"unit": "box"}, {"discount_paise": 10, "discount_bps": 10}, {"gst_bps": 3000},
    {"tax_inclusive": False}, {"name": ""}, {"unit_price_paise": -1}, {"barcode_format": "pdf417"},
])
def test_item_validation(user, bad):
    cid, _ = put_cart(user)
    iid = str(uuid.uuid4())
    r = user.put(f"/v1/carts/{cid}/items/{iid}", json=item(id=iid) | bad)
    assert r.status_code == 422, (bad, r.text)


def test_cart_validation(user):
    cid = str(uuid.uuid4())
    base = {"client_updated_at": ts()}
    assert user.put(f"/v1/carts/{cid}", json=base | {"budget_paise": 0}).status_code == 422
    assert user.put(f"/v1/carts/{cid}", json=base | {"warn_percent": 40}).status_code == 422
    assert user.put(f"/v1/carts/{cid}", json=base | {"currency": "rupees"}).status_code == 422
    assert user.put(f"/v1/carts/{cid}", json={}).status_code == 422
    assert user.put("/v1/carts/not-a-uuid", json=base).status_code == 422
    dup = str(uuid.uuid4())
    r = user.put(f"/v1/carts/{cid}", json=base | {"items": [item(id=dup), item(id=dup)]})
    assert r.status_code == 422


def test_cross_user_access_is_404(make_user):
    a, b = make_user(), make_user()
    iid = str(uuid.uuid4())
    cid, _ = put_cart(a, items=[item(id=iid)])
    tx = a.post("/v1/transactions", json={"amount_paise": 5600, "direction": "out", "occurred_at": ts(30)}).json()
    assert b.get(f"/v1/carts/{cid}").status_code == 404
    assert b.put(f"/v1/carts/{cid}", json={"client_updated_at": ts(99), "store_name": "hijack"}).status_code == 404
    assert b.put(f"/v1/carts/{cid}/items/{iid}", json=item(id=iid, when=99)).status_code == 404
    assert b.delete(f"/v1/carts/{cid}/items/{iid}").status_code == 404
    assert b.delete(f"/v1/carts/{cid}").status_code == 404
    assert b.post(f"/v1/carts/{cid}/complete", json={"mode": "none"}).status_code == 404
    assert b.get(f"/v1/carts/{cid}/payment-candidates").status_code == 404
    # B's own cart can't steal A's item id or link A's payment
    bcid, r = put_cart(b, items=[item(id=iid, when=99)])
    assert r.status_code == 404
    bcid, _ = put_cart(b, items=[item()])
    r = b.post(f"/v1/carts/{bcid}/complete", json={"mode": "link", "transaction_id": tx["id"]})
    assert r.status_code == 404
    assert b.get("/v1/carts").json()["total"] == 1
    assert a.get(f"/v1/carts/{cid}").json()["store_name"] == "Ratnadeep"


def test_item_in_another_cart_conflicts(user):
    iid = str(uuid.uuid4())
    put_cart(user, items=[item(id=iid)])
    _, r = put_cart(user, items=[item(id=iid, when=50)])
    assert r.status_code == 409


# ---------------- never an expense; payment linking; duplicates ----------------
def expense(u):
    return u.get("/v1/dashboard", params={"month": "2026-12"}).json()["expense_paise"]


def test_unpaid_cart_never_counts_as_expense(user):
    before = expense(user)
    cid, _ = put_cart(user, items=[item(price=99900, qty=5000)])
    assert expense(user) == before
    r = user.post(f"/v1/carts/{cid}/complete", json={"mode": "none"})
    assert r.status_code == 200 and r.json()["status"] == "completed" and r.json()["transaction_id"] is None
    assert expense(user) == before
    assert user.get("/v1/transactions").json()["total"] == 0


def test_link_existing_payment_and_one_cart_per_payment(user):
    # a captured PhonePe payment 20 minutes into the shopping trip
    ev = {"event_key": "cart-ev-1", "source": "notification", "app_source": "phonepe", "amount_paise": 26100,
          "direction": "out", "counterparty_raw": "RATNADEEP SUPERMARKET", "occurred_at": ts(20), "parser_version": "1"}
    tx = user.post("/v1/events/batch", json={"events": [ev]}).json()["transactions"][0]
    far = user.post("/v1/transactions", json={"amount_paise": 26000, "direction": "out",
                                              "occurred_at": ts(-60 * 5)}).json()  # 5 h before the trip
    incoming = user.post("/v1/transactions", json={"amount_paise": 26000, "direction": "in",
                                                   "occurred_at": ts(25)}).json()
    other_amount = user.post("/v1/transactions", json={"amount_paise": 90000, "direction": "out",
                                                       "occurred_at": ts(25)}).json()
    cid, _ = put_cart(user, items=[item(price=26000)])
    cands = user.get(f"/v1/carts/{cid}/payment-candidates").json()
    ids = [c["transaction_id"] for c in cands["items"]]
    assert ids[0] == tx["id"] and cands["items"][0]["amount_diff_paise"] == 100
    assert cands["items"][0]["source"] == "notification"
    assert far["id"] not in ids and incoming["id"] not in ids and other_amount["id"] not in ids
    before = expense(user)
    r = user.post(f"/v1/carts/{cid}/complete", json={"mode": "link", "transaction_id": tx["id"]})
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["status"] == "completed" and c["payment"]["amount_paise"] == 26100
    assert expense(user) == before  # linking adds nothing: the payment was already counted once
    # idempotent replay
    assert user.post(f"/v1/carts/{cid}/complete", json={"mode": "link", "transaction_id": tx["id"]}).status_code == 200
    # a second cart can't claim the same payment, and it no longer appears as a candidate
    cid2, _ = put_cart(user, items=[item(price=26000)])
    assert tx["id"] not in [c["transaction_id"] for c in
                            user.get(f"/v1/carts/{cid2}/payment-candidates").json()["items"]]
    r = user.post(f"/v1/carts/{cid2}/complete", json={"mode": "link", "transaction_id": tx["id"]})
    assert r.status_code == 409
    assert user.post(f"/v1/carts/{cid2}/complete",
                     json={"mode": "link", "transaction_id": incoming["id"]}).status_code == 422
    # unlink + relink
    assert user.delete(f"/v1/carts/{cid}/link").json()["transaction_id"] is None
    r = user.post(f"/v1/carts/{cid}/link", json={"transaction_id": tx["id"]})
    assert r.status_code == 200 and r.json()["transaction_id"] == tx["id"]


def test_record_payment_checks_duplicates_and_counts_once(user):
    ev = {"event_key": "cart-ev-2", "source": "notification", "app_source": "gpay", "amount_paise": 45000,
          "direction": "out", "counterparty_raw": "DMART", "occurred_at": ts(10), "parser_version": "1"}
    captured = user.post("/v1/events/batch", json={"events": [ev]}).json()["transactions"][0]
    cid, _ = put_cart(user, items=[item(price=45000)])
    before = expense(user)
    body = {"mode": "record", "amount_paise": 45000, "occurred_at": ts(15), "client_id": "cart-pay-" + cid[:8]}
    r = user.post(f"/v1/carts/{cid}/complete", json=body)
    assert r.status_code == 409 and r.json()["error"]["code"] == "possible_duplicate"
    assert r.json()["error"]["details"]["candidates"][0]["transaction_id"] == captured["id"]
    assert user.get(f"/v1/carts/{cid}").json()["status"] == "active"
    assert expense(user) == before
    # the user chooses to link it instead -> still counted once
    r = user.post(f"/v1/carts/{cid}/complete", json={"mode": "link", "transaction_id": captured["id"]})
    assert r.status_code == 200 and expense(user) == before

    # a genuinely new cash payment: recorded through the normal path, counted exactly once
    cid2, _ = put_cart(user, items=[item(price=12000)], store_name="Kirana")
    r = user.post(f"/v1/carts/{cid2}/complete", json={"mode": "record", "amount_paise": 12345,
                                                      "occurred_at": ts(200), "client_id": "cart-pay-cash-1"})
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["payment"]["amount_paise"] == 12345 and c["estimated_total_paise"] == 12000
    assert expense(user) == before + 12345
    tx = user.get(f"/v1/transactions/{c['transaction_id']}").json()
    assert tx["kind"] == "purchase" and tx["direction"] == "out" and tx["counterparty_raw"] == "Kirana"
    assert tx["category_name"] == "Groceries"
    # retry of the same request (lost response) -> same payment, no second expense
    r = user.post(f"/v1/carts/{cid2}/complete", json={"mode": "record", "amount_paise": 12345,
                                                      "occurred_at": ts(200), "client_id": "cart-pay-cash-1"})
    assert r.status_code == 200 and r.json()["transaction_id"] == c["transaction_id"]
    assert expense(user) == before + 12345

    # force: user insists two same-amount payments are both real
    cid3, _ = put_cart(user, items=[item(price=12345)])
    r = user.post(f"/v1/carts/{cid3}/complete", json={"mode": "record", "amount_paise": 12345,
                                                      "occurred_at": ts(210)})
    assert r.status_code == 409 and r.json()["error"]["code"] == "possible_duplicate"
    dup = r.json()["error"]["details"]["candidates"][0]
    assert dup["transaction_id"] == c["transaction_id"] and dup["linked_cart_id"] == cid2
    r = user.post(f"/v1/carts/{cid3}/complete", json={"mode": "record", "amount_paise": 12345,
                                                      "occurred_at": ts(210), "force": True})
    assert r.status_code == 200 and expense(user) == before + 2 * 12345


def test_status_transitions(user):
    cid, _ = put_cart(user)
    assert user.post(f"/v1/carts/{cid}/complete", json={"mode": "none"}).status_code == 422  # empty
    put_cart(user, cid, when=1, items=[item()])
    assert user.post(f"/v1/carts/{cid}/cancel").json()["status"] == "cancelled"
    assert user.post(f"/v1/carts/{cid}/complete", json={"mode": "none"}).status_code == 409
    iid = str(uuid.uuid4())
    assert user.put(f"/v1/carts/{cid}/items/{iid}", json=item(id=iid, when=500)).status_code == 409
    assert user.post(f"/v1/carts/{cid}/resume").json()["status"] == "active"
    assert user.get("/v1/carts", params={"status": "active"}).json()["total"] == 1
    assert user.post(f"/v1/carts/{cid}/complete", json={"mode": "none"}).status_code == 200
    assert user.post(f"/v1/carts/{cid}/cancel").status_code == 409
    assert user.post(f"/v1/carts/{cid}/resume").status_code == 409
    # newer edits to a completed cart are refused; stale replays are harmless no-ops
    _, r = put_cart(user, cid, when=10**6, store_name="x")
    assert r.status_code == 409
    _, r = put_cart(user, cid, when=1, items=[item()])
    assert r.status_code == 409  # new item id, newer than nothing -> refused, cart frozen
    assert user.get("/v1/carts", params={"status": "completed"}).json()["total"] == 1
    # offline cancel through PUT
    cid2, _ = put_cart(user, items=[item()])
    _, r = put_cart(user, cid2, when=5, status="cancelled")
    assert r.json()["status"] == "cancelled"
    assert user.delete(f"/v1/carts/{cid2}").status_code == 204
    assert user.get(f"/v1/carts/{cid2}").status_code == 404


# ---------------- price history & remembered products ----------------
def test_price_history_and_your_last_price(user, off):
    code = "8901262150019"
    clear_products(code)
    cid, _ = put_cart(user, items=[item("Amul Butter 100g", 5600, barcode=code, barcode_format="ean_13"),
                                   item("Tomato", 4000, 500, unit="kg"), item("Mystery", None)])
    user.post(f"/v1/carts/{cid}/complete", json={"mode": "none"})
    cid2, _ = put_cart(user, items=[item("Amul Butter 100g", 5800, barcode=code, barcode_format="ean_13")],
                       store_name="DMart")
    user.post(f"/v1/carts/{cid2}/complete", json={"mode": "none"})
    hist = user.get("/v1/carts/history/products").json()["items"]
    butter = next(h for h in hist if h["key"] == "b:" + code)
    assert (butter["times"], butter["last_price_paise"], butter["min_price_paise"], butter["change_paise"]) == \
        (2, 5800, 5600, 200)
    assert butter["last_store"] == "DMart"
    assert {h["key"] for h in hist} == {"b:" + code, "n:tomato"}  # unpriced item has no history
    pts = user.get("/v1/carts/history/price", params={"key": "b:" + code}).json()["points"]
    assert [p["unit_price_paise"] for p in pts] == [5800, 5600]
    # rescan: the user's own last price comes back, clearly separate from public metadata
    r = user.get(f"/v1/products/{code}").json()
    assert r["your_last"]["price_paise"] == 5800 and r["your_last"]["store"] == "DMart"
    mine = user.get("/v1/products/mine").json()["items"]
    assert any(m["barcode"] == code and m["last_price_paise"] == 5800 for m in mine)
    # deleting a cart removes its history rows
    user.delete(f"/v1/carts/{cid2}")
    pts = user.get("/v1/carts/history/price", params={"key": "b:" + code}).json()["points"]
    assert [p["unit_price_paise"] for p in pts] == [5600]


# ---------------- Open Food Facts proxy ----------------
def test_lookup_found_cached_and_never_priced(user, off):
    code = "8901063010031"
    clear_products(code)
    off.responses[code] = {"status": 1, "product": {"product_name": "Parle-G Gold", "brands": "Parle",
                                                     "quantity": "1 kg", "price": 1,
                                                     "image_front_small_url": "https://images.openfoodfacts.org/p.jpg"}}
    r = user.get(f"/v1/products/{code}")
    assert r.status_code == 200, r.text
    p = r.json()
    assert (p["found"], p["name"], p["brand"], p["quantity"], p["lookup"]) == (True, "Parle-G Gold", "Parle", "1 kg", "ok")
    assert p["image_url"].startswith("https://images.openfoodfacts.org/")
    assert "price" not in json.dumps({k: v for k, v in p.items() if k != "your_last"})
    assert p["your_last"] is None
    call = off.calls[0]
    assert call["ua"] == "MoneyTrack/1.0" and "authorization" not in call["headers"]
    assert "x-dev-user" not in call["headers"] and str(user.owner) not in call["url"]
    # second scan served from cache (no network)
    assert user.get(f"/v1/products/{code}").json()["name"] == "Parle-G Gold"
    assert len(off.calls) == 1
    clear_products(code)


def test_lookup_not_found_cached_failures_not(user, off):
    code, down = "4006381333931", "036000291452"
    clear_products(code, "0" + down)
    r = user.get(f"/v1/products/{code}").json()
    assert (r["found"], r["lookup"], r["name"]) == (False, "ok", None)
    user.get(f"/v1/products/{code}")
    assert len(off.calls) == 1  # miss cached
    off.responses["0" + down] = httpx.ConnectTimeout("timed out")
    r = user.get(f"/v1/products/{down}", params={"format": "upc_a"}).json()
    assert r["lookup"] == "unavailable" and r["found"] is False and r["barcode"] == "0" + down
    off.responses["0" + down] = httpx.Response(503)
    assert user.get(f"/v1/products/{down}").json()["lookup"] == "unavailable"
    off.responses["0" + down] = httpx.Response(200, content=b"<html>not json")
    assert user.get(f"/v1/products/{down}").json()["lookup"] == "unavailable"
    assert len(off.calls) == 4  # failures were retried, never cached
    clear_products(code, "0" + down)


def test_lookup_rejects_bad_codes_and_rate_limits(user, off, monkeypatch):
    for bad in ("4006381333932", "abc", "12345", "upi:pay", "1" * 70):
        r = user.get(f"/v1/products/{bad}")
        assert r.status_code == 422, bad
    assert off.calls == []
    from app.security import TokenBucket

    monkeypatch.setattr(product_lookup, "bucket", TokenBucket(2, 60.0))
    code = "96385074"
    clear_products(code)
    assert user.get(f"/v1/products/{code}").status_code == 200
    assert user.get(f"/v1/products/{code}").status_code == 200
    r = user.get(f"/v1/products/{code}")
    assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited"
    clear_products(code)


def test_lookup_disabled(user, off, monkeypatch):
    monkeypatch.setenv("PRODUCT_LOOKUP_ENABLED", "false")
    r = user.get("/v1/products/96385074").json()
    assert r["lookup"] == "disabled" and off.calls == []


# ---------------- bill reconciliation ----------------
def test_reconcile_bill_files_receipt_on_payment(user):
    from tests.test_attachments import jpeg_bytes, upload

    a = str(uuid.uuid4())
    cid, _ = put_cart(user, items=[item("Amul Butter 100g", 5600, id=a), item("Tomato", 4000, 750, unit="kg")])
    tx = user.post("/v1/transactions", json={"amount_paise": 9000, "direction": "out", "occurred_at": ts(20)}).json()
    user.post(f"/v1/carts/{cid}/complete", json={"mode": "link", "transaction_id": tx["id"]})
    att = upload(user, jpeg_bytes(), ocr_json='{"total_paise": 9000}').json()
    r = user.post(f"/v1/carts/{cid}/reconcile", json={
        "bill_total_paise": 9000, "attachment_id": att["id"],
        "items": [{"name": "AMUL BUTTER 100G", "amount_paise": 5800}, {"name": "CARRY BAG", "amount_paise": 200}]})
    assert r.status_code == 200, r.text
    rec = r.json()
    assert rec["estimate_paise"] == 8600 and rec["difference_paise"] == 400
    assert rec["matched"][0]["cart_item_id"] == a and rec["matched"][0]["difference_paise"] == 200
    assert [o["name"] for o in rec["only_on_bill"]] == ["CARRY BAG"]
    assert [o["name"] for o in rec["only_in_cart"]] == ["Tomato"]
    assert user.get(f"/v1/attachments/{att['id']}").json()["transaction_id"] == tx["id"]
    c = user.get(f"/v1/carts/{cid}").json()
    assert c["bill_total_paise"] == 9000 and c["bill_difference_paise"] == 400
    assert c["bill_attachment_id"] == att["id"]


# ---------------- export / restore / purge ----------------
def test_export_restore_and_purge(make_user):
    src, dst = make_user(), make_user()
    cid, _ = put_cart(src, items=[item("Amul Butter 100g", 5600, barcode="8901262150019"), item("Tomato", 4000)])
    tx = src.post("/v1/transactions", json={"amount_paise": 9600, "direction": "out", "occurred_at": ts(5)}).json()
    src.post(f"/v1/carts/{cid}/complete", json={"mode": "link", "transaction_id": tx["id"]})
    doc = src.post("/v1/exports", json={"type": "all", "format": "json"}).json()
    assert doc["counts"]["carts"] == 1 and doc["counts"]["cart_items"] == 2
    assert doc["counts"]["price_history"] == 2 and doc["counts"]["user_products"] == 2
    assert dst.post("/v1/account/restore", json=doc).status_code == 200
    carts = dst.get("/v1/carts").json()["items"]
    assert len(carts) == 1 and carts[0]["id"] != cid and carts[0]["status"] == "completed"
    assert carts[0]["payment"]["amount_paise"] == 9600 and carts[0]["transaction_id"] != tx["id"]
    assert len(dst.get(f"/v1/carts/{carts[0]['id']}").json()["items"]) == 2
    with SessionLocal() as db:
        portability.purge_owner(db, src.owner)
        db.commit()
    assert src.get("/v1/carts").json()["total"] == 0
    assert src.get("/v1/carts/history/products").json()["items"] == []
    assert src.get("/v1/products/mine").json()["items"] == []
