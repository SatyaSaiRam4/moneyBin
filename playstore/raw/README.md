# Raw phone screenshots (capture these, then run `make_screenshots.py`)

Put 8 **real** screenshots from the phone here as PNG, 1080–1440 px wide (any normal phone is fine; 1080×2400
works). Name them exactly as below: the part after `NN-` picks the caption.

| File | Screen | What should be on screen |
|---|---|---|
| `01-home.png` | Home | This month's money in/out and the latest payments |
| `02-payment.png` | Payment detail | One payment opened: amount, person, bank, purpose |
| `03-people.png` | People tab | List of people with sent / received totals |
| `04-person.png` | Person page | One person: history, loan/due, balance |
| `05-dues.png` | Dues | "Money to receive" and "Money to pay" |
| `06-reports.png` | Reports | Monthly report (where my money went / savings) |
| `07-maya.png` | Maya | A short conversation, e.g. "How much did I spend on food this month?" |
| `08-tracking.png` | Settings → Tracking | "Is tracking working?" with SMS / payment alerts on |

## Keep personal data out
- Best: sign out and use **"Try with sample data"** on the sign-in screen (example data, no account needed).
- Or, on a real account, turn on the **hide amounts (eye)** button and make sure no real names, phone numbers,
  UPI IDs or account numbers are visible. Play rejects screenshots showing someone's personal data.
- No notification shade, no other apps, no debug banners. Battery/clock in the status bar are fine.

## Capture
```bash
adb exec-out screencap -p > playstore/raw/01-home.png     # repeat per screen
python3 playstore/make_screenshots.py                     # -> playstore/screenshots/{en,te,hi}/*.png
python3 playstore/make_screenshots.py --fit               # optional: whole screen visible, smaller
```
Upload `screenshots/en/*` to the English (en-IN) listing, `te/*` to Telugu, `hi/*` to Hindi
(Play: 2–8 phone screenshots, 16:9 or 9:16, each side 320–3840 px; ours are 1080×1920).
