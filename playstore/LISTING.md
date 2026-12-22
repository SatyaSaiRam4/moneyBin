# Main store listing (Play Console → Grow users → Store presence → Main store listing)

Default language: **English (India) – en-IN**. Add translations: **Telugu – te**, **Hindi – hi-IN**
(Play Console → Main store listing → Manage translations → Add your own translations).

| Field | Limit | File | Length |
|---|---|---|---|
| App name | 30 | `listing/<lang>/title.txt` | en 26 · te 25 · hi 22 |
| Short description | 80 | `listing/<lang>/short_description.txt` | en 77 · te 80 · hi 76 |
| Full description | 4000 | `listing/<lang>/full_description.txt` | en 2397 · te 2325 · hi 2120 |
| Release notes ("What's new") | 500 | `listing/<lang>/whats_new.txt` | en 321 · te 308 · hi 284 |

Paste each file's text as it is (no Markdown; Play shows plain text, the ★ and • are plain characters).
Re-count after edits: `for f in playstore/listing/*/*.txt; do python3 -c "import sys;print(sys.argv[1],len(open(sys.argv[1]).read().rstrip()))" $f; done`

## Copy rules we followed (keep them when editing)
- No "100% automatic", "never miss a payment", "#1", "best" or other unverifiable claims (Play metadata policy
  and honesty: some banks don't send SMS for small UPI payments).
- Says plainly that it reads bank SMS / payment alerts **with permission**, what leaves the phone, and that every
  permission is optional.
- No other brand's logos in graphics. Payment-app names in the text only describe which alerts are read.
- Maya's use of Google AI is mentioned, with consent.

## Graphics
| Asset | Spec | File |
|---|---|---|
| App icon | 512×512, 32-bit PNG, ≤1 MB, full square (Play rounds it) | `graphics/icon-512.png` |
| Feature graphic | 1024×500, JPG or 24-bit PNG (no alpha) | `graphics/feature-1024x500.png` |
| Phone screenshots | 2–8, 9:16, 320–3840 px per side | `screenshots/<lang>/*.png` after capture (see `raw/README.md`) |
| 7"/10" tablet screenshots | optional | skip (phone-only app) |
| Video | optional YouTube URL | skip |

Regenerate: `python3 playstore/make_graphics.py` and `python3 playstore/make_screenshots.py`.

## Store settings (Store presence → Store settings)
- App category: **Application → Finance**
- Tags: Personal finance, Budgeting, Expense tracker (pick up to 5 from Play's list)
- Contact email: **owner fills in** (required, shown publicly; use the same address as `SUPPORT_EMAIL` on Render)
- Phone / website: optional (website: `https://moneybin-d56a.onrender.com/privacy` is acceptable, or leave blank)
- External marketing: on (default)
