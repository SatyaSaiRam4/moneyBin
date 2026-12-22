"""Receipt photo shrinking on the server (Pillow, imported lazily so cold start does not pay for it).

The phone already sends a small JPEG (≤ 1600 px, ~70 % quality, no EXIF). The server re-encodes only what
is still too big or carries metadata (older app versions, PNG/WebP picks, other clients), and makes one
small thumbnail per photo so lists never download the full image.

Memory on Render FREE (512 MB): JPEGs are decoded with ``draft()`` (the decoder skips to a 1/2, 1/4 or 1/8
scale directly), and images over ``MAX_PIXELS`` are refused before decoding.
"""

from __future__ import annotations

import io
from dataclasses import dataclass
from typing import Optional

MAX_SIDE = 1600
THUMB_SIDE = 320
TARGET_BYTES = 250 * 1024
START_QUALITY = 70
MIN_QUALITY = 50
QUALITY_STEP = 10
THUMB_QUALITY = 60
# keep anything already this small and clean as it is (re-encoding a good JPEG only loses quality)
KEEP_BYTES = 300 * 1024
FALLBACK_MIN_SIDE = 1024  # a very busy photo is made smaller (never below this) to meet TARGET_BYTES
MAX_PIXELS = 40_000_000  # ~ a 7300 x 5500 photo; a 2 MB file claiming more is a decompression bomb


class ImageTooLarge(ValueError):
    pass


@dataclass
class Shrunk:
    data: bytes
    mime_type: str
    width: int
    height: int
    changed: bool


def _jpeg_has_metadata(data: bytes) -> bool:
    """True if the JPEG carries EXIF/XMP (APP1) or other app segments that may hold GPS/camera data."""
    i = 2
    n = len(data)
    while i + 4 <= n and data[i] == 0xFF:
        marker = data[i + 1]
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        if marker == 0xDA:  # start of scan: no more header segments
            return False
        seg_len = int.from_bytes(data[i + 2:i + 4], "big")
        if marker == 0xE1 or 0xE2 <= marker <= 0xEF or marker == 0xFE:  # APP1 (EXIF/XMP), APP2-15, COM
            return True
        i += 2 + seg_len
    return False


def _jpeg_size(data: bytes) -> Optional[tuple[int, int]]:
    """(width, height) from the SOF marker without decoding."""
    i = 2
    n = len(data)
    while i + 9 <= n and data[i] == 0xFF:
        marker = data[i + 1]
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        seg_len = int.from_bytes(data[i + 2:i + 4], "big")
        if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            h = int.from_bytes(data[i + 5:i + 7], "big")
            w = int.from_bytes(data[i + 7:i + 9], "big")
            return w, h
        if marker == 0xDA:
            return None
        i += 2 + seg_len
    return None


def needs_shrink(data: bytes, mime: str) -> bool:
    if mime != "image/jpeg" or len(data) > KEEP_BYTES or _jpeg_has_metadata(data):
        return True
    size = _jpeg_size(data)
    return size is None or max(size) > MAX_SIDE


def _open(data: bytes, max_side: int):
    from PIL import Image, ImageOps

    img = Image.open(io.BytesIO(data))
    w, h = img.size
    if w <= 0 or h <= 0 or w * h > MAX_PIXELS:
        raise ImageTooLarge(f"image is {w}x{h} pixels; at most {MAX_PIXELS} pixels are allowed")
    if img.format == "JPEG":
        img.draft("RGB", (max_side, max_side))  # decode straight at a smaller scale: far less memory
    img = ImageOps.exif_transpose(img)  # apply the camera's rotation before EXIF is dropped
    if img.mode not in ("RGB", "L"):
        if img.mode in ("RGBA", "LA", "P"):
            img = img.convert("RGBA")
            bg = Image.new("RGB", img.size, (255, 255, 255))  # transparent PNG receipts → white paper
            bg.paste(img, mask=img.getchannel("A"))
            img = bg
        else:
            img = img.convert("RGB")
    img.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)  # never upscales
    return img


def _lanczos():
    from PIL import Image

    return Image.Resampling.LANCZOS


def _encode(img, quality: int) -> bytes:
    buf = io.BytesIO()
    # no exif=..., no icc_profile=...: nothing but pixels is written
    img.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)
    return buf.getvalue()


def shrink_receipt(data: bytes, mime: str) -> Shrunk:
    """Re-encode to JPEG ≤ 1600 px, quality 70 stepping down to 50 (then smaller sides, down to 1024 px) until
    ≤ 250 KB, with no metadata.
    Returns the input unchanged when it is already a small clean JPEG (or re-encoding would not help)."""
    if not needs_shrink(data, mime):
        w, h = _jpeg_size(data) or (0, 0)
        return Shrunk(data, mime, w, h, False)
    img = _open(data, MAX_SIDE)
    while True:
        quality = START_QUALITY
        out = _encode(img, quality)
        while len(out) > TARGET_BYTES and quality > MIN_QUALITY:
            quality = max(MIN_QUALITY, quality - QUALITY_STEP)
            out = _encode(img, quality)
        # still too big at the lowest quality (a very busy photo): make it smaller, down to 1024 px
        if len(out) <= TARGET_BYTES or max(img.size) <= FALLBACK_MIN_SIDE:
            break
        side = max(FALLBACK_MIN_SIDE, int(max(img.size) * 0.8))
        img.thumbnail((side, side), _lanczos())
    w, h = img.size
    img.close()
    # A tiny already-clean JPEG might grow slightly; metadata must still go, so only keep the original when
    # it is a JPEG without metadata and smaller.
    if mime == "image/jpeg" and len(out) >= len(data) and not _jpeg_has_metadata(data) \
            and max(_jpeg_size(data) or (MAX_SIDE + 1, 0)) <= MAX_SIDE:
        return Shrunk(data, mime, *(_jpeg_size(data) or (w, h)), False)
    return Shrunk(out, "image/jpeg", w, h, True)


def make_thumbnail(data: bytes) -> bytes:
    """A 320 px JPEG (~10-25 KB) for lists and attachment chips."""
    img = _open(data, THUMB_SIDE)
    out = _encode(img, THUMB_QUALITY)
    img.close()
    return out
