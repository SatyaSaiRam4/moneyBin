# Feature inventory — Pass 1 screens (simple-UI redesign)

Written **before** the redesign. Every action, control and piece of information a user can reach
today on the Pass 1 screens. After the redesign each row is ticked with where it lives now.

Legend for the "Now lives" column: ✅ = still on the same screen (maybe re-worded / restyled) ·
➡️ = moved (where, and how many taps from where it was) · 🔽 = behind a "More options" expander or sheet.

Rule: nothing removed. Rare options may move behind "More options", reachable in ≤ 2 taps from
where they were.

---

## Navigation chrome (`src/navigation`, `Screen`, `Sheet`, `Fab`)

| # | Feature (before) | Now lives |
|---|---|---|
| N1 | Tab bar: Home / Transactions / People / Plan / Settings (icon + tiny label) | |
| N2 | Re-tap active tab pops to its root | |
| N3 | Tab bar hidden inside a cart session | |
| N4 | Back button (chevron icon only) on pushed screens | |
| N5 | Sheet close (✕ icon only) + tap backdrop + Android back | |
| N6 | Floating "+" button (icon only) opens Add payment | |
| N7 | Offline banner on every screen | |
| N8 | Pull to refresh on scroll screens | |
| N9 | Toast "N new payments captured" after capture sync | |
| N10 | Onboarding start action → opens Add payment / Import | |

## Onboarding (`src/screens/onboarding/Onboarding.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| O1 | Progress dots (step n of 6, a11y label only) | |
| O2 | Back button (icon only) on steps after Welcome (not on Privacy) | |
| O3 | Welcome: monogram, brand, tagline, sub-text, "Begin" | |
| O4 | Language: English / Telugu / Hindi cards with radio, Continue | |
| O5 | Login step (AuthFlow: sign in, sign up, Google, demo) — auto-advances when signed in | |
| O6 | Privacy: what we capture (3), what we never capture (4), "your data", "I understand" | |
| O7 | Notification access: explanation, 3 points, status (unsupported / on), "Allow notification access" (opens settings), re-check on return, consent recorded | |
| O8 | Notification: "Skip, I'll add manually" / Continue | |
| O9 | Start: Add a payment now (→ Add payment) | |
| O10 | Start: Import a bank CSV (→ Import) | |
| O11 | Start: Look around with sample data (starts demo) / Explore sample data (in demo) | |

## Home (`src/screens/home/HomeScreen.tsx`, `src/screens/cart/HomeCartCard.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| H1 | Date eyebrow + greeting with name | |
| H2 | "Ask" header button → Ask MoneyTrack (AI) | |
| H3 | "₹ Hide" privacy toggle (hide amounts) | |
| H4 | Cash-flow hero for this month (net), "confirmed only" note | |
| H5 | Income and Expenses for this month | |
| H6 | Budget alert banner | |
| H7 | Budget ring (left / over / no budget) → Plan › Budgets | |
| H8 | Owed to you tile → People tab | |
| H9 | You owe tile → People tab | |
| H10 | Smart Cart card: start, or resume the trip in progress (1 → session, many → dashboard) | |
| H11 | Upcoming dues card (3) + "Forecast" link → Plan › Forecast | |
| H12 | Accuracy: items to review → Review | |
| H13 | Accuracy: record health score → Health | |
| H14 | Accuracy: N changes waiting to sync (offline queue) | |
| H15 | Accuracy: last sync time (demo: nothing synced) | |
| H16 | Accuracy: payment capture on / off / unavailable; off → Notification settings | |
| H17 | Daily spend bar chart (today highlighted) / empty state | |
| H18 | Top categories breakdown + "Reports" link → Plan › Reports | |
| H19 | Recent payments list → Transaction detail; "See all" → Transactions tab | |
| H20 | Empty recent: "Add payment" button | |
| H21 | Demo-mode note | |
| H22 | Floating "+" → Add payment | |
| H23 | Pull to refresh | |

## Add payment (`src/screens/add/AddPaymentFlow.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| A1 | Full-screen modal; Close (step 1) / Back (later steps); Cancel any time; Android back | |
| A2 | Progress dots (a11y "Step n of N") | |
| A3 | Amount keypad 0–9, decimal point, delete; max 9 digits / 2 decimals; Continue disabled at 0 | |
| A4 | Shows "to / from {person}" when prefilled | |
| A5 | Direction: Sent / Received (skipped when prefilled) | |
| A6 | Account list (label, type, masked number, check), accounts error note, "Skip — not sure" | |
| A7 | Person: search or add (PersonPickerSheet incl. new person + contacts), chosen card, "Choose someone else", "No person — a shop or bill" (skipped when prefilled) | |
| A8 | Purpose chips: Food, Petrol, Rent, Loan, Repayment, Gift, Shopping, Other (toggle) | |
| A9 | Purpose explanation note (loan owes / repayment FIFO / gift never owed / recorded as kind·category) | |
| A10 | Note field (prefilled from prefill.purpose) | |
| A11 | Add receipt photo (camera/gallery sheet, on-device OCR, total-differs warning) | |
| A12 | Add voice note (recorder sheet; transcript can become the note) | |
| A13 | Draft receipt thumbs / voice chips with Remove; "uploaded after save" note; temp files cleaned if not saved | |
| A14 | Status: Completed / Pending + explanation | |
| A15 | When: Today / Yesterday / 2 / 3 days ago | |
| A16 | Confirm: hero amount + sent to / received from; kind, category, note, account, status, date | |
| A17 | Save payment (offline-queued with idempotency in the API layer), success toast | |
| A18 | Upload drafts after save (pending upload toast / error toast) | |

## Transactions list (`src/screens/transactions/TransactionsScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| T1 | Title / eyebrow | |
| T2 | "Review" header button → Review inbox | |
| T3 | Search (debounced: people, notes, UPI IDs, amounts) | |
| T4 | Filter chip: ↑ Sent | |
| T5 | Filter chip: ↓ Received | |
| T6 | Filter: Status sheet | |
| T7 | Filter: Kind sheet | |
| T8 | Filter: App sheet | |
| T9 | Filter: Date range sheet (7 days, this month, last month, 90 days) | |
| T10 | Filter: Category picker | |
| T11 | Filter: Needs review toggle | |
| T12 | Clear (n) filters | |
| T13 | Route params prefill filters (direction, status, kind, needs_review) | |
| T14 | Grouped by day with "₹ sent" per day (hidden in privacy mode) | |
| T15 | Row → Transaction detail; hidden (deleted-with-undo) rows filtered | |
| T16 | "Showing n of total", Load more (+50) | |
| T17 | Empty (filters): No matches + Clear filters | |
| T18 | Empty (none): No payments + Import CSV | |
| T19 | Floating "+" → Add payment | |
| T20 | Pull to refresh | |
| T21 | `OptionSheet` export (used by detail and other screens) | |

## Transaction detail (`src/screens/transactions/TransactionDetailScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| D1 | Back; title = person / payee / category / kind | |
| D2 | Hero: received from / sent to, name, amount (strike if failed), direction + date time | |
| D3 | Badges: status, estimated / confirmed record, kind | |
| D4 | Not-success note: not counted in totals | |
| D5 | Merged-into note | |
| D6 | Person row → PersonPickerSheet (link existing or new) | |
| D7 | Category row → CategoryPickerSheet (or none) | |
| D8 | Category suggestion chip (learned) | |
| D9 | Kind row → KindPickerSheet | |
| D10 | Status row → OptionSheet | |
| D11 | Purpose/note field + "Save purpose" | |
| D12 | Attachments section (receipts, voice notes, OCR) | |
| D13 | Splits view + Split / Edit → SplitSheet (rows, category, amount, add part, adds-up check, save, remove split) | |
| D14 | Source evidence: captured from, app, payee as shown, reference/UTR, notes from source, recorded at | |
| D15 | Unmerge (if merged) / Merge a duplicate → MergeSheet (candidates ±3 days, merge with Undo) | |
| D16 | Expect a refund (money out) → RefundSheet (amount, note, track) | |
| D17 | Report as missing / wrong → Settings › Help | |
| D18 | Delete payment → hidden + Undo toast (5 s) → real delete, restore on failure | |

## Smart Cart dashboard (`src/screens/cart/SmartCartScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| S1 | Title / eyebrow / intro | |
| S2 | Start a shopping trip → NewCartSheet | |
| S3 | NewCartSheet: store name, budget (validated), currency (INR/USD/EUR/GBP/AED) + note, warn at 80/90/100 %, Start | |
| S4 | In-progress carts: store, items, date, total, budget bar, "not synced" note, Resume / tap | |
| S5 | Shopping history: store, date, items, estimate, paid / cancelled / not linked → open | |
| S6 | History loading / error + retry / empty | |
| S7 | Price history link (section action + card) → Price history | |
| S8 | Pull to refresh | |

## Cart session (`src/screens/cart/CartScreen.tsx`, `ItemSheet.tsx`, `FinishSheet.tsx`, `CartWidgets.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| C1 | Back; title store; "Active" eyebrow | |
| C2 | Cancel trip (✕ icon) → confirm → cancelled, synced, back | |
| C3 | Sync error note | |
| C4 | Item rows: name, qty × price / per-unit, price source tag, "Price needed", line total; tap → edit | |
| C5 | −/+ quantity (− below one removes with Undo) | |
| C6 | Empty cart state | |
| C7 | Sticky bar: unpriced count, items, total, budget left / over / no budget, budget bar with text cue | |
| C8 | Add manually → ItemSheet | |
| C9 | Scan → camera permission → barcode scanner (or "from photo" fallback when denied; unavailable message) | |
| C10 | Scan results: invalid code, duplicate within 3 s, already in cart → "+1" or "separate line", QR (UPI never paid / URL never opened / code → add as item / text; UPI payee → use as store name) | |
| C11 | Product lookup (your last first, then Open Food Facts) | |
| C12 | Finish → (empty cart message) → FinishSheet | |
| C13 | ItemSheet: name, brand, unit (pc/g/kg/ml/L), qty, your last price (+ use), price, scan price label (MRP OCR) + suggestions, MRP, discount ₹/%, tax included toggle, GST rate, tax preview, line total, Save / Save & scan next / Update / Remove | |
| C14 | FinishSheet: estimate, unpriced warning, offline/error + retry, mode Link / Record / None, candidate list (diff, app, receipt, already linked), amount + hint, confirm | |
| C15 | Duplicate check (409): candidates, "Link this instead", "Record anyway" | |
| C16 | BillSheet: photo / pick bill, OCR reading, bill total, Compare → estimate vs bill, difference, matched / only on bill / only in cart; photo stored in vault | |
| C17 | Finished / cancelled trip (read-only): note, estimate, paid badge, Bill check (completed) / Resume (cancelled), Remove (confirm), item list | |
| C18 | Privacy mode masks all amounts; currencies | |

## Price history (`src/screens/cart/PriceHistoryScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| P1 | Search products | |
| P2 | Product rows: last price + store, min–max, times, change ▲▼ | |
| P3 | Tap → every purchase (price, date, store) | |
| P4 | Loading / error / empty; pull to refresh | |
