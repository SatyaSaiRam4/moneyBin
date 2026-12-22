# Google Play publishing checklist — Money Bin (`com.moneybin`)

Work top to bottom. ☐ = owner action in Play Console; the file says what to paste.
Legal URLs (live after the backend with `app/routers/legal.py` is deployed):
`https://moneybin-d56a.onrender.com/privacy` · `/terms` · `/delete-account` (same paths on `moneybin.onrender.com`).

## 0. Before you start (owner)
- ☐ Google Play developer account (one-time US$25), identity verification done. Personal account is fine.
- ☐ Set `SUPPORT_EMAIL=<your contact email>` (and optionally `LEGAL_DEVELOPER_NAME`) on Render, deploy the
  backend, open the 3 URLs above and check they load.
- ☐ **Fix the two policy blockers** (`PERMISSIONS_DECLARATION.md` §5, §6): add the prominent-disclosure sheets +
  "Not now" in onboarding, and remove `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`. Then build a new AAB.
- ☐ Create the reviewer account (`APP_ACCESS.md`).
- ☐ Capture 8 screenshots → `python3 playstore/make_screenshots.py` (`raw/README.md`).
- ☐ Build `./gradlew bundleRelease` with the real upload key (`BUILD.md`).

## 1. Create app
All apps → Create app: name **Money Bin: Expense Tracker**, default language **English (India)**, **App**,
**Free**, accept declarations (Developer Program Policies, US export laws).

## 2. Store presence
| Page / field | Answer / file |
|---|---|
| Main store listing — app name, short & full description | `listing/en-IN/*.txt` (+ `te`, `hi` translations) — `LISTING.md` |
| App icon | `graphics/icon-512.png` |
| Feature graphic | `graphics/feature-1024x500.png` |
| Phone screenshots (2–8) | `screenshots/en/*.png` (te/hi per translation) |
| Store settings — category | **Finance** |
| Store settings — tags | Personal finance, Budgeting (choose from list) |
| Store settings — contact email | **owner fills** (public) |
| Store settings — website / phone | optional |

## 3. Policy → App content (every item must show "completed")
| Item | Answer | File |
|---|---|---|
| Privacy policy | `https://moneybin-d56a.onrender.com/privacy` | `Backend/app/routers/legal.py` |
| App access | Restricted → 2 instructions (sample data + reviewer login) | `APP_ACCESS.md` |
| Ads | **No** | `ADS.md` |
| Content rating | IARC questionnaire, "All other app types" → 3+, Users Interact | `CONTENT_RATING.md` |
| Target audience | **18+** only; not appealing to children | `TARGET_AUDIENCE.md` |
| News app | **No** | `GOVERNMENT_APPS.md` |
| COVID-19 apps | **No / not applicable** | `GOVERNMENT_APPS.md` |
| Data safety | as listed; delete URL `/delete-account` | `DATA_SAFETY.md` |
| Government apps | **No** | `GOVERNMENT_APPS.md` |
| Financial features | Budgeting / expense tracking only; no loans, no payments | `FINANCIAL_FEATURES.md` |
| Health apps | **No health features** | `GOVERNMENT_APPS.md` |
| Advertising ID | **No** (no AD_ID in merged manifest — verified) | `ADS.md` |
| Sensitive permissions → SMS and Call Log | READ_SMS + RECEIVE_SMS, "SMS-based money management", text + demo video | `PERMISSIONS_DECLARATION.md` §1, §7 |
| Foreground service permissions | Microphone — "Hey Maya" wake word, + video | `PERMISSIONS_DECLARATION.md` §2 |
| (Only if still in manifest) Battery optimisation | remove the permission instead | `PERMISSIONS_DECLARATION.md` §5 |

## 4. Testing (new personal developer accounts)
Accounts created after Nov 2023 must run a **closed test with at least 12 testers opted in for 14 days in a row**
before they can apply for Production.
- ☐ Test and release → Testing → **Closed testing** → create track "alpha".
- ☐ Testers: an email list (Google accounts) of **≥12 people** (aim 15–20; some drop out). Share the opt-in link;
  each must tap "Become a tester" and install from Play.
- ☐ Upload the AAB (`app-release.aab`), release name `1.0.0 (2)`, release notes = `listing/*/whats_new.txt`.
- ☐ Countries for the test: India.
- ☐ Keep ≥12 testers opted in for **14 consecutive days**; ship at least one update during the test (bump
  `versionCode`) and collect feedback — the production application asks about it.
- ☐ Dashboard → "Apply for production": answer the questions (who tested, feedback, what changed).
- Internal testing track (up to 100 testers, instant) is useful for your own quick checks but does **not** count
  toward the 12/14 rule.

## 5. Production release
| Field | Answer |
|---|---|
| Countries / regions | **India** (add more later) |
| Pricing | **Free** (cannot change to paid later) |
| App bundle | `moneybin/android/app/build/outputs/bundle/release/app-release.aab` (new `versionCode`) |
| Release name | `1.0.0 (<versionCode>)` |
| Release notes | en-IN / te / hi `whats_new.txt` |
| Rollout | start at 20% staged rollout, watch Android vitals / reviews, then 100% |
| Device catalogue | phones only; leave defaults (minSdk 24 = Android 7.0+) |
| Play App Signing | accepted; then add the app-signing SHA-1 to Google sign-in OAuth (`BUILD.md`) |

## 6. After approval
- ☐ Install from Play on a fresh phone: sign in with Google (checks the OAuth SHA-1), SMS capture, notification
  capture, Maya, "Hey Maya".
- ☐ Keep `versionCode` increasing; update Data safety + `/privacy` whenever data use changes.
- ☐ Reply to the policy emails from Play within their deadline (usually 7 days).
