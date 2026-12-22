#!/usr/bin/env python3
"""Play Store icon + feature graphic, drawn from the app's own logo code (moneybin/scripts/make_logo.py).

    python3 playstore/make_graphics.py

Writes:
- graphics/icon-512.png         512x512, 32-bit PNG (RGBA), full-bleed square: Play adds the rounded mask/shadow
- graphics/feature-1024x500.png 1024x500, 24-bit PNG (no alpha, as Play asks), logo + tagline on the brand gradient
Needs Pillow (with raqm for Telugu/Hindi, only used by make_screenshots.py) and numpy.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "moneybin" / "scripts"))
import make_logo as logo  # noqa: E402

OUT = HERE / "graphics"
FONTS = Path("/usr/share/fonts/truetype/noto")
TAGLINE = "Know where every rupee goes"


def font(name, size):
    for p in (FONTS / name, Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")):
        if p.exists():
            return ImageFont.truetype(str(p), size)
    return ImageFont.load_default(size)


def wide_gradient(w, h, top=logo.TOP, bottom=logo.BOTTOM):
    y = np.linspace(0, 1, h)[:, None]
    x = np.linspace(0, 1, w)[None, :]
    t = np.clip(0.55 * y + 0.45 * x, 0, 1)
    arr = np.zeros((h, w, 3), dtype=np.float32)
    for i in range(3):
        arr[..., i] = top[i] * (1 - t) + bottom[i] * t
    return Image.fromarray(arr.astype("uint8"), "RGB")


def icon_512():
    size = 512
    img = logo.gradient(size)                       # full-bleed: Play masks the corners itself
    img.alpha_composite(logo.fit(logo.GLYPHS["wave"](size), size, 1.0))
    img = img.convert("RGBA")
    a = np.array(img)
    a[..., 3] = 255                                  # fully opaque: no transparent pixels for Play to darken
    Image.fromarray(a, "RGBA").save(OUT / "icon-512.png", optimize=True)


def feature():
    w, h = 1024, 500
    img = wide_gradient(w, h).convert("RGBA")
    # soft gold glow behind the logo
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((40, 70, 400, 430), fill=logo.GOLD + (70,))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(70)))
    tile = logo.tile("wave", 300)
    shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((80, 112, 380, 412), radius=68, fill=(0, 30, 22, 120))
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(18)))
    img.alpha_composite(tile, (70, 100))
    d = ImageDraw.Draw(img)
    x = 420
    d.text((x, 118), "Money Bin", font=font("NotoSans-Bold.ttf", 46), fill=logo.GOLD)
    title = font("NotoSans-Bold.ttf", 54)
    words, lines, cur = TAGLINE.split(), [], ""
    for wd in words:  # wrap the tagline to the right column
        trial = (cur + " " + wd).strip()
        if d.textlength(trial, font=title) > w - x - 40 and cur:
            lines.append(cur)
            cur = wd
        else:
            cur = trial
    lines.append(cur)
    y = 186
    for ln in lines:
        d.text((x, y), ln, font=title, fill=(255, 255, 255))
        y += 66
    sub = font("NotoSans-Regular.ttf", 22)
    # Telugu/Devanagari words need their own fonts: draw the subline in pieces
    parts = [("Bank SMS & UPI alerts, sorted by person", "NotoSans-Regular.ttf")]
    d.text((x, y + 18), parts[0][0], font=sub, fill=(220, 245, 236))
    line2 = [("Maya speaks English · ", "NotoSans-Regular.ttf"), ("తెలుగు", "NotoSansTelugu-Regular.ttf"),
             (" · ", "NotoSans-Regular.ttf"), ("हिंदी", "NotoSansDevanagari-Regular.ttf")]
    cx = x
    for text, f in line2:
        fo = font(f, 22)
        d.text((cx, y + 52), text, font=fo, fill=(220, 245, 236))
        cx += d.textlength(text, font=fo)
    img.convert("RGB").save(OUT / "feature-1024x500.png", optimize=True)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    icon_512()
    feature()
    for p in sorted(OUT.glob("*.png")):
        im = Image.open(p)
        print(p.name, im.size, im.mode, p.stat().st_size // 1024, "KB")
