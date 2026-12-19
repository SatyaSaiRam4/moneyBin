"""Smart Cart money rules (pure, no database). Mirrored line-for-line in the app's
``moneybin/src/utils/cartMath.ts``; both are driven by ``tests/fixtures/cart_vectors.json`` so they agree.

Units: money is integer paise; quantity is integer milli-units (``qty_milli``): 1000 = one piece, one kg
or one litre. ``unit`` is ``pc`` (whole pieces only), ``kg`` or ``l``; the price is per piece / kg / litre.

Per line, rounding half-up to the paise:
    gross    = unit_price * qty_milli / 1000
    discount = discount_paise, or gross * discount_bps / 10000 (never more than gross)
    net      = gross - discount
    tax      = 0 when tax_inclusive (Indian MRP already includes GST: never added again),
               else net * gst_bps / 10000 (added once)
    total    = net + tax
An item with no price (``unit_price_paise`` = None) is *unpriced*: it is listed and counted but adds
nothing to the total, and the app asks for the price. Prices are never guessed.

Smart Shopping upgrade -- price priority and offers (same rules in cartMath.ts):
    * ``receipt_total_paise`` (the line as printed on the bill) wins over everything; offers and
      discounts are then not applied again (the bill already has them).
    * otherwise ``unit_price_paise`` with its ``price_source`` (shelf_scan/store > offer >
      manual/last_price > mrp_scan), else the printed MRP as an *estimate* (source "mrp").
      An item with neither price nor MRP stays unpriced.
    * one item-level ``offer`` (percent, flat, buy_get, multi_price, qty_price) -- never together with
      discount_paise / discount_bps, applied only when ``confirmed`` is true.
    * bill-level offers (bill_percent, bill_flat, coupon, membership) run after the items, in order;
      duplicates (same id / coupon code) are skipped, one coupon per bill, unconfirmed ones are
      skipped and reported, and conditions (min bill) are checked.
    * savings vs MRP count only for lines with a confirmed price (not estimates).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable, Mapping, Optional

UNITS = ("pc", "kg", "l")
PRICE_SOURCES = ("manual", "mrp_scan", "shelf_scan", "last_price", "receipt", "store", "offer")
PRICE_SOURCE_RANK = {"receipt": 0, "shelf_scan": 1, "store": 1, "offer": 2, "manual": 3, "last_price": 3,
                     "mrp_scan": 4, "mrp": 4}
ESTIMATE_SOURCES = ("mrp_scan", "mrp")
ITEM_OFFER_KINDS = ("percent", "flat", "buy_get", "multi_price", "qty_price")
BILL_OFFER_KINDS = ("bill_percent", "bill_flat", "coupon", "membership")
MAX_OFFER_COUNT = 1000
MAX_QTY_MILLI = 1_000_000          # 1000 pieces / kg / litres on one line
MAX_PRICE_PAISE = 100_000_000      # ₹10,00,000 per unit
MAX_GST_BPS = 2800                 # 28% (highest GST slab)
DEFAULT_WARN_PERCENT = 80


class CartMathError(ValueError):
    """An item that cannot be priced as given (bad unit, quantity, discount, ...)."""


def div_half_up(n: int, d: int) -> int:
    """Integer n / d rounded half away from zero (n may be negative, d > 0)."""
    if d <= 0:
        raise ValueError("divisor must be positive")
    if n < 0:
        return -((-2 * n + d) // (2 * d))
    return (2 * n + d) // (2 * d)


def _int(v: Any, field: str, lo: int, hi: int, *, optional: bool = True) -> Optional[int]:
    if v is None:
        if optional:
            return None
        raise CartMathError(f"{field} is required")
    if isinstance(v, bool) or not isinstance(v, int):
        raise CartMathError(f"{field} must be a whole number")
    if v < lo or v > hi:
        raise CartMathError(f"{field} must be between {lo} and {hi}")
    return v


@dataclass(frozen=True)
class Line:
    priced: bool
    gross_paise: int
    discount_paise: int
    tax_paise: int            # tax ADDED on top (exclusive items only)
    included_tax_paise: int   # GST already inside an inclusive price (informational, never added)
    line_total_paise: int
    mrp_total_paise: Optional[int]
    price_source: Optional[str] = None      # effective source: receipt | <stored source> | mrp | None
    estimate: bool = False                  # priced from the MRP only
    offer_discount_paise: int = 0           # part of discount_paise that came from the offer
    offer_status: Optional[str] = None      # applied | needs_confirm | not_met | skipped (receipt)
    savings_vs_mrp_paise: int = 0           # only for confirmed (non-estimate) prices

    def as_dict(self) -> dict:
        return {
            "priced": self.priced, "gross_paise": self.gross_paise, "discount_paise": self.discount_paise,
            "tax_paise": self.tax_paise, "included_tax_paise": self.included_tax_paise,
            "line_total_paise": self.line_total_paise, "mrp_total_paise": self.mrp_total_paise,
            "price_source": self.price_source, "estimate": self.estimate,
            "offer_discount_paise": self.offer_discount_paise, "offer_status": self.offer_status,
            "savings_vs_mrp_paise": self.savings_vs_mrp_paise,
        }


def validate_item(item: Mapping[str, Any]) -> None:
    unit = item.get("unit", "pc")
    if unit not in UNITS:
        raise CartMathError("unit must be pc, kg or l")
    qty = _int(item.get("qty_milli"), "qty_milli", 1, MAX_QTY_MILLI, optional=False)
    if unit == "pc" and qty % 1000:
        raise CartMathError("pieces must be whole numbers (qty_milli a multiple of 1000)")
    _int(item.get("unit_price_paise"), "unit_price_paise", 0, MAX_PRICE_PAISE)
    _int(item.get("mrp_paise"), "mrp_paise", 1, MAX_PRICE_PAISE)
    d_paise = _int(item.get("discount_paise"), "discount_paise", 0, MAX_PRICE_PAISE * 1000)
    d_bps = _int(item.get("discount_bps"), "discount_bps", 0, 10000)
    if d_paise is not None and d_bps is not None:
        raise CartMathError("give either discount_paise or discount_bps, not both")
    gst = _int(item.get("gst_bps"), "gst_bps", 0, MAX_GST_BPS)
    inclusive = item.get("tax_inclusive", True)
    if not isinstance(inclusive, bool):
        raise CartMathError("tax_inclusive must be true or false")
    if gst is None and inclusive is False:
        raise CartMathError("a tax-exclusive item needs gst_bps")
    src = item.get("price_source")
    if src is not None and src not in PRICE_SOURCES:
        raise CartMathError("unknown price_source")
    _int(item.get("receipt_total_paise"), "receipt_total_paise", 0, MAX_PRICE_PAISE * 1000)
    offer = item.get("offer")
    if offer is not None:
        validate_item_offer(offer)
        if d_paise is not None or d_bps is not None:
            raise CartMathError("give either a discount or an offer, not both (no double discount)")


def _common_offer(o: Any, kinds: tuple) -> str:
    if not isinstance(o, Mapping):
        raise CartMathError("an offer must be an object")
    kind = o.get("kind")
    if kind not in kinds:
        raise CartMathError("unknown offer kind")
    if o.get("confirmed") is not None and not isinstance(o.get("confirmed"), bool):
        raise CartMathError("confirmed must be true or false")
    if o.get("id") is not None and not isinstance(o.get("id"), str):
        raise CartMathError("offer id must be text")
    return kind


def validate_item_offer(o: Any) -> None:
    kind = _common_offer(o, ITEM_OFFER_KINDS)
    if kind == "percent":
        _int(o.get("bps"), "bps", 1, 10000, optional=False)
        _int(o.get("min_qty_milli"), "min_qty_milli", 1, MAX_QTY_MILLI)
    elif kind == "flat":
        _int(o.get("paise"), "paise", 1, MAX_PRICE_PAISE * 1000, optional=False)
        _int(o.get("min_qty_milli"), "min_qty_milli", 1, MAX_QTY_MILLI)
    elif kind == "buy_get":
        _int(o.get("buy"), "buy", 1, MAX_OFFER_COUNT, optional=False)
        _int(o.get("get"), "get", 1, MAX_OFFER_COUNT, optional=False)
    elif kind == "multi_price":
        _int(o.get("count"), "count", 2, MAX_OFFER_COUNT, optional=False)
        _int(o.get("price_paise"), "price_paise", 0, MAX_PRICE_PAISE * MAX_OFFER_COUNT, optional=False)
    else:  # qty_price
        _int(o.get("min_qty_milli"), "min_qty_milli", 1, MAX_QTY_MILLI, optional=False)
        _int(o.get("unit_price_paise"), "unit_price_paise", 0, MAX_PRICE_PAISE, optional=False)


def validate_bill_offer(o: Any) -> None:
    kind = _common_offer(o, BILL_OFFER_KINDS)
    bps = _int(o.get("bps"), "bps", 1, 10000, optional=kind != "bill_percent")
    paise = _int(o.get("paise"), "paise", 1, MAX_PRICE_PAISE * 1000, optional=kind != "bill_flat")
    if kind == "bill_percent" and paise is not None or kind == "bill_flat" and bps is not None:
        raise CartMathError("give either bps or paise for this offer")
    if bps is not None and paise is not None:
        raise CartMathError("give either bps or paise, not both")
    _int(o.get("max_paise"), "max_paise", 1, MAX_PRICE_PAISE * 1000)
    _int(o.get("min_bill_paise"), "min_bill_paise", 1, MAX_PRICE_PAISE * 1000)
    if kind == "coupon" and (not isinstance(o.get("code"), str) or not o.get("code").strip()):
        raise CartMathError("a coupon needs its code")


def _item_offer_discount(o: Mapping[str, Any], unit: str, qty: int, price: int, gross: int) -> Optional[int]:
    """Discount for a confirmed item offer, or None when its condition is not met."""
    kind = o["kind"]
    if kind in ("percent", "flat"):
        if o.get("min_qty_milli") is not None and qty < o["min_qty_milli"]:
            return None
        return div_half_up(gross * o["bps"], 10000) if kind == "percent" else o["paise"]
    if kind == "qty_price":
        if qty < o["min_qty_milli"]:
            return None
        return gross - div_half_up(o["unit_price_paise"] * qty, 1000)
    if unit != "pc":
        return None  # buy-get / multi-price need whole pieces
    pieces = qty // 1000
    if kind == "buy_get":
        free = pieces // (o["buy"] + o["get"]) * o["get"]
        return price * free if free else None
    groups = pieces // o["count"]  # multi_price
    if not groups:
        return None
    return price * o["count"] * groups - o["price_paise"] * groups


def line(item: Mapping[str, Any]) -> Line:
    validate_item(item)
    unit = item.get("unit", "pc")
    qty = item["qty_milli"]
    mrp = item.get("mrp_paise")
    mrp_total = div_half_up(mrp * qty, 1000) if mrp is not None else None
    offer = item.get("offer")
    receipt = item.get("receipt_total_paise")
    if receipt is not None:
        savings = mrp_total - receipt if mrp_total is not None and mrp_total > receipt else 0
        return Line(True, receipt, 0, 0, 0, receipt, mrp_total, "receipt", False, 0,
                    "skipped" if offer is not None else None, savings)
    price = item.get("unit_price_paise")
    source = item.get("price_source") or "manual"
    if price is None:
        if mrp is None:
            return Line(False, 0, 0, 0, 0, 0, mrp_total, None, False, 0,
                        "needs_confirm" if offer is not None else None, 0)
        price, source = mrp, "mrp"
    gross = div_half_up(price * qty, 1000)
    if item.get("discount_paise") is not None:
        discount = item["discount_paise"]
    elif item.get("discount_bps") is not None:
        discount = div_half_up(gross * item["discount_bps"], 10000)
    else:
        discount = 0
    offer_status = None
    offer_discount = 0
    if offer is not None:
        if offer.get("confirmed") is not True:
            offer_status = "needs_confirm"
        else:
            d = _item_offer_discount(offer, unit, qty, price, gross)
            if d is None or d <= 0:
                offer_status = "not_met"
            else:
                offer_status = "applied"
                offer_discount = min(d, gross)
                if source in ESTIMATE_SOURCES:
                    source = "offer"  # a confirmed offer worked out on the MRP
    discount = max(0, min(discount + offer_discount, gross))
    net = gross - discount
    gst = item.get("gst_bps") or 0
    if item.get("tax_inclusive", True):
        tax = 0
        included = div_half_up(net * gst, 10000 + gst) if gst else 0
    else:
        tax = div_half_up(net * gst, 10000)
        included = 0
    total = net + tax
    estimate = source in ESTIMATE_SOURCES
    savings = mrp_total - total if not estimate and mrp_total is not None and mrp_total > total else 0
    return Line(True, gross, discount, tax, included, total, mrp_total, source, estimate,
                offer_discount, offer_status, savings)


def budget_state(total: int, budget: Optional[int], warn_percent: int = DEFAULT_WARN_PERCENT) -> str:
    """none | ok | warning (>= warn_percent of budget) | reached (== budget) | over (> budget)."""
    if budget is None or budget <= 0:
        return "none"
    if total > budget:
        return "over"
    if total == budget:
        return "reached"
    if total * 100 >= budget * warn_percent:
        return "warning"
    return "ok"


def _offer_key(o: Mapping[str, Any]) -> str:
    if o.get("id"):
        return "id:" + o["id"]
    if o.get("kind") == "coupon":
        return "coupon:" + o["code"].strip().upper()
    return "v:" + repr(sorted((k, v) for k, v in o.items() if k not in ("label", "confirmed")))


def apply_bill_offers(items_total: int, offers: Optional[Iterable[Mapping[str, Any]]],
                      used_ids: Iterable[str] = ()) -> tuple[int, list]:
    """Bill-level offers on the items total. Returns (discount, per-offer results)."""
    seen = {"id:" + i for i in used_ids}
    coupon_used = False
    running = items_total
    results = []
    for o in offers or []:
        validate_bill_offer(o)
        key = _offer_key(o)
        d = 0
        if key in seen:
            status = "duplicate"
        elif o.get("confirmed") is not True:
            status = "needs_confirm"
        elif o["kind"] == "coupon" and coupon_used:
            status = "one_coupon_only"
        elif o["kind"] in ("coupon", "membership") and o.get("bps") is None and o.get("paise") is None:
            status = "incomplete"
        elif o.get("min_bill_paise") is not None and items_total < o["min_bill_paise"]:
            status = "not_met"
        else:
            if o.get("bps") is not None:
                d = div_half_up(running * o["bps"], 10000)
                if o.get("max_paise") is not None:
                    d = min(d, o["max_paise"])
            else:
                d = o["paise"]
            d = max(0, min(d, running))
            running -= d
            status = "applied"
            coupon_used = coupon_used or o["kind"] == "coupon"
        if status != "duplicate":
            seen.add(key)
        results.append({"id": o.get("id"), "kind": o["kind"], "status": status, "discount_paise": d})
    return items_total - running, results


def totals(items: Iterable[Mapping[str, Any]], budget_paise: Optional[int] = None,
           warn_percent: int = DEFAULT_WARN_PERCENT,
           bill_offers: Optional[Iterable[Mapping[str, Any]]] = None) -> dict:
    """Cart totals over live (not deleted) items, then bill-level offers."""
    out = {"line_count": 0, "piece_count": 0, "weighted_count": 0, "unpriced_count": 0,
           "subtotal_paise": 0, "discount_paise": 0, "tax_paise": 0, "included_tax_paise": 0,
           "total_paise": 0, "savings_vs_mrp_paise": 0}
    extra = {"items_total_paise": 0, "offer_discount_paise": 0, "estimate_count": 0, "estimate_paise": 0,
             "receipt_line_count": 0, "needs_confirm_count": 0, "planned_total_paise": 0}
    used_ids = []
    for it in items:
        if it.get("deleted"):
            continue
        ln = line(it)
        if ln.offer_status == "needs_confirm":
            extra["needs_confirm_count"] += 1
        if ln.offer_status == "applied" and it["offer"].get("id"):
            used_ids.append(it["offer"]["id"])
        if it.get("receipt_total_paise") is not None:
            extra["receipt_line_count"] += 1
            extra["planned_total_paise"] += line({**it, "receipt_total_paise": None}).line_total_paise
        else:
            extra["planned_total_paise"] += ln.line_total_paise
        out["line_count"] += 1
        if it.get("unit", "pc") == "pc":
            out["piece_count"] += it["qty_milli"] // 1000
        else:
            out["weighted_count"] += 1
        if not ln.priced:
            out["unpriced_count"] += 1
            continue
        out["subtotal_paise"] += ln.gross_paise
        out["discount_paise"] += ln.discount_paise
        out["tax_paise"] += ln.tax_paise
        out["included_tax_paise"] += ln.included_tax_paise
        out["total_paise"] += ln.line_total_paise
        out["savings_vs_mrp_paise"] += ln.savings_vs_mrp_paise
        extra["offer_discount_paise"] += ln.offer_discount_paise
        if ln.estimate:
            extra["estimate_count"] += 1
            extra["estimate_paise"] += ln.line_total_paise
    extra["items_total_paise"] = out["total_paise"]
    bill_discount, bill_results = apply_bill_offers(out["total_paise"], bill_offers, used_ids)
    out["total_paise"] -= bill_discount
    extra["planned_total_paise"] -= apply_bill_offers(extra["planned_total_paise"], bill_offers, used_ids)[0]
    out["discount_paise"] += bill_discount
    total = out["total_paise"]
    out["budget_paise"] = budget_paise
    out["budget_state"] = budget_state(total, budget_paise, warn_percent)
    out["remaining_budget_paise"] = (budget_paise - total) if budget_paise else None
    out["budget_used_bps"] = (total * 10000 // budget_paise) if budget_paise else None
    out.update(extra)
    out["bill_discount_paise"] = bill_discount
    out["bill_offers"] = bill_results
    out["is_estimate"] = extra["estimate_count"] > 0
    return out
