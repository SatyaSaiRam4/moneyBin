"""Smart Cart money rules: driven by the vectors shared with the app's jest suite (cartMath.test.ts)."""

import json
import os

import pytest

from app.services import cart_math as cm

VECTORS = json.load(open(os.path.join(os.path.dirname(__file__), "fixtures", "cart_vectors.json"), encoding="utf-8"))


@pytest.mark.parametrize("vec", VECTORS["lines"], ids=[v["name"] for v in VECTORS["lines"]])
def test_line_vectors(vec):
    assert cm.line(vec["in"]).as_dict() == vec["out"]


@pytest.mark.parametrize("vec", VECTORS["invalid"], ids=[v["name"] for v in VECTORS["invalid"]])
def test_invalid_vectors(vec):
    with pytest.raises(cm.CartMathError):
        cm.line(vec["in"])


@pytest.mark.parametrize("vec", VECTORS["carts"], ids=[v["name"] for v in VECTORS["carts"]])
def test_cart_vectors(vec):
    assert cm.totals(vec["items"], vec["budget_paise"], vec["warn_percent"], vec.get("bill_offers")) == vec["out"]


@pytest.mark.parametrize("vec", VECTORS["bill_invalid"], ids=[v["name"] for v in VECTORS["bill_invalid"]])
def test_bill_invalid_vectors(vec):
    with pytest.raises(cm.CartMathError):
        cm.validate_bill_offer(vec["offer"])


def test_price_source_rank_order():
    r = cm.PRICE_SOURCE_RANK
    assert r["receipt"] < r["shelf_scan"] == r["store"] < r["offer"] < r["manual"] == r["last_price"] < r["mrp"]


def test_div_half_up():
    assert [cm.div_half_up(n, 2) for n in (1, 3, 5, -1, -3)] == [1, 2, 3, -1, -2]
    assert cm.div_half_up(4, 1000) == 0 and cm.div_half_up(500, 1000) == 1
    with pytest.raises(ValueError):
        cm.div_half_up(1, 0)
