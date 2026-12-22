#!/usr/bin/env python3
"""Captioned Play Store screenshots from real phone screenshots.

    python3 playstore/make_screenshots.py                 # every raw/*.png, languages en te hi
    python3 playstore/make_screenshots.py --lang en       # one language
    python3 playstore/make_screenshots.py --fit           # show the whole phone screen (smaller) instead of cropping

Input:  playstore/raw/01-home.png ... 08-tracking.png (real captures, 1080-1440 px wide; see raw/README.md).
Output: playstore/screenshots/<lang>/<same name>.png, 1080x1920 (9:16), 24-bit PNG (no alpha), well under 8 MB.
A caption band on the brand gradient sits on top; the phone screen sits below it with rounded corners.
Captions come from CAPTIONS below (keyed by the file name without the "NN-" prefix).
Needs Pillow built with raqm (Telugu / Devanagari shaping) and numpy.
"""
import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, features

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
OUT = HERE / "screenshots"
W, H = 1080, 1920
BAND = 470            # caption band height
TOP = (16, 168, 124)
BOTTOM = (4, 78, 60)
GOLD = (250, 204, 21)
FONTS = Path("/usr/share/fonts/truetype/noto")
FONT_FILES = {
    "en": ("NotoSans-Bold.ttf", "NotoSans-Regular.ttf"),
    "te": ("NotoSansTelugu-Bold.ttf", "NotoSansTelugu-Regular.ttf"),
    "hi": ("NotoSansDevanagari-Bold.ttf", "NotoSansDevanagari-Regular.ttf"),
}

# (headline, sub-line) per screen and language. Short, plain, honest: no "100% automatic" claims.
CAPTIONS = {
    "home": {
        "en": ("Know where every rupee goes", "Payments from bank SMS and UPI alerts, in one place"),
        "te": ("ప్రతి రూపాయి ఎక్కడికి వెళ్తుందో తెలుసుకోండి", "బ్యాంక్ SMS, UPI అలర్ట్‌ల నుండి చెల్లింపులు ఒకే చోట"),
        "hi": ("जानिए हर रुपया कहाँ गया", "बैंक SMS और UPI अलर्ट से भुगतान, एक ही जगह"),
    },
    "payment": {
        "en": ("Every payment, clearly", "Who, how much, which bank, and what it was for"),
        "te": ("ప్రతి చెల్లింపు స్పష్టంగా", "ఎవరికి, ఎంత, ఏ బ్యాంక్, దేనికోసం"),
        "hi": ("हर भुगतान, साफ़-साफ़", "किसे, कितना, कौन-सा बैंक, और किसलिए"),
    },
    "people": {
        "en": ("Money sorted by person", "See what you sent and got from each person"),
        "te": ("వ్యక్తుల వారీగా డబ్బు", "ఒక్కొక్కరికి ఇచ్చింది, వచ్చింది చూడండి"),
        "hi": ("व्यक्ति के हिसाब से पैसा", "हर व्यक्ति को दिया और उससे मिला, देखें"),
    },
    "person": {
        "en": ("One page per person", "Full history, loans and what is still due"),
        "te": ("ఒక్కొక్కరికి ఒక పేజీ", "పూర్తి చరిత్ర, అప్పులు, ఇంకా రావాల్సింది"),
        "hi": ("हर व्यक्ति का एक पेज", "पूरा हिसाब, उधार और जो अभी बाकी है"),
    },
    "dues": {
        "en": ("Never forget a due", "Money to get back and money to pay, with reminders"),
        "te": ("బాకీలు మర్చిపోకండి", "రావాల్సిన, ఇవ్వాల్సిన డబ్బు, గుర్తు చేస్తుంది"),
        "hi": ("कोई बकाया न भूलें", "लेना-देना, याद दिलाने के साथ"),
    },
    "reports": {
        "en": ("Simple monthly reports", "Where your money went, and how much you saved"),
        "te": ("సులభమైన నెలవారీ రిపోర్ట్‌లు", "డబ్బు ఎక్కడ ఖర్చయింది, ఎంత మిగిలింది"),
        "hi": ("आसान मासिक रिपोर्ट", "पैसा कहाँ गया और कितनी बचत हुई"),
    },
    "maya": {
        "en": ("Just ask Maya", "Your money helper speaks English, తెలుగు and हिंदी"),
        "te": ("మాయను అడగండి", "తెలుగు, English, हिंदी లో మాట్లాడుతుంది"),
        "hi": ("बस माया से पूछिए", "हिंदी, English और తెలుగు में बात करती है"),
    },
    "tracking": {
        "en": ("You stay in control", "Only bank messages are read, never chats. Turn it off any time"),
        "te": ("నియంత్రణ మీ చేతిలో", "బ్యాంక్ మెసేజ్‌లు మాత్రమే, చాట్‌లు కాదు. ఎప్పుడైనా ఆపేయవచ్చు"),
        "hi": ("नियंत्रण आपके हाथ में", "सिर्फ़ बैंक मैसेज पढ़े जाते हैं, चैट नहीं। कभी भी बंद करें"),
    },
}


def _load(name, size):
    p = FONTS / name
    if not p.exists():
        p = FONTS / FONT_FILES["en"][0 if "Bold" in name else 1]
    layout = ImageFont.Layout.RAQM if features.check("raqm") else ImageFont.Layout.BASIC
    return ImageFont.truetype(str(p), size, layout_engine=layout)


def _script(ch):
    o = ord(ch)
    if 0x0C00 <= o <= 0x0C7F:
        return "te"
    if 0x0900 <= o <= 0x097F:
        return "hi"
    if ch.isalpha() and o < 0x0250:
        return "en"
    return None  # spaces, digits, punctuation: stay with the current run


class Font:
    """One size/weight in all three scripts: text is split into runs and each run uses its own Noto font."""

    def __init__(self, lang, bold, size):
        self.size = size
        self.f = {k: _load(v[0 if bold else 1], size) for k, v in FONT_FILES.items()}
        self.base = lang

    def runs(self, text):
        out, cur, sc = [], "", None
        for ch in text:
            s = _script(ch)
            if s and sc and s != sc:
                out.append((cur, sc))
                cur = ""
            if s:
                sc = s
            cur += ch
        if cur:
            out.append((cur, sc or self.base))
        return [(t, self.f[k]) for t, k in out]

    def length(self, draw, text):
        return sum(draw.textlength(t, font=f) for t, f in self.runs(text))

    def draw_centered(self, draw, cx, y, text, fill):
        x = cx - self.length(draw, text) / 2
        for t, f in self.runs(text):
            draw.text((x, y), t, font=f, fill=fill)
            x += draw.textlength(t, font=f)


def font(lang, bold, size):
    return Font(lang, bold, size)


def gradient(w, h):
    y = np.linspace(0, 1, h)[:, None]
    x = np.linspace(0, 1, w)[None, :]
    t = np.clip(0.6 * y + 0.4 * x, 0, 1)
    arr = np.zeros((h, w, 3), dtype=np.float32)
    for i in range(3):
        arr[..., i] = TOP[i] * (1 - t) + BOTTOM[i] * t
    return Image.fromarray(arr.astype("uint8"), "RGB").convert("RGBA")


def wrap(draw, text, fnt, width):
    lines, cur = [], ""
    for word in text.split():
        trial = (cur + " " + word).strip()
        if cur and fnt.length(draw, trial) > width:
            lines.append(cur)
            cur = word
        else:
            cur = trial
    return lines + [cur] if cur else lines


def fit_text(draw, text, lang, bold, start, min_size, width, max_lines):
    size = start
    while size > min_size:
        f = font(lang, bold, size)
        lines = wrap(draw, text, f, width)
        if len(lines) <= max_lines:
            return f, lines
        size -= 4
    f = font(lang, bold, min_size)
    return f, wrap(draw, text, f, width)


def compose(raw_path, lang, fit=False):
    key = raw_path.stem.split("-", 1)[-1]
    if key not in CAPTIONS:
        raise SystemExit(f"{raw_path.name}: no caption for '{key}' (expected one of {', '.join(CAPTIONS)})")
    head, sub = CAPTIONS[key][lang]
    img = gradient(W, H)
    d = ImageDraw.Draw(img)
    margin = 70
    hf, hlines = fit_text(d, head, lang, True, 76, 48, W - 2 * margin, 2)
    sf, slines = fit_text(d, sub, lang, False, 40, 28, W - 2 * margin, 2)
    lh, sh = int(hf.size * 1.35), int(sf.size * 1.45)
    block = len(hlines) * lh + 18 + len(slines) * sh
    y = max(60, (BAND - block) // 2)
    for ln in hlines:
        hf.draw_centered(d, W / 2, y, ln, (255, 255, 255))
        y += lh
    y += 18
    for ln in slines:
        sf.draw_centered(d, W / 2, y, ln, (222, 246, 237))
        y += sh
    d.rounded_rectangle((W / 2 - 40, BAND - 34, W / 2 + 40, BAND - 26), radius=4, fill=GOLD)

    shot = Image.open(raw_path).convert("RGB")
    avail_h = H - BAND - (60 if fit else 0)
    if fit:  # whole screen visible
        scale = min(avail_h / shot.height, (W - 2 * margin) / shot.width)
    else:    # wider phone, bottom of the screen runs off the image
        scale = (W - 2 * 110) / shot.width
    sw, shh = round(shot.width * scale), round(shot.height * scale)
    shot = shot.resize((sw, shh), Image.LANCZOS)
    x0, y0 = (W - sw) // 2, BAND
    radius = 44
    mask = Image.new("L", (sw, shh), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw - 1, shh - 1), radius=radius, fill=255)
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((x0 - 4, y0 + 8, x0 + sw + 4, y0 + shh + 12), radius=radius,
                                             fill=(0, 25, 18, 150))
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(22)))
    # thin dark bezel
    bezel = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(bezel).rounded_rectangle((x0 - 10, y0 - 10, x0 + sw + 10, y0 + shh + 10), radius=radius + 10,
                                            fill=(18, 22, 20, 255))
    img.alpha_composite(bezel)
    img.paste(shot, (x0, y0), mask)
    return img.convert("RGB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", choices=list(FONT_FILES), action="append")
    ap.add_argument("--fit", action="store_true", help="show the whole phone screen instead of cropping the bottom")
    a = ap.parse_args()
    raws = sorted(RAW.glob("*.png"))
    if not raws:
        sys.exit(f"no screenshots in {RAW}: capture them first (see raw/README.md)")
    for lang in a.lang or list(FONT_FILES):
        (OUT / lang).mkdir(parents=True, exist_ok=True)
        for r in raws:
            w = Image.open(r).width
            if not 1080 <= w <= 1440:
                print(f"warning: {r.name} is {w}px wide (expected 1080-1440)")
            out = OUT / lang / r.name
            compose(r, lang, a.fit).save(out, optimize=True)
            print(out.relative_to(HERE), f"{out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
