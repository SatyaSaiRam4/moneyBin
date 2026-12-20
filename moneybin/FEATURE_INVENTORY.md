> **Status note:** Historical (simple-UI redesign, pass 1 + 2). Its Shopping / Smart Cart rows describe a feature that was REMOVED on 19 Dec 2026. Current status: `PROJECT_STATUS.md`.

# Feature inventory — simple-UI redesign (pass 1 + pass 2)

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

---

# Pass 2 screens

Same legend and rule as above. Each area was listed **before** its redesign and ticked after it.
Nothing was removed in pass 2 either; what moved behind "More options" is listed in each area's Result.

## Feature inventory — People (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

### People list (`src/screens/people/PeopleScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| PE1 | Title "People" + eyebrow "Who, why, and who owes whom" | ✅ Title "People" + plain subtitle "See who owes you money and whom you owe." + "How does this work?" guide (opens by itself on the first visit) |
| PE2 | People / Groups toggle (segmented control, a11y "People or groups") | ✅ |
| PE3 | Groups section (GroupsSection) when Groups chosen | ✅ (own subtitle "Share costs with family or friends…") |
| PE4 | Header "Add" button (icon + word) opens Add person sheet | ➡️ Big "＋ Add a person" button under the totals (`people-add`) — still 1 tap |
| PE5 | "Owed to you" total card (↓ net, masked in privacy mode) | ✅ "People owe you" (masked in privacy mode, also in the spoken label) |
| PE6 | "You owe" total card (↑ net, masked in privacy mode) | ✅ "You owe people" (masked) |
| PE7 | Caption: only confirmed loans count, everyday payments are not debt | ✅ Plain words: "Only money you lent or borrowed counts here…" |
| PE8 | Search box (people or UPI IDs), 250 ms debounce → listPersons(q) | ✅ Labelled "Find a person" (`people-search`) |
| PE9 | Loading skeleton | ✅ |
| PE10 | Error state with retry | ✅ |
| PE11 | Search empty: "No one found" + "Add "{q}"" (prefills name) | ✅ Plain empty state + big "Add “{name}”" |
| PE12 | Empty list: "No people yet" + "Add person" | ✅ Plain empty state + big "Add a person" (`people-empty`) |
| PE13 | Person row: avatar, name, note or UPI ID, net badge (owes you / you owe / settled; masked), chevron | ✅ Badge in words: "Owes you ₹X" / "You owe ₹X" / "✓ Nothing owed" (masked) |
| PE14 | Rows sorted by biggest open balance, then name | ✅ |
| PE15 | Tap row → PersonDetail {id} | ✅ |
| PE16 | Pull to refresh (persons + loans) | ✅ |
| PE17 | Add person sheet: Name (prefilled from search) | ✅ Now steps: Step 1 of 4 "What is their name?" (`person-new-name`) |
| PE18 | Add person: pick from phone contacts (name + phone) | ✅ Step 1 (contacts button) |
| PE19 | Add person: phone field shown after picking a contact (editable) | ✅ Step 2 — phone field is now always shown (labelled "from contacts" when picked) |
| PE20 | Add person: UPI ID (optional) with name@bank check | ✅ Step 2 (`person-new-upi`), same name@bank check |
| PE21 | Add person: Note (optional) | ✅ Step 3 (`person-new-note`) |
| PE22 | Add person: save → createPerson + addAlias phone + addAlias upi (confirmed), toast "{name} added", then opens PersonDetail | ✅ Step 4 "Check and save" (tap a line to change) → same calls → "✓ {name} was added" screen with "Open {name}’s page" (`person-new-open`) and "Done" |
| PE23 | Offline / demo: save goes through useMutate (offline message, demo API) | ✅ |
| PE24 | Exports `netPositions`, `NetBadge`, `AddPersonSheet` | ✅ (`AddPersonSheet` now lives in `AddPersonSheet.tsx`, re-exported from PeopleScreen) |

### Person detail (`src/screens/people/PersonDetailScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| PD1 | Back, title = person name, eyebrow "Person", pull to refresh | ✅ Back with words; subtitle "Everything between you and {name}."; guide (not auto) |
| PD2 | Loading / error (QueryView) | ✅ |
| PD3 | Avatar, note, "n confirmed payments" | ✅ "n payments" |
| PD4 | "Edit" button → Edit person sheet | ✅ "✏️ Change name or note" (`person-edit`) |
| PD5 | Date range: All time / 30 days / 90 days / This year (refetches summary + history) | ➡️ Moved down to "Payments with {name}" section (same 4 choices, plain labels) |
| PD6 | Totals card: Total sent, Total received, Net outgoing | ✅ "You paid them" / "You got from them" / "Difference (paid minus got)" |
| PD7 | Warning "Net outgoing is not the same as money owed." + explainer | ✅ "⚠ This difference is NOT money owed." + plain reason |
| PD8 | "Owes you" card (receivable outstanding) | ✅ Top card sentence "{name} owes you ₹X" (or "No money is owed either way.") |
| PD9 | "You owe" card (payable outstanding) | ✅ Top card sentence "You owe {name} ₹X" |
| PD10 | "They repaid" → Add payment (in, repayment_received, person prefilled); primary when they owe | ✅ Big main button when they owe you (`person-main-action`), otherwise a tile (`person-they-repaid`) |
| PD11 | "I repaid" → Add payment (out, repayment_made, person prefilled); primary when you owe | ✅ Big main button when you owe, otherwise a tile (`person-i-repaid`) |
| PD12 | "Lend money" → Add payment (out, loan_given, person prefilled) | ✅ Tile "I lent money" (`person-lend`) |
| PD13 | "Add payment" → Add payment (person prefilled) | ✅ Big main button when nothing is owed, otherwise a tile (`person-add-payment`) |
| PD14 | Warning: n payments / amount with no purpose yet | ✅ Plain warning |
| PD15 | "Loans & obligations" list: open first, then closed; empty text | ✅ "Money lent or borrowed" |
| PD16 | Loan card: lent/borrowed, state badge (Open/Settled/Written off/Disputed), outstanding of principal, progress bar, repaid amount, due date, overdue, note, a11y label | ✅ Plain card: "You lent them", "{left} still to pay, of {total}", state in words (Still owed / ✓ Paid back / Forgiven / ⚠ Not agreed), "⚠ Late" line, "Tap to change" |
| PD17 | Tap loan → Loan sheet | ✅ |
| PD18 | Loan sheet: due date field (YYYY-MM-DD check) + "Save due date" | ✅ "Pay-back date" with an example hint; big "Save the date" |
| PD19 | Loan sheet (open): "Mark as disputed" | ✅ "⚠ They don’t agree with this" |
| PD20 | Loan sheet (open): "Write off (forgive)" (no confirm) | ✅ "Forget this money (forgive)" — **now asks first** (plain confirm) |
| PD21 | Loan sheet (disputed / written off): "Reopen" | ✅ "↩ Open it again" |
| PD22 | "By kind" breakdown (direction, kind, total, count) | 🔽 Person › More options (`person-more`) → "By what kind" (1 extra tap) |
| PD23 | "UPI IDs & aliases" list: value, type, Confirmed badge or "Confirm" button (addAlias confirmed) | 🔽 More options → "UPI IDs and other names" ("Yes, it’s theirs" to confirm) |
| PD24 | "Add" alias → Alias sheet: type UPI / Phone / Name, value, UPI check, "Add & confirm" | 🔽 More options → "Add" → sheet "Add a UPI ID, phone or name" |
| PD25 | History list (range label), loading / error / empty, hidden payments filtered, tap → TransactionDetail | ✅ "Every payment" list; empty state now has an "Add a payment" button |
| PD26 | Accuracy section (see PA) | 🔽 More options (see PA) |
| PD27 | "Export report (CSV)" → exportData + Share; "UPI IDs are masked" caption | 🔽 More options → "📄 Send a list of payments (CSV file)" (`person-export`) |
| PD28 | Share ledger button (groups' ShareLedgerButton) | 🔽 More options → share the group list button |
| PD29 | "Merge with another person" → person picker → confirm → mergePersons | 🔽 More options → "🔗 Same person as someone else? Join them" (`person-merge`) → same picker + plain confirm |
| PD30 | Edit person sheet: name, note, Save (updatePerson) | ✅ Sheet "Change name or note" |
| PD31 | Edit person sheet: Delete person → confirm → deletePerson → back | ✅ "🗑 Delete this person" → plain confirm |
| PD32 | Amounts masked in privacy mode (AmountText) | ✅ (also in the new sentences and spoken labels) |

### Person accuracy (`src/screens/people/PersonAccuracy.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| PA1 | "Merged from…" list (name, date, moved payments/loans) shown when merges exist | 🔽 Person › More options → "Joined into this person" list |
| PA2 | Undo merge → confirm → unmergePerson → opens restored person | 🔽 More options → "Separate again" → plain confirm → opens the restored person |
| PA3 | "Settle up" card: explains private read-only summary | 🔽 More options → "paid back" page card (plain words, no "settle") |
| PA4 | Their answer badge (confirmed / disputed) + their note | 🔽 More options → their answer in words |
| PA5 | "Share settlement link" → createShareLink + Share sheet (7 days) | 🔽 More options → "Send a “paid back” page" (same 7-day link + share) |
| PA6 | Active links list with expiry + "Revoke" (revokeShareLink) | 🔽 More options → active links with "Stop this link" |
| PA7 | "PDF report…" → Report sheet | 🔽 More options → PDF report button |
| PA8 | Report: Hide notes switch, Hide gift amounts switch | 🔽 Same sheet, plain switch labels |
| PA9 | Report: "What's included" list | 🔽 Same sheet, plain list |
| PA10 | Report: Open PDF (Linking) / Share (Share sheet), loading states | 🔽 Same sheet |
| PA11 | Report: demo-mode warning / 10-minute link caption | 🔽 Same sheet, "Sample data can’t make PDFs" |
| PA12 | Errors shown as toast | ✅ |

### Result (People)

**Nothing removed.** Behind "More options" on the person page (`person-more`, 1 extra tap): by-kind
breakdown (PD22), UPI IDs / other names (PD23–PD24), merge history + separate again (PA1–PA2),
"paid back" check page + links (PA3–PA6), PDF report (PA7–PA11), CSV list (PD27), share group list
(PD28), join two people (PD29). Moved: header "Add" → big "Add a person" button (PE4); date range
moved down to the "Payments with {name}" section (PD5). Added: step-by-step "Add a person" with a
check step and done screen (PE17–PE22); confirm before forgiving a loan (PD20).

---

## Feature inventory — Plan area (pass 2)

Written **before** the redesign (base commit f71b958) and ticked **after** it.
Legend: ✅ same screen (maybe re-worded) · ➡️ moved (where, taps) · 🔽 behind "More options" or a sheet.

### Plan (src/screens/plan/PlanScreen.tsx)

| # | Feature (before) | Now lives |
|---|---|---|
| PL1 | Title "Plan" + eyebrow "Budgets, goals & what's next" | ✅ Title + plain subtitle + guide (opens by itself on the first visit) |
| PL2 | Pull to refresh (budgets, goals, detected bills, refunds) | ✅ |
| PL3 | "Safe to spend" gold card → SafeToSpend | ✅ Big main button "🧮 How much can I spend each day?" (`plan-safe`) |
| PL4 | Budget alert banner (up to 3 alerts) | ✅ |
| PL5 | Budgets section "Manage" → Budgets | ✅ "See and change my spending limits ›" (`plan-budgets`); the card itself is also tappable |
| PL6 | Budgets loading skeleton / error with retry | ✅ |
| PL7 | No budgets card ("tap to set one") → Budgets | ✅ Plain empty state + big "Set a spending limit" (`plan-budgets-empty`) |
| PL8 | Up to 4 budgets: name, % used, "over" / "near limit", progress bar with alert marker | ✅ "n% used" + "⚠ Over the limit / Close to the limit" in words (not colour only) |
| PL9 | Goals section "Manage" → Goals | ✅ "See my savings goals ›" (`plan-goals`) |
| PL10 | Goals loading skeleton / error with retry | ✅ |
| PL11 | No goals card → Goals | ✅ Plain empty state + big "Make a savings goal" |
| PL12 | Up to 3 goal rings (% saved + name) → Goals | ✅ (names may use 2 lines) |
| PL13 | "Upcoming dues" section "Manage" → Recurring | ✅ "Bills coming up" + "📅 My regular bills ›" (`plan-recurring`) |
| PL14 | Upcoming dues card (widget, links to Upcoming dues / Recurring) | ✅ |
| PL15 | Insights: Cash-flow forecast → Forecast | ✅ Tile "Will my money last?" (`plan-tile-forecast`) |
| PL16 | Compare periods → ComparePeriods | 🔽 Plan › "More money tools" (`plan-more`) → "Compare months" (1 extra tap) |
| PL17 | Money leaks → MoneyLeaks | ✅ Tile "Small spends that add up" (`plan-tile-leaks`) |
| PL18 | Detected bills & subscriptions → Subscriptions (badge with count of new ones) | ✅ Tile "Repeat bills we found" with "n new to check", highlighted (`plan-tile-subs`) |
| PL19 | Emergency fund → EmergencyFund | 🔽 More money tools → "Money for emergencies" |
| PL20 | Net worth → NetWorth | 🔽 More money tools → "What I own and owe" |
| PL21 | Year in review → AnnualSummary | 🔽 More money tools → "My year in money" |
| PL22 | Planning settings (salary day, cycle, learned categories) → PlanningSettings | 🔽 More money tools → "Salary day and settings" |
| PL23 | Refunds tracker: count waiting + total (amount not hidden in privacy mode) → Refunds | ✅ Tile "Money coming back" (`plan-tile-refunds`) — amount now hidden in privacy mode |
| PL24 | Reports → Reports | ✅ Tile "Where did my money go?" (`plan-tile-reports`) |
| PL25 | Import statement → Import | ✅ Tile "Add old bank statements" (`plan-tile-import`) |
| PL26 | Routes used from elsewhere: Home → Plan › Budgets / Forecast / Reports; widgets → Recurring / UpcomingDues | ✅ All route names unchanged |

### Budgets (src/screens/plan/BudgetsGoals.tsx — BudgetsScreen, BudgetSheet)

| # | Feature (before) | Now lives |
|---|---|---|
| BG1 | Title "Budgets", eyebrow, pull to refresh | ✅ Title "Spending limits" + subtitle + guide |
| BG2 | Header "New" button → new budget sheet | ➡️ Big "＋ Set a spending limit" button at the top (`budget-new`) |
| BG3 | Loading / error / retry (QueryView) | ✅ |
| BG4 | Empty state "No budgets yet" + "Create budget" | ✅ Plain empty state + big button (`budget-empty`) |
| BG5 | Card: name, monthly/weekly, category or "All spending", alert %, "rolls over" | ✅ Plain words ("Warn me at 80%", "Unused money carries over") |
| BG6 | Carried-over amount + effective limit (masked) | ✅ |
| BG7 | Spent amount of limit (red when over) | ✅ |
| BG8 | Progress bar with alert marker, warning colour past alert | ✅ |
| BG9 | "Over by ₹x" / "₹x left" / "past your alert level" | ✅ "Over the limit by ₹x" / "₹x left — close to the limit" with ⚠ |
| BG10 | Footnote: confirmed spending only; loans, repayments, self-transfers excluded | ✅ Plain footnote |
| BG11 | Tap card → edit sheet (a11y label with spent/limit) | ✅ Opens the check step of the flow (tap a line to change it) |
| BG12 | Form: name (auto-filled from category when empty) | ✅ Step 2 "What should we call it?" (still auto-filled from the type) |
| BG13 | Form: period monthly / weekly | ✅ Step 4 "Every month or every week?" |
| BG14 | Form: category picker (none = all spending) | ✅ Step 1 "All my spending" / "One type of spending" (picker) |
| BG15 | Form: limit (₹) with "Enter a positive amount" error | ✅ Step 3 "How much at most?" |
| BG16 | Form: alert at % (1–100, default 80) with error | ✅ Step 5: quick 50/80/90/100% choices + own number |
| BG17 | Form: roll over unused amount switch | ✅ Step 5 switch "Carry unused money forward" |
| BG18 | Create / Save → createBudget / updateBudget + toast | ✅ Step 6 check → "Save this limit" → "Limit saved" screen with one sentence |
| BG19 | Delete budget (edit only) → confirm → deleteBudget + toast | ✅ On the check step when changing → plain confirm |

### Savings goals (src/screens/plan/BudgetsGoals.tsx — GoalsScreen, GoalCreateSheet, ContributeSheet)

| # | Feature (before) | Now lives |
|---|---|---|
| BG20 | Title "Savings goals", eyebrow, pull to refresh, header "New" button | ✅ Subtitle + guide; big "＋ Make a savings goal" (`goal-new`) |
| BG21 | Loading / error; empty state "No goals yet" + "Create goal" | ✅ Plain empty state |
| BG22 | Goal card: ring %, name, saved, target, "by date", sinking fund + monthly plan (masked) / emergency label, "to go" / "✓ Goal reached" | ✅ "₹x saved of ₹y", "By date", "Cost that comes every year" (was "Sinking fund") |
| BG23 | "Add money" → sheet: amount, quick amounts ₹500/₹1,000/₹5,000, Add → contributeGoal + toast | ✅ Big "💰 Add money" per goal; same sheet with quick amounts (masked) |
| BG24 | "Delete" → confirm → deleteGoal + toast | ✅ "🗑 Delete" → plain confirm |
| BG25 | Footnote: tracked here only, no money is moved | ✅ |
| BG26 | New goal: type savings / sinking fund with explanation | ✅ Step 1: two big choices with plain explanations |
| BG27 | New goal: name, target, target date (YYYY-MM-DD, optional, validated) | ✅ Steps 2–4 (date: none / 3 months / 6 months / 1 year, or type it) |
| BG28 | New goal: monthly contribution (sinking fund) with suggested amount from date | ✅ Step 5 (only for yearly costs) with "Use ₹x" suggestion |
| BG29 | Create → createGoal (monthly = typed ?? suggested), form reset, toast | ✅ Check step → "Make this goal" → "Goal made" screen |

### Plan tools (src/screens/plan/PlanTools.tsx)

| # | Feature (before) | Now lives |
|---|---|---|
| PT1 | Safe to spend: title, eyebrow, intro "nothing moves money" | ✅ "Daily spending money" + subtitle + guide |
| PT2 | Four amount fields (available, essentials, savings, buffer), hints, "Invalid amount" errors, prefilled from last saved numbers | ✅ One question per step (Steps 1–4), still prefilled; plain error |
| PT3 | Calculate (disabled if invalid / no available) → getSafeToSpend; saves numbers to prefs | ✅ Step 5 check → "Work it out" (`safe-calc`); returning users start on the check step |
| PT4 | Error with retry | ✅ |
| PT5 | Result: safe per day, days left, "estimated", warning when 0 | ✅ "You can spend each day", "a guess, not exact", ⚠ plain warning at 0 |
| PT6 | "How we got here" breakdown (available − essentials − bills & loans − savings − buffer ÷ days) | ✅ "How we worked it out" (masked) |
| PT7 | Assumptions list | ✅ "What we assumed" |
| PT8 | Upcoming bills (Recurring): title, eyebrow, refresh, header "New" | ✅ "Regular bills" + subtitle + guide; big "＋ Add a regular bill" (`recurring-new`) |
| PT9 | Empty "No recurring bills" + "Add bill" | ✅ Plain empty state |
| PT10 | Rows: name, "Due date" / "Paused", cadence, amount, "Due soon" badge | ✅ Plain words; "⏰ Due soon"; spoken label with amount (masked) |
| PT11 | Tap → edit; long-press → pause / resume + toast | ✅ Same; pause / start again also on the check step (switch) |
| PT12 | Hint "Tap to edit. Long-press to pause or resume." | ✅ Plain hint |
| PT13 | Bill form: name, type (bill / EMI / card / subscription), amount, cadence weekly/monthly/yearly, next due (YYYY-MM-DD), EMI: loan amount, tenure months (1–600), first EMI date; active switch | ✅ Steps: name → kind (4 big choices) → amount → how often → next due (Today / Tomorrow / In a week or type) → loan details (EMI only) |
| PT14 | Save / Add bill → createRecurring / updateRecurring + toast | ✅ Check step → "Save this bill" → "Bill saved" screen |
| PT15 | Delete (edit only) → confirm → deleteRecurring | ✅ Check step → plain confirm |
| PT16 | Refunds: title, eyebrow, refresh, loading/error, empty state | ✅ "Money coming back" + subtitle + guide; empty state with "Go to my payments" |
| PT17 | Refund card: note, state badge (Waiting / Partly received / Received / Lost), amount | ✅ States in words: Waiting / Part came back / ✓ Came back / Will not come back |
| PT18 | Buttons: Received, Partly, Lost, Original (→ TransactionDetail) | ✅ Big "I got it back"; "Part of it came"; "It will not come back" (**now asks first**); "Open the payment" |
| PT19 | Reports: Day / Week / Month / Year switch (resets to today) | ✅ Day / Week / Month / Year |
| PT20 | Previous / next period (icon-only arrows), next disabled at today | ✅ Buttons with words "‹ Earlier" / "Later ›" (`report-earlier` / `report-later`) |
| PT21 | Spent + Income card, "Confirmed only…" caption | ✅ "You spent" / "Money you got" + plain caption |
| PT22 | Trend bar chart (not for day), highlight today | ✅ "Day by day" / "Month by month" |
| PT23 | By category breakdown (12) + empty | ✅ "By type of spending" |
| PT24 | By merchant / person breakdown (10), loading / error / empty | ✅ "By shop or person" |
| PT25 | Trend error message | ✅ |
| PT26 | Pull to refresh (all three reports) | ✅ |

### Result (Plan)

**Nothing removed.** Behind Plan › "More money tools" (`plan-more`, 1 extra tap): Compare months
(PL16), Money for emergencies (PL19), What I own and owe (PL20), My year in money (PL21), Salary day
and settings (PL22). Moved: header "New" buttons → big buttons at the top of Budgets / Goals /
Regular bills. Forms became one-question steps with a check step and a done screen: spending limit,
savings goal, regular bill, daily spending money. Added: confirm before "It will not come back"
(PT18); refund total now hidden in privacy mode (PL23).

---

## Feature inventory — Pass 2: "Where did my money go?" (insights)

Written **before** the redesign and ticked **after** it.
Legend: ✅ same screen (maybe re-worded) · ➡️ moved (where, extra taps) · 🔽 behind More options / a sheet.

### Forecast (`src/screens/insights/ForecastCompare.tsx` › ForecastScreen, route `Forecast`)

| # | Feature (before) | Now lives |
|---|---|---|
| FC1 | Title "Cash-flow forecast", eyebrow "Estimate · how long your money lasts", back | ✅ "Will my money last?" + plain subtitle + guide |
| FC2 | Pull to refresh | ✅ |
| FC3 | Period switch: This month / Salary cycle (segmented) | ✅ Month end / Next salary |
| FC4 | Tapping "Salary cycle" without salary day → opens PlanningSettings | ✅ |
| FC5 | Hint "Set your salary day…" when no salary day | ✅ Plain hint |
| FC6 | "Money available now (optional)" ₹ field + Apply / Update button (invalid → disabled; empty → use accounts) | ✅ Field + "✓ Use this amount" / "✓ Update the amount" button now under it with words (`forecast-apply`) |
| FC7 | Warning when balance unknown (needs_balance) | ✅ Plain warning |
| FC8 | Hero card: until month end / next salary + end date, "Estimate" badge, "Lasts the cycle" / "Runs out around {date}" (red), card a11y label | ✅ "✓ Your money should last" / "⚠ Money may run out around {date}" + new one-line sentence ("You should have about ₹x left at the end") |
| FC9 | Projected end balance (red if < 0) + lowest point | ✅ "Left at the end" / "Lowest point" |
| FC10 | Projected balance bar chart (amber = bill day, red = below zero), dates, peak (masked in privacy), a11y summary, "No days left" | ✅ "Your money, day by day" + legend in words |
| FC11 | Inputs: starting balance, average everyday spend (60 days), bills/EMIs/dues before end | ✅ "What we counted" |
| FC12 | Scheduled list (name, date, amount) + "All dues" → UpcomingDues | ✅ "Bills coming up" + "All bills" |
| FC13 | Assumptions card (masked) | ✅ |
| FC14 | Loading / error states (QueryView) | ✅ |

### Compare periods (ForecastCompare.tsx › CompareScreen, route `ComparePeriods`)

| # | Feature (before) | Now lives |
|---|---|---|
| FC15 | Title "Compare periods", eyebrow, back, pull to refresh | ✅ "Compare with before" + subtitle + guide |
| FC16 | Month / Salary cycle switch | ✅ By month / By salary |
| FC17 | Warning when salary cycle chosen but no salary day | ✅ + a "⚙️ Set my salary day" button |
| FC18 | Month navigation ‹ › (icon-only arrows; next disabled at this month) | ✅ Buttons with words "‹ Earlier" / "Later ›" |
| FC19 | Hero: spent this period (dates), previous amount, ↑/↓ % badge (colour + arrow), "still running" note | ✅ Plus a plain sentence ("You spent ₹x more than last time (n% more)"); badge in words |
| FC20 | "In plain words" server sentences (masked) | ✅ "In plain words" |
| FC21 | By category rows: name, ↑/↓ % or "new" (colour), two bars, amounts now / was, "Mainly {merchant}" | ✅ "By type of spending"; ↑ n% more / ↓ n% less / ＋ New this time; one spoken sentence per row |
| FC22 | Empty "Nothing to compare" | ✅ Plain empty state |
| FC23 | Loading / error | ✅ |

### Year in review (ForecastCompare.tsx › AnnualSummaryScreen, route `AnnualSummary`)

| # | Feature (before) | Now lives |
|---|---|---|
| FC24 | Title "{year} in review", eyebrow, back, pull to refresh | ✅ "Your year {year}" + subtitle + guide |
| FC25 | Year navigation ‹ › (icon-only; next disabled at this year) | ✅ "‹ Year before" / "Next year ›" with words |
| FC26 | Empty: nothing recorded → "Import CSV" → Import | ✅ Plain empty state + "Bring in a bank statement" |
| FC27 | Savings rate % (a11y), came in / spent / kept (red if < 0) | ✅ "Part of your money you kept" + plain sentence; Money you got / You spent / Left over |
| FC28 | Highlights (server sentences, masked) | ✅ |
| FC29 | Month-by-month bar chart (highlight biggest), biggest month, lightest month | ✅ + a line explaining the bars; month names translated |
| FC30 | Top categories breakdown | ✅ "Top types of spending" |
| FC31 | Where you spent most (merchants) | ✅ |
| FC32 | People list (sent / received) → People › PersonDetail | ✅ Subtitle says "you paid ₹x · you got ₹y" |
| FC33 | Biggest single spend card → Payments › TransactionDetail | ✅ "Biggest single payment" |
| FC34 | Footnote "Confirmed payments only…" | ✅ Plain footnote |

### Money leaks (`MoneyHabits.tsx` › MoneyLeaksScreen, route `MoneyLeaks`)

| # | Feature (before) | Now lives |
|---|---|---|
| MH1 | Title "Money leaks", eyebrow, back, pull to refresh | ✅ "Small spends that add up" + subtitle + guide |
| MH2 | Hero: "You could save a year" (avoidable) or "If these habits continue" (potential) yearly + monthly | ✅ "You could save in a year" + one sentence for the month |
| MH3 | Empty "No leaks spotted" (window days) | ✅ Plain empty state |
| MH4 | Leak card: merchant, note (masked), badge (subscription / n× month / avoidable), monthly, yearly, last paid | ✅ Badge in words ("n times a month", "Can cut"); spoken label with month + year cost |
| MH5 | Mark Avoidable / It's fine chips (toggle, toast), dim when fine | ✅ "✂️ I can cut this" / "👍 It's fine" |
| MH6 | Assumptions card | ✅ |

### Detected bills (`MoneyHabits.tsx` › SubscriptionsScreen, route `Subscriptions`)

| # | Feature (before) | Now lives |
|---|---|---|
| MH7 | Title "Detected bills", eyebrow, back, refresh, header "My bills" → Recurring | ✅ "Repeating payments we found" + subtitle + guide; "📋 My bills" button moved from the header into the page (`subs-my-bills`) |
| MH8 | Explanation (same payee ±10%, 3 times, nothing added until you confirm) | ✅ Plain words |
| MH9 | Empty "Nothing new detected" + "See my bills" → Recurring | ✅ Plain empty state + "See my bills" |
| MH10 | Card: name, basis (masked), amount, cadence, next due, % match | ✅ "Next payment {date}", "n% sure", how often in words |
| MH11 | "Looks like" type chips: Subscription / Bill / EMI / Card bill | ✅ "What is it?" — full-size chips with plain names |
| MH12 | "How to cancel" expander with tip | ✅ "❓ How to cancel it" |
| MH13 | "Add to bills" (confirmRecurringSuggestion with type) | ✅ Big "✓ Add to my bills" |
| MH14 | "Not recurring" (dismissRecurringSuggestion, toast "Hidden") | ✅ "✕ Not a repeating bill" — **now asks first** (plain confirm) |

### Upcoming dues (`MoneyHabits.tsx` › UpcomingDuesScreen, route `UpcomingDues`)

| # | Feature (before) | Now lives |
|---|---|---|
| MH15 | Title "Upcoming dues", eyebrow, back, refresh, header "Manage" → Recurring | ✅ "Bills coming up" + subtitle + guide; "📋 Manage my bills" moved from the header into the page (`dues-manage`) |
| MH16 | 30 / 60 / 90 days switch | ✅ |
| MH17 | Hero: total due in next n days, count, overdue count | ✅ "To pay in the next n days" + count + "⚠ n late" |
| MH18 | Empty "Nothing due" + "Add a bill" → Recurring | ✅ Plain empty state + "Add a bill" |
| MH19 | Due row: name, type · when (overdue/today/tomorrow/in n days), EMIs left, amount, Overdue / Soon badges, EMI left ≈ amount | ✅ Translated kind + when; "⚠ Late" / "⏰ Soon"; spoken label with the amount (masked) |
| MH20 | Row tap → Recurring (recurring source) or People tab (loans) | ✅ |
| MH21 | Footnote about EMI estimates and loans | ✅ Plain footnote |

### Emergency fund (`WealthPlanning.tsx` › EmergencyFundScreen, route `EmergencyFund`)

| # | Feature (before) | Now lives |
|---|---|---|
| WP1 | Title, eyebrow, back, refresh (also reloads income baseline) | ✅ "Emergency money" + subtitle + guide |
| WP2 | Progress ring % + saved + target + months covered | ✅ |
| WP3 | How many months? 3 / 6 (suggested) / 9 / 12 → setEmergencyFund(months) | ➡️ In the new 2-step flow: big "Start / Update my emergency money" (`ef-start`) → Step 1 "How many months?" (3 / 6 suggested / 9 / 12) — 1 extra tap |
| WP4 | Essential spending a month + basis + month history | ✅ "Needs in a month" |
| WP5 | "Total set aside so far" ₹ field + Save / Create goal (setEmergencyFund months + saved) ; "no money is moved" | ➡️ Same flow, Step 2 "How much have you set aside so far?" → check → "Saved" screen; "no money is moved" note kept |
| WP6 | Assumptions card | ✅ |
| WP7 | Irregular income switch → updatePlanningSettings(income_mode) | ✅ "My income changes from month to month" |
| WP8 | Irregular: safe monthly budget, lowest month marker, month list, bills & EMIs, assumptions; loading / error | ✅ + one plain sentence "You can safely spend about ₹x a month" |

### Net worth (`WealthPlanning.tsx` › NetWorthScreen, route `NetWorth`)

| # | Feature (before) | Now lives |
|---|---|---|
| WP9 | Title "Net worth", eyebrow, back, refresh | ✅ "What I own and owe" + subtitle explaining net worth once + guide |
| WP10 | Hero: net worth (red if < 0), assets, liabilities | ✅ "You own" / "You owe" + plain sentence |
| WP11 | Empty "Nothing to add up yet" + "Add accounts" → Settings › Accounts | ✅ Plain empty state + "Add my accounts" |
| WP12 | Assets list / Liabilities list: label, manual/calculated, date, note (masked), amount, badge | ✅ "Things you own" / "Money you owe"; "✍️ Typed" / "🧮 Worked out" |
| WP13 | Tap account / card → balance sheet: enter balance → setAccountBalance | ✅ Big "Save balance" → "Balance saved" done screen |
| WP14 | "Use calculated balance instead" (manual only) → setAccountBalance(null) | ✅ "Use the worked-out balance instead" — **now asks first** |
| WP15 | Hint "Tap an account or card…" + "What's counted" assumptions | ✅ |

### Planning settings (`WealthPlanning.tsx` › PlanningSettingsScreen, route `PlanningSettings`)

| # | Feature (before) | Now lives |
|---|---|---|
| WP16 | Title, eyebrow, back, refresh (settings + rules) | ✅ "Salary day and learning" + subtitle + guide |
| WP17 | Salary detected card (% sure, note masked) + "Use day N" | ✅ "We found your salary" + "✓ Use day N" |
| WP18 | Info when no salary detected | ✅ |
| WP19 | Salary day field (1–31 validation, hint) + "Save salary day" (empty clears + turns off cycle) | ✅ Big "Save salary day" (`ps-save`) |
| WP20 | "Plan by salary cycle" switch (disabled without salary day; period dates) | ✅ "Plan from salary to salary" |
| WP21 | Learned categories list (label → category · confirmations), loading / error / empty | ✅ "Types of spending we learned" |
| WP22 | "Forget" rule → ConfirmSheet → deleteCategoryRule | ✅ "🗑 Forget" → plain confirm |

### Widgets (`src/screens/insights/widgets.tsx`, used on Home, Plan, Review, payment detail)

| # | Feature (before) | Now lives |
|---|---|---|
| IW1 | useMaskedText / useMoneyText (privacy masking) | ✅ (+ new `MoneyText`) |
| IW2 | DUE_TYPE_LABEL / dueWhen (English only) | ✅ Now translated (`dueTypeLabel`, `dueWhen(d, t)`); old English exports kept |
| IW3 | AssumptionsCard: title, "Estimate" badge, bullets (masked) | ✅ "How we worked this out" |
| IW4 | BudgetAlertBanner: over budget / near limit (colour + words), message masked → Plan › Budgets | ✅ "⚠ Over budget / Close to the limit" |
| IW5 | UpcomingDuesCard: loading, error, empty → Recurring, rows (amount, Overdue / Soon), footer "Next 30 days" total → UpcomingDues | ✅ Translated rows, "⚠ Late" / "⏰ Soon" |
| IW6 | CategorySuggestionChip: suggested category, past count, % sure, Accept | ✅ "✓ Use this" |
| IW7 | CategorySuggestionsCard: "Learned from your choices", Accept all, per-row ✓ accept (icon-only) | ✅ "✓ Use all" and per-row "✓ Use" with words (was icon-only) |

### Result (Insights — "Where did my money go?")

**Nothing removed.** Nothing new is hidden behind "More options" here. Moved: the emergency-money
months choice and "set aside" field now live in a 2-step flow behind one big button (WP3, WP5;
1 extra tap). The header buttons "My bills" / "Manage" moved into the page as labelled buttons
(MH7, MH15). Added: a plain one-line sentence on every number screen, confirms before hiding a
repeating payment (MH14) and before dropping a typed balance (WP14), and words on every arrow
button.

---

## Feature inventory — Pass 2: Settings

Written **before** the redesign and ticked **after** it.
Legend: ✅ same screen (maybe re-worded) · ➡️ moved (where, extra taps) · 🔽 behind More options / a sheet.

### Settings home (`src/screens/settings/SettingsScreen.tsx`, tab `settings`, route `Settings`)

| # | Feature (before) | Now lives |
|---|---|---|
| SE1 | Title "Settings", eyebrow "Your account & privacy" | ✅ "Settings" + plain subtitle + 3-step guide (key `settings`, not auto-opened) |
| SE2 | Profile card: avatar, name (user / profile / "Demo user" / "You"), email or "Profile unavailable offline", badge (demo / email not verified / signed in), a11y label | ✅ Same card, now under "Your account"; badges in plain words ("Sample data — not your real money", "✓ Email checked") |
| SE3 | Profile card tap: real → Account screen; demo → profile name sheet (updateMe display_name, toast) | ✅ |
| SE4 | "Account & sign-in" row (sign-in methods subtitle) → Account (real users only) | ✅ "Name, password and sign-in" under the profile card |
| SE5 | Payment capture row: on / off / not available + last capture time → NotificationSettings | ✅ "Reading payment messages" section, plain status |
| SE6 | Accounts row → Accounts | ✅ "Bank accounts and cash" (Your money setup) |
| SE7 | Categories row → Categories | ✅ "Types of spending" |
| SE8 | Import bank CSV row → Import | ✅ "Bring in a bank statement" |
| SE9 | Review inbox row → Review | ✅ "Check new payments" |
| SE10 | Language row (current language) → language sheet (sets pref + updateMe locale) | ✅ Now the big main action "🔤 Change language" (`settings-language`, shows current language) |
| SE11 | Theme switch Noir / Ivory | ✅ "Colour of the app" chips 🌙 Dark / ☀️ Light (Easy settings) |
| SE12 | Privacy mode switch (hide amounts) | ✅ "Hide amounts" switch (Easy settings) |
| SE13 | Security row (app lock on/off subtitle) → Security | ✅ "Lock the app" row (Easy settings) |
| SE14 | Notifications & quiet hours row → NotificationSettings | ✅ "Reminders and quiet time" (Easy settings) |
| SE15 | AI assistant row → AiSettings (hard-coded English) | 🔽 More options › "AI helper (Ask)" — now translated (1 extra tap) |
| SE16 | Consents row → Consents | 🔽 More options › "What you allowed" (1 extra tap) |
| SE17 | Export my data (CSV) → exportData + Share sheet ("Preparing export…" while busy, error toast) | 🔽 More options › "Save my payments as a file (CSV)" (1 extra tap) |
| SE18 | Vault row → Vault | 🔽 More options › Vault row (1 extra tap) |
| SE19 | "Your data" row → DataPrivacy (hard-coded English) | 🔽 More options › "Your data" — now translated (1 extra tap) |
| SE20 | Delete account row (danger) → DataPrivacy | 🔽 More options › "Delete my account" (1 extra tap) |
| SE21 | Help center → Help | ✅ "Help and questions" |
| SE22 | Report a missing payment → Help (type missing_payment) | ✅ "A payment is missing" |
| SE23 | Send feedback → Help (type feedback) | ✅ "Tell us an idea or a problem" |
| SE24 | About MoneyTrack (version) → About | 🔽 More options › "About this app" (1 extra tap) |
| SE25 | Sign out / Leave demo button → ConfirmSheet → signOut | ✅ Big "🚪 Sign out" / "Close sample data and sign in" (`settings-signout`) → plain confirm |
| SE26 | Two-step delete ConfirmSheets (deleteMyAccount, toast, signOut) — present in code | ✅ Unchanged (plain words) |

### Settings sub-screens (`SettingsSubScreens.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| SS1 | Accounts: title, eyebrow, back, pull to refresh, header "Add" button | ✅ "Bank accounts and cash" + subtitle + guide; header "Add" became the big "➕ Add a bank or cash" (`accounts-add`) |
| SS2 | Accounts: empty state + "Add account" | ✅ Plain empty state with the same action |
| SS3 | Accounts list: label, type, masked number, opening balance; tap → AccountDetail; long-press → edit | ✅ + a visible hint "Press and hold a name to change or delete it"; spoken label translated |
| SS4 | Account sheet: type (Bank/Wallet/Cash/Card), name, last 4 digits (hint: never full number), opening balance (invalid error) | ✅ Now 5 steps: kind (big buttons) → name → last 4 → start money → check (`account-*`) |
| SS5 | Account sheet: create / update account, toast "Saved" | ✅ Check step → Save → SuccessPanel "“name” is ready" |
| SS6 | Account sheet: delete with ConfirmSheet, toast | ✅ "Delete this account" on the check step when editing → plain confirm |
| SS7 | Categories: title, back, refresh, header "Add" | ✅ "Types of spending" + subtitle + guide; header "Add" became big "➕ Add a new type" |
| SS8 | Categories list: colour dot, name, Built-in / Yours badge | ✅ Badges "Came with the app" / "Made by you" |
| SS9 | New category sheet: name → createCategory (gold colour), toast | ✅ Same sheet; big ✓ button |
| SS10 | Notifications: capture status card (on / off / not available), explanation, last capture, demo note | ✅ "Reminders and payment messages" + subtitle + guide; plain status |
| SS11 | Notifications: "Allow / Open notification access" → OS settings + notification_capture consent; error toast | ✅ Big button "Allow reading payment messages" / "Open phone settings for this" (`notif-capture`) |
| SS12 | Notifications: system notifications blocked card + "Allow notifications" (request, else open settings), re-check on resume | ✅ "The phone is blocking our reminders" + "Allow reminders" |
| SS13 | Alerts switches: ask what a payment was for, budget alerts, due reminders, weekly review digest | ✅ Plain titles ("Ask me what each payment was for", "When I near a spending limit", …) |
| SS14 | Quiet hours: switch, From / To (HH:MM validation), Save (toast) | ✅ "Quiet time"; fields say "From (like 22:00)"; error now a sentence instead of "HH:MM" |
| SS15 | Consents: title, eyebrow, refresh, 3 switches (capture, analytics, AI) with body + last changed; setConsent with toast | ✅ "What you allowed" + subtitle + guide; switching OFF now asks first (plain confirm) |
| SS16 | Consents footer | ✅ |
| SS17 | Help: 5 FAQs (tap to open / close, a11y) | ✅ Under "Common questions", with ▸/▾ marks; answers re-worded without jargon |
| SS18 | Help: contact form — type (missing / bug / feedback / other, preset from params), message (min 5 chars), no-secrets note, Send → postSupport | ✅ "Write to us": type as big chips, labelled message box, big "📤 Send message" |
| SS19 | Help: sent card + "Add the payment" (openAddPayment) + "Send another" | ✅ SuccessPanel + big "Add the payment" / "Write another message" |
| SS20 | About: brand, tagline, version, mode, server URL, time zone, footer | ✅ "About this app" + subtitle + guide; plain labels |

### Account (`AccountScreen.tsx`, route `Account`)

| # | Feature (before) | Now lives |
|---|---|---|
| SA1 | Demo: "You're exploring the demo" card + Leave demo & sign in | ✅ Plain words; big "Close sample data and sign in" |
| SA2 | Profile card: avatar, name / "No name yet", email, verified badge | ✅ |
| SA3 | Sign-in methods list (password / Google, Linked badge) | ✅ "How you sign in" |
| SA4 | Name field + Save name (updateName + updateMe, errors, toast) | ✅ "Your name" |
| SA5 | Change password: current (error if wrong), new (min length), show/hide toggle, Change password, toast | ✅ Plain labels; length error now translated |
| SA6 | Google-only note when no password | ✅ |
| SA7 | Sign out + ConfirmSheet | ✅ Big "🚪 Sign out" + plain confirm |

### Security (`SecurityScreen.tsx`, route `Security`)

| # | Feature (before) | Now lives |
|---|---|---|
| SC1 | Title, eyebrow, back | ✅ "Lock the app" + subtitle + 3-step guide |
| SC2 | App lock switch: on → PIN set-up; off → fingerprint confirm, else current PIN | ✅ Switch kept; plus a big "🔒 Lock the app with a PIN" button when the lock is off (`security-turn-on`) |
| SC3 | Change PIN (current → new → again) | ✅ "Change my PIN" |
| SC4 | Fingerprint unlock switch (only if device supports; none-enrolled hint) | ✅ "Open with fingerprint" |
| SC5 | Lock again after: immediately / 1 / 5 / 15 min | ✅ Big chips: Right away / 1 / 5 / 15 min |
| SC6 | Hide app content in recents switch (FLAG_SECURE) | ✅ "Hide the app in recent apps" |
| SC7 | Info note | ✅ Plain words |
| SC8 | PIN sheet: 4 / 6 digit choice, dots, error text (wrong PIN, too many tries, mismatch), PIN pad, hint | ✅ Now shows "Step n of 2/3" with a reason line; 4 / 6 numbers as chips; same PIN pad and errors |
| SC9 | Toasts: lock on / off / PIN changed | ✅ Plain words |

### Result

Nothing removed. Moved behind **More options** on Settings (1 extra tap): AI helper, What you allowed, Save my payments as a file, Vault, Your data, About this app, Delete my account.
New safety confirm: switching a permission off on "What you allowed".

---

## Feature inventory — Pass 2: Sign-in and app lock

Written **before** the redesign and ticked **after** it.
Legend: ✅ same screen (maybe re-worded) · ➡️ moved (where, extra taps) · 🔽 behind More options / a sheet.

### Auth flow (`src/screens/auth/AuthFlow.tsx`, shown in the onboarding "login" step)

| # | Feature (before) | Now lives |
|---|---|---|
| AU1 | `AuthFlow({ initialView })` with views signin / signup / verify / forgot / reset; onboarding moves on by itself once signed in | ✅ Same props and views; onboarding still moves on by itself after sign-in |
| AU2 | Sign in: title, subtitle, notice (e.g. "not verified, new code sent") | ✅ Plain subtitle ("Sign in to see all your money in one place.") + "How does this work?" guide (key `signin`, not auto-opened) |
| AU3 | Google button + "or with email" divider (only with a Google client ID on Android) | ✅ Divider now "or sign in with your email" |
| AU4 | Sign in: email + password (show / hide), inline errors before any request, submit on keyboard "go" | ✅ |
| AU5 | "Forgot password?" link → forgot view | ✅ |
| AU6 | Server errors in plain words (offline, timeout, wrong password, rate limit, …); unverified → verify view | ✅ Re-worded ("That code isn't right or is too old…") |
| AU7 | "Waking up the server…" hint after 5 s | ✅ "Connecting… the first sign-in after a while can take up to a minute." |
| AU8 | "New to MoneyTrack? Create account" → sign up | ✅ "First time here? Create account" |
| AU9 | "Just looking?" card + Explore demo (startDemo) | ✅ "Just want to look around?" + big "👀 Try with sample data" (`explore-demo`) |
| AU10 | Sign up: one page with name, email, password (show / hide), strength meter, terms line, "email delivery off" warning, inline errors, Create account | ✅ Now 3 steps: name → email → password (strength, terms line, email-off warning kept); "Next" explains what is missing instead of greying out; final "✓ Create my account" (`signup-next`, `signup-submit`) + guide (key `signup`) |
| AU11 | Sign up: email already registered → inline error + "Sign in instead" | ✅ Goes back to the email step with the message + "Sign in instead" |
| AU12 | Sign up: "Already have an account? Sign in" | ✅ |
| AU13 | Verify: 6-box code (paste, auto-submit when full), email shown, notice, errors (wrong code clears boxes), Verify & continue | ✅ "Type the 6-number code…", big "✓ Check code and continue" |
| AU14 | Resend row: countdown "Resend in m:ss", Resend code, "Sending…", rate-limit message restarts countdown | ✅ "Didn't get the email?" / "Send again in m:ss" / "Send the code again" |
| AU15 | "Use a different email" link | ✅ |
| AU16 | Forgot: email, Send reset code, Back to sign in | ✅ Big "✉️ Send me a code" |
| AU17 | Reset: code boxes + new password (show / hide, strength), Save & sign in, resend row, different email | ✅ "Code from the email", big "✓ Save and sign in" |
| AU18 | `authError`, `useSlowHint`, `passwordStrength`, `resetAuthConfigCache` exports | ✅ Unchanged |

### Code input (`CodeInput.tsx`) and Google button (`GoogleButton.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| CI1 | Six numeric boxes, focus moves on typing, paste fills from the current box, backspace moves back, onComplete | ✅ Unchanged |
| GB1 | "Continue with Google" button with loading / disabled states | ✅ Unchanged |

### App lock (`src/screens/lock/LockScreen.tsx`, `AppLockGate.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| LG1 | Gate shows the lock screen on start and after the timeout in background; FLAG_SECURE applied | ✅ Unchanged |
| LG2 | "Forgot PIN?" → confirm "Reset app lock?" (signed in: sign out + clear lock; no session: just turn lock off) | ✅ "Forgot your PIN?" / "Sign out and remove the lock" |
| LK1 | Lock screen: title "MoneyTrack is locked", "Enter your PIN", PIN dots, PIN pad | ✅ "Type your PIN to open it" |
| LK2 | Fingerprint prompt on open (if turned on) + "Use fingerprint" button; failure message | ✅ Plain failure message |
| LK3 | Wrong PIN message + shake; too many tries → wait countdown | ✅ "That PIN is not right. Try again." / "Too many tries. Try again in n seconds." |
| LK4 | "Forgot PIN?" link | ✅ Bigger text, now labelled for screen readers (`lock-forgot`) |

### Result

Nothing removed, nothing moved. Sign-up became three steps; every main button is a big labelled button.
The reset view (code + new password) stays on one page: the 6 boxes fill themselves from the email and it is the same flow people already know.

---

## Feature inventory — Groups (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

### Groups list (`src/screens/groups/GroupsSection.tsx`, shown in People › Groups)

| # | Feature (before) | Now lives |
|---|---|---|
| G1 | People / Groups toggle (segmented, a11y "People or groups") | ✅ Same switch, words in en/te/hi (a11y "Show people or groups") |
| G2 | "Groups owe you" total (↓, privacy-masked) | ✅ "You will get back" (masked in privacy mode, also in the spoken label) |
| G3 | "You owe groups" total (↑, privacy-masked) | ✅ "You need to pay" (masked, also spoken) |
| G4 | "New group" button → Create group sheet | ✅ Big main button "＋ Start a new group" (`groups-new`) |
| G5 | "Join with link" button → Paste link sheet | ✅ Second big button "🔗 Join a group with a link" (`groups-join`) |
| G6 | Loading skeleton | ✅ |
| G7 | Error state with retry | ✅ |
| G8 | Empty: "No groups yet" + explainer + "Create a group" | ✅ Plain empty state "No groups yet" + big "Start a new group" (`groups-empty`) |
| G9 | Group row: monogram, name, type · members · total spent, balance badge (owed / owe / settled), "n to confirm" badge, chevron, a11y label | ✅ Row: kind · n people · ₹X spent; badge in words "You get back ₹X" / "You need to pay ₹X" / "✓ All even"; "⚠ n to check"; full spoken label |
| G10 | Tap row → GroupDetail {id} | ✅ |
| G11 | Archived groups listed separately under "Archived" (muted monogram) | ✅ Under "Closed groups" (glossary: archive → close) |
| G12 | "Show / Hide archived groups" toggle (refetches with include_archived) | ✅ "Show / Hide closed groups" (`groups-show-closed`) |
| G13 | Create sheet: Name (max 120) | ✅ Now steps: Step 1 of 4 "What is the group called?" (`group-new-name`, max 120) |
| G14 | Create sheet: Type chips (Trip / Roommates / Household / Event / Shared) | ✅ Step 2 "What kind of group is it?" — picture + word chips (Trip / Flatmates / Family / home / Event / Other) |
| G15 | Create sheet: Household monthly budget (optional, amount check) + privacy note | ✅ Step 2, shown for "Family / home" (`group-new-budget`, same amount check) + same privacy note |
| G16 | Create sheet: pick members from your people (first 12) | ✅ Step 3 "Who is in the group?" — "From your people" chips (first 12) |
| G17 | Create sheet: add someone by typed name; remove typed names (✕ chip) | ✅ Step 3 "Or type a name" + "＋ Add" (`group-new-member-add`); "Name ✕" chip removes (a11y "Remove {name}") |
| G18 | Create sheet: "you're added automatically" | ✅ Step 3 hint "You are added by yourself" |
| G19 | Create: groups.create(name, type, budget for household, members) → toast "{name} created" → opens GroupDetail | ✅ Step 4 "Check and save" (tap a line to change) → same call → toast → "✓ {name} is ready" screen with "Open {name}" (`group-new-open`) and "Done" |
| G20 | Paste link sheet: paste `moneytrack://join/…` or `https://…/j/…` or bare token, error if not a link, "Continue" → Join sheet | ✅ "Join a group with a link": same parsing, plain error, big "See the invite" (`join-paste-next`) → join sheet. Now in `JoinGroupSheet.tsx` |

### Join an invite (`JoinGroupSheet.tsx`, `deepLinks.ts`)

| # | Feature (before) | Now lives |
|---|---|---|
| J1 | Deep links `moneytrack://join/{token}` and `https://…/j/{token}` open the join sheet (cold start + while running), each token once per run | ✅ Unchanged (`deepLinks.ts` not touched) |
| J2 | Join sheet only mounts when signed in / demo (api present) | ✅ |
| J3 | Loading skeleton while previewing | ✅ |
| J4 | Invite expired (410) / used (409) / not valid (404) messages + Close | ✅ Plain sentences ("This invite is too old. Ask for a new link." …) + big "✕ Close" |
| J5 | Other errors: error state with retry | ✅ |
| J6 | Preview: monogram, group name, type · member count | ✅ Name (up to 3 lines), kind · n people |
| J7 | "{inviter} invited you (to join as “{name}”)" | ✅ "{name} invited you (to join as “…”)." |
| J8 | Privacy note: members see group costs; personal payments stay private | ✅ Plain note "People in a group see the costs and pay-backs added to it…" |
| J9 | "Invite valid until {date}" | ✅ "This invite works until {date}." |
| J10 | Already a member → "Open group" | ✅ Big "Open the group" (`join-open`) |
| J11 | "Join group" → groups.join → toast "Welcome to {group}" → opens GroupDetail | ✅ Big "✓ Join this group" (`join-accept`) → same call → "Welcome to {group}" → opens the group |
| J12 | "Not now" | ✅ Big secondary "Not now" (`join-not-now`) |

### Share a list with a person (`ShareLedgerButton.tsx`, on Person page › More options)

| # | Feature (before) | Now lives |
|---|---|---|
| L1 | "Share ledger with {name}" button opens sheet | ✅ "🤝 Share costs with {name}" (glossary: ledger → list/costs) (`person-share-ledger`) |
| L2 | Explainer: private two-person group; joins only by accepting | ✅ Plain explainer |
| L3 | Note: personal payments not shared | ✅ |
| L4 | "Create & send invite" → shareLedgerWithPerson → system share → opens GroupDetail | ✅ Big "📤 Make the group and send the invite" (`share-ledger-go`), same call → share → opens group |

### Group page (`GroupDetailScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| GD1 | Back, title = group name, eyebrow = type, pull to refresh, loading / error | ✅ Title = name; plain subtitle "Shared costs in this group, and who needs to pay whom."; kind moved into the line under the avatars; "How does this work?" guide opens by itself on the first visit (`group`) |
| GD2 | Header "Settings" button → Group settings sheet | ✅ Header "⚙ Settings" with words (`group-settings`) |
| GD3 | Member avatars (up to 6, faded if not on app), "n members · ₹X spent in total" | ✅ "{kind} · n people · ₹X spent in total", avatars spoken as "n people in this group" |
| GD4 | Archived note "read-only" | ✅ "This group is closed. You can look, but you can’t change anything." |
| GD5 | Balance card: You are owed / You owe / All settled (amount) | ✅ "You will get back ₹X" / "You need to pay ₹X" / "✓ You are even" + one plain sentence |
| GD6 | "Add expense" (disabled when archived) → expense editor | ✅ One big main button "＋ Add a shared cost" (`group-add-expense`); hidden (not just greyed) when closed |
| GD7 | "Settle up" → settle-up sheet (empty) | ✅ Tile "💸 Someone paid back" (`group-settle`) |
| GD8 | "Invite" (owners / admins only) → invite sheet | ✅ Tile "📨 Invite someone" for owners / managers (`group-invite`) |
| GD9 | Note: n expenses added by others need your confirmation | ✅ "n costs added by others need your OK. Tap the ones marked “Check this”." |
| GD10 | Section switch: Household (family only, default there) / Expenses / Balances / Activity | ✅ "What do you want to see?" — word chips that wrap at big fonts: 🏠 Home budget / 📋 Costs / ⚖️ Who pays whom / 🕘 History (same default) |
| GD11 | Expenses: expenses + settlements in date order | ✅ |
| GD12 | Settlement row: "X paid Y", date · payment · note, amount | ✅ "Ravi paid you back", "date · paid back · note" |
| GD13 | Expense row: description, date · who paid ₹X (or several paid), you lent / you owe / not involved, "Confirm?" or Disputed / Awaiting badge, tap → detail | ✅ "date · Ravi paid ₹X" (or "a few people paid"); "You get back ₹X" / "Your part ₹X" / "Not for you"; "⚠ Check this" or status in words; full spoken label |
| GD14 | Expenses empty: "No expenses yet" + Add expense (not when archived) | ✅ Plain empty state + big "Add a shared cost" (`group-costs-empty`); closed groups: "Nothing was added to this group." |
| GD15 | Balances: "Simplify debts" switch (saves to group for admins) + explainer | 🔽 Who pays whom › More options → "Make fewer payments" switch (opens by itself when already on); still saves for managers |
| GD16 | Balances: suggested payments "A → B" amount, "Record" (if involved or admin) → settle-up prefilled | ✅ "Who should pay whom": "Ravi → You ₹X", "✓ Mark paid" → pay-back sheet prefilled |
| GD17 | Balances: "Everyone is settled" empty | ✅ "✓ Everyone is even" |
| GD18 | Balances: members — paid · share, gets back / owes / settled | ✅ "Each person": "Paid ₹X · Their part ₹Y", "Gets back" / "Needs to pay" / "✓ Even" |
| GD19 | Activity: list with symbol, summary, relative time; empty "No activity yet" | ✅ "History" with "Every change in this group is written here."; picture symbols; plain empty state |
| GD20 | Household: month ‹ › switch | ✅ Month name as a heading + "‹ Last month" / "Next month ›" buttons with words |
| GD21 | Household: spending this month, budget progress bar, left / over, "No shared budget set" | ✅ "Home spending this month", bar, "₹X left of ₹Y" / "⚠ ₹X more than the ₹Y budget", "No monthly budget yet. You can set one in Group settings." |
| GD22 | Household: group expenses · shared payments line | ✅ |
| GD23 | Household: by member totals | ✅ "Spent by each person" |
| GD24 | Household: "Shared with the household" + "Share a payment" (not archived), privacy caption | ✅ "Payments shared with the family" + plain privacy text + big "🤝 Share a payment" (`group-share-payment`) |
| GD25 | Household: shared item rows (type, who · date · note, amount), "Make private" for mine | ✅ "🔒 Make private" |
| GD26 | Household: "Nothing shared this month" | ✅ Plain empty state |
| GD27 | Share-a-payment sheet: "Include the note" switch (off), list of your last 40 paid payments not yet shared, tap → share, "make private any time" | ✅ "Share one of your payments": "Also show my note" (off), "Tap a payment to share it…", same list, "You can make it private again any time." |
| GD28 | Export CSV report via system share (error toast on failure) | 🔽 Settings › More options → "📄 Share a report of all costs" (`group-export`) — 1 extra tap from where it was |
| GD29 | Leaving the group pops back | ✅ |

### Add / edit a cost (`ExpenseEditorSheet.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| E1 | One long form, title Add expense / Edit expense, group name subtitle | ✅ Now steps (Step n of 5, one question each, big Back / Next `group-expense-next`); changing a cost opens on the check step |
| E2 | "Already paid? Add it from your payments" → payment picker (last 40 paid, not merged); fills amount, description, type; you become the payer; "Unlink" | ✅ Step 1 "🧾 Already paid? Pick it from your payments  Choose ›" (`group-expense-from-payment`) → same picker; "✕ Don’t use it" to unlink |
| E3 | Note: reports count only your share of a linked payment | ✅ Steps 1 and 2 (gold note) |
| E4 | "What was it for?" (max 200) | ✅ Step 1 "What was it for?" (`group-expense-description`, max 200) |
| E5 | Amount (₹) with error "Enter an amount like 1250" / "Can't be more than the payment" | ✅ Step 2 "How much was it?" (`group-expense-amount`), same checks in plain words |
| E6 | Category chips (Food, Groceries, Travel, Rent, Bills, Shopping, Entertainment, Petrol, Other) — tap again to clear | ✅ Step 1 "Type of spending (optional)" chips in en/te/hi (stored names unchanged), tap again to clear |
| E7 | Paid by: one member, or "Multiple people" with amounts each + adds-up line | ✅ Step 3 "Who paid?" chips + "👥 A few people paid" with each amount and "✓ The payments add up" / "₹X still not paid" / "₹X more than the bill" |
| E8 | Paid by fixed to "You (from your payment)" when linked | ✅ Step 3 "✓ You paid (from your payment)" |
| E9 | Split method: Equally / Exact ₹ / % / Shares (values reset on change) | 🔽 Step 4 › "Other ways to divide" (opens by itself if not the same for everyone): Same for everyone / Type each amount (₹) / By percent (%) / By parts (+ "give 2 to a couple and 1 to one person") |
| E10 | Include / leave out each member (checkbox) + value field per member + live owed amount | ✅ Step 4 "Who is it for?" — bigger tick boxes, value box per person, live part per person |
| E11 | Live line: "Enter the amount…" / "✓ Adds up to ₹X" / left to assign / over | ✅ Step 4 line (`group-split-remainder`): "Type the amount…" / "✓ Adds up to ₹X" / "⚠ ₹X still to give out" / over |
| E12 | "Fill evenly" (not for equal) | ✅ Step 4 "Fill in evenly" |
| E13 | Edit: prefilled from the cost; note "members will be asked to confirm the change" | ✅ Check step shows "People who share this cost will be asked to OK the change." |
| E14 | Save → addExpense (with transaction_id when linked) / updateExpense; toast; close | ✅ Step 5 "Check and save" (tap a line to change, each person’s part listed) → "Save this cost" / "Save the changes" (`group-expense-save`) → same calls + toast → "✓ The cost was added" screen + "Done" (`group-expense-done`) |

### Cost details, pay back, invite, settings (`GroupSheets.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| S1 | Cost detail: title, date · added by, amount, status badge, method · type · from your payment, note | ✅ Plain words ("added by …", "Same for everyone", "from your payment") |
| S2 | Cost detail: each person — paid · share, dispute reason, Pending / Disputed / Confirmed | ✅ "Paid ₹X · Their part ₹Y", "Waiting for OK" / "⚠ Disagrees" / "✓ Agreed", spoken as one line |
| S3 | Needs me: "{name} says your share is ₹X" + Confirm (toast) / Dispute | ✅ "{name} says your part is ₹X. Is that right?" + big "✓ Yes, that’s right" (`expense-confirm`) / "✕ No, something is wrong" (`expense-dispute`) |
| S4 | Dispute: "What's wrong?" (max 500) + Send dispute (toast) + Cancel | ✅ "What is wrong?" + "📨 Send to {name}" + "✕ Cancel" |
| S5 | Edit (if can_edit) → editor | ✅ "✏️ Change this cost" (`expense-edit`) → editor on the check step |
| S6 | Delete (if can_edit) → confirm "Delete this expense?" (+ linked note) → toast | ✅ "🗑 Delete this cost" (`expense-delete`) → plain confirm "Delete this cost?" / "Yes, delete it" |
| S7 | "Every change is recorded in the group's activity" | ✅ |
| S8 | Settle up: who paid chips, who received chips, amount (hint: full balance / partial fine), note, errors (same person / not you and not admin), Record payment → toast | ✅ "Someone paid back": numbered questions "1. Who gave the money? 2. Who got the money? 3. How much?", note, same checks in plain words, big "✓ Mark as paid back" (`settle-save`) |
| S9 | Settle up: "doesn't move money" note | ✅ "This only writes it down in the group. It does not send any money." |
| S10 | Invite: "Invite as" new member or a not-joined name + explainer | ✅ "Who are you inviting?" — "Someone new" or a name, plain explainer |
| S11 | Invite: open-link warning (14 days) | ✅ Warning note |
| S12 | Invite: "Create & share link" → createInvite → system share (WhatsApp, SMS…) | ✅ Big "📤 Make a link and send it" (`invite-send`); share message now in the user’s language |
| S13 | Settings (admin): rename + Save | ✅ "Group name" + "Save name" button with words |
| S14 | Settings (admin): Simplify debts switch | 🔽 Settings › More options → "Make fewer payments" (`group-set-more`) |
| S15 | Settings (admin, household): monthly budget + Save (amount check, empty = no limit) | ✅ "Monthly home budget" + "Save budget" |
| S16 | Settings: members list — role (Owner / Admin), on app / not joined, balance | ✅ "Started the group" / "Manager", "Uses MoneyTrack" / "Not joined yet", "Gets back / Needs to pay ₹X" |
| S17 | Settings (admin): per member Invite (not joined) / Make admin / Make member (owner only) / Remove (confirm) | ✅ Buttons under each person: "📨 Invite", "Make manager" / "Not a manager", "Remove" (plain confirm) |
| S18 | Settings (admin, not archived): add someone by name | ✅ "Add someone by name" + "＋ Add" |
| S19 | Settings: "Export CSV report" | 🔽 Settings › More options → "📄 Share a report of all costs" (`group-export`) |
| S20 | Settings: Created date | 🔽 Settings › More options → "Started on" |
| S21 | Settings (admin): Archive (confirm) / Unarchive | 🔽 Settings › More options → "📦 Close this group" (plain confirm) / "↩ Open this group again" (More options opens by itself for a closed group) (`group-archive`) |
| S22 | Settings (not owner): Leave group (confirm) → pops back | 🔽 Settings › More options → "🚪 Leave this group" (plain confirm) (`group-leave`) |
| S23 | Share invite message text (Join "{group}" on MoneyTrack…, app link, web link, 14 days) | ✅ Same links and 14 days, plain words, in en/te/hi |

**Result:** 102 / 102 rows ticked. Nothing removed. 8 rows moved behind "More options" (each ≤ 2 taps from
where it was); the rest stay on the same screen with plain words.

---

## Feature inventory — Ask (AI) (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

### Ask — before it is switched on (`AskScreen.tsx` › ConsentGate)

| # | Feature (before) | Now lives |
|---|---|---|
| A1 | Loading skeleton while checking if allowed | ✅ |
| A2 | Title "Ask MoneyTrack", eyebrow "Before you start", back | ✅ Title "Ask a question" + plain subtitle (sample-data version in demo) + "How does this work?" guide |
| A3 | Intro card: answers from your records, example question, uses Google Gemini; demo note "nothing leaves your phone" | ✅ "Answers from your own payments" + example + "the app uses Google’s AI (Gemini)"; demo line kept |
| A4 | "Sent to Google Gemini" list (question, needed figures, notes only when asked) | ✅ "What we send to Google’s AI" (plain words) |
| A5 | "Never sent" list (email/login/account numbers, UTR, full UPI IDs / phones) | ✅ "What we never send" |
| A6 | "How it behaves" list (read-only, figures from MoneyTrack, says unknown, 40 messages / 30 days) | 🔽 "Good to know" (More options, 1 tap, `ask-facts`) |
| A7 | "Allow AI assistant" → setConsent(ai, granted, version) → toast | ✅ Big main button "✓ Yes, turn on questions" (`ai-allow`) — same setConsent call (glossary: no "consent") |
| A8 | "Not now" → back | ✅ Big secondary "Not now" (`ai-not-now`) |
| A9 | Fine print: withdraw any time in Settings → AI assistant | ✅ Plain fine print "You can turn this off any time in Settings › Ask questions (AI)…" |

### Ask — chat (`AskScreen.tsx` › Chat)

| # | Feature (before) | Now lives |
|---|---|---|
| C1 | Title, eyebrow "Assistant · Google Gemini" / "demo answers" | ✅ Title "Ask a question" + subtitle (sample answers note in demo); guide opens by itself the first time (`ask`) |
| C2 | "New chat" (only when there are messages) clears the conversation | ✅ "＋ New question" with words (`ask-new`) |
| C3 | Resumes the last conversation from history | ✅ |
| C4 | Opening with a question (route param) asks it once history is loaded | ✅ |
| C5 | Warning when the assistant is not switched on for the server | ✅ Plain warning |
| C6 | Insights (when no messages): cards with title, body (amounts masked), tone colour, tap → person / review / bills / reports; empty "No insights yet" | ✅ "Things we noticed" (same cards, masking, taps); plain empty state |
| C7 | Your question bubbles (amounts masked in privacy mode) | ✅ |
| C8 | Answer card: "From your records" / "Couldn’t answer", text (masked), selectable | ✅ "From your payments" / "⚠ Couldn’t answer" |
| C9 | Answer "Evidence" chips (person / payment / report, amount masked) → open person, payment, budgets, bills, safe-to-spend or reports | ✅ "Where this comes from (tap to open)"; chips taller (44 dp), 2 lines; spoken "Open person / payment: …" |
| C10 | Answer disclaimer | ✅ |
| C11 | "Checking your records…" while waiting | ✅ "Looking at your payments…" |
| C12 | History loading skeleton | ✅ |
| C13 | "Try asking" suggestion chips (when empty or < 2 messages, not while sending) → ask; error state with retry | ✅ "Tap a question to ask it" — bigger text with 💬 |
| C14 | Errors as answers: offline / daily limit / unavailable / not allowed (reloads) / other | ✅ Plain words in en/te/hi |
| C15 | Offline line "questions need a connection" | ✅ "No internet. Questions need internet." |
| C16 | Question box (max 500, multiline, send on enter, not while sending) `ai-input` | ✅ "Type your question here…" (`ai-input`) |
| C17 | Send button (icon only; disabled when empty / sending / offline) | ✅ Send button now icon + word "Ask" (`ai-send`, spoken "Send my question"); same disabled rules |
| C18 | Auto-scroll to the newest message | ✅ |

### Settings › AI assistant (`AiSettingsScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| S1 | Back, title "AI assistant", eyebrow, pull to refresh, loading / error | ✅ Title "Ask questions (AI)" + subtitle + guide (not auto) |
| S2 | Status: "Assistant allowed" / "Assistant off" + ✓ On / Off badge | ✅ "Questions are on / off" + "✓ On / Off" |
| S3 | "Allow AI assistant" switch → setConsent on/off (toast), last changed date | ✅ "Let me ask questions" switch, plain explainer, "Last changed {date}" |
| S4 | "Open assistant" → Ask | ✅ Big "💬 Ask a question" (`ai-open`) |
| S5 | Sent / Never sent / How it behaves lists | ✅ Sent / Never sent shown; "Good to know" 🔽 More options (`aiset-facts`) |
| S6 | "Clear AI history" with saved count / Nothing saved / Unavailable offline / Loading | ✅ "🗑 Delete saved questions" with "n messages saved" / "Nothing saved" / "Can’t check without internet" / "Checking…" |
| S7 | Clear → confirm "Clear AI history?" → clearAiHistory → toast "Deleted n messages" / "already empty", error toast | ✅ Plain confirm "Delete saved questions?" / "Yes, delete them" → same call → "Deleted n messages" / "There was nothing to delete" |
| S8 | Caption: up to 50 questions a day; insights never sent to Google | ✅ Plain caption |

**Result:** 35 / 35 rows ticked. Nothing removed. 2 rows ("Good to know" facts on the Ask start page and
in AI settings) moved behind "More options" (1 tap).

---

## Feature inventory — Import (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

### Import statement (`src/screens/import/ImportScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| IM1 | Title "Import statement" + eyebrow "Step n of 4"; Back on step 1 / done leaves, otherwise goes one step back | ✅ Title "Add a bank statement" + plain subtitle + "How does this work?" guide (opens by itself on the first visit). Visible "Step n of 3" + progress bar (`StepHeader`); Back works the same (check step goes back to columns, or to step 1 for a PDF) |
| IM2 | File card: "Choose a statement file" + body (CSV or PDF, 5 MB, password PDFs ok) | ✅ Step 1 of 3 "Pick your bank statement file" with the same CSV / PDF / 5 MB / password hint |
| IM3 | "Choose file" → document picker; shows "{name} · {kb} KB" after picking | ✅ One big "📄 Pick a file" button (`import-choose-file`); "Picked: {name} · {kb} KB" shown under it |
| IM4 | Picked CSV: parsed, empty file → "no rows" error; else column guess + go to column step | ✅ Same parsing and "no payments found" message; goes to Step 2 of 3 |
| IM5 | Picked PDF: uploaded with createImportFile; demo mode → "sign in for PDF" message | ✅ Same upload; goes straight to Step 3 of 3 (PDF needs no columns). Sample-data message reworded. Phones that cannot pick files now get a plain message |
| IM6 | PDF password sheet: body, password field (secure), wrong-password error, "Open statement"; closing clears password | ✅ Sheet "🔒 This PDF has a password" (plain body), field (`import-pw-input`), big "🔓 Open the statement" (`import-unlock`); same wrong-password message and clearing |
| IM7 | Error card (compact) on the first step | ✅ |
| IM8 | "Or paste CSV text" section with 3 how-to lines | 🔽 Step 1 › "📋 Paste the text instead" (`import-paste-more`, 1 tap; opens by itself if text is already there) with the 3 how-to lines |
| IM9 | CSV text box (multiline) + "Found n columns and m rows" | 🔽 Same place: "Statement text" box (`import-paste-input`) + "Found n columns and m payments." |
| IM10 | Continue (disabled until ≥ 2 rows) → guesses columns → column step | 🔽 Same place: "➡️ Use this text" (`import-paste-next`, disabled until ≥ 2 lines) → Step 2 of 3 |
| IM11 | "Paste a sample statement" fills sample CSV | 🔽 Same place: "Try with a sample statement" (`import-sample`) |
| IM12 | Column step: intro text; row per field (Date, Amount, Debit, Credit, Description, Reference) with example value or hint, Mapped / Not set badge | ✅ Step 2 of 3 "Check which column is which" — plain field names (Date, Amount, Money paid, Money got, Who / what, Reference number), plain hints, "✓ Found" / "Not chosen" badges, spoken label per line |
| IM13 | Tap a field → OptionSheet of file columns with "e.g." example; pick or clear | ✅ Sheet "Which column has the {field}?" with "for example …" |
| IM14 | Warning when Date + (Amount or Debit/Credit) are not set; Preview disabled | ✅ Plain "⚠" warning; Next disabled until valid |
| IM15 | "Statement account (optional)" chips (toggle one account) + caption | 🔽 Step 2 › "🏦 Which account is this statement for? (optional)" (`import-account-more`, 1 tap; opens by itself when one is chosen), same chips + plain caption |
| IM16 | "Preview import" → createImport (with account); failed job shows server reason; error card with retry | ✅ Big "Next: see the payments" (`import-check`) next to "Back"; same createImport call, server reason / error with retry |
| IM17 | Preview: Rows / Errors / Duplicates counters | ✅ Step 3 of 3 "Check the payments": "Payments" / "Can't read" / "Already in app?" counters (number + word read together) |
| IM18 | Preview note: error rows can't be imported, duplicates skipped by default | ✅ Plain note: lines we can't read and look-alike payments are left out, tap to add |
| IM19 | Row card: name, row n, date, reference, amount (masked in privacy mode), error line, duplicate line | ✅ Bigger row (name up to 2 lines), plus a word line "✓ Will be saved" / "Left out", "✕ Can't read this line: …", "⚠ Looks like a payment you already have"; amounts still masked |
| IM20 | Tap a row to include / skip it (checkbox, a11y state); error rows disabled | ✅ Same checkbox behaviour (`import-row-{n}`), bigger tick box |
| IM21 | "Import n payments" → confirmImport(skip) → invalidate; disabled at 0; error with retry | ✅ Big "✓ Save n payments" (`import-save`) next to "Back"; same confirmImport + refresh |
| IM22 | Done: "Import complete", "{added} added · {skipped} skipped", note about adding a purpose | ✅ Done screen (`SuccessPanel`) "✓ Payments saved" + "{added} payments were added. {skipped} were left out." + plain note |
| IM23 | Done: "Reconcile with your records" → StatementRecon {importId} | ✅ "🔍 Check the bank statement against my payments" (`import-done-compare`) |
| IM24 | Done: "Review imported payments" → Review (missing purpose) in Payments tab | ✅ Big main button "✍️ Say what they were for" (`import-done-review`) → same Review tab |
| IM25 | Done: "Done" → back | ✅ "✓ Done" (`import-done-close`) |
| IM26 | Privacy note (what is read, account numbers not stored) on every step | ✅ "🔒 Your privacy" note, plain words |
| IM27 | Exported `needsPdfPassword` helper | ✅ unchanged |

Result: 27 / 27 features kept. 0 removed. 5 moved behind “More options” (1 tap).

---

## Feature inventory — Review and accuracy (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

### Review inbox (`src/screens/review/ReviewScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| RV1 | Back, title "Review inbox", eyebrow "Keep your records honest", pull to refresh | ✅ Title "Check my payments" + plain subtitle + "How does this work?" guide (not auto); pull to refresh |
| RV2 | Opens on the tab passed in (default Missing purpose) | ✅ |
| RV3 | 7 tab chips in a sideways scroll: Missing purpose · n, Uncertain person · n, Possible duplicates · n, Unmatched refunds · n, Pending too long · n, Possible self-transfer, Statement gaps | ✅ Chips wrap (no sideways scroll), picture + plain words + count: "✍️ No purpose yet · n", "👤 Who is this? · n", "👯 Came twice? · n". 🔽 "☰ More to check (n)" sheet lists all 7 checks with counts (Money coming back, Not done yet, Between my accounts?, Bank statement check) — 2 taps; the chosen one also shows as a chip |
| RV4 | Loading / error for the inbox (QueryView) | ✅ |
| RV5 | Empty tab: "All clear — No … right now." | ✅ Plain empty state "✅ Nothing to check here" + one sentence per list |
| RV6 | Missing purpose: category suggestions card | ✅ (with a plain one-line intro above) |
| RV7 | Missing purpose: select rows (checkbox), Select all / Clear selection | ✅ "☑ Select all" / "☐ Clear selection" chip; bigger tick boxes (26 dp in a 56 dp touch area); spoken label now hides the amount in hide-amounts mode |
| RV8 | Missing purpose: "Categorise n" → category picker → updates each (kind expense/income if unclassified, needs_review false), toast | ✅ Big main button "🏷 Set type for n" (`review-set-type`), same calls and plain toast |
| RV9 | Missing purpose: hidden payments filtered out; tap row → payment detail | ✅ |
| RV10 | Uncertain person card: payee text, date, app/source, amount | ✅ "The payment says …", source in plain words |
| RV11 | "Who is this?" → person picker → links person, adds alias (UPI or name), toast | ✅ Big "👤 Who is this?" → same picker ("Who is “…”?") and alias; toast "Linked to … — next time we will know" |
| RV12 | "Not a person" → needs_review false, toast | ✅ "🏪 It's a shop, not a person" |
| RV13 | Duplicate card: badge, reason, Record A / B side-by-side (amount, direction, when, payee, source, app, reference, kind), differences marked | ✅ "⚠ Came twice?" — "Payment 1 / Payment 2" with plain line names (Amount, Paid or got, When, Who, Came from, App, Reference number, What kind); "Lines marked • are different."; amounts now hidden in hide-amounts mode; each line read aloud as one sentence |
| RV14 | "Merge" → mergeTransactions(a, b), toast (no confirm) | ✅ "🔗 Yes, join them" (`review-join`) — **now asks first** (plain confirm, "you can separate them again") |
| RV15 | "Keep both" → both needs_review false | ✅ "Keep both" |
| RV16 | Refund card: note, partly received / waiting, expected amount | ✅ "Waiting for money back" / "Some of it came back" |
| RV17 | Refund "Received" / "Lost" (updateRefund) / "Original" → payment detail | ✅ "✓ Money came back" (main) / "✕ It won't come" / "📄 Open the first payment" |
| RV18 | Pending card: payment row (tap → detail), "✓ Completed" / "✕ Failed" | ✅ "✓ It went through" / "✕ It failed" |
| RV19 | Amounts masked in privacy mode (AmountText / TxnRow) | ✅ |

### Self-transfer and statement tabs (`src/screens/review/AccuracyTabs.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AT1 | Transfers intro text (moving money between own accounts is not spending) | ✅ Plain intro |
| AT2 | Suggestion card: rule badge, Likely/Possible badge, reason, payments (tap → detail) | ✅ Rule in words, "Likely" / "Maybe" |
| AT3 | "Yes, self-transfer / card payment" → confirmTransfer; "Not a transfer" → dismissTransfer; loading per button | ✅ Big "✓ Yes, my own money moved" / "✓ Yes, card bill payment" + "✕ No, it's not"; same calls, loading |
| AT4 | Transfers empty: "All clear" | ✅ Plain empty state |
| AT5 | Statements list: filename, period, rows, matched, gaps badge / ✓ Matches; tap → StatementRecon | ✅ Plain intro, "{from} – {to} · n lines · m match", "⚠ n differences" / "✓ All match", spoken sentence |
| AT6 | Statements empty: "No statements yet" + "Import statement" → Import | ✅ "No bank statements yet" + big "📄 Add a bank statement" → Import |

### Record health (`src/screens/accuracy/HealthScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| HE1 | Back, title "Record health", eyebrow, pull to refresh, loading / error | ✅ Title "Is everything written down?" + plain subtitle + guide |
| HE2 | Score ring (0–100, colour by score) + "HEALTH SCORE" + grade + n counted payments | ✅ Ring + "Records n/100 complete" + grade in plain words (Very good / Good / Okay / Needs a look) + "n payments counted"; whole card read as one sentence |
| HE3 | "Why this score" explanation lines (from server) | ✅ "Why this number" |
| HE4 | "To fix" list: label, description, count badge, −points; tap → Review tab | ✅ "Things to fix" (same rows, "−n points", spoken sentence). New big main button "✅ Fix the first thing" (`health-fix`) → first issue's Review tab |
| HE5 | "Looking good" list (count 0) | ✅ "All fine" / "✓ Nothing to do"; when nothing to fix, a plain "Everything is written down" panel |
| HE6 | Footnote: how the score is worked out | 🔽 "How is this number worked out?" (`health-how`, 1 tap) |
| HE7 | Exported `GRADE_LABEL` (used by Home) | ✅ unchanged |

### Statement check (`src/screens/accuracy/StatementReconScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| SR1 | Back, title "Reconcile statement", eyebrow, pull to refresh, loading / error | ✅ Title "Check the bank statement" + plain subtitle + guide |
| SR2 | Not confirmed → "Import not confirmed yet" | ✅ Plain empty state "This statement is not saved yet" |
| SR3 | No period → "Nothing to compare" | ✅ Plain empty state "Nothing to check" |
| SR4 | Summary: filename, "n differences found" / "agree", period, rows, matched, totals in / out for statement and app | ✅ "⚠ n differences found" / "✓ The statement and the app match", period + lines in words, totals with "Got" / "Paid" labels |
| SR5 | "Missing in app · n" list (direction badge, amount, row, date) with "Add" per row | ✅ "On the statement, not in the app · n"; "＋ Add" per line; "↓ Got / ↑ Paid" badge; "Line n · date" |
| SR6 | "Add all" (when > 1) → addMissingStatementRows(all) | ✅ Now the big main button "＋ Add all n to the app" (`recon-add-all`) |
| SR7 | "Amount differs · n" list (statement vs app amount); tap → payment detail | ✅ "Amount is different · n"; "in app:" label |
| SR8 | "Not in statement · n" list + warning text; tap → detail | ✅ "In the app, not on the statement · n" + plain warning |
| SR9 | "Flag all" → flagTransactions | ✅ "⚑ Mark all to check later" |
| SR10 | Empty notes for each section | ✅ Plain "✓ …" notes |
| SR11 | Footnote: how matching works | 🔽 "How do we match?" (`recon-how`, 1 tap) |

### Account balance (`src/screens/accuracy/AccountDetailScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AD1 | Back, title = account name, eyebrow = account type, pull to refresh | ✅ + plain subtitle + guide; account type in words |
| AD2 | "Edit" header button → AccountSheet (name, opening balance) | ➡️ Big "✏️ Change name or starting money" button under the chart (`account-edit`) — still 1 tap |
| AD3 | Range: 30 days / 90 days / 1 year | ✅ "30 days / 3 months / 1 year" |
| AD4 | Balance hero ("BALANCE" / "AMOUNT OWED" for cards), as-of date, Change, Money in, Money out (masked) | ✅ "Money in the account now" / "Card bill you owe now", "on {date}", "Went up or down", "Money got", "Money paid" (masked) |
| AD5 | Balance chart (tap a bar to see that day; a11y summary; masked) | ✅ "Money in the account, day by day" + "Tap a bar to see that day."; spoken summary translated and masked |
| AD6 | No payments on account → empty text | ✅ Plain empty state saying what to do |
| AD7 | Server note (InfoNote) | ✅ |
| AD8 | "Busiest days" top 5 | 🔽 "Days with the most money moving" (`account-busiest`, 1 tap); each day read aloud with amounts (masked) |
| AD9 | Exported `BalanceChart` | ✅ unchanged |

### Your data (`src/screens/accuracy/DataPrivacyScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| DP1 | Back, title "Your data", eyebrow "Export · restore · delete", pull to refresh | ✅ + plain subtitle + guide |
| DP2 | "Download export" → createFullExportLink → opens link; note with expiry (or demo note); error toast | ✅ Big main button "📥 Save a copy of all my data" (`data-export`), plain notes |
| DP3 | "Restore from export" → sheet: paste JSON, Restore → restoreAccount; 409 → "only into an empty account"; toast "Restored n records" | ✅ "📤 Bring back from a copy" (`data-restore`) → same sheet with plain words, big "Bring it back" |
| DP4 | Delete status loading / error (QueryView) | ✅ |
| DP5 | Not scheduled: "Schedule deletion" → confirm → deleteMyAccount (7 days) | ✅ "🗑 Delete my account in 7 days" (`data-schedule-delete`) → plain confirm |
| DP6 | "Delete immediately" → sheet: type DELETE → "Delete everything now" → deleteAccountNow → sign out | 🔽 Delete card › More options (`data-delete-more`) → "⚠ Delete right now instead" (1 extra tap) → same type-DELETE sheet (`delete-confirm-input`, `delete-now`) |
| DP7 | Scheduled: badge, date, "Cancel deletion" (cancelDeletion), "Delete now instead" | ✅ "⚠ Will be deleted", date, big "↩ Stop the delete"; 🔽 "Delete right now instead" behind More options |
| DP8 | Footnote: download a copy before deleting | ✅ Plain words |

Result: 60 / 60 features kept. 0 removed. 1 moved (account edit button, still 1 tap); 6 behind “More options” or a sheet (≤ 2 taps). New safety: joining two payments now asks first; amounts in the duplicate comparison and the select-checkbox label are now hidden in hide-amounts mode.

---

## Feature inventory — Bill photos and voice notes (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

### Vault (`src/screens/attachments/VaultScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| VA1 | Back, title "Receipts & voice notes", eyebrow "Your encrypted vault"; loading / error | ✅ Title "Bill photos and voice notes" + plain subtitle + guide |
| VA2 | Storage card: used of quota, progress bar (warning colour > 90 %), counts of receipts / voice notes | ✅ "Storage used", "of {quota}", spoken "Storage used: …", counts "n bill photos · n voice notes" |
| VA3 | Privacy note (encrypted, read on phone) | ✅ Plain "🔒" note |
| VA4 | Auto-delete chips: 3/6/12/24 months… / Never → confirm → setAttachmentRetention, toast | ✅ "Auto-delete after": n months / "Keep forever" → same plain confirm |
| VA5 | Filter: All / Receipts / Voice notes | ✅ "My files": All / Bill photos / Voice notes |
| VA6 | File row: receipt thumbnail (opens viewer), title (shop or transcript), date · size · length · "deletes on" | ✅ "auto-deletes {date}" |
| VA7 | Row tap → payment detail (when linked) | ✅ |
| VA8 | Row "Delete" → confirm → deleteAttachment, forget cache, toast | ✅ "🗑 Delete" (full-size button with a spoken hint) → same confirm |
| VA9 | Voice row: play chip | ✅ |
| VA10 | Empty: "No files yet" | ✅ Plain empty state + big "📋 Go to my payments" (switches to the Payments tab) |
| VA11 | "Delete all files" (when any) → confirm → deleteAllAttachments, clear cache | 🔽 More options (`vault-more`, 1 tap) → big "🗑 Delete all files" (`vault-delete-all`) → same confirm |
| VA12 | Receipt viewer delete → same confirm | ✅ |
| VA13 | Exported `formatBytes` | ✅ unchanged |

### On a payment (`src/screens/attachments/AttachmentsSection.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AS1 | Section "Receipts & voice notes"; empty sentence | ✅ "Bill photos and voice notes"; plain empty sentence |
| AS2 | "We read this receipt" cards (dismissed ones hidden this session) | ✅ "We read this bill" |
| AS3 | Receipt thumbnails (server + waiting-to-upload), tap → viewer | ✅ |
| AS4 | Voice chips (server + waiting); long press → delete (server: confirm; waiting: removed) | ✅ Long press still works; **plus a visible "🗑 Delete" under each voice note** ("✕ Remove" for one still waiting to upload) |
| AS5 | Busy note: reading receipt / uploading | ✅ "Reading the bill on your phone…" / "Saving safely…" |
| AS6 | "Add receipt" (`add-receipt`) → camera / gallery / sample sheet → read on phone → upload or queue offline; toasts; "couldn't read" toast | ✅ Big "📷 Add bill photo" (`add-receipt`); same flow and toasts in plain words |
| AS7 | "Voice note" (`add-voice-note`) → recorder → upload / queue; transcript as purpose | ✅ Big "🎙️ Voice note" (`add-voice-note`) |
| AS8 | Local (offline) payment: no server list | ✅ |

### Widgets (`src/screens/attachments/AttachmentWidgets.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AW1 | Add receipt sheet: Take a photo / Choose from gallery / (demo) sample; unsupported text; camera / pick errors | ✅ "📷 Take a photo" / "🖼️ Choose from my photos" / "🧾 Try a sample bill", spoken labels include the hint |
| AW2 | Receipt thumb: image, loading, error icon, "Pending upload" badge | ✅ Badge "Waiting for internet" |
| AW3 | Voice chip: play / stop, time, progress, transcript, pending badge, play-failed toast, long press hint | ✅ Bigger chip (56 dp), larger time text, 3-line transcript |
| AW4 | Receipt viewer: close (icon only), title, tap to zoom 1× / 2.5×, load error, "Read again" (optional), "Delete" | ✅ Close now shows **"✕ Close"** with words (`receipt-viewer-close`); "🔄 Read again", "🗑 Delete" full size; zoom hint in plain words, brighter |

### Receipt read card (`src/screens/attachments/ReceiptReadCard.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| RC1 | Header "We read this receipt" + close (icon only) | ✅ "We read this bill" + close now with the words "✕ Not now" |
| RC2 | Fields with Sure / Likely / Check badges: Amount (masked), Date, Merchant, Items; GSTIN | ✅ Amount / Date / Shop / items; badges "✓ Sure" / "Likely" / "⚠ Please check"; GSTIN |
| RC3 | Warning when receipt total ≠ payment amount | ✅ Plain warning |
| RC4 | "Use merchant & date" → confirm sheet (lines) → applyReceipt | ✅ Big "✓ Use the shop name and date" → same confirm ("Change this payment?", "Yes, change it") |
| RC5 | "Split by items" → split sheet | ✅ "✂️ Split into parts by item" |
| RC6 | "Ignore" | ✅ "✕ Not now" |
| RC7 | Split sheet: rows (name, category, amount, remove icon-only), left / over / exact line, "Add {amount} as taxes", "Add item", "Save split" → applyReceipt(items) | ✅ Labelled Item / Amount boxes, "🏷 type of spending", "✕ Remove" with words (56 dp), "＋ Add … as taxes and charges", "Add an item", big "✓ Save the parts" |

### Voice recorder (`src/screens/attachments/VoiceRecorderSheet.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| VR1 | Sheet "Voice note" + subtitle (≤ 60 s) | ✅ Plain subtitle |
| VR2 | Waveform, timer / max, big round record / stop (`voice-record-button`), hint text | ✅ Hint "Tap the big button and start talking" |
| VR3 | Demo simulation without a microphone; auto stop at 60 s | ✅ |
| VR4 | After recording: playback progress, Play / Stop, Re-record | ✅ "▶ Play" / "■ Stop" / "🔄 Record again" full size |
| VR5 | Errors: mic denied, unsupported, too short, failed, play failed | ✅ Plain words |
| VR6 | Note field (dictate or type), "Dictate note" / "Listening… tap to finish", dictation errors | ✅ "Note (speak or type)", "🎤 Speak to type" / "👂 Listening… tap when done" |
| VR7 | "Also use as the payment's purpose" switch (on when the payment has no purpose) | ✅ "Also use this as what the payment was for" |
| VR8 | Privacy caption | ✅ |
| VR9 | "Save voice note" (`voice-save`), Cancel; unsaved recording deleted on close | ✅ Big "✓ Save voice note" (`voice-save`), "✕ Cancel" |

Result: 41 / 41 features kept. 0 removed. 1 moved behind “More options” (1 tap). New: visible delete for voice notes (long press no longer the only way); close buttons now have words.

---

## Feature inventory — Shared pickers and price history (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

### Pickers (`src/screens/shared/Pickers.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| SP1 | Person picker: title (custom or "Who was it?"), subtitle, search box with icon | ✅ Search box now has a label "Find a person" (`pick-person-search`) |
| SP2 | Person picker: pick from contacts row (when no search text; matches existing name) | ✅ "📇 Pick from my phone contacts" |
| SP3 | Person picker: "Add “{name}”" as a new person when no exact match | ✅ "＋ Add “{name}”" with spoken label |
| SP4 | Person picker: loading / error / empty ("No people yet") | ✅ Plain empty state |
| SP5 | Person picker: person rows (avatar, aliases or note); excludeId; allowCreate | ✅ Spoken "Choose {name}" |
| SP6 | Category picker: optional "None", loading / error, colour swatch rows | ✅ Subtitle "Tap the one that fits."; "— No type (leave it empty)"; spoken labels |
| SP7 | Kind picker: kinds for the direction with help lines, tick on current, a11y "selected" | ✅ + subtitle |
| SP8 | ConfirmSheet: title, body, confirm (danger or primary, loading), Cancel | ✅ Big confirm button (`confirm-yes`, red when deleting) + big "✕ Cancel" (`confirm-cancel`) |

### Contacts (`src/screens/shared/ContactPick.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| CP1 | `useContactPick`: system picker, failure toast, hidden when unsupported | ✅ |
| CP2 | ContactPickButton (small ghost button with hint) | ✅ "📇 Pick from my phone contacts", full-size outline button |
| CP3 | ContactPickRow (list row with hint) | ✅ Same words + spoken hint |

### Hooks (`src/screens/shared/hooks.ts`)

| # | Feature (before) | Now lives |
|---|---|---|
| SH1 | useCategories / useAccounts / usePersons / useCaptureStatus (no UI) | ✅ unchanged |

### Price history (`src/screens/cart/PriceHistoryScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| PH1 | Back, title "Prices I paid before", subtitle, pull to refresh | ✅ Plain subtitle + "How does this work?" guide |
| PH2 | Search an item (debounced 250 ms), `cart-prices-search` | ✅ Labelled "Find an item" |
| PH3 | Opens with an item selected when passed a key | ✅ |
| PH4 | Item row: name, last price (per unit) + shop, low · high · bought n×, change ▲ / ▼ / no change (colour + words) | ✅ "Lowest · Highest · bought n times", "▲ Up / ▼ Down / Same price"; whole row read aloud with a hint |
| PH5 | Tap a row → shows / hides "Every time you bought it" list (price, date, shop) | ✅ List titled "Every time you bought {item}" + "✕ Close this item" (`cart-prices-close`) |
| PH6 | Loading / error with retry | ✅ |
| PH7 | Empty: "No prices yet" | ✅ Plain empty state + big "🛒 Open the shopping cart"; search with no match says so |
| PH8 | Amounts masked in privacy mode (useMoney) | ✅ |

Result: 20 / 20 features kept. 0 removed. 0 moved.

---

## Feature inventory — Phase 1A: bank SMS capture (new screens, nothing removed)

### Is tracking working? (`src/screens/settings/TrackingScreens.tsx` › TrackingCheckScreen, route `TrackingCheck`)

Reached from: Settings › "Is tracking working?" (1 tap) · Settings › Reminders and quiet time › big "Is tracking working?" button · Home › See more › "Reading payment messages: on" row · My bank accounts › top button.

| # | Feature | Lives |
|---|---|---|
| T1 | Big main action "Send captured payments now" (uploads the phone queue in chunks of 100; one refused message never blocks the rest) | ✅ `track-sync` |
| T2 | Check: permission to read payment messages (✓ / ! / ?) + big "Open notification access" when missing | ✅ `track-access`, `track-open-access` |
| T3 | Check: message reader running (listener connected, when) + "Restart tracking" (asks Android to rebind) | ✅ `track-listener`, `track-restart` |
| T4 | Check: last bank SMS seen; last payment-app alert seen | ✅ `track-last-sms` |
| T5 | Check: last payment added, payments waiting on the phone, counts of personal / OTP messages skipped and messages not understood (counts only, never text) | ✅ `track-last-capture` |
| T6 | Check: running in the background (battery saver) with a plain "why" and an optional "Let MoneyTrack run in background" button (not forced) | ✅ `track-battery`, `track-battery-btn` |
| T7 | Check: your SMS app (friendly name) and whether bank SMS can be read from it | ✅ `track-sms-app` |
| T8 | Privacy sentence: full message text is never kept; OTP and personal chats skipped | ✅ |
| T9 | Check again · Open MoneyTrack's phone settings · My bank accounts | 🔽 More options (`track-more`) |
| T10 | "Messages we could not fully read" — amount, bank ••digits, date; big "Money came in" / "Money went out", plus "Ignore" | ✅ `unsure-in-*`, `unsure-out-*`, `unsure-ignore-*` |
| T11 | "How does this work?" 3-step guide (key `trackingCheck`) | ✅ |
| T12 | Not Android: plain note; demo: "sample data" note | ✅ |

### My bank accounts (`TrackingScreens.tsx` › BankAccountsScreen, route `BankAccounts`)

Reached from: Settings › Your money setup › "My bank accounts" (1 tap) · Is tracking working? › More options.

| # | Feature | Lives |
|---|---|---|
| BA1 | "Waiting for your answer": found accounts with "Add to my accounts" / "Not my account" / "Decide later" | ✅ `bank-add-*`, `bank-reject-*`, `bank-later-*` |
| BA2 | Your accounts: bank, ••last digits, nickname, last payment date/time | ✅ |
| BA3 | Last reported balance with "as reported in the SMS on …" (never "live balance"); hidden in Hide amounts mode | ✅ |
| BA4 | Track payments from this account: on / off switch | ✅ |
| BA5 | Change name (nickname) sheet | ✅ `bank-rename-*` |
| BA6 | "Not my accounts (n)" with "This is my account — add it" | 🔽 `bank-rejected-more` |
| BA7 | Phone the account was found on | ✅ |
| BA8 | Empty state with "Is tracking working?" | ✅ `bank-empty` |
| BA9 | "How does this work?" guide (key `bankAccounts`) | ✅ |

### Home — found bank account card (`DetectedAccountsCard`)

| # | Feature | Lives |
|---|---|---|
| H-1A | "New bank account found … Is this your account?" asked once, under "Add a payment"; same three choices; hidden after any answer | ✅ `bank-found-card` |

### Payment detail — "Where this payment came from" (`src/screens/transactions/SourcesSection.tsx`)

| # | Feature | Lives |
|---|---|---|
| S1 | Shown when one payment was joined from more than one record (bank SMS + app alert + statement): each record with sender / app, reference number, time | ✅ `detail-sources` |
| S2 | "These are different" per record → plain confirm "Separate this record?" → its own payment | ✅ `source-split-*` |
