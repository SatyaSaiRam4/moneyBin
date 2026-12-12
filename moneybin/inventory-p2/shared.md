# Feature inventory — Shared pickers and price history (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Pickers (`src/screens/shared/Pickers.tsx`)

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

## Contacts (`src/screens/shared/ContactPick.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| CP1 | `useContactPick`: system picker, failure toast, hidden when unsupported | ✅ |
| CP2 | ContactPickButton (small ghost button with hint) | ✅ "📇 Pick from my phone contacts", full-size outline button |
| CP3 | ContactPickRow (list row with hint) | ✅ Same words + spoken hint |

## Hooks (`src/screens/shared/hooks.ts`)

| # | Feature (before) | Now lives |
|---|---|---|
| SH1 | useCategories / useAccounts / usePersons / useCaptureStatus (no UI) | ✅ unchanged |

## Price history (`src/screens/cart/PriceHistoryScreen.tsx`)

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
