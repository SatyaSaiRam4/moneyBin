# Feature inventory — Pass 1 screens (simple-UI redesign)

Written **before** the redesign (commit 7229639) and ticked **after** it. Every action, control and piece of information a user can reach
today on the Pass 1 screens. After the redesign each row is ticked with where it lives now.

Legend for the "Now lives" column: ✅ = still on the same screen (maybe re-worded / restyled) ·
➡️ = moved (where, and how many taps from where it was) · 🔽 = behind a "More options" expander or sheet.

Rule: nothing removed. Rare options may move behind "More options", reachable in ≤ 2 taps from
where they were.

---

## Navigation chrome (`src/navigation`, `Screen`, `Sheet`, `Fab`)

| # | Feature (before) | Now lives |
|---|---|---|
| N1 | Tab bar: Home / Transactions / People / Plan / Settings (icon + tiny label) | ✅ Same 5 tabs; Transactions is now called "Payments"; bigger labels, active tab icon in a gold pill, hint read aloud |
| N2 | Re-tap active tab pops to its root | ✅ |
| N3 | Tab bar hidden inside a cart session | ✅ |
| N4 | Back button (chevron icon only) on pushed screens | ✅ Chevron **plus the word "Back"** (`screen-back`) |
| N5 | Sheet close (✕ icon only) + tap backdrop + Android back | ✅ ✕ **plus the word "Close"** (`sheet-close`); backdrop + Android back unchanged |
| N6 | Floating "+" button (icon only) opens Add payment | ✅ "＋ Add a payment" button with words (Payments tab); on Home replaced by the big "Add a payment" button (H22) |
| N7 | Offline banner on every screen | ✅ (bigger text) |
| N8 | Pull to refresh on scroll screens | ✅ |
| N9 | Toast "N new payments captured" after capture sync | ✅ |
| N10 | Onboarding start action → opens Add payment / Import | ✅ |

## Onboarding (`src/screens/onboarding/Onboarding.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| O1 | Progress dots (step n of 6, a11y label only) | ✅ Visible "Step n of 6" text + segmented progress bar |
| O2 | Back button (icon only) on steps after Welcome (not on Privacy) | ✅ Back with the word "Back" (`onb-back`), same steps as before |
| O3 | Welcome: monogram, brand, tagline, sub-text, "Begin" | ✅ Plus 3 picture points; big "Begin" button (`welcome-begin`) |
| O4 | Language: English / Telugu / Hindi cards with radio, Continue | ✅ Bigger cards/radio; big "Next" (`language-continue`) |
| O5 | Login step (AuthFlow: sign in, sign up, Google, demo) — auto-advances when signed in | ✅ unchanged |
| O6 | Privacy: what we capture (3), what we never capture (4), "your data", "I understand" | ✅ Plain words; big "I understand" (`privacy-continue`) |
| O7 | Notification access: explanation, 3 points, status (unsupported / on), "Allow notification access" (opens settings), re-check on return, consent recorded | ✅ Big "Yes, allow" (`notif-allow`) with a hint of what happens; status / re-check / consent unchanged |
| O8 | Notification: "Skip, I'll add manually" / Continue | ✅ Secondary big button "No, I'll add payments myself" (`notif-continue`) |
| O9 | Start: Add a payment now (→ Add payment) | ✅ (with ✍️ picture) |
| O10 | Start: Import a bank CSV (→ Import) | ✅ (with 📄 picture) |
| O11 | Start: Look around with sample data (starts demo) / Explore sample data (in demo) | ✅ (with 👀 picture) |

## Home (`src/screens/home/HomeScreen.tsx`, `src/screens/cart/HomeCartCard.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| H1 | Date eyebrow + greeting with name | ✅ |
| H2 | "Ask" header button → Ask MoneyTrack (AI) | ➡️ Now a "💬 Ask a question" tile in "What do you want to do?" (`home-ask`) — still 1 tap from Home |
| H3 | "₹ Hide" privacy toggle (hide amounts) | ✅ Labelled "🙈 Hide amounts / 👁 Show amounts" (`home-privacy`, role switch) |
| H4 | Cash-flow hero for this month (net), "confirmed only" note | ➡️ Month card now leads with "You spent"; net shown as "Left over" in the same card; "confirmed only" caption kept |
| H5 | Income and Expenses for this month | ✅ "You spent" (hero) + "Money you got" in the month card |
| H6 | Budget alert banner | ✅ |
| H7 | Budget ring (left / over / no budget) → Plan › Budgets | ✅ Budget card with ring % and a plain sentence → Plan › Budgets |
| H8 | Owed to you tile → People tab | ➡️ "🤝 Who owes me / I owe" tile (`home-tile-owes`) → People tab (owed-to-you total shown on the tile) |
| H9 | You owe tile → People tab | ➡️ Same "Who owes me / I owe" tile (`home-tile-owes`) → People tab |
| H10 | Smart Cart card: start, or resume the trip in progress (1 → session, many → dashboard) | ✅ "🛒 Shopping cart" tile (`home-tile-cart`); 1 active → that trip, otherwise the cart dashboard |
| H11 | Upcoming dues card (3) + "Forecast" link → Plan › Forecast | 🔽 Home › "See more" (`home-see-more`) → Bills coming up + Forecast link (1 extra tap) |
| H12 | Accuracy: items to review → Review | ✅ Also a "✅ Check my payments" tile (`home-tile-check`, highlighted when something needs checking); the row itself is 🔽 under "See more" |
| H13 | Accuracy: record health score → Health | 🔽 Home › "See more" → Record health row → Health |
| H14 | Accuracy: N changes waiting to sync (offline queue) | 🔽 Home › "See more" → waiting-to-save row |
| H15 | Accuracy: last sync time (demo: nothing synced) | 🔽 Home › "See more" → last saved row |
| H16 | Accuracy: payment capture on / off / unavailable; off → Notification settings | 🔽 Home › "See more" → capture row (off → Notification settings) |
| H17 | Daily spend bar chart (today highlighted) / empty state | 🔽 Home › "See more" → daily spend chart |
| H18 | Top categories breakdown + "Reports" link → Plan › Reports | 🔽 Home › "See more" → top categories + Reports link; also the "📊 Where did my money go?" tile (`home-tile-where`) → Reports in 1 tap |
| H19 | Recent payments list → Transaction detail; "See all" → Transactions tab | ✅ "Recent payments" + "See all"; also "📋 All my payments" tile (`home-tile-all`) |
| H20 | Empty recent: "Add payment" button | ✅ Plain empty state with big "Add a payment" button |
| H21 | Demo-mode note | ✅ |
| H22 | Floating "+" → Add payment | ➡️ Big "✍️ Add a payment" button near the top of Home (`home-add`) instead of the floating "+" |
| H23 | Pull to refresh | ✅ |

## Add payment (`src/screens/add/AddPaymentFlow.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| A1 | Full-screen modal; Close (step 1) / Back (later steps); Cancel any time; Android back | ✅ "✕ Cancel" pill always visible (`add-close`); big "Back" button on later steps; Android back unchanged |
| A2 | Progress dots (a11y "Step n of N") | ✅ Visible "Step n of N" + bar (StepHeader) |
| A3 | Amount keypad 0–9, decimal point, delete; max 9 digits / 2 decimals; Continue disabled at 0 | ✅ Bigger keys; "Next" disabled at 0 (`amount-continue`) |
| A4 | Shows "to / from {person}" when prefilled | ✅ |
| A5 | Direction: Sent / Received (skipped when prefilled) | ✅ "I paid" / "I got money" big cards (tap = choose + next); skipped when prefilled |
| A6 | Account list (label, type, masked number, check), accounts error note, "Skip — not sure" | ✅ Moved after "When" (still its own step); "Skip – I'm not sure" (`add-account-skip`) |
| A7 | Person: search or add (PersonPickerSheet incl. new person + contacts), chosen card, "Choose someone else", "No person — a shop or bill" (skipped when prefilled) | ✅ Big "Choose or add a person" (`add-person-search`) / "No person – a shop or bill" (`add-person-none`); picker sheet unchanged |
| A8 | Purpose chips: Food, Petrol, Rent, Loan, Repayment, Gift, Shopping, Other (toggle) | ✅ Chips with pictures; Loan/Repayment labels follow the direction ("I lent money" / "I borrowed") |
| A9 | Purpose explanation note (loan owes / repayment FIFO / gift never owed / recorded as kind·category) | ✅ Same step, plain words |
| A10 | Note field (prefilled from prefill.purpose) | ✅ (`add-note`) |
| A11 | Add receipt photo (camera/gallery sheet, on-device OCR, total-differs warning) | 🔽 Purpose step › "Add a bill photo or voice note" (`add-more-media`) → Receipt photo (`add-flow-receipt`) — 1 extra tap; opens by itself when drafts exist |
| A12 | Add voice note (recorder sheet; transcript can become the note) | 🔽 Same "More options" → Voice note (`add-flow-voice`) |
| A13 | Draft receipt thumbs / voice chips with Remove; "uploaded after save" note; temp files cleaned if not saved | 🔽 Same "More options" (open automatically when there are drafts) |
| A14 | Status: Completed / Pending + explanation | 🔽 "When" step › "More options" (`add-more-pending`) → Done / Not done yet + explanation (1 extra tap) |
| A15 | When: Today / Yesterday / 2 / 3 days ago | ✅ |
| A16 | Confirm: hero amount + sent to / received from; kind, category, note, account, status, date | ✅ Hero amount + one sentence; "Tap a line to change it" — each line jumps back to its step |
| A17 | Save payment (offline-queued with idempotency in the API layer), success toast | ✅ "Save this payment" (`save-payment`); toast replaced by a full "✓ Saved" screen (sentence + date + offline note) with "Done" (`add-done`) and "Add another payment" (`add-another`) |
| A18 | Upload drafts after save (pending upload toast / error toast) | ✅ unchanged (upload note shown on the Saved screen too) |

## Transactions list (`src/screens/transactions/TransactionsScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| T1 | Title / eyebrow | ✅ Title "Payments" + subtitle + "How does this work?" |
| T2 | "Review" header button → Review inbox | ✅ Labelled "✓ Check" (`tx-review`) → Review |
| T3 | Search (debounced: people, notes, UPI IDs, amounts) | ✅ sticky search |
| T4 | Filter chip: ↑ Sent | ✅ "Money paid" chip |
| T5 | Filter chip: ↓ Received | ✅ "Money got" chip |
| T6 | Filter: Status sheet | 🔽 "More filters" chip → Status (1 extra tap) |
| T7 | Filter: Kind sheet | 🔽 "More filters" → Kind |
| T8 | Filter: App sheet | 🔽 "More filters" → App |
| T9 | Filter: Date range sheet (7 days, this month, last month, 90 days) | ✅ "When ▾" chip → same date sheet |
| T10 | Filter: Category picker | 🔽 "More filters" → Category |
| T11 | Filter: Needs review toggle | 🔽 "More filters" → "Only payments that need a look" switch |
| T12 | Clear (n) filters | ✅ "Clear (n)"; "More filters (n)" shows how many are hidden there |
| T13 | Route params prefill filters (direction, status, kind, needs_review) | ✅ |
| T14 | Grouped by day with "₹ sent" per day (hidden in privacy mode) | ✅ "₹X paid" per day (hidden in privacy mode) |
| T15 | Row → Transaction detail; hidden (deleted-with-undo) rows filtered | ✅ |
| T16 | "Showing n of total", Load more (+50) | ✅ Big "Show more payments" (`tx-load-more`) |
| T17 | Empty (filters): No matches + Clear filters | ✅ Plain empty state + big "Clear filters" |
| T18 | Empty (none): No payments + Import CSV | ✅ Plain empty state + big "Add a payment" and "Bring in a bank statement" |
| T19 | Floating "+" → Add payment | ✅ "＋ Add a payment" with words (`fab`) |
| T20 | Pull to refresh | ✅ |
| T21 | `OptionSheet` export (used by detail and other screens) | ✅ still exported; now translated |

## Transaction detail (`src/screens/transactions/TransactionDetailScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| D1 | Back; title = person / payee / category / kind | ✅ Back with words; title + a one-sentence subtitle ("You paid ₹500 to Ravi on …") |
| D2 | Hero: received from / sent to, name, amount (strike if failed), direction + date time | ✅ ("IST" dropped from the hero date; still on "Recorded at" in source details) |
| D3 | Badges: status, estimated / confirmed record, kind | ✅ Plain words for status / kind |
| D4 | Not-success note: not counted in totals | ✅ |
| D5 | Merged-into note | ✅ (and "More options" opens by itself when merged) |
| D6 | Person row → PersonPickerSheet (link existing or new) | ✅ "About this payment" › Person |
| D7 | Category row → CategoryPickerSheet (or none) | ✅ › Type of spending |
| D8 | Category suggestion chip (learned) | ✅ |
| D9 | Kind row → KindPickerSheet | ✅ › What kind |
| D10 | Status row → OptionSheet | ✅ › Status |
| D11 | Purpose/note field + "Save purpose" | ✅ Big "Save this note" (`detail-save-note`) |
| D12 | Attachments section (receipts, voice notes, OCR) | ✅ |
| D13 | Splits view + Split / Edit → SplitSheet (rows, category, amount, add part, adds-up check, save, remove split) | 🔽 Detail › "More options" (`detail-more`) → Split into parts (1 extra tap) |
| D14 | Source evidence: captured from, app, payee as shown, reference/UTR, notes from source, recorded at | 🔽 Detail › "More options" → Where this payment came from |
| D15 | Unmerge (if merged) / Merge a duplicate → MergeSheet (candidates ±3 days, merge with Undo) | 🔽 Detail › "More options" → "This came twice – join the copy" / "Separate it again" (`detail-merge`) |
| D16 | Expect a refund (money out) → RefundSheet (amount, note, track) | 🔽 Detail › "More options" → Waiting for money back (`detail-refund`) |
| D17 | Report as missing / wrong → Settings › Help | 🔽 Detail › "More options" → Something is wrong or missing |
| D18 | Delete payment → hidden + Undo toast (5 s) → real delete, restore on failure | ✅ Big red "Delete this payment" (`detail-delete`) → **new** plain confirm ("You can undo it for 5 seconds after") → same hide + Undo |

## Smart Cart dashboard (`src/screens/cart/SmartCartScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| S1 | Title / eyebrow / intro | ✅ Title "Shopping cart" + subtitle + guide (opens by itself on first visit) |
| S2 | Start a shopping trip → NewCartSheet | ✅ Big "Start a new shopping trip" (`cart-start`) + note "A cart is only a guess. It is counted as spending only after you add the payment." |
| S3 | NewCartSheet: store name, budget (validated), currency (INR/USD/EUR/GBP/AED) + note, warn at 80/90/100 %, Start | ✅ Now 2 steps: 1/2 shop name → 2/2 budget; currency and warn-at are 🔽 under "More options" on step 2 (1 extra tap) |
| S4 | In-progress carts: store, items, date, total, budget bar, "not synced" note, Resume / tap | ✅ Big "Continue shopping" (`cart-resume-{id}`) |
| S5 | Shopping history: store, date, items, estimate, paid / cancelled / not linked → open | ✅ "Past shopping trips" |
| S6 | History loading / error + retry / empty | ✅ Plain empty state |
| S7 | Price history link (section action + card) → Price history | ✅ Big "Prices I paid before" (`cart-prices`) + section link |
| S8 | Pull to refresh | ✅ |

## Cart session (`src/screens/cart/CartScreen.tsx`, `ItemSheet.tsx`, `FinishSheet.tsx`, `CartWidgets.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| C1 | Back; title store; "Active" eyebrow | ✅ |
| C2 | Cancel trip (✕ icon) → confirm → cancelled, synced, back | ✅ Text button "✕ Cancel trip" (`cart-cancel`) → same confirm |
| C3 | Sync error note | ✅ |
| C4 | Item rows: name, qty × price / per-unit, price source tag, "Price needed", line total; tap → edit | ✅ Bigger, 2-line names, "⚠ Price needed" tag, "Tap to change" |
| C5 | −/+ quantity (− below one removes with Undo) | ✅ Big − qty + under each item (`cart-dec-{id}` / `cart-inc-{id}`), same Undo |
| C6 | Empty cart state | ✅ Plain empty state |
| C7 | Sticky bar: unpriced count, items, total, budget left / over / no budget, budget bar with text cue | ✅ "Total so far · Budget left" bar (`cart-bar`), item count, unpriced warning |
| C8 | Add manually → ItemSheet | ✅ "✍️ Type it in" (`cart-add-manual`) |
| C9 | Scan → camera permission → barcode scanner (or "from photo" fallback when denied; unavailable message) | ✅ Giant "📷 Scan a product" (`cart-scan`); permission/fallback logic unchanged |
| C10 | Scan results: invalid code, duplicate within 3 s, already in cart → "+1" or "separate line", QR (UPI never paid / URL never opened / code → add as item / text; UPI payee → use as store name) | ✅ unchanged logic; "+1 / separate line" sheet uses big buttons |
| C11 | Product lookup (your last first, then Open Food Facts) | ✅ unchanged |
| C12 | Finish → (empty cart message) → FinishSheet | ✅ "✅ I'm done shopping" (`cart-finish`) |
| C13 | ItemSheet: name, brand, unit (pc/g/kg/ml/L), qty, your last price (+ use), price, scan price label (MRP OCR) + suggestions, MRP, discount ₹/%, tax included toggle, GST rate, tax preview, line total, Save / Save & scan next / Update / Remove | ✅ Name, unit, qty (now with big − / +), last price, price, big "Scan the price label"; Brand, MRP, discount, tax-included, GST, tax preview are 🔽 under "More options" (`cart-item-more`, opens by itself if the item already uses them) |
| C14 | FinishSheet: estimate, unpriced warning, offline/error + retry, mode Link / Record / None, candidate list (diff, app, receipt, already linked), amount + hint, confirm | ✅ Now 2 steps: "Did you pay already?" → "Yes – find my payment" (`cart-finish-link`) / "Yes – add the payment now" (`cart-finish-record`) / "Not paid yet" (`cart-finish-none`) → step 2 list / amount / explanation + confirm |
| C15 | Duplicate check (409): candidates, "Link this instead", "Record anyway" | ✅ big buttons |
| C16 | BillSheet: photo / pick bill, OCR reading, bill total, Compare → estimate vs bill, difference, matched / only on bill / only in cart; photo stored in vault | ✅ Opens after finishing with "✓ Shopping saved" message; big "Compare" (`cart-bill-compare`) / "Not now" |
| C17 | Finished / cancelled trip (read-only): note, estimate, paid badge, Bill check (completed) / Resume (cancelled), Remove (confirm), item list | ✅ Big "Check the bill" / "Continue shopping" / "Delete this trip" (`cart-bill`, `cart-resume`, `cart-remove`) |
| C18 | Privacy mode masks all amounts; currencies | ✅ |

## Price history (`src/screens/cart/PriceHistoryScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| P1 | Search products | ✅ (plain words) |
| P2 | Product rows: last price + store, min–max, times, change ▲▼ | ✅ |
| P3 | Tap → every purchase (price, date, store) | ✅ |
| P4 | Loading / error / empty; pull to refresh | ✅ |

---

## Result

**Nothing was removed.** Every row above is still reachable. Items that moved behind
"More options" / "See more" / a sheet (each at most 1 extra tap from where it was):

- Home "See more": bills coming up + Forecast (H11), record health (H13), waiting to save (H14),
  last saved (H15), capture status (H16), daily chart (H17), top categories (H18), review row (H12,
  also a tile).
- Add payment: receipt photo / voice note / drafts (A11–A13), "Not done yet" status (A14).
- Payments list "More filters": status, kind, app, category, only-to-check (T6–T8, T10, T11).
- Payment detail "More options": split, where it came from, join the copy / separate again, waiting for money back,
  something is wrong (D13–D17).
- New shopping trip: currency, warn-at % (S3). Item sheet: brand, MRP, discount, tax, GST (C13).

Moved (not hidden): Ask → Home tile (H2); Home floating "+" → big "Add a payment" button (H22);
owed / owe → one "Who owes me / I owe" tile (H8, H9); account step now after "When" (A6);
success toast → "Saved" screen (A17). Added: confirm before delete (D18).
