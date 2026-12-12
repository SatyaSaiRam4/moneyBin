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
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable, Mapping, Optional

UNITS = ("pc", "kg", "l")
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

    def as_dict(self) -> dict:
        return {
            "priced": self.priced, "gross_paise": self.gross_paise, "discount_paise": self.discount_paise,
            "tax_paise": self.tax_paise, "included_tax_paise": self.included_tax_paise,
            "line_total_paise": self.line_total_paise, "mrp_total_paise": self.mrp_total_paise,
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


def line(item: Mapping[str, Any]) -> Line:
    validate_item(item)
    qty = item["qty_milli"]
    mrp = item.get("mrp_paise")
    mrp_total = div_half_up(mrp * qty, 1000) if mrp is not None else None
    price = item.get("unit_price_paise")
    if price is None:
        return Line(False, 0, 0, 0, 0, 0, mrp_total)
    gross = div_half_up(price * qty, 1000)
    if item.get("discount_paise") is not None:
        discount = item["discount_paise"]
    elif item.get("discount_bps") is not None:
        discount = div_half_up(gross * item["discount_bps"], 10000)
    else:
        discount = 0
    discount = max(0, min(discount, gross))
    net = gross - discount
    gst = item.get("gst_bps") or 0
    if item.get("tax_inclusive", True):
        tax = 0
        included = div_half_up(net * gst, 10000 + gst) if gst else 0
    else:
        tax = div_half_up(net * gst, 10000)
        included = 0
    return Line(True, gross, discount, tax, included, net + tax, mrp_total)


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


def totals(items: Iterable[Mapping[str, Any]], budget_paise: Optional[int] = None,
           warn_percent: int = DEFAULT_WARN_PERCENT) -> dict:
    """Cart totals over live (not deleted) items."""
    out = {"line_count": 0, "piece_count": 0, "weighted_count": 0, "unpriced_count": 0,
           "subtotal_paise": 0, "discount_paise": 0, "tax_paise": 0, "included_tax_paise": 0,
           "total_paise": 0, "savings_vs_mrp_paise": 0}
    for it in items:
        if it.get("deleted"):
            continue
        ln = line(it)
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
        if ln.mrp_total_paise is not None and ln.mrp_total_paise > ln.line_total_paise:
            out["savings_vs_mrp_paise"] += ln.mrp_total_paise - ln.line_total_paise
    total = out["total_paise"]
    out["budget_paise"] = budget_paise
    out["budget_state"] = budget_state(total, budget_paise, warn_percent)
    out["remaining_budget_paise"] = (budget_paise - total) if budget_paise else None
    out["budget_used_bps"] = (total * 10000 // budget_paise) if budget_paise else None
    return out
