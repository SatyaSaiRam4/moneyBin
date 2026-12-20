# Release report — audit & cleanup round (20 Dec 2026)

Branch `worktree-agent-ad68e36e182235459` (main `7533c92` + this round). Nothing was pushed or deployed; no server, `Backend/.env`, keystore or production DB was touched.

## 1. Features

- **Implemented / working (automated tests):** see `PROJECT_STATUS.md` §2.
- **Improved this round:** Maya offline policy enforced; Maya notification context on first turn; parser fixes (balance enquiries for HDFC / PNB / IDFC / Yes, cheque "under clearing", `UPI/P2P/<ref>/` references); security hardening (dev-login guard, deletion detaches joined groups, trimmed provider-error logs, network security config); generated endpoint index in `API_CONTRACT.md`; docs reconciled.
- **Removed / hidden:** Shopping stays removed (verified no leftovers; DB tables kept on purpose). Removed dead code: ⓘ tooltip implementation + `ui-tips` strings, `RecurringScreen`, classic Reports screen and its `ReportsClassic` route, unused `AppHeaderBar`, unused `@react-native/new-app-screen` dependency. Advanced tools (Import, Vault, Review, Compare, Reconcile …) are reachable only through Reports → More tools / Settings; tab roots are Home / People / Reports / Maya (tested).

## 2. Bugs fixed this round

1. Maya opened from a "who was it?" notification lost the payment context on the first turn (stale closure) → now sent; and if the payment cannot be loaded Maya now still answers the first utterance (before: silent).
2. Maya offline: commands needing the server were attempted and failed with a generic error → now "That needs internet. I will not guess…".
3. Parser: balance-enquiry SMS from HDFC, PNB, IDFC, Yes Bank were parsed as an *unknown-direction payment* (would land in the review list as noise); cheque deposits "under clearing" were recorded as received money (the real credit SMS would then double count); `UPI/P2P/<ref>/NAME` references (Canara / PNB style) were not extracted (weaker dedupe).
4. Account deletion left joined-group members and accepted invites pointing at the deleted login.
5. `ALLOW_DEV_AUTH=true` could be set on a hosted server (full login bypass) → server refuses to start.
6. Provider error logs could carry e-mail addresses / question text.
7. Release manifest relied only on a placeholder to block cleartext → explicit network security config.
8. Docs: `docs/MAYA.md` still told testers to test the removed Smart Cart voice; `moneybin/README.md` was the React-Native template; PROJECT_STATUS contradicted itself (e.g. "5 tabs", "Smart Cart left to remove", "pytest 417"); API contract lacked two endpoints.

## 3. Test results (exact)

| Gate | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `npx eslint .` | 0 errors, 49 warnings (pre-existing) |
| `npx jest --maxWorkers=3 --testTimeout=60000` | 615 passed / 59 suites (baseline 604) |
| `pytest -q tests` (Postgres 17 container on port 55511, removed afterwards) | 477 passed (baseline 443) |
| alembic `upgrade head` → `downgrade -1` → `upgrade head` → `check` | OK, head `c3a9d1e7b5f2`, no model drift (no migration added) |
| `./gradlew testDebugUnitTest` | 108 tests, 0 failures (shared SMS corpus: 134 → 172 cases) |
| `./gradlew assembleRelease` | BUILD SUCCESSFUL |
| `apksigner verify --print-certs` | verifies; **signed with the debug key** because the release keystore is not in this worktree (gitignored, deliberately not copied). Rebuild in the main checkout and confirm SHA-1 `f96595ef…139f` |

## 4. APK size

| Build | Bytes |
|---|---|
| main `7533c92` release (reported) | 76,681,607 |
| earlier, before Vosk | ≈ 57.9 MB |
| **this branch release** | **76,648,595** (−33 KB: removed dead code outweighs the added resources) |

Where the bytes are (compressed, this APK): `lib/arm64-v8a` 21.6 MB, `lib/armeabi-v7a` 17.1 MB, `lib/x86` 13.4 MB, `lib/x86_64` 13.4 MB, dex 6.6 MB (two files), JS bundle + assets 3.2 MB, resources < 1 MB.
**Vosk:** the speech *model* (~38 MB) is NOT in the APK (downloaded after consent, hash-pinned). Vosk's native library is `libvosk.so` 8.9 MB (arm64) + 8.3 MB (armv7); its x86 / x86_64 copies are already excluded; JNA adds a little. So Vosk costs ≈ 17 MB of the APK.
**Shrink options:** (a) ship an `.aab` to Play (per-device ABI, would be ≈ 35–40 MB downloads); (b) the x86 / x86_64 React-Native / Hermes libraries are ~25 MB of the universal APK, but a `packaging.jniLibs.excludes` pattern and `ndk.abiFilters` (release-only) did **not** remove them in this AGP/RN setup (tried; reverted, build unchanged) — per-ABI `splits` would, but change the output file names, so it was not applied without your decision; (c) R8 minify + `shrinkResources` are off — likely 3–6 MB, but need a device test (ML Kit, JNA / Vosk and React-Native reflection). Nothing risky was applied.

## 5. Remaining real-device test list

Do these on the real release APK (fresh install, then upgrade). ☐ = not yet tested.

- ☐ Fresh install, release key: `apksigner` SHA-1 matches; Google sign-in works (release OAuth client).
- ☐ Sign-up with e-mail code; password login; sign out; delete account sheet (do not confirm).
- ☐ Set-up tracking (one button): notification access, SMS permission, battery dialog; "Is tracking working?" check; Android 15 "restricted settings" for sideload.
- ☐ Real PhonePe / GPay / Paytm **received** and **sent** payments + the matching bank SMS: exactly one payment each, correct name / amount; ₹1 test from three channels.
- ☐ Payment with no name → "who was it?" notification: Name inline reply, Contact picker, Maya card; payment page afterwards; app killed / after reboot (`adb shell am kill com.moneybin`).
- ☐ Offline: airplane mode, make a payment, reboot, go online → uploaded once; "N payments waiting" text.
- ☐ Two accounts on one phone: owner prompt sheet, "Keep it there" vs "Track for this account", no cross-mixing.
- ☐ New profile: nothing back-filled; "Add my last 3 months" sheet; returning profile catches up.
- ☐ Maya: mic opens; ask spend / dues / person questions; ambiguity list (two same names); confirm card by voice ("yes") and by tap; offline wording; TTS voice for en / te / hi; hands-free loop; Stop; open Maya from notification → she knows the payment.
- ☐ "Hey Maya": download model on Wi-Fi, wake from another app, battery behaviour; assistant long-press, quick tile, shortcut.
- ☐ Receipts: photo + OCR + voice note; vault; 
- ☐ Reports download PDF / CSV; More tools entries open; Regular payments.
- ☐ Biometric lock; privacy mode; language switch (Telugu / Hindi) on every main screen (the UI builder's restyle also needs a visual pass).
- ☐ Play Store: SMS permission declaration + video.

## 6. Keys / config required

`DATABASE_URL`, `JWT_SECRET`, `ATTACHMENTS_KEY` (set before real use), `GOOGLE_CLIENT_IDS` + release-SHA-1 Android OAuth client (`f96595efe9c23ea788d86255a2d8686ae200139f`), `BREVO_API_KEY` + `EMAIL_FROM`, optional `SMS_PROVIDER` keys (MSG91 / Twilio), optional `GEMINI_API_KEY`. Never `ALLOW_DEV_AUTH` on Render. UptimeRobot: HEAD / GET `https://moneybin.onrender.com/health` (and the second server). Full table: `PROJECT_STATUS.md` §4.

## 7. Android limitations

OTP-looking SMS hidden from notification listeners (Android 15+); PhonePe / Paytm show no payer-side alerts; OEM battery killers; Play restricted SMS permission declaration; "restricted settings" for sideloaded APKs; iOS has no capture.
