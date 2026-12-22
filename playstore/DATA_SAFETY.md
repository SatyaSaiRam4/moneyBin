# Data safety form (Play Console → Policy → App content → Data safety)

Derived from the code on 22 Dec 2026 (sources in brackets). Re-check when capture, Maya or attachments change.
Rule we used: when unsure, **declare more, not less** — Play flags under-declaration, never over-declaration.

## Step 1 — Data collection and security
| Question | Answer | Why |
|---|---|---|
| Does your app collect or share any of the required user data types? | **Yes** | |
| Is all of the user data collected by your app encrypted in transit? | **Yes** | Release build: HTTPS only, cleartext off (`res/xml/network_security_config.xml`, manifest `networkSecurityConfig`) |
| Which ways can users request that their data is deleted? | **"Users can request that data be deleted"** + in-app | Settings → Privacy → Delete my account (`DataPrivacyScreen`, `DELETE /v1/account`, `POST /v1/account/delete-now`) |
| Delete account URL | `https://moneybin-d56a.onrender.com/delete-account` | `Backend/app/routers/legal.py` |
| Does your app allow users to create an account? | **Yes** — "Username and password / OAuth / other" (email+password, Google, phone code) | `routers/auth.py` |
| Independent security review (MASA) | No | optional badge |
| UPI / payments compliance badges | n/a | |

## Step 2 — Data types
"Optional" = the user can use the app without it (Play wording: "Users can choose whether this data is collected").
"Ephemeral" = No for all (we store what we collect).

| Category → type | Collected | Shared | Required / optional | Purposes | Notes (source) |
|---|---|---|---|---|---|
| **Personal info → Name** | Yes | No | Optional | Account management, App functionality | Account name; Google profile name (`google_auth.py`) |
| **Personal info → Email address** | Yes | No | Optional* | Account management, App functionality (sign-in codes) | *Phone sign-in works without email |
| **Personal info → User IDs** | Yes | No | Required | Account management | Account id, Google `sub` (`models.py` User, identities) |
| **Personal info → Phone number** | Yes | No | Optional | Account management, App functionality | Phone sign-in; a picked contact's number is saved for that person |
| **Financial info → Purchase history** | Yes | **Yes** (see Gemini) | Optional | App functionality, Personalization | Payments: amount, direction, date, counterparty, UPI ID, reference (`schemas.py` EventIn) |
| **Financial info → Other financial info** | Yes | **Yes** (see Gemini) | Optional | App functionality | Bank name, last 4 digits of account, balance, loans, budgets, goals, imported statement rows |
| Financial info → User payment info | **No** | | | | Full card/account numbers are never collected (only last 4 digits; declared above) |
| **Messages → SMS or MMS** | Yes (conservative) | No | Optional | App functionality | Bank SMS read on device; only parsed payment fields leave the phone, never the text (`CaptureEngine.kt:9-12`). Declared because those fields come from SMS |
| **Messages → Other in-app messages** | Yes | **Yes** (see Gemini) | Optional | App functionality | Maya / Ask chat messages (masked, ≤30 days, `ai.py:34-35`) |
| **Photos and videos → Photos** | Yes | No | Optional | App functionality | Receipt photos, EXIF/GPS stripped, AES-256-GCM at rest (`attachments.py`) |
| **Audio → Voice or sound recordings** | Yes | No | Optional | App functionality | Voice notes ≤60 s; Maya speech itself is turned into text on the phone (Android SpeechRecognizer) |
| **Files and docs** | Yes | No | Optional | App functionality | Bank statements (PDF/CSV/Excel) parsed on server; file not kept, rows kept (`routers/imports.py`) |
| **Contacts** | Yes | No | Optional | App functionality | Only a contact the user picks in the system picker (name + number); no READ_CONTACTS |
| **App activity → Other user-generated content** | Yes | **Yes** (see Gemini) | Optional | App functionality | Notes, purposes, categories, person names the user types |
| App activity → App interactions / search history / installed apps | No | | | | No analytics SDK. (The notification listener checks the posting app's package name against an allow-list on device; that is not uploaded as an app list) |
| **Device or other IDs** | Yes | No | Required | Account management, Fraud prevention/security | Random install id + phone model for "Your phones" (`devices.py`, `deviceId.ts`) |
| Location (approx/precise) | No | | | | No location permission; receipt EXIF GPS removed |
| Web browsing, Health & fitness, Calendar, App info & performance (crash logs, diagnostics) | No | | | | No crash/analytics SDK in `package.json` or Gradle |

## The one "shared" item: Google Gemini (Maya / Ask)
- What is sent: the question (typed or the spoken transcript), recent chat turns, and the payment details needed
  to answer (amount, date, counterparty name, purpose, note), with phone numbers / UPI IDs / long digit runs masked
  (`services/ai_tools.py:43-50`, `routers/maya.py:439-473`, `routers/ai.py:147-183`).
- Only after the in-app consent "✓ Yes, allow" (`ai_consent_granted`, `src/i18n/parts/maya.ts:153-162`); simple
  Maya commands never reach Gemini; nothing is sent if the user never asks.
- Why it is declared **shared**: on Google's free Gemini API tier Google may use the content to improve its
  products, so Google is not acting purely as our service provider. If the owner moves to the **paid Gemini tier**
  (Google then processes on our behalf only), these three rows may be changed to **Shared: No**
  (Play: "transfers to a service provider that processes data on your behalf" are not sharing). Update
  `/privacy` and the Maya consent text at the same time.
- Purpose for the shared rows: **App functionality**.

## Not "sharing" (no declaration needed, but true)
- Render (server), Supabase (database), Brevo (email codes), MSG91/Twilio (SMS codes): service providers.
- Settlement links and groups: the user chooses to show their own data to a person (user-initiated transfer).
- ML Kit text recognition runs on device via Play services.

## Security practices summary (shown on the listing)
Encrypted in transit ✓ · You can request data deletion ✓ · No data shared with third parties for ads ✓
