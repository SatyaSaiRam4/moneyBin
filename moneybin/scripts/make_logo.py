#!/usr/bin/env python3
"""MoneyTrack logo + every app icon, drawn from code (no stock artwork).

    python3 scripts/make_logo.py            # writes icons + src/assets/logo.png (design "wave")
    python3 scripts/make_logo.py --sheet    # also writes a contact sheet of the candidate designs

Design "wave": a deep-emerald rounded tile with a white geometric M. The M's two diagonals meet in a gold
spark (Maya's voice) and the right stroke rises higher than the left (money going up).
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android/app/src/main/res"
LEGACY = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
ADAPTIVE = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}

TOP = (16, 168, 124)      # lighter emerald
BOTTOM = (4, 78, 60)      # deep emerald
GOLD = (250, 204, 21)
WHITE = (255, 255, 255)
SS = 4                    # supersampling


def gradient(size, top=TOP, bottom=BOTTOM):
    h = np.linspace(0, 1, size)[:, None]
    w = np.linspace(0, 1, size)[None, :]
    t = np.clip(0.75 * h + 0.25 * w, 0, 1)  # slightly diagonal
    arr = np.zeros((size, size, 3), dtype=np.float32)
    for i in range(3):
        arr[..., i] = top[i] * (1 - t) + bottom[i] * t
    return Image.fromarray(arr.astype("uint8"), "RGB").convert("RGBA")


def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return m


def stroke_path(draw, pts, width, color):
    """A polyline with round caps and joins."""
    r = width / 2
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        draw.line([(x0, y0), (x1, y1)], fill=color, width=int(width))
    for x, y in pts:
        draw.ellipse((x - r, y - r, x + r, y + r), fill=color)


def glyph_wave(size):
    """White M + gold spark on transparent, drawn inside the central 60% of the canvas."""
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # M geometry in unit coordinates of the central box
    L, R, T, B = 0.26, 0.74, 0.27, 0.73
    mid = 0.50
    pts = [
        (L, B),            # left foot
        (L, T + 0.07),     # left top (a little lower: the right stroke rises higher)
        (mid, 0.60),       # valley
        (R, T - 0.02),     # right top (higher)
        (R, B),            # right foot
    ]
    pts = [(x * s, y * s) for x, y in pts]
    stroke_path(d, pts, 0.078 * s, WHITE)
    # gold spark above the valley (Maya's voice)
    cx, cy, r = mid * s, 0.415 * s, 0.047 * s
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=GOLD)
    # two thin voice arcs above the spark (solid gold: translucent gold looked muddy on green)
    for k in (2.0, 3.0):
        rr = r * k
        d.arc((cx - rr, cy - rr, cx + rr, cy + rr), start=215, end=325, fill=GOLD, width=max(2, int(0.013 * s)))
    return img.resize((size, size), Image.LANCZOS)


def glyph_orb(size):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c = s / 2
    for r, a, w in ((0.34, 70, 0.02), (0.26, 130, 0.025)):
        d.ellipse((c - r * s, c - r * s, c + r * s, c + r * s), outline=WHITE + (a,), width=int(w * s))
    r = 0.17 * s
    d.ellipse((c - r, c - r, c + r, c + r), fill=WHITE)
    r2 = 0.07 * s
    d.ellipse((c - r2, c - r2 - 0.0 * s, c + r2, c + r2), fill=TOP)
    d.ellipse((c + 0.13 * s, c - 0.27 * s, c + 0.2 * s, c - 0.2 * s), fill=GOLD)
    return img.resize((size, size), Image.LANCZOS)


def glyph_bars(size):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    heights = [0.26, 0.42, 0.58, 0.40, 0.30]
    w = 0.078 * s
    gap = 0.052 * s
    total = len(heights) * w + (len(heights) - 1) * gap
    x = (s - total) / 2
    for i, h in enumerate(heights):
        hh = h * s
        y0 = (s - hh) / 2
        col = GOLD if i == 2 else WHITE
        d.rounded_rectangle((x, y0, x + w, y0 + hh), radius=w / 2, fill=col)
        x += w + gap
    return img.resize((size, size), Image.LANCZOS)


GLYPHS = {"wave": glyph_wave, "orb": glyph_orb, "bars": glyph_bars}


def tile(design, size, radius_frac=0.225, with_shadow=False):
    """The full rounded-square app tile (gradient + glyph), transparent corners."""
    base = gradient(size)
    base.alpha_composite(GLYPHS[design](size))
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(base, (0, 0), rounded_mask(size * 4, int(size * 4 * radius_frac)).resize((size, size), Image.LANCZOS))
    return out


def fit(img, box, scale):
    k = scale * box / max(img.size)
    r = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
    canvas = Image.new("RGBA", (box, box), (0, 0, 0, 0))
    canvas.paste(r, ((box - r.width) // 2, (box - r.height) // 2), r)
    return canvas


def write_all(design):
    master = tile(design, 1024)
    for dens, px in LEGACY.items():
        d = RES / f"mipmap-{dens}"
        d.mkdir(parents=True, exist_ok=True)
        master.resize((px, px), Image.LANCZOS).save(d / "ic_launcher.png")
        # round icon: the gradient disc with the glyph
        disc = gradient(px * 4)
        disc.alpha_composite(GLYPHS[design](px * 4))
        m = Image.new("L", (px * 4, px * 4), 0)
        ImageDraw.Draw(m).ellipse((0, 0, px * 4 - 1, px * 4 - 1), fill=255)
        out = Image.new("RGBA", (px * 4, px * 4), (0, 0, 0, 0))
        out.paste(disc, (0, 0), m)
        out.resize((px, px), Image.LANCZOS).save(d / "ic_launcher_round.png")
    for dens, px in ADAPTIVE.items():
        d = RES / f"mipmap-{dens}"
        # the visible area of an adaptive icon is the centre 66% (a circle): shrink the glyph so a round mask
        # never clips the M's feet
        g = fit(GLYPHS[design](px), px, 0.72)
        g.save(d / "ic_launcher_foreground.png")
        a = np.array(g)
        sil = np.zeros_like(a)
        sil[..., :3] = 255
        sil[..., 3] = a[..., 3]
        Image.fromarray(sil, "RGBA").save(d / "ic_launcher_monochrome.png")
    assets = ROOT / "src/assets"
    assets.mkdir(parents=True, exist_ok=True)
    master.resize((512, 512), Image.LANCZOS).save(assets / "logo.png", optimize=True)
    # adaptive background colour = the gradient's mid tone
    mid = tuple(int((TOP[i] + BOTTOM[i]) / 2) for i in range(3))
    col = "#%02X%02X%02X" % mid
    colors = RES / "values/colors.xml"
    txt = colors.read_text()
    import re
    txt = re.sub(r'<color name="launcher_background">[^<]*</color>', f'<color name="launcher_background">{col}</color>', txt)
    colors.write_text(txt)
    print("wrote icons for design", design, "background", col)


def sheet():
    cell = 360
    img = Image.new("RGBA", (cell * 3, cell + 90), (246, 247, 249, 255))
    d = ImageDraw.Draw(img)
    for i, name in enumerate(("wave", "orb", "bars")):
        t = tile(name, cell - 60)
        img.alpha_composite(t, (i * cell + 30, 30))
        # as it looks small, on a white home-screen
        small = tile(name, 64)
        img.alpha_composite(small, (i * cell + 148, cell - 20))
        d.text((i * cell + 30, cell + 40), name, fill=(60, 60, 60, 255))
    out = Path("/tmp/claude-1001/s/483542344409/scratchpad/logo_sheet.png")
    img.convert("RGB").save(out)
    print("sheet", out)


if __name__ == "__main__":
    if "--sheet" in sys.argv:
        sheet()
    design = "wave"
    for a in sys.argv[1:]:
        if a in GLYPHS:
            design = a
    if "--sheet" not in sys.argv:
        write_all(design)
