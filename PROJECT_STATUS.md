# MoneyTrack — Project Status (single source of truth)

Last updated: **19 Dec 2026 (UI v3)** · Repo: https://github.com/SatyaSaiRam4/moneyBin · Backend: https://moneybin.onrender.com

Legend: ✅ Done · 🟡 Partly done · ⬜ Not started · 🔑 Needs a key/decision from you

---

## 1. Quick summary

| Area | Status |
|---|---|
| Repo structure (`moneybin/` app, `Backend/` API) | ✅ |
| Backend deployed on Render, connected to Supabase Postgres | ✅ |
| Database schema (all blueprint §9 tables) + Alembic migration | ✅ |
| Backend API (all blueprint §10 endpoints) + 44 tests | ✅ |
| App screens (all blueprint §11 screens), premium Noir & Champagne design | ✅ |
| Demo mode (sample data, works with no login) | ✅ |
| Android automatic payment capture (notification listener) | ✅ built · 🟡 not yet tested on real alerts |
| Login: email + password with 6-digit email code (Brevo), forgot password, Google SSO | ✅ live — Google tested on phone, email codes sending |
| Release APK installed on your phone (Motorola Edge 60 Fusion) | ✅ |
| Play Store release | ⬜ |

---

## 2. Infrastructure & setup

| Item | Status | Notes |
|---|---|---|
| Git repo cleaned (nested repo fixed, duplicates removed, venv untracked) | ✅ | |
| `.gitignore` (venv, `.env`, node_modules) | ✅ | `Backend/.env` holds DB password — never commit |
| Render web service (root `Backend`, build `pip install -r requirements.txt`, start `alembic upgrade head && uvicorn main:app --host 0.0.0.0 --port $PORT`) | ✅ | Free plan: sleeps when idle (~50s first request) |
| Render env `DATABASE_URL` (Supabase session pooler) | ✅ | |
| Render env `PYTHON_VERSION=3.12.3` | ✅ | |
| Render env `JWT_SECRET`, `GOOGLE_CLIENT_IDS` (Web client ID), `BREVO_API_KEY`, `EMAIL_FROM` | ✅ | Brevo: IP blocking for API keys deactivated (Render IPs change) |
| Render health check path `/health` | ⬜ | Set in Render → Settings (optional) |
| Supabase Postgres + migrations applied | ✅ | Row Level Security turned on for all tables |
| Auth is backend-owned (users, refresh tokens, codes tables) | ✅ | Supabase Auth not used |
| Google Cloud: Web client (ID in Render) + Android client (`com.moneybin`, debug SHA-1) | ✅ | |
| Google Cloud: 2nd Android client with **release** SHA-1 | ⬜ 🔑 | Needed for Google sign-in in the release APK |
| Render env `ATTACHMENTS_KEY` (base64 of 32 random bytes) | ⬜ 🔑 | Encrypts receipts/voice notes. Without it a key derived from `JWT_SECRET` is used. Set it before real use: changing it later makes existing files unreadable |
| Reset Supabase DB password (it was shared in chat) | ⬜ | Then update Render `DATABASE_URL` + `Backend/.env` |
| Separate dev / staging / prod environments | ⬜ | Blueprint §2 |
| CI (GitHub Actions: backend on Postgres 17, app tsc/eslint/jest, Android parser tests) | ✅ | Deploy is Render auto-deploy |
| Rollback procedure documented | ⬜ | |
| Monitoring (Sentry) with data scrubbing | ⬜ | Optional key later |
| Firebase Cloud Messaging (push) | 🔑 ⬜ | Backend `/v1/devices` exists; needs Firebase project |
| Gemini (Maya / AI assistant) | ✅ | `GEMINI_API_KEY` in Render; optional `GEMINI_MODEL`, `AI_DAILY_LIMIT`, `MAYA_DAILY_TOKEN_LIMIT`, `MAYA_PROVIDER` (see docs/MAYA.md). ⚠ Free-tier key: Google may use the data — use a paid key before real users |
| Release signing key | ✅ | `moneybin/android/app/moneytrack-release.keystore` + `keystore.properties` (gitignored) — BACK UP BOTH. SHA-1 F9:65:95:EF:E9:C2:3E:A7:88:D8:62:55:A2:D8:68:6A:E2:00:13:9F |
| App display name/icon | ✅ | "MoneyTrack", gold M monogram adaptive icon |

---

## 3. Feature backlog status (every blueprint item)

### A. Transaction capture and accuracy
| ID | Feature | Pri | Status | Notes |
|---|---|---|---|---|
| A01 | Capture PhonePe/GPay/Paytm/bank notifications with permission | P0 | ✅ 🟡 | Kotlin listener, allowlist of 16 apps, OTP/PIN filtered, encrypted queue. Tested only on synthetic alerts — needs real alerts from your phone |
| A02 | Manual income/expense/transfer/cash entry | P0 | ✅ | Add-payment flow |
| A03 | CSV import with preview, mapping, errors | P0 | ✅ | File picker (CSV/PDF) + paste fallback |
| A04 | PDF statement import (incl. password) | P1 | ✅ | Text PDFs incl. password-protected (password never stored) |
| A05 | Bank SMS parsing | P1 | ✅ 🟡 | Phase 1A: from SMS-app notifications (no READ_SMS). Needs a real-device test |
| A06 | Account Aggregator bank integration | P3 | ⬜ | Needs partner/legal |
| A07 | Normalize amount, date, direction, source, ref, counterparty, status | P0 | ✅ | |
| A08 | Deduplicate notifications/imports, keep source evidence | P0 | ✅ | Same reference → one tx, two sources; near-matches go to review |
| A09 | Reconcile statements, flag missing transactions | P0 | ✅ | Statement reconciliation: missing/extra/mismatched rows, one-tap add |
| A10 | Pending/success/failed/reversed/refunded tracked separately | P0 | ✅ | Only success counts in totals |
| A11 | Edit, delete, undo, merge, unmerge, audit | P0 | ✅ | Audit events on backend |
| A12 | Show last sync, permission status, uncertain matches | P0 | ✅ | Home accuracy section + Settings |
| A13 | Offline capture, retry, idempotent sync | P0 | ✅ | Offline manual entries queued with idempotency key; "Pending sync" badge |
| A14 | Multiple accounts, wallets, cash, credit cards | P1 | ✅ | |
| A15 | Historical import + opening balances | P0 | ✅ | Opening balance + balance history chart per account |
| A16 | Receipt attachment, OCR, item splits | P2 | ✅ 🟡 | Camera/photo picker, on-device ML Kit OCR + parser (total/date/merchant/items/GSTIN with confidence), apply merchant/date, split by items. Not yet tested on a real phone |
| A17 | Detect self-transfers, wallet top-ups, card bill payments | P0 | ✅ | Self-transfer / wallet top-up / card bill suggestions; user confirms |
| A18 | Transaction health dashboard | P1 | ✅ | Record health score + issue lists |

### B. Person-wise money tracking
| ID | Feature | Pri | Status | Notes |
|---|---|---|---|---|
| B01 | Search/select any person, no registration | P0 | ✅ | |
| B02 | Unified history across apps/accounts/cash | P0 | ✅ | |
| B03 | Total sent, received, net outgoing, count | P0 | ✅ | Sagar example verified |
| B04 | Link UPI IDs/aliases with confirmation | P0 | ✅ | |
| B05 | Separate same-name people; merge/unmerge | P0 | ✅ | Merge + unmerge with undo |
| B06 | Classify loans, repayments, shared, gifts, purchases, refunds | P0 | ✅ | |
| B07 | Who owes whom from confirmed obligations only | P0 | ✅ | |
| B08 | Partial repayments, multiple loans, due dates, opening debt | P0 | ✅ | FIFO allocation |
| B09 | Friendly reminders, snooze, disable | P1 | ✅ | Local reminders for loan due dates, snooze/disable (no Firebase needed) |
| B10 | Person report PDF/CSV with preview/redaction | P1 | ✅ | PDF + CSV person report with redaction options |
| B11 | Disputes, corrections, write-offs, settlement confirmation | P1 | ✅ | Settlement link: other person can Confirm/Dispute without login |
| B12 | Shared ledger with invitations | P2 | ✅ | Shared ledger with a person (2-member group) |
| B13 | Optional contact picker | P1 | ✅ | Contact picker (single contact, no address-book upload) |

### C. Payment purpose and search
| ID | Feature | Pri | Status | Notes |
|---|---|---|---|---|
| C01 | "Why was this paid?" post-payment prompt | P0 | ✅ | "What was it for?" local notification after a captured payment |
| C02 | Notes, categories, tags; source memo vs user note | P0 | ✅ | |
| C03 | Quick purpose chips | P0 | ✅ | |
| C04 | Missing-purpose inbox + bulk edit | P0 | ✅ | |
| C05 | Learn from category corrections, show confidence | P1 | ✅ | Learns counterparty→category; suggestions with confidence |
| C06 | Voice notes / speech-to-text | P2 | ✅ 🟡 | ≤60 s voice notes with waveform + playback; separate "Dictate note" (Android SpeechRecognizer, offline preferred). Not yet tested on a real phone |
| C07 | Search by person, amount, date, note, category, source, ref, status | P0 | ✅ | |
| C08 | Natural-language questions | P2 | ✅ | Now **Maya** (voice + text, Gemini tools) — needs real-key + real-phone test |
| C09 | Custom categories, tags, projects, trips | P1 | 🟡 | Categories + tags; groups cover trips; no separate "projects" |
| C10 | Split one transaction across categories | P1 | ✅ | |

### D. Budgeting, savings, clarity
| ID | Feature | Pri | Status | Notes |
|---|---|---|---|---|
| D01 | Dashboard: income, expenses, cash flow, budget left | P0 | ✅ | |
| D02 | Daily/weekly/monthly/yearly/custom reports | P0 | ✅ | |
| D03 | Category & merchant breakdown | P0 | ✅ | |
| D04 | Monthly & category budgets with alerts | P0 | ✅ | Budget alerts: banners + local notifications |
| D05 | Salary tracking, custom salary cycle | P1 | ✅ | Salary day + salary-cycle periods |
| D06 | Safe-to-spend daily calculator | P1 | ✅ | |
| D07 | Cash-flow forecast, run-out date | P1 | ✅ | Forecast + run-out date (labelled estimate) |
| D08 | Savings goals and progress | P1 | ✅ | |
| D09 | Money leak detector | P1 | ✅ | Money leak detector |
| D10 | Subscription/recurring bill detection + reminders | P1 | ✅ | Auto-detected subscriptions/bills to confirm + reminders |
| D11 | Refund & failed-payment follow-up | P1 | ✅ | |
| D12 | EMI, loan, credit card due dates | P1 | ✅ | EMI / card bill types, upcoming dues, reminders |
| D13 | Separate income/spending/investments/transfers/loans/refunds | P0 | ✅ | |
| D14 | Compare periods, explain changes | P1 | ✅ | Compare periods with plain-language explanations |
| D15 | Emergency fund, irregular-income budgeting | P2 | ✅ | Emergency fund + irregular-income baseline |
| D16 | Budget rollover, sinking funds | P2 | ✅ | Budget rollover, sinking funds |
| D17 | Net worth view | P2 | ✅ | Net worth (manual vs calculated labelled) |
| D18 | Annual summary & insights | P1 | ✅ | Year in review screen |
| D19 | Spending check before purchase | P2 | ⬜ | |

### E. Shared expenses and family (all P2)
| ID | Feature | Status |
|---|---|---|
| E01 | Groups (roommates, trips, events, families) | ✅ |
| E02 | Equal/unequal/percentage/share splits | ✅ |
| E03 | Add detected payment to group, no double count | ✅ |
| E04 | Group balances, partial settlement, simplify debts | ✅ |
| E05 | Invite links, permissions, confirmation | ✅ |
| E06 | Household budgets, private vs shared | ✅ |
| E07 | Group report export, disputes | ✅ |

### F. Experience, accessibility, support
| ID | Feature | Pri | Status | Notes |
|---|---|---|---|---|
| F01 | Onboarding with optional permissions + manual mode | P0 | ✅ | |
| F02 | English, Telugu, Hindi | P1 | ✅ | 664 strings in English/Telugu/Hindi (some deep screens partly English) |
| F03 | Accessibility (labels, sizes, contrast, non-colour cues) | P0 | ✅ | Font-scale caps, AA contrast in Ivory theme, labels |
| F04 | Light/dark mode, privacy mode | P1 | ✅ | |
| F05 | Biometric/PIN lock, secure session, logout | P0 | ✅ | Fingerprint/face + app PIN, auto-lock timeout, hide in recents |
| F06 | Backup, restore, device migration | P0 | ✅ | Full JSON export + restore |
| F07 | Data export, account deletion, permission revocation | P0 | ✅ | Real deletion: 7-day grace, cancel, delete-now, purge job |
| F08 | Help center, report missing payment, feedback, support | P0 | ✅ | |
| F09 | Notification preferences, quiet hours, generic lock-screen text | P0 | ✅ | Channels, quiet hours, generic lock-screen text |
| F10 | Free unlimited manual entry; transparent premium | P0 | ✅ | No limits built; premium not built |
| F11 | Low-bandwidth, offline state, clear errors | P0 | ✅ | Offline banner, retries, error states |
| F12 | AI assistant (evidence-based) | P2 | ✅ | Gemini tool-calling, consent, citations, never guesses purposes — needs real-key test |
| F13 | Personalization, onboarding examples | P1 | 🟡 | Demo data; no personalization settings |
| F14 | Encrypted receipt/document vault | P2 | ✅ | AES-256-GCM at rest, 5-min signed links, 200 MB quota, auto-delete 3/6/12/24 months. Set `ATTACHMENTS_KEY` (base64 32 bytes) in Render 🔑 |

### G. Smart Cart — scan, track & save

| ID | Feature | Status | Notes |
|---|---|---|---|
| G01 | Home entry + Smart Cart dashboard (carts in progress, start, history, item price history) | ✅ built · 🟡 not device-tested | Home card resumes the trip in progress |
| G02 | Shopping sessions: optional store, currency (INR/USD/EUR/GBP/AED), budget, warn at 80/90/100 % | ✅ built · 🟡 not device-tested | |
| G03 | Full-screen camera scanner (CameraX + ML Kit): EAN-13, EAN-8, UPC-A, UPC-E, Code 128, QR | ✅ built · 🟡 not device-tested | Check digits verified on phone and server; UPC-E expanded |
| G04 | MRP / shelf-price photo → on-device OCR → price suggestions (never auto-applied) | ✅ built · 🟡 not device-tested | Uses the existing ML Kit text recogniser |
| G05 | Product lookup via Open Food Facts (backend proxy, cached, rate-limited) + "your last price" | ✅ | Name/brand/size only — never a price. Lookup failure → manual entry |
| G06 | Manual entry, edit price/qty, weighted items (g/kg/ml/L), discounts (₹ or %), GST incl./excl. | ✅ | Integer paise, per-line half-up rounding, inclusive GST never added twice |
| G07 | Delete with Undo, duplicate-scan guard (3 s) + "add another / separate line" | ✅ | |
| G08 | Sticky total bar (qty, estimated total, budget left) + budget bar with text cues at thresholds | ✅ | |
| G09 | Offline: create / scan / edit / calculate; unfinished carts saved encrypted on the phone and synced idempotently | ✅ built · 🟡 not device-tested | Last-writer-wins on `client_updated_at`; restart recovery |
| G10 | Finish: link a captured/manual payment, record the amount paid, or finish without a payment | ✅ | An unpaid cart is never an expense |
| G11 | Duplicate-expense prevention (409 `possible_duplicate`, one cart per payment) | ✅ | Checks captured, imported, receipt and other carts' payments |
| G12 | Bill photo → receipt OCR → compare estimate vs bill, item by item | ✅ built · 🟡 not device-tested | Bill photo stored in the encrypted vault |
| G13 | Shopping history + item-wise purchase/price history | ✅ | |
| G14 | QR safety: UPI QRs never paid, URLs never opened | ✅ | |
| G15 | Dark/light, privacy mode, English/Telugu/Hindi, demo-mode sample carts | ✅ | 221 new strings in each language |

**Implemented:** backend (migration `35c291ee41ce`, `/v1/carts*`, `/v1/products*`), app (dashboard, session, scanner bridge, item/finish/bill sheets, price history, offline store), Android (`ScannerActivity`, `SmartScanModule`; APK 59.07 MB, +1.12 MB).

**Automated test results (12 Dec 2026):** Backend pytest 230 passed (73 new: 42 shared money vectors + 31 cart/API) · App Jest 220 passed (99 new: cart math vectors, barcodes/QR, MRP parsing, store/offline/restart/undo/sync, demo API rules, screens) · Android JUnit 41 passed (7 new scan-logic tests) · `tsc` clean · ESLint 0 errors · `alembic upgrade → downgrade -1 → upgrade` and `alembic check` clean.

**Real-device testing pending:** live camera scanning (focus, low light, torch, damaged/curved barcodes), the first-use ML Kit barcode model download via Play services, MRP OCR on real packs, camera permission denial path, killing the app mid-trip and resuming, flaky-network sync, Open Food Facts coverage for Indian products, performance with hundreds of items, TalkBack.

---

### G+. Smart Shopping upgrade (spec §10, §11, §33.5)

Migration `c7a3e9d5b210` (revises `bf87171b1f0f`, cart tables only). Gates (19 Dec 2026): Backend pytest 398 ✅ · alembic upgrade → downgrade -1 → upgrade + `alembic check` clean · App Jest 408 ✅ (42 suites) · `tsc` clean · ESLint 0 errors · Android JUnit 70 ✅ · `assembleRelease` ✅ (57.07 MB; the worktree build is debug-signed: no keystore in the worktree).

| Item | Status | Notes |
|---|---|---|
| Four mode tiles on Smart Cart (Quick calculator, Speak your list, Scan products, Scan the full bill) | ✅ implemented + tested | `SmartCartScreen` tiles; "Scan products" opens the continuous scanner right after the trip is created |
| Quick Calculator: keypad, running total, +, ×qty, −discount, %, bill discount, undo, edit/remove line, typed expression, save calculations, turn into cart items | ✅ implemented + tested | `utils/calcParse.ts` (recursive-descent, no eval; exact paise), `QuickCalcScreen`; offline (saved on the phone) |
| Voice shopping parser `parseShoppingUtterance(text, lang)` (en / te / hi numbers, ₹/rupees/rs, each/x/wala, remove, % discount, total, undo) | ✅ implemented + tested | `utils/shoppingVoice.ts`; ₹620 → ₹600 → ₹880 and Scenario 5 (₹560) tested; unclear prices are asked, never guessed |
| Speak your list screen (on-device dictation, typed fallback, low-risk ops apply with Undo) | ✅ implemented + tested · 🟡 awaiting device test | Real dictation in Telugu / Hindi needs a phone |
| MRP vs shop price; price priority receipt > store > offer > manual > MRP (estimate); savings only for confirmed prices | ✅ implemented + tested | Both `cart_math` twins + shared vectors; item sheet shows MRP and shop price, row tags "Estimate from MRP" / "From the bill" |
| Offers: %, flat, BOGO, Buy 2 for ₹X, Buy 3 Get 1, quantity price, bill %, bill ₹, coupon (one per bill), membership (only when confirmed); never twice; incomplete → asks | ✅ implemented + tested | Item offers in the item sheet; "Discounts on the whole bill" sheet in the trip |
| Continuous scanning (camera stays open, debounce, on-camera tray, Done returns batch; shelf-price / offer label OCR → `mrpParse` / `offerParse`) | ✅ implemented + tested (JVM + jest) · 🟡 awaiting device test | `BatchDebouncer` 2.5 s; a barcode never sets the shop price; label offers stay unconfirmed; review sheet before adding. Single-scan API unchanged |
| Full bill scanner: store, date, lines (qty, unit price, MRP, amount), discounts, taxes, total; uncertain lines for review; create/complete a cart; payment linking via existing candidates + duplicate check | ✅ implemented + tested · 🟡 awaiting device test | `utils/billParse.ts`, `BillScanScreen`, `POST /v1/carts/{id}/apply-bill` (never creates a payment) |
| Estimated vs actual: "saved" only when bill lines or a confirmed offer back it | ✅ implemented + tested | `bill_check.kind` saved / less / more / same |
| Price history hidden from main navigation, reached from an item's "Past prices" | ✅ implemented + tested | Route `CartPrices` and data kept |
| Strings in `src/i18n/parts/shopping*.ts` (en / te / hi), parts merged in `i18n/index.ts`, parity test covers parts | ✅ | Telugu / Hindi need a native-speaker read |
| Demo mode samples (BOGO item, MRP-only estimate, a cart made from a bill) | ✅ | |

**Real-device testing pending:** continuous scanning in a real aisle (debounce window, tray at large fonts, torch, TalkBack), label OCR from the live camera, real printed bills (DMart / Ratnadeep / kirana layouts) through ML Kit OCR, Telugu / Hindi dictation accuracy for shopping phrases, bill photo upload + payment linking with real captured payments.

## 4. Screens (blueprint §11)

| Screen | Status |
|---|---|
| Onboarding: welcome → language → login → privacy → notification access → start options | ✅ |
| Home (cash flow, budget ring, owed/owe, daily bars, categories, recent, accuracy) | ✅ |
| Transactions list + filters + detail (edit, split, merge, delete/undo) | ✅ |
| Add payment flow (keypad → direction → account → person → purpose → status → confirm) | ✅ |
| People list + Person detail (totals, loans, repayments, aliases, history, export, merge) | ✅ |
| Review inbox (missing purpose, uncertain person, duplicates, refunds, pending) | ✅ |
| Plan (budgets, goals, safe-to-spend, bills, refunds, reports) | ✅ |
| Import CSV (paste → map → preview → confirm) | ✅ (no file picker) |
| Settings (profile, capture, accounts, categories, language, theme, privacy, lock, notifications, export, consents, help, delete, sign out) | ✅ |
| Groups, subscriptions centre, AI assistant, family | ✅ |
| Smart Cart (dashboard, cart session with sticky total, scanner, item/finish/bill sheets, price history) | ✅ built · 🟡 not device-tested |
| Loading / empty / error / offline states on every screen | ✅ |

Design: Noir & Champagne (dark) + Ivory (light), Playfair Display serif bundled (Motorola font issue fixed), floating tab bar.
Known UI nits: check that the floating "+" button no longer overlaps the "You owe" card on Home. Branding is done.

---

## 5. Privacy, security, compliance (blueprint §12)

| Item | Status |
|---|---|
| Purpose-specific consent, manual mode, revocation | ✅ (consents API + Settings) |
| Capture only allowlisted payment alerts; never OTP/PIN/passwords; no raw text stored | ✅ |
| Supabase JWT verification in FastAPI; owner taken from token only | ✅ (JWKS path untested until real login) |
| Cross-user access blocked (tested) | ✅ |
| Row Level Security on all tables | ✅ |
| Encrypted token + capture storage on phone | ✅ (iOS not done) |
| Mask UPI IDs in exports | ✅ |
| TLS (Render/Supabase) | ✅ |
| Rate limiting (10/min auth, 120/min API) + security headers | ✅ |
| File upload limits (CSV 5 MB, .csv only) | ✅ |
| Log/crash redaction, Sentry | ⬜ |
| Secret rotation (DB password was shared in chat) | ⬜ |
| Privacy policy, terms, retention/deletion policy, Play Data Safety form | ⬜ |
| Legal review (DPDP Act, RBI/AA, Play notification-access declaration) | ⬜ |
| Age eligibility decision | ⬜ |
| Real account data purge job | ✅ |
| Incident response / vulnerability reporting process | ⬜ |
| Dependency scanning | ⬜ |
| Replace deprecated `security-crypto` with Keystore + Tink | ⬜ |

---

## 6. Testing (blueprint §13)

| Scenario | Status |
|---|---|
| Same payment in bank + UPI alerts → one tx, two sources | ✅ tested |
| Two genuine same-amount payments kept | ✅ tested |
| Sagar different UPI IDs combined only after confirmation | ✅ |
| Two different Sagars not merged | ✅ (demo has Sagar K / Sagar M) |
| ₹5,000 loan, ₹3,000 repayment → ₹2,000 outstanding | ✅ tested |
| Gift / dinner does not create debt | ✅ tested |
| Partial refund adjusts expense | 🟡 basic only |
| Failed / pending excluded | ✅ tested |
| Own-account transfer not spending | ✅ tested |
| Credit card purchase + bill not double counted | ✅ rule in place (card_payment excluded) |
| Permission denied → manual/import still works | ✅ |
| App killed/offline → queue retries without duplicates | 🟡 designed; not device-tested |
| Same statement imported twice → no duplicates | ✅ tested |
| Unknown notification format → dropped, nothing invented | ✅ parser tests |
| Category/person change updates summaries | ✅ |
| Person export only that person's data | ✅ |
| User A cannot read user B's tx | ✅ tested |
| Delete account | ✅ tested (grace period, cancel, delete-now, purge) |
| Device change restore | ⬜ not tested |
| AI says "unknown" for unknown purpose | ✅ tested with mocked Gemini · real-key test pending |
| Parser tested on real PhonePe/GPay/Paytm/bank alerts | ⬜ **next priority** |
| End-to-end Android tests, accessibility checks, pilot users | ⬜ |

Current automated tests: Backend 44 ✅ · App (Jest) 17 ✅ · Android parser (JUnit) 19 ✅.
Latest run (12 Dec 2026, after Smart Cart): Backend 230 ✅ · App (Jest) 220 ✅ · Android (JUnit) 41 ✅.

---

## 7. Development sequence (blueprint §14)

| Phase | Status |
|---|---|
| 1. Foundation (competitor validation, 30–50 user interviews, scope, wireframes, schema, auth, environments) | 🟡 schema/auth/app done; research, interviews, environments not done |
| 2. Core ledger (manual tx, categories, people, notes, calculations, search, dashboard) | ✅ |
| 3. Capture (Kotlin listener, parser fixtures, queue, dedup, import, reconciliation) | 🟡 built; real-alert tuning pending |
| 4. Relationship tracker (aliases, loans, partial repayments, review inbox) | ✅ |
| 5. Release readiness (budgets, backup/restore, security, export/deletion, support, accessibility, Play policy) | 🟡 |
| 6. P1 (refunds, reports, safe-to-spend, subscriptions, EMI, reminders, languages) | ✅ |
| 7. P2 (groups, family, voice, receipts, AI) | 🟡 groups, family, AI done; voice + receipts not |
| 8. P3 (Account Aggregator, iOS capture strategy) | ⬜ |

---

## 8. Pre-development checklist (blueprint §16)

- [ ] Validate competitor features and review complaints
- [ ] Confirm name, trademark, domain, branding
- [x] Android-first MVP chosen · [ ] minimum Android version decided
- [ ] Test real notification formats with consenting users
- [ ] Confirm Play policy eligibility (notification access declaration)
- [x] Data model and financial calculation tests
- [x] Onboarding, dashboard, transactions, people, notes, debt screens
- [x] React Native, Kotlin, FastAPI, PostgreSQL, Supabase, Render set up
- [~] Authentication (🔑 keys pending), authorization ✅, encrypted storage ✅, consent ✅
- [x] Manual/import fallback and deduplication
- [x] Person linking, payment purposes, confirmed settlements
- [x] Budgets ✅, reports ✅, reminders ✅ (local), support ✅
- [ ] Privacy policy, real deletion, tested backup/restore (export ✅)
- [ ] Verify third-party pricing and legal requirements
- [ ] Pilot, fix defects, Play listing, release
- [ ] Parser update process, incident response, feedback loop

---

## 8b. Simple UI redesign (pass 1 + 2)

Goal: every screen understandable for non-technical and elderly users, **without removing any feature**.

| Item | Status | Notes |
|---|---|---|
| Design rules, building blocks, glossary | ✅ | `moneybin/DESIGN_SIMPLE.md` (big buttons, plain words, steps not forms, confirm before delete, "More options" for rare things) |
| Pass 1: Home, Add payment, Payments list + detail, Smart Cart, onboarding | ✅ | |
| Pass 2: People, Plan, Insights, Settings, Sign-in + app lock, Groups, Ask (AI), Import, Review + accuracy, Bill photos / voice notes, shared pickers, price history | ✅ | Plain subtitle + 3-step "How does this work?" guide on every screen; one big main action; multi-field forms are now steps ending in a check + "Saved" panel; plain confirms |
| Feature inventory | ✅ | `moneybin/FEATURE_INVENTORY.md`: every feature listed before and ticked after. **Nothing removed**; rare items moved behind "More options" (≤ 2 taps) |
| Telugu / Hindi | ✅ 🟡 | All new text in en/te/hi (parity test green); needs a native-speaker review |
| Tests | ✅ | 271 app tests (30 suites), tsc clean, eslint 0 errors, 41 Android unit tests, release APK builds |
| Real-phone check of the new screens | ⬜ | |
| Large font (font scale 1.3+) and TalkBack check | ⬜ | |
| Native-speaker review of Telugu and Hindi text | ⬜ | Colloquial wording, sentences split around names/emails |

---

## 8c. Phase 1A — bank SMS capture, bank accounts, dedupe, self-transfers

Root causes of the missed Union Bank "A/c *8266 Credited for Rs:1.00 … Never Share OTP/PIN/CVV" SMS:
1. SMS apps were not in the capture allowlist, so the notification was dropped unread.
2. The OTP/PIN/CVV keyword filter rejected the security footer.
3. The amount regex did not accept `Rs:1.00`, `INR1.00` or `Rs.1.00/-`.
4. Google Messages puts the text in the messaging-style list (`EXTRA_MESSAGES`), which was never read.
5. Event keys used the post time, so a re-posted notification became a new event.
6. A batch over 500 queued events, or one invalid event, was rejected as a whole and blocked the queue for ever.

| Item | Status |
|---|---|
| SMS apps in capture sources (Google/Samsung/AOSP/Motorola/OnePlus/Xiaomi Messages, Truecaller), `source:"sms"`, notification package kept apart from payment platform | ✅ implemented + JVM-tested · 🟡 awaiting real-device test |
| Sender gate (DLT headers + extensible bank header table; contacts/numbers ignored before the body is read) | ✅ implemented + tested · 🟡 real titles shown by Google Messages / Truecaller to be confirmed |
| OTP classifier (real OTPs rejected, warning footers stripped, mandates/requests/promos ignored) | ✅ implemented + tested |
| Generic + per-bank parser (13 banks + UPI apps), `PARSER_VERSION` 2.0.0, 134-case corpus shared by JVM tests and backend tests (`Backend/tests/fixtures/bank_sms_corpus.json`) | ✅ implemented + tested |
| Background reliability: boot / package-replaced rebind, reconnect on disconnect, encrypted queue | ✅ implemented · 🟡 awaiting real-device test (reboot, battery dialog on Android 17) |
| "Is tracking working?" screen with fix-it buttons; unsure-message resolution | ✅ implemented + jest-tested · 🟡 awaiting real-device test |
| Multiple bank accounts: (bank, suffix) matching, pending "new account" asked once (Add / Not my account / Decide later), rejected never asked again, tracking switch, SMS-reported balance, "My bank accounts" screen, Home prompt | ✅ implemented + tested |
| Duplicate merge + enrichment (same ref, or ≤3 min different channel with no conflicting ref), sources recorded, "These are different" split, cross-device unique `ref_key` | ✅ implemented + tested |
| Self-transfers between confirmed own accounts (auto, both legs kept, excluded from totals); weaker evidence stays a suggestion | ✅ implemented + tested |
| Upload in chunks of 100, poison events isolated | ✅ implemented + tested |
| Real Union Bank ₹1 SMS end-to-end on the Motorola Edge 60 Fusion | 🟡 awaiting real-device test |

Migration: `bf87171b1f0f` (additive, revises Phase 1B `5e1f0b7c9a21`). Docs: `docs/CAPTURE.md`, `Backend/API_CONTRACT.md` › Phase 1A.

## 8c. UI v3: simple white redesign (19 Dec 2026)

Owner's request: simpler, remove unwanted things, a unique white theme, WhatsApp-style, and one place that turns everything on.

| Area | Status |
|---|---|
| White "Pearl" theme (default; emerald accent; dark kept as "Night"; Playfair/gold removed), contrast tested | ✅ built · 🟡 not seen on a real phone |
| Five tabs: Home · People · Shopping · Reports · Maya (old tab keys still map) | ✅ built · 🟡 device check |
| Home: one summary card + 4 quick actions + needs-answer banner + recent payments + FAB | ✅ built · 🟡 device check |
| Settings: profile + 7 rows (Set up tracking, Bank accounts, Sign-in & phones, Appearance, Privacy & lock, Alerts, Help) | ✅ built · 🟡 device check |
| "Set up tracking": one "Turn everything on" wizard (alerts → bank SMS → notification access → battery); also after sign-up | ✅ built · 🟡 never run on a real phone (return-from-system-screen detection, "Restricted setting" on sideloaded APK) |
| People as a chat list; person page with chat timeline; Money to receive / pay | ✅ built · 🟡 device check |
| Payments list: grouped by day, totals, filters; Reports rows open the filtered list | ✅ built |
| Shopping tab: 4 tiles + trips; Maya as a messenger-style chat | ✅ built · 🟡 device check |
| Reports: Savings + Where my money went, budgets/goals merged, filters, PDF/CSV download (new `/v1/reports/*`) | ✅ built · 🟡 device check |
| Hidden from menus (routes, code and data kept): emergency fund, net worth, "money lasts until", safe-to-spend, forecast compare, wealth/SIP tools, standalone price history | ✅ (reachable from Reports → More tools) |

Automated results: app Jest 592 ✅ · backend 457 ✅ · Android JUnit 70 ✅ · tsc clean · eslint 0 errors. Before→after lists: `moneybin/FEATURE_INVENTORY_V3*.md`; design rules: `moneybin/DESIGN_WHITE.md`.
Known gaps: Telugu/Hindi wording of the new screens needs a native speaker; Payments' bank-account filter works on loaded rows only; Reports budget bars always show the current month.

---

## 9. Known issues / limitations

1. Google consent screen uses the shared project branding (Memo/MyApp project) — consider a separate MoneyTrack project before public launch.
2. Notification parser untested on real alerts.
3. ~~Release APK signed with debug key~~: fixed, own release key.
4. ~~App lock toggle does nothing~~: fixed (biometric/PIN lock).
5. ~~Account deletion does not purge data~~: fixed (7-day grace + purge, includes attachments).
6. ~~CSV paste-only / no PDF~~: fixed (file picker, PDF). SMS import still missing.
7. Editing a transaction's amount/kind/status/person clears manual settlements linked to it.
8. Unparseable CSV returns an error instead of a "failed" import record.
9. iOS: no capture, no secure storage (Android-first by design).
10. Branding done (MoneyTrack + monogram icon). Check whether the floating "+" still overlaps a Home card.
11. Render free plan cold starts (~50s).
12. DB password was shared in chat — rotate it.
13. Receipts & voice notes not yet tested on a real phone. OCR models come from Google Play services: the first scan needs internet if Play services hasn't downloaded them yet.
14. Voice dictation is a separate button (Android can't transcribe a saved recording).
15. If the app is killed after an offline payment syncs but before its photo uploads, the photo lands in the vault unlinked.
16. Smart Cart: the scanner returns one code per launch; "Save & scan next" relaunches it.
17. Smart Cart: the ML Kit barcode model is downloaded by Play services on first use (needs internet once).
18. Smart Cart: Open Food Facts has patchy coverage of Indian products — unknown barcodes fall back to manual entry (the name is remembered next time).
19. Smart Cart: restoring a backup re-creates carts and price history but not the bill-photo link.
20. The receipt camera now asks for the CAMERA permission first (required once the app declares CAMERA for the scanner).

---

## Phase 1B: sign-in ways, mobile codes, your phones, capture ownership

Migration **5e1f0b7c9a21** (after 35c291ee41ce). Details: "Phase 1B" section of `Backend/API_CONTRACT.md`.

**How existing users move over (no data deleted):** the `users` row stays the primary profile (same id = same data). The migration adds `auth_identities` and copies in one email identity per user (verified only if the email was verified) and every Google link from `user_identities` (the old table is kept untouched). `users.email` becomes optional (phone-only profiles). `device_tokens` gains phone fields (old push-token rows kept, `authorized=true`, capture off until the phone registers). Downgrade copies new Google links back to `user_identities`.

| Item | Status |
|---|---|
| Primary profile + `auth_identities` (google/email/phone, globally unique), backfill of existing users | Implemented + tested (migration test seeds old-shape rows, then upgrades) |
| Login by any linked verified identity → same profile; several Google accounts on one profile | Implemented + tested |
| Unrelated Google account → its own separate profile (no data visible) | Implemented + tested |
| Link Google / email (code) / phone (code) while signed in; conflicts refused (409 `identity_in_use`), never merged | Implemented + tested |
| Unlink (never the last verified way), make primary (primary email = `users.email`) | Implemented + tested |
| Mobile number codes: `SmsSender` with MSG91, Twilio and dev `console` adapters, E.164 (+91 default), rate limits | Implemented + tested with the console adapter. **Blocked for real use: no SMS provider keys** (MSG91 needs a DLT-registered template; nothing paid is turned on). Without keys the API answers 503 `phone_not_configured` and the app hides phone sign-in |
| Recycled-number protection (second factor or 7-day cooling-off; cancelled by any other sign-in). A mobile code is not proof of bank ownership | Implemented + tested |
| Recent auth (5 min) for unlink, make primary, link, phone removal, capture switch, account deletion, full export; `POST /v1/auth/reauth` by password / code / linked Google | Implemented + tested. App: "Confirm it's you" sheet (app lock first, then server check). Awaiting real-device test |
| Your phones: install id in secure store, `X-Device-Install-Id`, list / rename / remove (signs that phone out) | Implemented + tested (backend); app screen implemented, awaiting real-device test |
| Capture ownership: one profile per phone; other profiles get capture OFF; moving it needs confirm + re-check; queued events tagged with owner profile; logout pauses upload (capture keeps queueing); backend rejects other-owner events and removed phones | Implemented + tested (backend pytest, jest, Kotlin unit test). Awaiting real-device test |
| Audit rows: identity link/unlink/make_primary/phone recovery, device register/revoke/bind/unbind/moved-away | Implemented + tested |
| Settings: "Your sign-in ways", "Your phones", "Account recovery" (en/te/hi) | Implemented; render-tested; awaiting real-device + native-speaker check |
| Phone sign-in UI (number → code → second factor / recovery) | Implemented, shown only when `phone_enabled`; blocked on SMS keys for real use |
| Release Google Sign-In | Code already uses the Web client id from `/v1/auth/config` as `serverClientId`, so debug and release builds both work. **Blocked on you:** add an Android OAuth client in Google Cloud for package `com.moneybin` with release SHA-1 `F9:65:95:EF:E9:C2:3E:A7:88:D8:62:55:A2:D8:68:6A:E2:00:13:9F` (same project as the Web client). Keep the Web client id in `GOOGLE_CLIENT_IDS` (no change needed on Render) |

Notes: older app versions keep working (no install id → events still accepted). They will get `reauth_required` on account deletion / full export until updated. `tests/test_accuracy.py::test_delete_now_removes_user_and_tokens` now mints a recently-authenticated token (and checks a stale one is refused).

---

## Maya 2.0 brain (understanding, safety, speed) — 19 Dec 2026

Owner constraints: voice stays ₹0 (phone STT + phone TTS only); Gemini **text** only, server-side; no Gemini Live / TTS / third-party speech; Shopping removed. Migration **e5b81c9a3d44** (after c7a3e9d5b210). Details: docs/MAYA.md §0 and §8–13, docs/MAYA_CAPABILITIES.md, docs/MAYA_DEVICE_TESTS.md, "Maya" in Backend/API_CONTRACT.md.

| Item | Status |
|---|---|
| Deterministic understanding in en / te / hi / mixed (native script + English letters, noisy spellings): spend, received, savings, categories, bank / app / person filters, add cash, correct / delete / link, review, people totals and history, dues, repayment, compare, split, navigation, reports, tracking, language, privacy | **Implemented + tested** (fake model, real DB). Corpus 413 rows 413/413; **held-out 74 rows 67/74 = 90.5 % on first run** (honest estimate); real Gemini and real voices **unmeasured** |
| No-model fast path for confident commands (template answers in 3 languages, exact paise from tools, evidence check, no quota); kill switch `MAYA_FAST_PATH` | **Implemented + tested** |
| Ambiguity: one short question with tappable choices (two people, sound-alike amounts, missing amount / direction, two matching payments, low STT confidence); never guesses a person or amount | **Implemented + tested** (server). App chips / `choice` re-send: **awaiting voice-builder integration** |
| Follow-ups ("and last month?", "only Union Bank", "change it to 600", "cancel that", "show me those") | **Implemented + tested** (server) |
| Confirmation safety: `source` + `client_turn_id` required, voice "yes" within 1.5 s of Maya's speech / same turn / low confidence → 409 `needs_tap`; 10-min expiry; newer card cancels older ones; sensitive requests only open Settings; payment requests refused | **Implemented + tested** (server). App must send the voice fields: **awaiting integration** |
| Model routing (`MAYA_MODEL` `gemini-3.8-flash` / `MAYA_MODEL_FAST` `gemini-3.5-flash-lite`), other tier tried on failure, retired ids rejected | **Implemented + tested**; real quality **unmeasured** |
| New tools: delete payment, record repayment, dues filters, `last` / `match` payment refs, cross-script person match, ambiguity guards | **Implemented + tested** |
| Rewritten system prompt and answer templates (calm, short, respectful, en / te / hi) | Implemented; **native-speaker review needed** for Telugu and Hindi wording |
| `src/maya/speech.ts` (₹ amounts, lakh / crore, paise, negatives, percent, dates, times, UPI / EMI / bank / app names; en / te / hi); display text untouched | **Implemented + tested** (round-trip of every amount 0..20,000, every paise, 20,000 random amounts × 3 languages). Wiring into the TTS call: `toSpeakable` now delegates to it. Real voices: **awaiting device test** |
| Local router made safer (person or amount-in-words → server; ambiguous phrases → server); greeting; report / dues / accounts / help / tracking screens; shopping removed | **Implemented + tested** (jest against the shared corpus) |
| Offline policy + strings (`src/maya/offline.ts`) | Policy tested; **wiring into the screen / queue: awaiting voice builder** |
| Plan field `users.plan` + per-plan limits + `GET /v1/maya/usage` (plan, remaining) | **Implemented + tested**. Billing: **blocked** (needs a Play Console account; nothing sets `premium` yet) |
| Per-stage timings: `nlu_ms`, `tool_ms`, `llm_ms`, `total_ms` in every response + content-free structured log line (route, intent, tool, model, fallback, flags) | Implemented. Server-side fast path: **≈ 6 ms parser (p95 13 ms), 25–50 ms end to end in pytest**; model turns, STT and TTS **unmeasured** |
| Sentence-level streaming | **Not built.** Possible over SSE with each sentence passing the amount check first; the app has no streaming client yet |
| `Backend/scripts/maya_eval.py` (owner runs it with their own key) | Implemented; **not run** |
| `docs/MAYA_DEVICE_TESTS.md` (114 commands, blank result columns) | Written; **no results exist** |
| Gemini Live / Gemini TTS / "premium voice" | **Dropped by the owner's cost rule.** Not scaffolded |

## Maya core (voice assistant) — spec §13, §15 (in-app), §16, §17, §18

Migration **d7e3a91c5b20** (after bf87171b1f0f). Endpoints: "Maya" section of `Backend/API_CONTRACT.md`. Diagnosis, architecture, timings, Gemini Live evaluation and cost table: `docs/MAYA.md`.

| Item | Status |
|---|---|
| Diagnosis of the old voice/AI path (no mic or voice in Ask, no TTS, offline-only STT, reused recognizer, timeouts vs cold start, 1024-token cap, no token limits, untrusted text unmarked) | Done — written up in docs/MAYA.md §1, every item fixed |
| Speech-to-text fixes: fresh recognizer per session, online retry when te-IN/hi-IN offline pack missing, ready/speech-start/speech-end events, silence hints, PERMISSION_BLOCKED + "Open phone settings" | Implemented; Kotlin compiles; **awaiting real-device test** |
| Text-to-speech: Kotlin `TextToSpeechModule` (en-IN/te-IN/hi-IN, speaking state, stop/barge-in), JS wrapper with text-only fallback, rupees spoken as words | Implemented + tested (jest fallback); **awaiting real-device test** (installed voices) |
| Local intent router (no network): open screens, language, privacy on/off, stop, today/yesterday/month spend, needs review, review walkthrough, record cash (en/te/hi + Telugu-English / Hindi-English), shopping via bridge | Implemented + tested (jest, 60+ phrases) |
| Smart Cart voice | **Removed** with the Shopping feature (`shoppingBridge.ts` deleted) |
| Backend tool registry: whitelisted, pydantic-validated tools (queries with filters + totals, person summary, who owes, reports by category/month, compare months, split with exact paise, shopping total, open screen, propose cash/correct/link/person/due). No SQL/code, no payment tool | Implemented + tested (pytest) |
| Confirm-before-mutate: proposals → Yes/No/Change card → confirm with idempotency key (row lock, single transaction, 30-min expiry) | Implemented + tested (pytest + jest demo) |
| Cross-user protection, prompt-injection wrapping (`⟦data: …⟧`), amount post-check | Implemented + tested |
| Minimal context (capped turns, idle session reset), token + request daily limits, provider/model via env, retired-model fallback, 25 s server deadline, graceful offline fallback | Implemented + tested |
| `/v1/maya/warmup` on open, "One moment…" after 1.5 s, "Waking up the server" note, per-stage timings (stt/router/backend/tool/llm/tts) in a dev debug panel + server logs | Implemented; real timings **not measured yet** (needs key + phone) |
| Streaming | Not done, documented why (RN fetch, tool round first, post-check before speaking) |
| Maya screen (replaces Ask; `Ask` route alias kept): big mic with Listening/Thinking/Speaking, "🎤 Microphone is on", Stop, tap-to-interrupt, text input, history, suggestions, consent card that never blocks simple commands, "Things we noticed", citations, confirmation cards, error + retry, dev timings | Implemented + render-tested; awaiting real-device + elderly-user check |
| "Review pending payments" walkthrough (one at a time; answers bound to the asked payment id) | Implemented + tested (pure + screen) |
| "Ask Maya about this payment" on payment detail (voice notes unchanged) | Implemented + tested |
| Wake word / background listening | Not started (later phase); `src/maya/trigger.ts` ready for it (utterance runs directly) |
| Demo mode: scripted Maya | Implemented |
| Gemini Live | Evaluated, **not enabled** (cost ≈ $0.02/min, audio leaves the phone, Telugu unverified) — docs/MAYA.md §5 |
| Strings in `src/i18n/parts/maya.ts` (en/te/hi), merged on top of the base tables; "Ask" renamed to "Maya" where user-visible | Implemented; parity tested; **native-speaker check needed** |

---

## 10. What I need from you (keys / decisions)

| # | Item | Where to find it | Unlocks |
|---|---|---|---|
| 1 | ~~Supabase keys~~ | — | Not needed: login is backend-owned ✅ |
| 2 | `JWT_SECRET` in Render (if not added yet) | Render → Environment → Generate | Stable login sessions |
| 3 | Real payment alerts test | Enable Notification access on your phone, make small payments | Parser tuning |
| 4 | Firebase project (`google-services.json`) | Firebase console | Push reminders, budget alerts |
| 5 | Final app name + icon | Your decision | Branding, Play listing |
| 6 | ~~OpenAI key~~ | — | AI uses Gemini ✅ |
| 8 | `ATTACHMENTS_KEY` in Render | Run `python3 -c "import os,base64;print(base64.b64encode(os.urandom(32)).decode())"` | Receipt/voice vault encryption |
| 9 | 2nd Google Android OAuth client with release SHA-1 `F9:65:95:EF:E9:C2:3E:A7:88:D8:62:55:A2:D8:68:6A:E2:00:13:9F` | Google Cloud → Credentials | Google sign-in in release APK |
| 10 | Account Aggregator (bank link) | Needs a registered business (PAN/GSTIN) | Automatic bank statements — parked |
| 11 | SMS provider for phone sign-in: `SMS_PROVIDER=msg91` + `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID` (DLT-approved), `MSG91_SENDER_ID` — or Twilio keys | msg91.com (DLT registration) / twilio.com | Mobile number sign-in (Phase 1B); hidden until set |
| 7 | Sentry DSN (optional) | sentry.io | Crash monitoring |

---

## 11. How to run

- **Backend local:** `cd Backend && myenv/bin/uvicorn main:app --reload` (needs `Backend/.env` with `DATABASE_URL`). Tests: `myenv/bin/python -m pytest -q`.
- **App dev:** `cd moneybin && npx react-native start` then `npx react-native run-android`.
- **Release APK:** `cd moneybin/android && ./gradlew :app:assembleRelease` → `app/build/outputs/apk/release/app-release.apk` → `adb install -r <apk>`.
- **API reference:** `Backend/API_CONTRACT.md` · Backend setup: `Backend/README.md`.


---

## Phase 2 — people, answers, Money to receive / pay, alerts (19 Dec 2026)

Migration `c2a9d4e7f101` (after `bf87171b1f0f`). Details: `Backend/API_CONTRACT.md` → "Phase 2".

| Item | Status |
|---|---|
| Confirmed payment identities (`person_identities`), auto-link by UPI id / exact name only, similar name = suggestion, no "previous person" guess, learning from answers / person edit | ✅ implemented + tested |
| Needs-your-answer questions (who / what for / which way), ordered queue, idempotent answer, skip, batch answers bound to their own transaction, reminders stop after N (default 3) | ✅ implemented + tested |
| Person profile (totals, identities, apps, purposes, groups, repayments, look-alikes), explicit merge (identities move; unmerge restores) | ✅ implemented + tested (backend); app screen 🟡 awaiting device test |
| Money to receive / Money to pay lists, categories, overdue / completed, partial + multiple repayments | ✅ backend tested; app screens awaiting device test |
| Repayment suggestions → confirm / reject / undo (no second transaction, no double counting) | ✅ implemented + tested |
| "Regular payments" tab | 🟡 partial: tab shows what is due and opens the existing Bills & EMIs / Subscriptions / Coming up screens; the old entries in Plan still exist too (nothing removed) |
| Notification Centre (bell with unread badge, list, read / read-all, inline answer, confirm / reject, Ask Maya link + stub screen, alert choices) | ✅ backend tested; app 🟡 awaiting device test |
| Server alerts from ingest, matcher and `POST /notifications/check`; local Android alerts on app open, privacy-safe text | 🟡 partial: due / overdue / EMI / bill / question reminders / stale phone are produced; group, budget, goal, sync and security alerts have types but no producer yet |
| Firebase push | ⛔ blocked: needs a Firebase project + key; nothing fake was built. Alerts reach the phone only when the app is opened |
| Maya screen | ⬜ other agent; `moneytrack://maya?context=<alert id>` opens a stub |
| Tests | 382 backend (+22), 307 app (+12), tsc clean, eslint 0 errors |

## 12. Change log

| Date | Change |
|---|---|
| 11 Dec 2026 | Repo restructured; backend deployed on Render with Supabase; Alembic set up |
| 11 Dec 2026 | Backend v1 (all endpoints, 44 tests); App v1 (all screens, demo mode); Android capture + secure storage |
| 11 Dec 2026 | Release APK on phone; Playfair font bundled; header padding + capture wording fixed |
| 11 Dec 2026 | Login + Google SSO live (backend-owned auth, Brevo email codes); 66 backend + 48 app tests |
| 12 Dec 2026 | Big batch: insights & planning, accuracy & privacy, groups/family, AI assistant (Gemini), app lock, pickers, local notifications, te/hi, branding, release key, CI. 142 backend + 95 app + 28 Android tests |
| 12 Dec 2026 | Receipts with on-device OCR (A16), voice notes + dictation (C06), encrypted vault (F14); migration 736136cd0b18 tested on prod copy; APK kept at 58 MB (Play-services OCR). 157 backend + 121 app tests |
| 12 Dec 2026 | Smart Cart — scan, track & save: barcode/QR scanner (CameraX + ML Kit), MRP OCR, Open Food Facts proxy, budgets, offline carts with idempotent sync, payment linking + duplicate-expense guard, bill reconciliation, price history; migration 35c291ee41ce; APK 59.07 MB (+1.12 MB). 230 backend + 220 app + 41 Android tests (real-device testing pending) |
| 12 Dec 2026 | Simple UI redesign pass 1 + 2: every screen in plain words (en/te/hi) with guides, big main buttons, step-by-step forms and plain confirms; nothing removed (see FEATURE_INVENTORY.md). 271 app + 41 Android tests. Pending: real-phone, large-font/TalkBack and native-speaker checks |
| 14 Dec 2026 | Phase 1B: linked sign-in ways (several Google accounts / emails / phones per profile, never merged), mobile codes (MSG91 / Twilio / dev console; off until keys), recent-auth re-check, Your phones, capture ownership with owner-tagged queue; migration 5e1f0b7c9a21 backfills every existing user. 247 backend + 280 app + 45 Android tests. Pending: SMS keys, release-SHA-1 OAuth client, real-device test |
| 19 Dec 2026 | Phase 2: confirmed identities, Needs-your-answer, Money to receive / pay with repayment matching, Notification Centre (push blocked on Firebase). Migration c2a9d4e7f101 |
| 19 Dec 2026 | Smart Shopping upgrade: four modes (Quick calculator, Speak your list, continuous product scanning, full bill scan), MRP vs shop price with price priority, item and bill offers (no double discounts), apply-bill + planned vs actual; migration c7a3e9d5b210. 398 backend + 408 app + 70 Android tests (real-device testing pending) |
| 19 Dec 2026 | Two-server failover: app tries the last working server and switches to the other on a connection failure / hosting 502-503-504 (never on the API's own errors); migrations take an advisory lock so both servers can start together; invite links open from both hosts. 22 new app tests; both servers need identical env vars (README "Running two servers"). Not yet tried with the real second server. |


## UI v3 — white "Pearl" look, five tabs, short Settings, one-button tracking set-up
Foundation + Home + Settings + Set up tracking + onboarding are done (see `moneybin/DESIGN_WHITE.md`,
`moneybin/FEATURE_INVENTORY_V3.md`). Tabs: Home · People · Shopping · Reports · Maya (old tab names
still work in `pushInTab`). The Reports tab is a temporary hub (`src/screens/reports/ReportsScreen.tsx`)
for the Reports builder to replace. Light theme is the default; dark is "Night"; "Match phone" is
`prefs.theme = 'system'`. Needs a real-device check: the 4-step "Turn everything on" sequence
(system screens, return detection, "Restricted setting" help on sideloaded builds).
| 19 Dec 2026 | UI v3: white Pearl theme, five tabs, simple Home/Settings, one-tap tracking setup, chat-style People/Maya, Reports (2 tabs). 592 app + 457 backend + 70 Android tests |
