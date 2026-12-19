#!/usr/bin/env python3
"""Builds every launcher icon and the in-app logo from the master artwork.

    python3 scripts/make_icons.py

Master: "Premium AI Finance Assistant Icon.png" (dark rounded square, green + gold emblem).
Writes:
  android/app/src/main/res/mipmap-*/ic_launcher.png            legacy rounded-square icon
  android/app/src/main/res/mipmap-*/ic_launcher_round.png      legacy round icon
  android/app/src/main/res/mipmap-*/ic_launcher_foreground.png adaptive icon foreground (emblem on transparent)
  android/app/src/main/res/mipmap-*/ic_launcher_monochrome.png Android 13 themed-icon silhouette
  src/assets/logo.png                                          in-app logo (rounded square, transparent corners)
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
MASTER = ROOT / "Premium AI Finance Assistant Icon.png"
RES = ROOT / "android/app/src/main/res"

LEGACY = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
ADAPTIVE = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}


def load_square():
    """The artwork with the black outside corners made transparent, cropped to the rounded square."""
    im = Image.open(MASTER).convert("RGB")
    probe = im.copy()
    # flood the black outside from a corner; the bright gold border stops it
    ImageDraw.floodfill(probe, (2, 2), (255, 0, 255), thresh=24)
    arr = np.array(probe)
    outside = (arr[..., 0] == 255) & (arr[..., 1] == 0) & (arr[..., 2] == 255)
    alpha = Image.fromarray(np.where(outside, 0, 255).astype("uint8"))
    alpha = alpha.filter(ImageFilter.GaussianBlur(1.2))  # soft anti-aliased edge
    rgba = im.convert("RGBA")
    rgba.putalpha(alpha)
    return rgba.crop(rgba.getbbox())


def emblem_alpha(square):
    """Emblem (green + gold shapes) on transparent: bright pixels inside the border keep their colour."""
    w, h = square.size
    inset = int(w * 0.085)  # drop the gold frame
    inner = square.crop((inset, inset, w - inset, h - inset)).convert("RGB")
    a = np.array(inner).astype(float)
    mx = a.max(axis=2)
    alpha = np.clip((mx - 46.0) / (96.0 - 46.0), 0, 1)  # soft threshold against the dark background
    # keep only the round emblem: drops the gold frame corners and background speckle
    hh, ww = mx.shape
    yy, xx = np.mgrid[0:hh, 0:ww]
    rad = np.hypot(xx - ww / 2, yy - hh / 2) / (min(ww, hh) / 2)
    alpha *= np.clip((0.99 - rad) / 0.03, 0, 1)
    out = np.dstack([a, alpha * 255]).astype("uint8")
    img = Image.fromarray(out, "RGBA")
    return img.crop(img.getbbox())


def fit(img, box, scale):
    """Centre `img` on a transparent box x box canvas, its larger side = scale * box."""
    k = scale * box / max(img.size)
    r = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
    canvas = Image.new("RGBA", (box, box), (0, 0, 0, 0))
    canvas.paste(r, ((box - r.width) // 2, (box - r.height) // 2), r)
    return canvas


def main():
    square = load_square()
    emblem = emblem_alpha(square)

    # round legacy icon: the square art inside a circle on its dark background
    def round_icon(size):
        base = fit(square, size, 1.0).convert("RGBA")
        mask = Image.new("L", (size * 4, size * 4), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
        mask = mask.resize((size, size), Image.LANCZOS)
        bg = Image.new("RGBA", (size, size), (4, 24, 28, 255))
        # scale the art up a little so the circle is filled by the dark panel, not the gold corners
        big = fit(square, size, 1.12)
        bg.alpha_composite(big)
        bg.putalpha(mask)
        return bg

    for dens, px in LEGACY.items():
        d = RES / f"mipmap-{dens}"
        d.mkdir(parents=True, exist_ok=True)
        fit(square, px, 1.0).save(d / "ic_launcher.png")
        round_icon(px).save(d / "ic_launcher_round.png")

    for dens, px in ADAPTIVE.items():
        d = RES / f"mipmap-{dens}"
        # the visible area of an adaptive icon is the centre 66%: keep the emblem inside ~58%
        fg = fit(emblem, px, 0.60)
        fg.save(d / "ic_launcher_foreground.png")
        # themed (monochrome) icon: white silhouette of the emblem
        a = np.array(fg)
        sil = np.zeros_like(a)
        sil[..., :3] = 255
        sil[..., 3] = a[..., 3]
        Image.fromarray(sil, "RGBA").save(d / "ic_launcher_monochrome.png")

    assets = ROOT / "src/assets"
    assets.mkdir(parents=True, exist_ok=True)
    logo = square.resize((512, 512), Image.LANCZOS)
    logo.save(assets / "logo.png", optimize=True)
    print("done:", square.size, "emblem", emblem.size)


if __name__ == "__main__":
    main()
