# Feature inventory — Shared pickers and price history (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Pickers (`src/screens/shared/Pickers.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| SP1 | Person picker: title (custom or "Who was it?"), subtitle, search box with icon | ⬜ |
| SP2 | Person picker: pick from contacts row (when no search text; matches existing name) | ⬜ |
| SP3 | Person picker: "Add “{name}”" as a new person when no exact match | ⬜ |
| SP4 | Person picker: loading / error / empty ("No people yet") | ⬜ |
| SP5 | Person picker: person rows (avatar, aliases or note); excludeId; allowCreate | ⬜ |
| SP6 | Category picker: optional "None", loading / error, colour swatch rows | ⬜ |
| SP7 | Kind picker: kinds for the direction with help lines, tick on current, a11y "selected" | ⬜ |
| SP8 | ConfirmSheet: title, body, confirm (danger or primary, loading), Cancel | ⬜ |

## Contacts (`src/screens/shared/ContactPick.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| CP1 | `useContactPick`: system picker, failure toast, hidden when unsupported | ⬜ |
| CP2 | ContactPickButton (small ghost button with hint) | ⬜ |
| CP3 | ContactPickRow (list row with hint) | ⬜ |

## Hooks (`src/screens/shared/hooks.ts`)

| # | Feature (before) | Now lives |
|---|---|---|
| SH1 | useCategories / useAccounts / usePersons / useCaptureStatus (no UI) | ⬜ |

## Price history (`src/screens/cart/PriceHistoryScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| PH1 | Back, title "Prices I paid before", subtitle, pull to refresh | ⬜ |
| PH2 | Search an item (debounced 250 ms), `cart-prices-search` | ⬜ |
| PH3 | Opens with an item selected when passed a key | ⬜ |
| PH4 | Item row: name, last price (per unit) + shop, low · high · bought n×, change ▲ / ▼ / no change (colour + words) | ⬜ |
| PH5 | Tap a row → shows / hides "Every time you bought it" list (price, date, shop) | ⬜ |
| PH6 | Loading / error with retry | ⬜ |
| PH7 | Empty: "No prices yet" | ⬜ |
| PH8 | Amounts masked in privacy mode (useMoney) | ⬜ |
