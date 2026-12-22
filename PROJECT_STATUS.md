# MoneyTrack — Project Status (single source of truth)

Last updated: **20 Dec 2026** (pre-publish audit) · Repo root contains `moneybin/` (React Native app) and `Backend/` (FastAPI).
Other docs: `moneybin/RELEASE_REPORT.md` (this build), `moneybin/SECURITY_REVIEW.md`, `Backend/API_CONTRACT.md`, `docs/CAPTURE.md`, `docs/MAYA*.md`.
Older per-version `moneybin/FEATURE_INVENTORY*.md` and `DESIGN_*.md` are historical and carry a status note at the top.

Legend: ✅ built and covered by automated tests · 🟡 built, **not verified on a real device** · ⬜ not built · 🔑 needs a key or decision from the owner

---

## 1. What the app is

MoneyTrack is an Android-first personal money tracker for India. It reads bank SMS and UPI-app notifications (PhonePe, GPay, Paytm, BHIM …) on the phone, turns them into payments, matches them to people ("who owes whom"), shows reports, and has **Maya**, a voice + text assistant (phone speech recognition and phone text-to-speech, Gemini text only, server-side; ₹0 recurring voice cost). Four tabs: **Home · People · Reports · Maya**. Plain words, big buttons (see `moneybin/DESIGN_SIMPLE.md`). A demo mode runs on sample data without a login.

## 2. Features

### Implemented (✅ automated tests; 🟡 on device unless listed in §6)
- **Capture:** bank SMS (receiver + catch-up inbox reader, new profiles start fresh, returning profiles catch up from the server watermark) and payment-app notifications; OTP/PIN/promo/mandate/balance-only messages are rejected on the phone; encrypted on-phone queue, retry with backoff, owner-tagged so a second profile never mixes payments; duplicates across SMS + PhonePe/Paytm/GPay alerts merge into one payment (equal reference merges without a time limit, different references never merge, 15-minute window otherwise).
- **Payments:** manual entry, CSV / PDF statement import with reconcile, edit / split / merge / undo, categories and purposes, receipts and voice notes (AES-256-GCM vault, on-device OCR), self-transfer / card-bill detection, accuracy ("Record health") and review inbox.
- **People:** persons with aliases and UPI ids, loans / repayments / partial settlements (FIFO), "Money to receive / pay", "Needs your answer", Notification Centre, "Who was it?" notification (name inline, contact, Maya card), settlement share links, shared groups with invites.
- **Reports:** Savings and Where-my-money-went tabs, filters by date / bank / app / person, PDF + CSV download, budgets, goals, safe-to-spend, forecast, compare, annual summary, money leaks, regular payments.
- **Maya:** local command router (no network), backend tool registry (server computes all money, model never does), confirm-before-save cards with voice-safe metadata (a spoken "yes" that the server is unsure about becomes a "please tap" card), ambiguity lists ("two Rameshes — which one?"), follow-ups, review walkthrough, offline policy (see §3), notification context ("who was it?" opens Maya on that payment), hands-free conversation, "Hey Maya" (Vosk, opt-in, model downloaded with a pinned hash), assistant gesture / tile / shortcut.
- **Accounts:** email + password with e-mail codes, Google sign-in, mobile-number sign-in (hidden until an SMS provider is configured), linked sign-in ways with Primary / Linked tags, your phones, capture owner prompt, recent-sign-in gate for sensitive actions, sign-out / delete sheets, 7-day deletion grace, backup / restore.

- **Fingerprint unlock (Dec 2026, builder S):** Settings → Privacy & security → "Fingerprint unlock" (only on phones with a sensor; no finger saved → "Set up fingerprint in phone settings" opens the phone's enrol screen). Turning it on needs one good scan; it can be the only lock (the phone's screen lock is the fallback inside the system prompt) or sit on top of the app PIN. The lock screen opens on a big fingerprint button and shows the system prompt at once; "Use PIN" switches to the pad; cancel → PIN pad, lockout → PIN pad with a plain message. The Maya card on a payment notification asks first when the lock is on (skipped only while the app is open and unlocked, same "lock again after" time). Native: `AppLockModule` (`getBiometricStatus` with class strong/weak, `authenticate` STRONG|WEAK + DEVICE_CREDENTIAL, `openBiometricEnroll`), pure logic in `lock/BiometricLogic.kt`. Tests: `__tests__/fingerprintLock.test.tsx`, `__tests__/cardLock.test.tsx`, `BiometricLogicTest.kt`. 🟡 real prompt not yet tried on a phone.

### Improved in this audit round
- Maya offline policy is now enforced (it only existed as a tested helper before).
- Maya opened from a "who was it?" notification now really sends that payment as context on the first turn (it was lost in a stale closure) and still answers when the payment cannot be loaded.
- SMS parser: balance-enquiry messages for HDFC / PNB / IDFC / Yes ("balance as on 14-12-26 is INR …"), cheque deposits "under clearing" and "UPI/P2P/<ref>/NAME" references are handled; +38 corpus cases (EMI debits for 11 banks, balance enquiries, offers, mandates, UPI formats).
- Security: dev-login guard, group detach on account deletion, provider-error logs trimmed, `network_security_config` (see `moneybin/SECURITY_REVIEW.md`).
- API contract now ends with a generated, test-checked index of every endpoint.

### Hidden (built, reachable only through More tools / Settings)
Import (Settings → Bank accounts → …, Payments empty state), Review inbox, Vault (Settings), Compare periods, Forecast, Safe to spend, Emergency fund, Net worth, Planning rules, Annual summary, Money leaks, Refunds, Regular payments (all in Reports → More tools). Old names `Recurring`, `Subscriptions`, `UpcomingDues` open the one **Regular payments** screen. `Plan` / `Budgets` / `Goals` / `Health` have no menu entry; Maya ("open budgets", "record health") and the budget alert deep links open them. Tab roots are exactly Home / People / Reports / Maya (test `routesResolve.test.ts`).

### Removed
- **Shopping / Smart Cart** (tab, carts, calculator, voice list, bill scan, price history, barcode scanner, Open Food Facts) — removed 19 Dec 2026. DB tables `carts`, `cart_items`, `products`, `user_products`, `price_history` and their migrations are **kept** on purpose (no destructive migration; export / restore / purge still cover them). Verified this round: no route, Maya intent, Maya tool, native module or dependency mentions it (the *spending category* named "Shopping" is a normal category). Tests: `Backend/tests/test_shopping_removed.py`, `__tests__/routesResolve.test.ts`.
- ⓘ info tooltips / guides (no-op `InfoTip` / `GuideTip` stubs and the `guide` prop remain only so ~12 screens keep compiling; to be deleted with the UI restyle). Old `RecurringScreen` and "classic" Reports screens (superseded). Unused `@react-native/new-app-screen` dependency.

## 3. Architecture summary

- **App** (React Native 0.89, Hermes, TypeScript): `src/navigation` (custom stack, 4 tab roots), `src/api` (real client with two-server failover + a full mock API for demo mode), `src/services` (capture sync, offline queue, deep links), `src/maya` (router, conversation state machine, offline policy, voice engine), `src/native` (bridges). Kotlin (`android/.../com/moneybin`): capture (SmsReceiver, SmsInboxReader, PaymentNotificationListener, `TxnParser`, `BankPatterns`, encrypted `CaptureQueue`), voice (WakeWord, Vosk), quick "who was it?" notification, biometric lock.
- **Backend** (FastAPI, SQLAlchemy 2, Alembic, Postgres): backend-owned auth (JWT access 15 min + rotating refresh 60 days), every table keyed by `owner_id`, deterministic ledger / obligation / dedupe services, Maya tool registry + Gemini text, encrypted attachments, scheduled deletion purge on startup. Alembic head `c3a9d1e7b5f2` (no migration added this round).
- **Capture pipeline:** phone parses → owner-tagged encrypted queue → `POST /v1/events/batch` (idempotent by `event_key`; server merges channels) → payment + Notification Centre item.

## 4. Deploy & config

Render runs **two identical web services** sharing one Postgres (Supabase): `https://moneybin.onrender.com` and `https://moneybin-d56a.onrender.com` (both listed in `moneybin/src/config.ts`; the app remembers the one that last worked and switches when it is down). Root `Backend`, build `pip install -r requirements.txt`, start `alembic upgrade head && uvicorn main:app --host 0.0.0.0 --port $PORT`, `PYTHON_VERSION=3.12.3`.
**Health URL:** `GET|HEAD https://moneybin.onrender.com/health` → `{"status":"ok"}` (also `/` and `/db-check`; HEAD supported so UptimeRobot's free plan works; point one monitor at each server to keep both warm).

| Setting (Render env) | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Supabase session pooler (rotate the password that was shared in chat) |
| `JWT_SECRET` | yes | ≥ 32 random chars. Unset → derived from the DB URL with a warning |
| `ATTACHMENTS_KEY` | 🔑 before real use | base64 of 32 random bytes (`python3 -c "import os,base64;print(base64.b64encode(os.urandom(32)).decode())"`). Unset → derived from `JWT_SECRET`. Malformed → server refuses to start. Changing it later makes stored files unreadable |
| `GOOGLE_CLIENT_IDS` (+ optional `GOOGLE_WEB_CLIENT_ID`) | yes for Google sign-in | Web client ID, plus the Android clients. 🔑 The **release** Android OAuth client must use SHA-1 `F9:65:95:EF:E9:C2:3E:A7:88:D8:62:55:A2:D8:68:6A:E2:00:13:9F` (`f96595efe9c23ea788d86255a2d8686ae200139f`) — without it Google sign-in fails in the release APK |
| `BREVO_API_KEY`, `EMAIL_FROM` | yes for e-mail codes | Brevo: IP blocking for API keys must stay off (Render IPs change) |
| `SMS_PROVIDER=msg91` + `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID` (DLT approved), `MSG91_SENDER_ID` — or Twilio keys | 🔑 optional | Mobile-number sign-in; hidden in the app until set. `console` provider works only with `ALLOW_DEV_AUTH=true` (local) |
| `GEMINI_API_KEY` (+ optional `GEMINI_MODEL`, `AI_DAILY_LIMIT`, `MAYA_DAILY_TOKEN_LIMIT`, `MAYA_PROVIDER`) | optional | Maya model turns; without it Maya still answers everything the no-model path can. Use a **paid** key for real users |
| `CORS_ORIGINS` | optional | default `*` (native app only; see SECURITY_REVIEW) |
| `ALLOW_DEV_AUTH` | **never on Render** | the server now refuses to start with it when `RENDER` is set |
| Firebase (`/v1/devices` exists), Sentry | ⬜ 🔑 | not configured |

Release signing: `moneybin/android/app/moneytrack-release.keystore` + `keystore.properties` (both gitignored — **back them up**). The release build falls back to the debug key if they are missing, so always check `apksigner verify --print-certs` shows SHA-1 `f96595ef…139f` before distributing.

## 5. Tests (final runs of this audit, branch `worktree-agent-ad68e36e182235459`)

| Gate | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `npx eslint .` | 0 errors (49 existing warnings) |
| `npx jest --maxWorkers=3 --testTimeout=60000` | **615 passed**, 59 suites (baseline 604) |
| Backend `pytest -q tests` on Postgres 17 | **477 passed** (baseline 443) |
| `alembic upgrade head` / `downgrade -1` / `upgrade head` / `alembic check` | all OK, head `c3a9d1e7b5f2`, no drift |
| Kotlin `./gradlew testDebugUnitTest` | **108 tests, 0 failures** (shared corpus now 172 SMS cases covering Union, SBI, HDFC, ICICI, Axis, Kotak, PNB, BoB, Canara, IDFC, Federal, Yes, IndusInd) |
| `./gradlew assembleRelease` | builds; 76,648,595 bytes (see `moneybin/RELEASE_REPORT.md`) |

New this round: `test_route_security.py` (every route needs a login, id routes never leak, cross-user, dev-auth guard, deletion detaches groups), `test_capture_reliability.py` (GPay/SMS duplicates, SMS-only, notification-only, reboot resend, half-delivered batch, two accounts same key), `test_docs_in_sync.py`, route-resolution + deep-link + shopping-removed jest tests, Maya offline and notification-context tests, 38 parser corpus cases.

## 5b. Multi-source capture (builder B)

### Duplicates, email default-on, Maya-only notification (Dec 2026, builder N)

- **Email alerts ON by default** (Kotlin `CaptureSwitches.defaultOn`, JS fallback, copy: "on by default; turn off any time"). Installs that never touched the switch flip to ON; an explicit off stays off. Same notification access as the payment apps: nobody is asked again; if it was never granted the Email screen still shows "Turn on notification access first".
- **Duplicates (top bug):** rules unchanged in spirit and now documented in `docs/CAPTURE.md`: equal reference = one payment always; different references never merge; one side without a reference = same direction + amount + compatible bank/account + different channel + names not in conflict within 15 min, and the ONE long window: an **e-mail up to 6 h after a bank SMS** (positive bank/account evidence, exactly one candidate, no e-mail on it yet). New: server **late merge** after every ingest (`services/late_merge.py`), phone **`DupGuard`** (re-read/re-posted message under a second key), phone ledger knows the 6 h rule, survivor keeps the SMS time. **Owner action:** to clean duplicates already saved, in the Render shell: `cd Backend && python scripts/merge_duplicate_events.py --owner <uuid>` (dry run) then `--apply`.
- **Notification = text + ONE Maya button** (`PaymentAsk.post`); body tap opens the same Maya card. The card has a Contacts chip. Old receivers kept compiled, unused by the notification.
- **Name / purpose:** one Person per typed name regardless of letter case / spacing (`find_or_create_person`); purpose only in `purpose`; a merged copy's event key names/annotates the surviving payment (tests `test_name_chain.py`).
- **Tests:** backend 766 + new matrix (`test_dedupe_matrix.py`, 412 cases: 2-5 sources x reference patterns x arrival orders x timing, randomized seeded) + `test_name_chain.py`; Kotlin 145; jest 794 + 1.
- **NOT verified on a device:** the single-button notification and body tap, the Contacts chip returning from the system picker into the singleInstance card, the default-on email flip after update, `DupGuard` on real re-posted alerts, the merge script against real data (dry-run it first).

### "Is it Gangadhar?" (similar person, Dec 2026, builder M)

- **Matcher** (`person_identity.compare_names` / `rank_people`, ported 1:1 to `quickpay/NameMatch.kt`; shared corpus `person_match_corpus.json`, 3 byte-identical copies checked by jest): normalises case, spaces, dots, honorifics (Mr / Sri / bhai / anna / garu / ji, also గారు / जी) and word order. `exact` ("BOSETTI GANGADHAR" = "Mr. Gangadhar Bosetti") is the ONLY kind that attaches by itself (in `give_name`); `similar` (same sound sh/s th/t ee/i w/v…, an initial, a small slip, a longer form: Gangadhar / Gangadharam, Ravi / Ravi Kumar, Shekar / Sekhar) is only ever asked. "Ravi Kumar" vs "Ravi Teja", "Ramesh" vs "Rajesh" never match. UPI id auto-attach unchanged.
- **Alert with a similar name:** the phone keeps the user's people (names + known aliases only, encrypted, `QuickPayStore.people`, refreshed from `GET /v1/persons/names` when the app opens, at most every 10 min). Notification becomes `Is it Gangadhar? · Got ₹1` (one line, Maya button); the Maya card asks the same with big Yes / No (or a spoken yes / no). Yes = `POST /v1/events/name {person_id}` (owner-scoped, idempotent; printed name learned as that person's alias, so the next payment links by itself); No = the printed name as a new person. Then "What for?" as before. Offline: kept on the phone.
- **A name the user says** ("shekar" when "Shekar Ad" exists): the Maya card shows "Is it Shekar Ad?" with one button per person (max 3) + "Someone new"; Maya chat asks the same as a person clarification before any card.
- **Tests:** backend +62 (`test_similar_person.py`), Kotlin +7 (`NameMatchTest`), jest +15 (`quickMayaSimilar`, `peopleSync`).
- **NOT verified on a device:** the `Is it …?` notification title on a real PhonePe alert, the Yes / No card and voice yes/no, the people sync after app open, the card's choice buttons layout on small screens.

**Implemented (automated tests):** e-mail alerts via the notification listener (separate switch, **ON by default since Dec 2026**, switch-off kept in Settings → Tracking → Email alerts; an explicit off is never overridden, bank-sender allowlist, phishing / promo / statement / OTP rejection, review item when the notification shows no amount), shared receipts (`Share to Money Bin`, text only), official bank-app packages (+ IDFC FIRST, Federal), MobiKwik / Freecharge, per-source switches with native status (`CaptureSourcesModule`), `source` values `email` and `receipt` end to end (migration `d4e8b2a6c1f9`, non-destructive), bank- and account-aware merge (server and phone), review items (`source_events.state = 'review'` + Notification Centre item), Email alerts screen and guide (`EmailTrackingScreen.tsx`; the single Tracking row is wired by the lead), English / Telugu / Hindi strings (`ui-v6-capture.ts`). Amounts ₹1, ₹100, ₹200, ₹200.01, ₹499, ₹500, ₹500.01, ₹501 are parsed identically from SMS, app alerts, e-mails and receipts (no amount-based rejection). Details: `docs/CAPTURE.md` > "Multi-source capture".

**Tests:** Kotlin 131 (111 + e-mail corpus, shared receipts, switches, 8 multi-source dedupe cases); backend 548 (477 + 68 multi-source cases incl. all 6 orders of SMS + e-mail + PhonePe, e-mail-only, notification-only, two Rs 10 payments, offline resend, privacy); jest 716 (710 + 6).

**NOT verified on a device:** real Gmail / Outlook notification shapes (title = sender, text = subject, big text = preview are assumed from Android's mail apps); whether each OEM truncates previews; the share sheet entry and its toast; the Email alerts switch + notification-access hand-off; bank-app package names on real phones; unreadable-mail review items reaching the Notification Centre.

**Limits:** notification-based e-mail tracking sees only what the mail app shows in the notification; the mail app must have notifications on for the label / sender; some OEMs truncate; it cannot read the mailbox; some payments will never be captured. Not 100% automatic, and never claimed to be.

## 6. Device verification

**Verified on a real device (owner, earlier):** permission screens, notification listener bind and battery-optimisation prompt; SMS capture from Union Bank; Paytm received-payment capture; Maya microphone opening.

**NOT yet verified on a device** (everything else, in particular): all UI screens and the new look; notification **action buttons** (Name inline reply, Contact, Maya card, snooze); headless note upload with the app closed; sheets (sign-out, delete, tracking owner, history import); Google sign-in with the release key; mobile-number sign-in; PhonePe / GPay alert capture and cross-channel duplicate merging on real alerts; new-profile "no back-fill" and returning-profile catch-up; second-account owner prompt; offline retry and reboot queue; Maya hands-free loop, TTS voices, "Hey Maya" (Vosk model download), assistant gesture, quick tile; Maya offline answers; receipts OCR and voice notes; biometric lock (fingerprint prompt on the lock screen, Settings scan-to-turn-on, enrol screen, Maya card lock); PDF / CSV downloads; the release APK itself on a fresh install. The full checklist is in `moneybin/RELEASE_REPORT.md` and `docs/MAYA_DEVICE_TESTS.md`.

## 7. Android limitations

- **Android 15+ hides OTP-looking notifications from listeners** (every bank SMS has an OTP footer), so SMS capture relies on `RECEIVE_SMS` / `READ_SMS`, not the listener. OTP SMS text is therefore never seen by the listener.
- **PhonePe and Paytm do not show payer-side alerts** for payments you make (only received money) → debits come from the bank SMS.
- **OEM battery killers** (Xiaomi, Oppo, Vivo, Samsung …) can stop the listener; the app offers (never forces) the battery-optimisation dialog and a "Is tracking working?" check.
- **Google Play** treats `READ_SMS` / `RECEIVE_SMS` as restricted: a Permissions Declaration ("SMS-based money management") with a demo video is required to publish.
- **Android 13+/15+ sideload:** a sideloaded APK needs "Allow restricted settings" (App info → ⋮) before Notification access or SMS can be enabled.
- iOS has no capture (Android-first by design).

## 8. Known open items

1. Two **byte-identical bank SMS on the same day** collapse into one event key (rare: real SMS carry time / ref / balance).
2. After a **reboot with the app never opened**, the listener rebinds and SMS are read, but the **upload waits until the app is opened once**.
3. **Deleting an account leaves its owner-tagged queue** on the phone (shown as waiting payments for that owner; it stays on the phone until that account signs in again).
4. The "who was it?" phone notification is not withdrawn when the name is given from the app's payment page (it goes on swipe / tap).
5. Release APK is 76.6 MB: x86 / x86_64 libraries (~25 MB) are in the universal APK. The packaging exclude was tried and did not take effect in this AGP setup; shipping an `.aab` (Play) or per-ABI splits would fix it (see release report).
6. R8 / resource shrinking is off (`enableProguardInReleaseBuilds=false`); enabling it needs a device test of ML Kit, Vosk / JNA and React Native reflection.
7. Rate-limit buckets are per process (two servers → 2× limit).
8. Dead-code leftovers deliberately kept so the UI restyle does not conflict: the no-op `InfoTip` / `GuideTip` and `guide` props; unused i18n keys of the removed ⓘ tips (`tip.*` in `ui-v5-people.ts`) and old Reports.
9. Google consent screen uses a shared project name; Account Aggregator bank link is parked until a business is registered (no PAN / GSTIN); Firebase push, Sentry, Play listing not done; separate dev / staging environments not set up.
10. Maya cannot yet create budgets / goals / accounts by voice, record group expenses, or switch tracking on/off (listed honestly in `docs/MAYA_CAPABILITIES.md`).

## 8a. Bank coverage (SMS-alert limits and tracking coverage)

**Implemented (backend ✅ tests, app ✅ jest; nothing here is verified on a device yet).**
- Versioned policy database: tables `bank_policy_sets` / `bank_policies` / `user_banks` (migration `d4b8e1a6c902`, seeds version 1). Money in integer paise, "above" = strictly greater, `active` computed from today (IST) on every request, never stored. An upcoming rule reads "From 1 January 2027"; an unconfirmed date is never active; RBI-fallback rows are labelled "RBI rule (not bank-specific)" and are never presented as a delivery guarantee. A transaction is never rejected or hidden because of its amount (test: ingest accepts ₹1, 100, 200, 200.01, 499, 500, 500.01, 501 identically).
- Endpoints: `GET /v1/banks?q=`, `GET /v1/banks/policy?since_version=`, `GET/PUT /v1/me/banks`, `GET /v1/events/coverage` (per-source counts, last capture, "smallest seen" in / out). Per-profile isolation tested.
- Offline fallback: `moneybin/src/assets/bankPolicies.json` (a test keeps it equal to the backend seed); the app caches the newest server set encrypted (`secureStore`) and falls back cache → bundled. Policy updates need no APK: `python Backend/scripts/import_bank_policies.py [file] [--expect-count 124] [--dry-run]` validates and publishes a new `policy_set_version` (on Render: service Shell). There is deliberately no public admin endpoint. After changing the bundled file run `python Backend/scripts/export_bank_policies_asset.py`.
- App: "Banks you use" after tracking setup in onboarding (skippable) and Settings → Tracking → Banks; search by name and abbreviation, multi-select, Out / In limits, start date, Verified / RBI rule / Not confirmed badge. Tracking screen has a coverage card: SMS / payment-app / email rows (switch or "Turn on"), last payment saved, last sync, chosen banks with limits, "Smallest seen" in / out (labelled as not a bank limit), the "smaller payments may still be captured from PhonePe, Google Pay, Paytm or email alerts" note and an honesty line (cannot read the whole mailbox or catch every payment). English / Telugu / Hindi.
- Maya (deterministic, no model): "Why was my ₹100 payment not tracked?", "What is my bank's SMS alert limit?", "Is email tracking enabled?", "When was my last transaction captured?" answer from the policy set, the user's own transactions and the phone's `capture_state` (flags and a time only, sent with the chat request; without it Maya says she cannot see the phone's setting). "Add my missing ₹50 tea payment" uses the normal confirm-before-save add flow. Tools `bank_policy`, `tracking_status`, `explain_untracked` are read-only; a test proves no raw SMS / notification text reaches the model.

**Not verified / not done.**
- The owner's `moneytrack_bank_sms_coverage.json` (124 banks) was **not available**. The bundled file (`Backend/app/data/moneytrack_bank_sms_coverage.json`) has 50 banks: the 11 policies given by the owner (10 verified + IndusInd with an unconfirmed date) and 39 well-known banks on the RBI fallback. **Owner to do:** save the 124-bank file at that path (schema in `Backend/app/services/bank_policy.py`), run `python scripts/import_bank_policies.py --expect-count 124`, then `python scripts/export_bank_policies_asset.py`, ship, and fill in the real verification dates / source notes. Until then the other ~74 banks are simply not in the list.
- The per-source switches use `src/native/captureSources.ts`; its Kotlin module (`CaptureSources`) belongs to the native capture work. Without it the card shows no switches. Email / banking-app notification / receipt capture, per-source toggles, Play Store SMS-permission declarations and the on-device behaviour of all of this are **not verified on a device**.
- Smallest seen is derived from the user's own transactions (`source` column); sources `email` / `receipt` / `statement` appear once the native side uploads them. Real bank behaviour from 1 Jan 2027 is not observed: nothing in the app claims 100 % automatic tracking.

## 9. How to run

- Backend local: `cd Backend && myenv/bin/uvicorn main:app --reload` (needs `Backend/.env` with `DATABASE_URL`). Tests: `DATABASE_URL=… alembic upgrade head && python -m pytest -q tests`.
- App: `cd moneybin && npm ci && npm start`, then `npm run android`. Kotlin + release: `cd moneybin/android && ./gradlew testDebugUnitTest assembleRelease` → `app/build/outputs/apk/release/app-release.apk`.
- CI (`.github/workflows/ci.yml`): backend on Postgres 17 with migrations up / down / up, app tsc + eslint + jest, Android parser tests.

## 10. Change log (short)

| Date | Change |
|---|---|
| 20 Dec 2026 | **Audit & cleanup:** see §2 "Improved in this audit round", `moneybin/SECURITY_REVIEW.md`, `moneybin/RELEASE_REPORT.md`. This file rewritten as the single status file (the earlier per-phase sections were merged here; their details live in `docs/CAPTURE.md`, `docs/MAYA.md`, `Backend/API_CONTRACT.md`). |
| 22 Dec 2026 | **Fingerprint unlock:** lock screen fingerprint-first with "Use PIN", Settings row with scan-to-turn-on / set-up row, Maya card asks when the lock is on (see §2). |
| 22 Dec 2026 | **Optimisation for the free plans** (`docs/OPTIMISATION.md`): photos ≤ 250 KB without EXIF + 320 px thumbnails, voice 16 kHz/32 kbps (−50 %), gzip (lists ~10× smaller), DB pool 3+2, 12 indexes, lean event payloads, `scripts/optimise_storage.py` (dry run), cold start 1.87 → 1.31 s / 152 → 104 MB, R8 release (78.8 → 74.8 MB; arm64 split 29.9 MB). Owner: set `ATTACHMENTS_QUOTA_MB=50`, optional `MAINTENANCE_ON_STARTUP=true`, health check `/health`. |
| 22 Dec 2026 | **Bank coverage:** versioned bank SMS-alert policies, "Banks you use", Tracking coverage card, Maya answers, `/v1/events/coverage` (see §8a). |
| 19–20 Dec 2026 | Sign-in / accounts / first run, payment notifications and duplicates, "who was it?" notification, Maya voice 2.0, People v5, UI v3 (Pearl), Shopping removed, ⓘ tips removed |
| Dec 2026 | **Multi-source capture:** e-mail alerts (notification based), shared receipts, per-source switches, bank/account-aware merge, review items (see §5b) |
| earlier | Blueprint A–F features, release signing, Google / e-mail / phone auth, Phase 1A bank SMS capture, Maya core, attachments vault, groups, planning, accuracy & privacy |
