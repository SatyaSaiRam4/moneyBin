"""Optional product identification via Open Food Facts (OFF), proxied by the backend.

Safety rules:
- Only validated retail GTINs (see services/barcodes.py) are ever looked up.
- The request carries the barcode and a generic ``User-Agent: MoneyTrack/1.0``: no user data, no keys.
- Short timeout, bounded response size; only name / brand / pack size / image URL are read. OFF prices
  are never read: an item's price always comes from the user (or the user's own last price).
- Results are cached in ``products`` (hits for 30 days, misses for 3 days); failures are not cached and
  the app falls back to manual entry.
- Per-user rate limit on the endpoint (``PRODUCT_LOOKUP_PER_MIN``, default 30).
"""

from __future__ import annotations

import json
import logging
import os
import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlparse

import httpx
from sqlalchemy import delete
from sqlalchemy.orm import Session

from ..models import Product
from ..security import TokenBucket

log = logging.getLogger("moneytrack.products")

DEFAULT_BASE = "https://world.openfoodfacts.org"
USER_AGENT = "MoneyTrack/1.0"
TIMEOUT = httpx.Timeout(4.0, connect=3.0)
MAX_BYTES = 512 * 1024
HIT_TTL = timedelta(days=30)
MISS_TTL = timedelta(days=3)
FIELDS = "product_name,product_name_en,generic_name,brands,quantity,image_front_small_url,image_small_url"
IMAGE_HOSTS = ("openfoodfacts.org", "openfoodfacts.net")

_transport: Optional[httpx.BaseTransport] = None


def set_transport(transport: Optional[httpx.BaseTransport]) -> None:
    """Install (or clear) an httpx transport used for OFF calls. Tests use MockTransport (no network)."""
    global _transport
    _transport = transport


def enabled() -> bool:
    return os.getenv("PRODUCT_LOOKUP_ENABLED", "true").strip().lower() not in ("false", "0", "no")


def _per_min() -> int:
    try:
        return max(1, int(os.getenv("PRODUCT_LOOKUP_PER_MIN", "30")))
    except ValueError:
        return 30


bucket = TokenBucket(_per_min(), 60.0)


class LookupUnavailable(Exception):
    """OFF could not be reached or answered with something unusable."""


@dataclass
class ProductInfo:
    barcode: str
    found: bool
    name: Optional[str] = None
    brand: Optional[str] = None
    quantity_text: Optional[str] = None
    image_url: Optional[str] = None
    cached: bool = False


_CTRL = re.compile(r"[\x00-\x1f\x7f-\x9f]")


def clean_text(v, limit: int) -> Optional[str]:
    if not isinstance(v, str):
        return None
    v = unicodedata.normalize("NFC", _CTRL.sub(" ", v))
    v = re.sub(r"\s+", " ", v).strip()
    return v[:limit] or None


def clean_image(v) -> Optional[str]:
    if not isinstance(v, str) or len(v) > 500:
        return None
    try:
        u = urlparse(v.strip())
    except ValueError:
        return None
    host = (u.hostname or "").lower()
    if u.scheme != "https" or not any(host == h or host.endswith("." + h) for h in IMAGE_HOSTS):
        return None
    return v.strip()


def parse_off(barcode: str, payload) -> ProductInfo:
    """OFF v2 JSON -> ProductInfo (status 0 / no product = not found). Never reads prices."""
    if not isinstance(payload, dict):
        raise LookupUnavailable("unexpected response")
    product = payload.get("product")
    if payload.get("status") in (0, "0", "failure") or not isinstance(product, dict):
        return ProductInfo(barcode, False)
    name = (clean_text(product.get("product_name"), 200) or clean_text(product.get("product_name_en"), 200)
            or clean_text(product.get("generic_name"), 200))
    brands = clean_text(product.get("brands"), 200)
    brand = clean_text(brands.split(",")[0], 200) if brands else None
    if not name:
        return ProductInfo(barcode, False)
    return ProductInfo(barcode, True, name=name, brand=brand,
                       quantity_text=clean_text(product.get("quantity"), 60),
                       image_url=clean_image(product.get("image_front_small_url") or product.get("image_small_url")))


def fetch_off(barcode: str) -> ProductInfo:
    base = os.getenv("OFF_BASE_URL", DEFAULT_BASE).rstrip("/")
    url = f"{base}/api/v2/product/{barcode}.json"
    try:
        with httpx.Client(transport=_transport, timeout=TIMEOUT, follow_redirects=False,
                          headers={"User-Agent": USER_AGENT, "Accept": "application/json"}) as client:
            with client.stream("GET", url, params={"fields": FIELDS}) as r:
                if r.status_code == 404:
                    return ProductInfo(barcode, False)
                if r.status_code != 200:
                    raise LookupUnavailable(f"status {r.status_code}")
                body = b""
                for chunk in r.iter_bytes():
                    body += chunk
                    if len(body) > MAX_BYTES:
                        raise LookupUnavailable("response too large")
    except httpx.HTTPError as exc:
        raise LookupUnavailable(type(exc).__name__) from exc
    try:
        payload = json.loads(body)
    except ValueError as exc:
        raise LookupUnavailable("invalid JSON") from exc
    return parse_off(barcode, payload)


def lookup(db: Session, barcode: str, now: Optional[datetime] = None) -> ProductInfo:
    """Cached lookup. Raises LookupUnavailable when OFF can't be reached and nothing usable is cached."""
    now = now or datetime.now(timezone.utc)
    row = db.get(Product, barcode)
    if row is not None and row.expires_at > now:
        return ProductInfo(barcode, row.found, row.name, row.brand, row.quantity_text, row.image_url, cached=True)
    try:
        info = fetch_off(barcode)
    except LookupUnavailable as exc:
        log.info("product lookup unavailable for a barcode: %s", exc)
        if row is not None and row.found:  # stale but useful
            return ProductInfo(barcode, True, row.name, row.brand, row.quantity_text, row.image_url, cached=True)
        raise
    if row is None:
        row = Product(barcode=barcode)
        db.add(row)
    row.found = info.found
    row.name, row.brand, row.quantity_text, row.image_url = info.name, info.brand, info.quantity_text, info.image_url
    row.source = "openfoodfacts"
    row.fetched_at = now
    row.expires_at = now + (HIT_TTL if info.found else MISS_TTL)
    db.commit()
    return info


def purge_cache(db: Session, older_than_days: int = 90) -> int:
    """Drop cache rows expired long ago (keeps the table small)."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=older_than_days)
    n = db.execute(delete(Product).where(Product.expires_at < cutoff)).rowcount or 0
    return n

