"""Smart Cart: scan, track & save.

A cart is a running ESTIMATE of a shopping bill. It is never an expense: nothing here is read by any
spending total. When the user pays, the completed cart is linked to exactly one payment transaction
(an existing captured / manual one, or one recorded here through the normal creation path after a
duplicate check). That transaction is what counts, once.

Sync: ids are generated on the phone. ``PUT`` upserts are idempotent and last-writer-wins on the phone's
``client_updated_at`` (equal or older writes are no-ops), so offline replays and retries are safe in any
order. Item deletes are soft (``deleted``) so an undo is just another upsert.
"""

from __future__ import annotations

import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Any, Literal, Optional

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from connections import get_db

from .. import schemas
from ..auth import CurrentUser, current_user
from ..errors import AppError, conflict, not_found, validation_error
from ..models import (
    Account, Attachment, Cart, CartItem, Category, PriceHistory, Transaction, UserProduct,
)
from ..services import barcodes, cart_math, product_lookup
from ..services.common import audit, check_owned, get_owned
from ..services.planning_db import learn_category
from ..services.statement_recon import iso
from ..services.transactions import create_transaction

router = APIRouter(prefix="/carts", tags=["smart-cart"])
products_router = APIRouter(prefix="/products", tags=["smart-cart"])

MAX_ITEMS = 1000
StrictInt = Annotated[int, Field(strict=True)]
Unit = Literal["pc", "kg", "l"]
BarcodeFormat = Literal["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "qr", "unknown"]
PriceSource = Literal["manual", "mrp_scan", "shelf_scan", "last_price", "receipt", "store", "offer"]
EntryMode = Literal["classic", "calculator", "voice", "scan", "bill"]
MAX_BILL_OFFERS = 20
# payment matching windows
LINK_BEFORE = timedelta(hours=2)
LINK_AFTER = timedelta(hours=12)
DUP_WINDOW = timedelta(hours=12)


# ---------------- schemas ----------------
class CartItemIn(BaseModel):
    id: Optional[uuid.UUID] = None  # required in batch bodies; the path id wins on the item endpoint
    name: str = Field(min_length=1, max_length=200)
    brand: Optional[str] = Field(default=None, max_length=200)
    barcode: Optional[str] = Field(default=None, max_length=64)
    barcode_format: Optional[BarcodeFormat] = None
    unit: Unit = "pc"
    qty_milli: StrictInt = 1000
    unit_price_paise: Optional[StrictInt] = None
    mrp_paise: Optional[StrictInt] = None
    discount_paise: Optional[StrictInt] = None
    discount_bps: Optional[StrictInt] = None
    tax_inclusive: bool = True
    gst_bps: Optional[StrictInt] = None
    price_source: Optional[PriceSource] = None
    receipt_total_paise: Optional[StrictInt] = None
    offer: Optional[dict[str, Any]] = None  # validated by cart_math (kind, confirmed, ...)
    position: StrictInt = Field(default=0, ge=0, le=1_000_000)
    deleted: bool = False
    client_updated_at: schemas.InDateTime


class CartIn(BaseModel):
    store_name: Optional[str] = Field(default=None, max_length=200)
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")
    budget_paise: Optional[StrictInt] = Field(default=None, gt=0, le=10**12)
    warn_percent: StrictInt = Field(default=cart_math.DEFAULT_WARN_PERCENT, ge=50, le=100)
    note: Optional[str] = Field(default=None, max_length=1000)
    started_at: Optional[schemas.InDateTime] = None
    status: Optional[Literal["active", "cancelled"]] = None
    entry_mode: Optional[EntryMode] = None
    bill_offers: Optional[list[dict[str, Any]]] = Field(default=None, max_length=MAX_BILL_OFFERS)
    client_updated_at: schemas.InDateTime
    items: Optional[list[CartItemIn]] = Field(default=None, max_length=MAX_ITEMS)


class CompleteIn(BaseModel):
    mode: Literal["link", "record", "none"]
    transaction_id: Optional[uuid.UUID] = None
    # mode=record: the amount actually paid (the app pre-fills the estimate; the user confirms it)
    amount_paise: Optional[schemas.Paise] = None
    occurred_at: Optional[schemas.InDateTime] = None
    account_id: Optional[uuid.UUID] = None
    category_id: Optional[uuid.UUID] = None
    note: Optional[str] = Field(default=None, max_length=500)
    app_source: Optional[schemas.AppSource] = None
    client_id: Optional[str] = Field(default=None, min_length=8, max_length=100)
    force: bool = False  # record even though a likely duplicate exists (the user said so)


class LinkIn(BaseModel):
    transaction_id: uuid.UUID


class BillItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    amount_paise: StrictInt = Field(ge=0, le=10**12)


class BillLineIn(BaseModel):
    """One line of a scanned bill, checked by the user on the phone."""
    id: Optional[uuid.UUID] = None            # phone-generated id for a NEW item (idempotent replays)
    cart_item_id: Optional[uuid.UUID] = None  # the user matched it to this cart item
    name: str = Field(min_length=1, max_length=200)
    unit: Unit = "pc"
    qty_milli: StrictInt = Field(default=1000, gt=0, le=cart_math.MAX_QTY_MILLI)
    unit_price_paise: Optional[StrictInt] = Field(default=None, ge=0, le=cart_math.MAX_PRICE_PAISE)
    mrp_paise: Optional[StrictInt] = Field(default=None, gt=0, le=cart_math.MAX_PRICE_PAISE)
    amount_paise: StrictInt = Field(ge=0, le=10**12)  # the line total printed on the bill


class ApplyBillIn(BaseModel):
    bill_total_paise: schemas.Paise
    store_name: Optional[str] = Field(default=None, max_length=200)
    bill_date: Optional[date] = None
    tax_paise: Optional[StrictInt] = Field(default=None, ge=0, le=10**12)
    discount_paise: Optional[StrictInt] = Field(default=None, ge=0, le=10**12)
    attachment_id: Optional[uuid.UUID] = None
    items: list[BillLineIn] = Field(default_factory=list, max_length=300)
    add_missing: bool = True  # bill lines that match no cart item become new items
    client_updated_at: schemas.InDateTime


class ReconcileIn(BaseModel):
    bill_total_paise: schemas.Paise
    attachment_id: Optional[uuid.UUID] = None
    items: Optional[list[BillItemIn]] = Field(default=None, max_length=300)


# ---------------- helpers ----------------
def _ts(d: Optional[datetime]) -> Optional[str]:
    return iso(d) if d else None


def _item_dict(it: CartItem) -> dict:
    return {"unit": it.unit, "qty_milli": it.qty_milli, "unit_price_paise": it.unit_price_paise,
            "mrp_paise": it.mrp_paise, "discount_paise": it.discount_paise, "discount_bps": it.discount_bps,
            "tax_inclusive": it.tax_inclusive, "gst_bps": it.gst_bps, "deleted": it.deleted_at is not None,
            "price_source": it.price_source, "receipt_total_paise": it.receipt_total_paise, "offer": it.offer}


def _item_out(it: CartItem) -> dict:
    ln = cart_math.line(_item_dict(it))
    return {
        "id": str(it.id), "cart_id": str(it.cart_id), "position": it.position, "barcode": it.barcode,
        "barcode_format": it.barcode_format, "name": it.name, "brand": it.brand, "unit": it.unit,
        "qty_milli": it.qty_milli, "unit_price_paise": it.unit_price_paise, "mrp_paise": it.mrp_paise,
        "discount_paise": it.discount_paise, "discount_bps": it.discount_bps, "tax_inclusive": it.tax_inclusive,
        "gst_bps": it.gst_bps, "price_source": it.price_source, "priced": ln.priced,
        "line_total_paise": ln.line_total_paise, "tax_paise": ln.tax_paise, "discount_applied_paise": ln.discount_paise,
        "receipt_total_paise": it.receipt_total_paise, "offer": it.offer,
        "effective_price_source": ln.price_source, "estimate": ln.estimate,
        "offer_discount_paise": ln.offer_discount_paise, "offer_status": ln.offer_status,
        "savings_vs_mrp_paise": ln.savings_vs_mrp_paise,
        "deleted": it.deleted_at is not None, "deleted_at": _ts(it.deleted_at),
        "client_updated_at": _ts(it.client_updated_at), "created_at": _ts(it.created_at),
        "updated_at": _ts(it.updated_at),
    }


def _payment(db: Session, cart: Cart) -> Optional[dict]:
    if cart.transaction_id is None:
        return None
    tx = db.get(Transaction, cart.transaction_id)
    if tx is None or tx.owner_id != cart.owner_id:
        return None
    return {"transaction_id": str(tx.id), "amount_paise": tx.amount_paise, "occurred_at": _ts(tx.occurred_at),
            "status": tx.status, "label": tx.counterparty_raw or tx.note or (tx.person.display_name if tx.person else None)}


def _cart_out(db: Session, cart: Cart, *, with_items: bool = True, include_deleted: bool = False) -> dict:
    items = list(cart.items)
    totals = cart_math.totals([_item_dict(i) for i in items], cart.budget_paise, cart.warn_percent,
                              cart.bill_offers)
    out = {
        "id": str(cart.id), "store_name": cart.store_name, "currency": cart.currency,
        "budget_paise": cart.budget_paise, "warn_percent": cart.warn_percent, "status": cart.status,
        "note": cart.note, "started_at": _ts(cart.started_at), "completed_at": _ts(cart.completed_at),
        "cancelled_at": _ts(cart.cancelled_at), "estimated_total_paise": cart.estimated_total_paise,
        "item_count": cart.item_count, "transaction_id": str(cart.transaction_id) if cart.transaction_id else None,
        "payment": _payment(db, cart), "bill_total_paise": cart.bill_total_paise,
        "bill_attachment_id": str(cart.bill_attachment_id) if cart.bill_attachment_id else None,
        "bill_difference_paise": (cart.bill_total_paise - cart.estimated_total_paise)
        if cart.bill_total_paise is not None else None,
        "entry_mode": cart.entry_mode, "bill_offers": cart.bill_offers or [],
        "bill_date": cart.bill_date.isoformat() if cart.bill_date else None,
        "bill_tax_paise": cart.bill_tax_paise, "bill_discount_paise": cart.bill_discount_paise,
        "bill_check": bill_check(totals, cart.bill_total_paise),
        "client_updated_at": _ts(cart.client_updated_at), "version": cart.version,
        "created_at": _ts(cart.created_at), "updated_at": _ts(cart.updated_at), "totals": totals,
    }
    if with_items:
        out["items"] = [_item_out(i) for i in items if include_deleted or i.deleted_at is None]
    return out


def bill_check(totals: dict, bill_total: Optional[int]) -> Optional[dict]:
    """Planned (before the bill) vs actual. The difference is called "saved" only when the bill lines
    or a confirmed offer back it up; otherwise it is just a difference."""
    if bill_total is None and not totals["receipt_line_count"]:
        return None
    planned = totals["planned_total_paise"]
    actual = bill_total if bill_total is not None else totals["total_paise"]
    diff = actual - planned
    supported = totals["receipt_line_count"] > 0 or totals["offer_discount_paise"] > 0 or any(
        b["status"] == "applied" for b in totals["bill_offers"])
    if diff == 0:
        kind = "same"
    elif diff > 0:
        kind = "more"
    else:
        kind = "saved" if supported else "less"
    return {"planned_paise": planned, "actual_paise": actual, "difference_paise": diff, "kind": kind,
            "planned_is_estimate": totals["is_estimate"]}


def _recompute(cart: Cart) -> None:
    t = cart_math.totals([_item_dict(i) for i in cart.items], cart.budget_paise, cart.warn_percent,
                         cart.bill_offers)
    cart.estimated_total_paise = t["total_paise"]
    cart.item_count = t["line_count"]


def _owned_cart(db: Session, cart_id: uuid.UUID, owner: uuid.UUID) -> Cart:
    return get_owned(db, Cart, cart_id, owner, "cart")


def product_key(barcode: Optional[str], name: str) -> str:
    if barcode and barcode.strip():
        return "b:" + barcode.strip()[:64]
    return "n:" + re.sub(r"\s+", " ", name.strip().lower())[:200]


def _clean_barcode(v: Optional[str]) -> Optional[str]:
    if v is None:
        return None
    v = "".join(ch for ch in v.strip() if ch.isprintable())
    return v or None


def _remember_product(db: Session, owner: uuid.UUID, it: CartItem, store: Optional[str]) -> None:
    """Remember what the user confirmed (name, unit, their price) so a rescan pre-fills it."""
    if it.deleted_at is not None or it.barcode_format == "qr":
        return
    key = product_key(it.barcode, it.name)
    # the session doesn't autoflush: a product added earlier in this same batch is still pending
    up = next((o for o in db.new if isinstance(o, UserProduct) and o.owner_id == owner and o.product_key == key),
              None)
    if up is None:
        up = db.execute(select(UserProduct).where(UserProduct.owner_id == owner, UserProduct.product_key == key)
                        ).scalar_one_or_none()
    if up is None:
        up = UserProduct(owner_id=owner, product_key=key)
        db.add(up)
    up.barcode = it.barcode
    up.name = it.name
    up.brand = it.brand
    up.unit = it.unit
    if it.unit_price_paise is not None:
        up.last_price_paise = it.unit_price_paise
    if it.mrp_paise is not None:
        up.last_mrp_paise = it.mrp_paise
    if store:
        up.last_store = store
    up.last_seen_at = datetime.now(timezone.utc)


def _apply_item(db: Session, cart: Cart, item_id: uuid.UUID, body: CartItemIn, owner: uuid.UUID) -> Optional[CartItem]:
    """Upsert one item (last-writer-wins). Returns the item, or None when the write was stale."""
    data = body.model_dump(exclude={"id", "deleted", "client_updated_at"})
    try:
        cart_math.validate_item(data | {"deleted": body.deleted})  # exclusive tax needs an explicit gst_bps
    except cart_math.CartMathError as exc:
        raise validation_error(str(exc), {"item_id": str(item_id)})
    if data["gst_bps"] is None:
        data["gst_bps"] = 0
    existing = db.get(CartItem, item_id)
    if existing is not None:
        if existing.owner_id != owner:
            raise not_found("cart item")
        if existing.cart_id != cart.id:
            raise conflict("this item belongs to another cart", {"item_id": str(item_id)})
        if body.client_updated_at <= existing.client_updated_at:
            return None  # replay or out-of-order: the newer write already won
    if cart.status != "active":
        raise conflict(f"this cart is {cart.status}; its items can't change", {"status": cart.status})
    it = existing
    if it is None:
        live = sum(1 for i in cart.items if i.deleted_at is None)
        if live >= MAX_ITEMS and not body.deleted:
            raise validation_error(f"a cart holds at most {MAX_ITEMS} items")
        it = CartItem(id=item_id, owner_id=owner, cart_id=cart.id)
        cart.items.append(it)
    it.name = body.name.strip()
    it.brand = (body.brand or "").strip() or None
    it.barcode = _clean_barcode(body.barcode)
    it.barcode_format = body.barcode_format if it.barcode else None
    it.unit = body.unit
    it.qty_milli = body.qty_milli
    it.unit_price_paise = body.unit_price_paise
    it.mrp_paise = body.mrp_paise
    it.discount_paise = body.discount_paise
    it.discount_bps = body.discount_bps
    it.tax_inclusive = body.tax_inclusive
    it.gst_bps = data["gst_bps"]
    it.price_source = body.price_source
    it.receipt_total_paise = body.receipt_total_paise
    it.offer = body.offer
    it.position = body.position
    if body.deleted:
        it.deleted_at = it.deleted_at or datetime.now(timezone.utc)
    else:
        it.deleted_at = None
    it.client_updated_at = body.client_updated_at
    it.line_total_paise = cart_math.line(_item_dict(it)).line_total_paise
    _remember_product(db, owner, it, cart.store_name)
    return it


def _bump(cart: Cart) -> None:
    _recompute(cart)
    cart.version = (cart.version or 0) + 1


# ---------------- history (declared before /{cart_id}) ----------------
@router.get("/history/products")
def product_history(q: Optional[str] = Query(None, max_length=100), limit: int = Query(100, ge=1, le=500),
                    user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Item-wise purchase history: one row per product the user has bought through Smart Cart."""
    stmt = select(PriceHistory).where(PriceHistory.owner_id == user.user_id)
    if q:
        stmt = stmt.where(PriceHistory.name.ilike(f"%{q.strip()}%"))
    rows = db.execute(stmt.order_by(PriceHistory.observed_at.desc()).limit(5000)).scalars().all()
    agg: dict[str, dict] = {}
    for r in rows:  # newest first
        a = agg.get(r.product_key)
        if a is None:
            a = agg[r.product_key] = {
                "key": r.product_key, "barcode": r.barcode, "name": r.name, "unit": r.unit,
                "last_price_paise": r.unit_price_paise, "last_store": r.store_name, "last_at": _ts(r.observed_at),
                "min_price_paise": r.unit_price_paise, "max_price_paise": r.unit_price_paise, "times": 0,
                "first_price_paise": r.unit_price_paise}
        a["times"] += 1
        a["min_price_paise"] = min(a["min_price_paise"], r.unit_price_paise)
        a["max_price_paise"] = max(a["max_price_paise"], r.unit_price_paise)
        a["first_price_paise"] = r.unit_price_paise  # ends as the oldest
    items = sorted(agg.values(), key=lambda a: a["last_at"] or "", reverse=True)[:limit]
    for a in items:
        a["change_paise"] = a["last_price_paise"] - a.pop("first_price_paise")
    return {"items": items}


@router.get("/history/price")
def price_points(key: str = Query(..., min_length=3, max_length=220), limit: int = Query(200, ge=1, le=1000),
                 user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Price over time for one product (key from /history/products: ``b:<barcode>`` or ``n:<name>``)."""
    rows = db.execute(select(PriceHistory).where(PriceHistory.owner_id == user.user_id,
                                                 PriceHistory.product_key == key)
                      .order_by(PriceHistory.observed_at.desc()).limit(limit)).scalars().all()
    return {"key": key, "points": [
        {"unit_price_paise": r.unit_price_paise, "unit": r.unit, "qty_milli": r.qty_milli,
         "store_name": r.store_name, "observed_at": _ts(r.observed_at), "cart_id": str(r.cart_id) if r.cart_id else None,
         "name": r.name} for r in rows]}


# ---------------- carts ----------------
@router.get("")
def list_carts(status: Optional[Literal["active", "completed", "cancelled"]] = None,
               limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
               user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    stmt = select(Cart).where(Cart.owner_id == user.user_id)
    if status:
        stmt = stmt.where(Cart.status == status)
    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar_one()
    rows = db.execute(stmt.order_by(Cart.started_at.desc(), Cart.id).limit(limit).offset(offset)).scalars().all()
    return {"items": [_cart_out(db, c, with_items=False) for c in rows], "total": total, "limit": limit,
            "offset": offset}


@router.get("/{cart_id}")
def get_cart(cart_id: uuid.UUID, include_deleted: bool = False, user: CurrentUser = Depends(current_user),
             db: Session = Depends(get_db)):
    return _cart_out(db, _owned_cart(db, cart_id, user.user_id), include_deleted=include_deleted)


@router.put("/{cart_id}")
def put_cart(cart_id: uuid.UUID, body: CartIn, response: Response, user: CurrentUser = Depends(current_user),
             db: Session = Depends(get_db)):
    """Create or update a cart (and optionally a batch of its items). Idempotent; see module doc."""
    owner = user.user_id
    cart = db.get(Cart, cart_id)
    if cart is not None and cart.owner_id != owner:
        raise not_found("cart")  # never reveal or touch another user's cart
    created = cart is None
    changed = False
    if created:
        if body.status == "cancelled":
            raise validation_error("a new cart starts active")
        cart = Cart(id=cart_id, owner_id=owner, started_at=body.started_at or datetime.now(timezone.utc),
                    client_updated_at=body.client_updated_at, version=0, status="active")
        db.add(cart)
    if created or body.client_updated_at > cart.client_updated_at:
        if cart.status == "completed":
            raise conflict("this cart is completed and can't change", {"status": cart.status})
        cart.store_name = (body.store_name or "").strip() or None
        cart.currency = body.currency
        cart.budget_paise = body.budget_paise
        cart.warn_percent = body.warn_percent
        cart.note = (body.note or "").strip() or None
        if body.entry_mode is not None:
            cart.entry_mode = body.entry_mode
        if body.bill_offers is not None:
            for o in body.bill_offers:
                try:
                    cart_math.validate_bill_offer(o)
                except cart_math.CartMathError as exc:
                    raise validation_error(str(exc), {"bill_offer": o.get("kind")})
            cart.bill_offers = body.bill_offers
        if body.started_at is not None:
            cart.started_at = body.started_at
        if body.status == "cancelled" and cart.status == "active":
            cart.status, cart.cancelled_at = "cancelled", datetime.now(timezone.utc)
        elif body.status == "active" and cart.status == "cancelled":
            cart.status, cart.cancelled_at = "active", None
        cart.client_updated_at = body.client_updated_at
        changed = True
    seen: set[uuid.UUID] = set()
    for item in body.items or []:
        if item.id is None:
            raise validation_error("every item in a batch needs its id")
        if item.id in seen:
            raise validation_error("duplicate item id in batch", {"item_id": str(item.id)})
        seen.add(item.id)
        if _apply_item(db, cart, item.id, item, owner) is not None:
            changed = True
    if changed:
        _bump(cart)
        db.flush()
        audit(db, owner, "cart", cart.id, "create" if created else "sync", None,
              {"items": len(body.items or []), "version": cart.version})
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflict("this cart changed at the same time; retry")
    db.refresh(cart)
    response.status_code = 201 if created else 200
    return _cart_out(db, cart)


@router.delete("/{cart_id}", status_code=204)
def delete_cart(cart_id: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Remove a cart from history (its items and price-history rows go too). A linked payment stays."""
    cart = _owned_cart(db, cart_id, user.user_id)
    db.execute(PriceHistory.__table__.delete().where(PriceHistory.owner_id == user.user_id,
                                                     PriceHistory.cart_id == cart.id))
    audit(db, user.user_id, "cart", cart.id, "delete", {"status": cart.status, "items": cart.item_count}, None)
    db.delete(cart)
    db.commit()
    return Response(status_code=204)


@router.put("/{cart_id}/items/{item_id}")
def put_item(cart_id: uuid.UUID, item_id: uuid.UUID, body: CartItemIn, user: CurrentUser = Depends(current_user),
             db: Session = Depends(get_db)):
    cart = _owned_cart(db, cart_id, user.user_id)
    it = _apply_item(db, cart, item_id, body, user.user_id)
    if it is not None:
        _bump(cart)
    db.commit()
    db.refresh(cart)
    item = db.get(CartItem, item_id)
    return {"item": _item_out(item) if item else None, "cart": _cart_out(db, cart, with_items=False),
            "applied": it is not None}


@router.delete("/{cart_id}/items/{item_id}")
def delete_item(cart_id: uuid.UUID, item_id: uuid.UUID, user: CurrentUser = Depends(current_user),
                db: Session = Depends(get_db)):
    """Soft delete (undo = PUT the item again with deleted=false and a newer client_updated_at)."""
    cart = _owned_cart(db, cart_id, user.user_id)
    it = db.execute(select(CartItem).where(CartItem.id == item_id, CartItem.cart_id == cart.id,
                                           CartItem.owner_id == user.user_id)).scalar_one_or_none()
    if it is None:
        raise not_found("cart item")
    if cart.status != "active":
        raise conflict(f"this cart is {cart.status}; its items can't change", {"status": cart.status})
    if it.deleted_at is None:
        now = datetime.now(timezone.utc)
        it.deleted_at = now
        it.client_updated_at = max(now, it.client_updated_at)
        _bump(cart)
    db.commit()
    db.refresh(cart)
    return {"item": _item_out(it), "cart": _cart_out(db, cart, with_items=False), "applied": True}


@router.post("/{cart_id}/cancel")
def cancel_cart(cart_id: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    cart = _owned_cart(db, cart_id, user.user_id)
    if cart.status == "completed":
        raise conflict("a completed cart can't be cancelled")
    if cart.status == "active":
        cart.status, cart.cancelled_at = "cancelled", datetime.now(timezone.utc)
        cart.client_updated_at = max(cart.client_updated_at, datetime.now(timezone.utc))
        _bump(cart)
        audit(db, user.user_id, "cart", cart.id, "cancel")
    db.commit()
    db.refresh(cart)
    return _cart_out(db, cart)


@router.post("/{cart_id}/resume")
def resume_cart(cart_id: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    cart = _owned_cart(db, cart_id, user.user_id)
    if cart.status == "completed":
        raise conflict("a completed cart can't be resumed")
    if cart.status == "cancelled":
        cart.status, cart.cancelled_at = "active", None
        cart.client_updated_at = max(cart.client_updated_at, datetime.now(timezone.utc))
        _bump(cart)
        audit(db, user.user_id, "cart", cart.id, "resume")
    db.commit()
    db.refresh(cart)
    return _cart_out(db, cart)


# ---------------- payment linking ----------------
def _linked_tx_ids(db: Session, owner: uuid.UUID, exclude_cart: Optional[uuid.UUID] = None
                   ) -> dict[uuid.UUID, uuid.UUID]:
    """transaction id -> the (other) cart it settles."""
    stmt = select(Cart.transaction_id, Cart.id).where(Cart.owner_id == owner, Cart.transaction_id.is_not(None))
    if exclude_cart is not None:
        stmt = stmt.where(Cart.id != exclude_cart)
    return {tx_id: cart_id for tx_id, cart_id in db.execute(stmt).all()}


def _receipt_tx_ids(db: Session, owner: uuid.UUID, tx_ids: list[uuid.UUID]) -> set[uuid.UUID]:
    if not tx_ids:
        return set()
    return set(db.execute(select(Attachment.transaction_id).where(
        Attachment.owner_id == owner, Attachment.kind == "receipt", Attachment.transaction_id.in_(tx_ids))).scalars())


def _candidate_out(tx: Transaction, target: int, ref_time: datetime, has_receipt: bool,
                   linked_cart: Optional[uuid.UUID] = None) -> dict:
    diff = tx.amount_paise - target
    minutes = abs((tx.occurred_at - ref_time).total_seconds()) / 60
    # 0..100: amount closeness (70) + time closeness (30)
    amount_score = 70 * max(0.0, 1 - abs(diff) / max(target, 1) / 0.15) if target else 35
    time_score = 30 * max(0.0, 1 - minutes / (12 * 60))
    return {"transaction_id": str(tx.id), "amount_paise": tx.amount_paise, "amount_diff_paise": diff,
            "occurred_at": _ts(tx.occurred_at), "status": tx.status, "source": tx.source, "app_source": tx.app_source,
            "label": tx.counterparty_raw or tx.note or (tx.person.display_name if tx.person else None),
            "has_receipt": has_receipt, "linked_cart_id": str(linked_cart) if linked_cart else None,
            "score": round(amount_score + time_score)}


def _candidates(db: Session, owner: uuid.UUID, cart: Cart, *, target: int, start: datetime, end: datetime,
                tolerance: int, ref_time: datetime, limit: int = 10, include_linked: bool = False) -> list[dict]:
    """Link suggestions (include_linked=False: a payment settles one cart only) or, for the duplicate check
    before recording a new payment, every similar payment including ones already settling another cart."""
    taken = _linked_tx_ids(db, owner, exclude_cart=cart.id)
    stmt = select(Transaction).where(
        Transaction.owner_id == owner, Transaction.direction == "out",
        Transaction.status.in_(("success", "pending")), Transaction.merged_into_id.is_(None),
        Transaction.occurred_at >= start, Transaction.occurred_at <= end)
    if target > 0:
        stmt = stmt.where(Transaction.amount_paise.between(target - tolerance, target + tolerance))
    rows = [t for t in db.execute(stmt.order_by(Transaction.occurred_at.desc()).limit(200)).unique().scalars()
            if include_linked or t.id not in taken]
    receipts = _receipt_tx_ids(db, owner, [t.id for t in rows])
    out = [_candidate_out(t, target, ref_time, t.id in receipts, taken.get(t.id)) for t in rows]
    out.sort(key=lambda c: (-c["score"], c["occurred_at"] or ""))
    return out[:limit]


@router.get("/{cart_id}/payment-candidates")
def payment_candidates(cart_id: uuid.UUID, amount_paise: Optional[int] = Query(None, gt=0),
                       user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Payments that probably settled this cart: money out, close to the estimate (or the given amount),
    from shortly before the cart started until 12 h after, and not already linked to another cart."""
    cart = _owned_cart(db, cart_id, user.user_id)
    target = amount_paise or cart.estimated_total_paise
    now = datetime.now(timezone.utc)
    end_ref = cart.completed_at or max(now, cart.started_at)
    tolerance = max(5000, target * 15 // 100)  # ±15% or ±₹50
    items = _candidates(db, user.user_id, cart, target=target, start=cart.started_at - LINK_BEFORE,
                        end=end_ref + LINK_AFTER, tolerance=tolerance, ref_time=end_ref)
    return {"target_paise": target, "items": items}


def _check_linkable(db: Session, owner: uuid.UUID, cart: Cart, tx_id: uuid.UUID) -> Transaction:
    tx = get_owned(db, Transaction, tx_id, owner, "transaction")
    if tx.direction != "out":
        raise validation_error("only money you paid (out) can settle a cart")
    if tx.status in ("failed", "reversed"):
        raise validation_error(f"a {tx.status} payment can't settle a cart")
    if tx.merged_into_id is not None:
        raise validation_error("this payment was merged into another one; link that one instead")
    other = db.execute(select(Cart.id).where(Cart.owner_id == owner, Cart.transaction_id == tx.id,
                                             Cart.id != cart.id)).scalar_one_or_none()
    if other is not None:
        raise conflict("this payment is already linked to another cart", {"cart_id": str(other)})
    return tx


def _history_price(it: CartItem) -> Optional[int]:
    """What one unit really cost: from the bill line when there is one, else the confirmed price.
    MRP-only estimates are not history."""
    if it.receipt_total_paise is not None:
        return cart_math.div_half_up(it.receipt_total_paise * 1000, it.qty_milli)
    if it.unit_price_paise is None or it.price_source == "mrp_scan":
        return None
    return it.unit_price_paise


def _record_history(db: Session, owner: uuid.UUID, cart: Cart, when: datetime) -> None:
    db.execute(PriceHistory.__table__.delete().where(PriceHistory.owner_id == owner, PriceHistory.cart_id == cart.id))
    for it in cart.items:
        if it.deleted_at is not None or it.barcode_format == "qr":
            continue
        price = _history_price(it)
        if price is None:
            continue
        db.add(PriceHistory(owner_id=owner, product_key=product_key(it.barcode, it.name), barcode=it.barcode,
                            name=it.name, store_name=cart.store_name, unit=it.unit,
                            unit_price_paise=price, qty_milli=it.qty_milli, cart_id=cart.id,
                            observed_at=when))
        _remember_product(db, owner, it, cart.store_name)


def _commit_link(db: Session, cart: Cart) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflict("this payment is already linked to another cart")


@router.post("/{cart_id}/complete")
def complete_cart(cart_id: uuid.UUID, body: CompleteIn, response: Response,
                  user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    owner = user.user_id
    cart = _owned_cart(db, cart_id, owner)
    if cart.status == "completed":
        # idempotent replay of the same completion
        same = (body.mode == "link" and body.transaction_id == cart.transaction_id) or \
               (body.mode == "none" and cart.transaction_id is None)
        if body.mode == "record" and body.client_id and cart.transaction_id:
            tx = db.get(Transaction, cart.transaction_id)
            same = tx is not None and tx.client_id == body.client_id
        if same:
            return _cart_out(db, cart)
        raise conflict("this cart is already completed", {"transaction_id": str(cart.transaction_id)
                                                          if cart.transaction_id else None})
    if cart.status == "cancelled":
        raise conflict("resume this cart before completing it")
    live = [i for i in cart.items if i.deleted_at is None]
    if not live:
        raise validation_error("add at least one item before finishing")
    now = datetime.now(timezone.utc)
    tx: Optional[Transaction] = None
    if body.mode == "link":
        if body.transaction_id is None:
            raise validation_error("transaction_id is required to link a payment")
        tx = _check_linkable(db, owner, cart, body.transaction_id)
    elif body.mode == "record":
        if body.amount_paise is None:
            raise validation_error("amount_paise (what you actually paid) is required")
        check_owned(db, Account, body.account_id, owner, "account")
        check_owned(db, Category, body.category_id, owner, "category")
        when = body.occurred_at or now
        existing = None
        if body.client_id:
            existing = db.execute(select(Transaction).where(Transaction.owner_id == owner,
                                                            Transaction.client_id == body.client_id)
                                  ).unique().scalar_one_or_none()
        if existing is not None:
            tx = _check_linkable(db, owner, cart, existing.id)
        else:
            if not body.force:
                tolerance = max(100, body.amount_paise * 2 // 100)  # ±2% or ±₹1
                dups = _candidates(db, owner, cart, target=body.amount_paise, start=when - DUP_WINDOW,
                                   end=when + DUP_WINDOW, tolerance=tolerance, ref_time=when, limit=5,
                                   include_linked=True)
                if dups:
                    raise AppError(409, "possible_duplicate",
                                   "a payment like this is already recorded; link it instead, or record anyway",
                                   {"candidates": dups})
            category_id = body.category_id
            if category_id is None:
                category_id = db.execute(select(Category.id).where(Category.owner_id == owner,
                                                                   Category.name == "Groceries")).scalar()
            store = cart.store_name
            n = len(live)
            tx = create_transaction(
                db, owner, amount_paise=body.amount_paise, direction="out", kind="purchase", status="success",
                occurred_at=when, source="manual", account_id=body.account_id, category_id=category_id,
                note=(body.note or "").strip() or f"Smart Cart{' · ' + store if store else ''} · {n} item{'s' if n != 1 else ''}",
                counterparty_raw=store, app_source=body.app_source)
            learn_category(db, tx)
            if body.client_id:
                tx.client_id = body.client_id
            audit(db, owner, "transaction", tx.id, "create", None, {"amount_paise": tx.amount_paise,
                                                                    "from_cart": str(cart.id)})
    cart.status = "completed"
    cart.completed_at = now
    cart.cancelled_at = None
    cart.transaction_id = tx.id if tx is not None else None
    cart.client_updated_at = max(cart.client_updated_at, now)
    _bump(cart)
    _record_history(db, owner, cart, now)
    audit(db, owner, "cart", cart.id, "complete", None,
          {"mode": body.mode, "transaction_id": str(tx.id) if tx else None, "estimate": cart.estimated_total_paise})
    _commit_link(db, cart)
    db.refresh(cart)
    return _cart_out(db, cart)


@router.post("/{cart_id}/link")
def link_payment(cart_id: uuid.UUID, body: LinkIn, user: CurrentUser = Depends(current_user),
                 db: Session = Depends(get_db)):
    """Link (or re-link) the payment of a completed cart."""
    cart = _owned_cart(db, cart_id, user.user_id)
    if cart.status != "completed":
        raise conflict("finish the cart first (complete), then link its payment")
    tx = _check_linkable(db, user.user_id, cart, body.transaction_id)
    if cart.transaction_id != tx.id:
        cart.transaction_id = tx.id
        _bump(cart)
        audit(db, user.user_id, "cart", cart.id, "link", None, {"transaction_id": str(tx.id)})
    _commit_link(db, cart)
    db.refresh(cart)
    return _cart_out(db, cart)


@router.delete("/{cart_id}/link")
def unlink_payment(cart_id: uuid.UUID, user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Unlink the payment (the payment itself is untouched; the cart stays completed)."""
    cart = _owned_cart(db, cart_id, user.user_id)
    if cart.transaction_id is not None:
        audit(db, user.user_id, "cart", cart.id, "unlink", {"transaction_id": str(cart.transaction_id)}, None)
        cart.transaction_id = None
        _bump(cart)
    db.commit()
    db.refresh(cart)
    return _cart_out(db, cart)


# ---------------- bill reconciliation ----------------
_WORD = re.compile(r"[a-z0-9]+")


def _tokens(name: str) -> set[str]:
    return {w for w in _WORD.findall(name.lower()) if len(w) > 1}


def _similar(a: str, b: str) -> float:
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def compare_bill(cart_items: list[dict], bill_items: list[dict]) -> dict:
    """Greedy best-match by name tokens (Jaccard >= 0.34). Pure; used by /reconcile and the tests."""
    pairs = []
    for ci, c in enumerate(cart_items):
        for bi, b in enumerate(bill_items):
            s = _similar(c["name"], b["name"])
            if s >= 0.34:
                pairs.append((s, ci, bi))
    pairs.sort(key=lambda p: -p[0])
    used_c, used_b, matched = set(), set(), []
    for s, ci, bi in pairs:
        if ci in used_c or bi in used_b:
            continue
        used_c.add(ci)
        used_b.add(bi)
        c, b = cart_items[ci], bill_items[bi]
        matched.append({"cart_item_id": c.get("id"), "name": c["name"], "bill_name": b["name"],
                        "estimate_paise": c["line_total_paise"], "bill_paise": b["amount_paise"],
                        "difference_paise": b["amount_paise"] - c["line_total_paise"]})
    only_cart = [{"cart_item_id": c.get("id"), "name": c["name"], "estimate_paise": c["line_total_paise"]}
                 for i, c in enumerate(cart_items) if i not in used_c]
    only_bill = [{"name": b["name"], "bill_paise": b["amount_paise"]}
                 for i, b in enumerate(bill_items) if i not in used_b]
    return {"matched": matched, "only_in_cart": only_cart, "only_on_bill": only_bill}


@router.post("/{cart_id}/reconcile")
def reconcile(cart_id: uuid.UUID, body: ReconcileIn, user: CurrentUser = Depends(current_user),
              db: Session = Depends(get_db)):
    """Compare the actual bill (read on the phone with receipt OCR, confirmed by the user) with the
    estimate. The bill photo (an uploaded receipt attachment) is filed against the linked payment."""
    owner = user.user_id
    cart = _owned_cart(db, cart_id, owner)
    if cart.status == "cancelled":
        raise conflict("this cart was cancelled")
    if body.attachment_id is not None:
        att = get_owned(db, Attachment, body.attachment_id, owner, "attachment")
        if att.kind != "receipt":
            raise validation_error("attachment is not a receipt")
        if cart.transaction_id is not None:
            if att.transaction_id not in (None, cart.transaction_id):
                raise conflict("this receipt is attached to a different payment")
            att.transaction_id = cart.transaction_id
        cart.bill_attachment_id = att.id
    cart.bill_total_paise = body.bill_total_paise
    cart.version += 1
    audit(db, owner, "cart", cart.id, "reconcile", None, {"bill_total_paise": body.bill_total_paise})
    db.commit()
    db.refresh(cart)
    live = [o for o in (_item_out(i) for i in cart.items if i.deleted_at is None) if o["priced"]]
    comparison = compare_bill(live, [b.model_dump() for b in body.items or []])
    return {"cart": _cart_out(db, cart, with_items=False), "estimate_paise": cart.estimated_total_paise,
            "bill_total_paise": body.bill_total_paise,
            "difference_paise": body.bill_total_paise - cart.estimated_total_paise, **comparison}


@router.post("/{cart_id}/apply-bill")
def apply_bill(cart_id: uuid.UUID, body: ApplyBillIn, user: CurrentUser = Depends(current_user),
               db: Session = Depends(get_db)):
    """Fill a cart from its scanned bill (Smart Shopping "Scan the full bill"): every bill line the user
    checked becomes the price of the matching item (``receipt_total_paise``, which wins over every other
    price), and lines that match nothing are added as new items. Works for an active cart, and for a
    completed one (bill scanned after paying). Never creates or changes a payment: linking still goes
    through /complete or /link with their duplicate checks. Idempotent: replays set the same values."""
    owner = user.user_id
    cart = _owned_cart(db, cart_id, owner)
    if cart.status == "cancelled":
        raise conflict("this cart was cancelled; resume it first")
    if body.attachment_id is not None:
        att = get_owned(db, Attachment, body.attachment_id, owner, "attachment")
        if att.kind != "receipt":
            raise validation_error("attachment is not a receipt")
        if cart.transaction_id is not None:
            if att.transaction_id not in (None, cart.transaction_id):
                raise conflict("this receipt is attached to a different payment")
            att.transaction_id = cart.transaction_id
        cart.bill_attachment_id = att.id
    live = [i for i in cart.items if i.deleted_at is None]
    by_id = {i.id: i for i in live}
    explicit = [b for b in body.items if b.cart_item_id is not None]
    for b in explicit:
        if b.cart_item_id not in by_id:
            raise not_found("cart item")
    taken = {b.cart_item_id for b in explicit}
    rest = [b for b in body.items if b.cart_item_id is None and (b.id is None or b.id not in by_id)]
    free_items = [i for i in live if i.id not in taken]
    cmp = compare_bill([{"id": i.id, "name": i.name, "line_total_paise": 0} for i in free_items],
                       [{"name": b.name, "amount_paise": b.amount_paise} for b in rest])
    name_match: dict[int, uuid.UUID] = {}
    used: set[int] = set()
    for m in cmp["matched"]:
        idx = next(k for k, b in enumerate(rest) if k not in used and b.name == m["bill_name"]
                   and b.amount_paise == m["bill_paise"])
        used.add(idx)
        name_match[idx] = m["cart_item_id"]
    now = datetime.now(timezone.utc)
    stamp = max(body.client_updated_at, now)
    matched = added = 0

    def set_receipt(it: CartItem, b: BillLineIn) -> None:
        it.receipt_total_paise = b.amount_paise
        if b.mrp_paise is not None and it.mrp_paise is None:
            it.mrp_paise = b.mrp_paise
        it.client_updated_at = max(it.client_updated_at, stamp)
        it.line_total_paise = cart_math.line(_item_dict(it)).line_total_paise

    for b in explicit:
        set_receipt(by_id[b.cart_item_id], b)
        matched += 1
    for b in body.items:  # replays of lines added earlier (their phone id is now an item)
        if b.cart_item_id is None and b.id is not None and b.id in by_id:
            set_receipt(by_id[b.id], b)
            matched += 1
    for k, b in enumerate(rest):
        if k in name_match:
            set_receipt(by_id[name_match[k]], b)
            matched += 1
        elif body.add_missing:
            if len(cart.items) >= MAX_ITEMS:
                raise validation_error(f"a cart holds at most {MAX_ITEMS} items")
            if b.unit == "pc" and b.qty_milli % 1000:
                raise validation_error("pieces must be whole numbers", {"name": b.name})
            item_id = b.id or uuid.uuid4()
            if db.get(CartItem, item_id) is not None:
                raise conflict("this item id is already used", {"item_id": str(item_id)})
            it = CartItem(id=item_id, owner_id=owner, cart_id=cart.id, name=b.name.strip(), unit=b.unit,
                          qty_milli=b.qty_milli, unit_price_paise=b.unit_price_paise, mrp_paise=b.mrp_paise,
                          price_source="receipt", receipt_total_paise=b.amount_paise, tax_inclusive=True, gst_bps=0,
                          position=len(cart.items), client_updated_at=stamp)
            cart.items.append(it)
            it.line_total_paise = cart_math.line(_item_dict(it)).line_total_paise
            added += 1
    cart.bill_total_paise = body.bill_total_paise
    cart.bill_tax_paise = body.tax_paise
    cart.bill_discount_paise = body.discount_paise
    cart.bill_date = body.bill_date
    if body.store_name and body.store_name.strip() and not cart.store_name:
        cart.store_name = body.store_name.strip()
    cart.client_updated_at = max(cart.client_updated_at, stamp)
    _bump(cart)
    if cart.status == "completed":
        db.flush()
        _record_history(db, owner, cart, cart.completed_at or now)
    audit(db, owner, "cart", cart.id, "apply_bill", None,
          {"bill_total_paise": body.bill_total_paise, "matched": matched, "added": added})
    db.commit()
    db.refresh(cart)
    out = _cart_out(db, cart)
    return {"cart": out, "matched": matched, "added": added, "bill_check": out["bill_check"]}


# ---------------- products ----------------
@products_router.get("/mine")
def my_products(limit: int = Query(500, ge=1, le=2000), user: CurrentUser = Depends(current_user),
                db: Session = Depends(get_db)):
    """Products this user confirmed (for the phone's offline cache): name, unit and their last price."""
    rows = db.execute(select(UserProduct).where(UserProduct.owner_id == user.user_id)
                      .order_by(UserProduct.last_seen_at.desc()).limit(limit)).scalars().all()
    return {"items": [{"key": r.product_key, "barcode": r.barcode, "name": r.name, "brand": r.brand,
                       "unit": r.unit, "last_price_paise": r.last_price_paise, "last_mrp_paise": r.last_mrp_paise,
                       "last_store": r.last_store, "last_seen_at": _ts(r.last_seen_at)} for r in rows]}


@products_router.get("/{code}")
def lookup_product(code: str, format: Optional[BarcodeFormat] = None,  # noqa: A002 - API field name
                   user: CurrentUser = Depends(current_user), db: Session = Depends(get_db)):
    """Identify a scanned retail barcode: the user's own remembered product (with *their* last price) and,
    optionally, public metadata from Open Food Facts. Never returns a price from outside."""
    if len(code) > 64:
        raise validation_error("barcode too long")
    gtin = barcodes.normalize_gtin(code, format)
    if gtin is None:
        raise validation_error("not a valid product barcode (EAN-13, EAN-8, UPC-A or UPC-E with a correct "
                               "check digit)", {"code": "invalid_barcode"})
    wait = product_lookup.bucket.take(f"u:{user.user_id}")
    if wait > 0:
        raise AppError(429, "rate_limited", "too many product lookups, please slow down",
                       {"retry_after": int(wait) + 1})
    keys = {"b:" + code.strip(), "b:" + gtin}
    mine = db.execute(select(UserProduct).where(UserProduct.owner_id == user.user_id,
                                                UserProduct.product_key.in_(keys))
                      .order_by(UserProduct.last_seen_at.desc())).scalars().first()
    your_last = None
    if mine is not None:
        your_last = {"name": mine.name, "brand": mine.brand, "unit": mine.unit,
                     "price_paise": mine.last_price_paise, "mrp_paise": mine.last_mrp_paise,
                     "store": mine.last_store, "at": _ts(mine.last_seen_at)}
    out = {"barcode": gtin, "scanned": code, "lookup": "disabled", "found": False, "name": None, "brand": None,
           "quantity": None, "image_url": None, "source": None, "your_last": your_last}
    if not product_lookup.enabled():
        return out
    try:
        info = product_lookup.lookup(db, gtin)
    except product_lookup.LookupUnavailable:
        out["lookup"] = "unavailable"  # app falls back to manual entry
        return out
    out.update({"lookup": "ok", "found": info.found, "name": info.name, "brand": info.brand,
                "quantity": info.quantity_text, "image_url": info.image_url,
                "source": "openfoodfacts" if info.found else None})
    return out
