# Feature inventory — Review and accuracy (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Review inbox (`src/screens/review/ReviewScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| RV1 | Back, title "Review inbox", eyebrow "Keep your records honest", pull to refresh | ⬜ |
| RV2 | Opens on the tab passed in (default Missing purpose) | ⬜ |
| RV3 | 7 tab chips in a sideways scroll: Missing purpose · n, Uncertain person · n, Possible duplicates · n, Unmatched refunds · n, Pending too long · n, Possible self-transfer, Statement gaps | ⬜ |
| RV4 | Loading / error for the inbox (QueryView) | ⬜ |
| RV5 | Empty tab: "All clear — No … right now." | ⬜ |
| RV6 | Missing purpose: category suggestions card | ⬜ |
| RV7 | Missing purpose: select rows (checkbox), Select all / Clear selection | ⬜ |
| RV8 | Missing purpose: "Categorise n" → category picker → updates each (kind expense/income if unclassified, needs_review false), toast | ⬜ |
| RV9 | Missing purpose: hidden payments filtered out; tap row → payment detail | ⬜ |
| RV10 | Uncertain person card: payee text, date, app/source, amount | ⬜ |
| RV11 | "Who is this?" → person picker → links person, adds alias (UPI or name), toast | ⬜ |
| RV12 | "Not a person" → needs_review false, toast | ⬜ |
| RV13 | Duplicate card: badge, reason, Record A / B side-by-side (amount, direction, when, payee, source, app, reference, kind), differences marked | ⬜ |
| RV14 | "Merge" → mergeTransactions(a, b), toast (no confirm) | ⬜ |
| RV15 | "Keep both" → both needs_review false | ⬜ |
| RV16 | Refund card: note, partly received / waiting, expected amount | ⬜ |
| RV17 | Refund "Received" / "Lost" (updateRefund) / "Original" → payment detail | ⬜ |
| RV18 | Pending card: payment row (tap → detail), "✓ Completed" / "✕ Failed" | ⬜ |
| RV19 | Amounts masked in privacy mode (AmountText / TxnRow) | ⬜ |

## Self-transfer and statement tabs (`src/screens/review/AccuracyTabs.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AT1 | Transfers intro text (moving money between own accounts is not spending) | ⬜ |
| AT2 | Suggestion card: rule badge, Likely/Possible badge, reason, payments (tap → detail) | ⬜ |
| AT3 | "Yes, self-transfer / card payment" → confirmTransfer; "Not a transfer" → dismissTransfer; loading per button | ⬜ |
| AT4 | Transfers empty: "All clear" | ⬜ |
| AT5 | Statements list: filename, period, rows, matched, gaps badge / ✓ Matches; tap → StatementRecon | ⬜ |
| AT6 | Statements empty: "No statements yet" + "Import statement" → Import | ⬜ |

## Record health (`src/screens/accuracy/HealthScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| HE1 | Back, title "Record health", eyebrow, pull to refresh, loading / error | ⬜ |
| HE2 | Score ring (0–100, colour by score) + "HEALTH SCORE" + grade + n counted payments | ⬜ |
| HE3 | "Why this score" explanation lines (from server) | ⬜ |
| HE4 | "To fix" list: label, description, count badge, −points; tap → Review tab | ⬜ |
| HE5 | "Looking good" list (count 0) | ⬜ |
| HE6 | Footnote: how the score is worked out | ⬜ |
| HE7 | Exported `GRADE_LABEL` (used by Home) | ⬜ |

## Statement check (`src/screens/accuracy/StatementReconScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| SR1 | Back, title "Reconcile statement", eyebrow, pull to refresh, loading / error | ⬜ |
| SR2 | Not confirmed → "Import not confirmed yet" | ⬜ |
| SR3 | No period → "Nothing to compare" | ⬜ |
| SR4 | Summary: filename, "n differences found" / "agree", period, rows, matched, totals in / out for statement and app | ⬜ |
| SR5 | "Missing in app · n" list (direction badge, amount, row, date) with "Add" per row | ⬜ |
| SR6 | "Add all" (when > 1) → addMissingStatementRows(all) | ⬜ |
| SR7 | "Amount differs · n" list (statement vs app amount); tap → payment detail | ⬜ |
| SR8 | "Not in statement · n" list + warning text; tap → detail | ⬜ |
| SR9 | "Flag all" → flagTransactions | ⬜ |
| SR10 | Empty notes for each section | ⬜ |
| SR11 | Footnote: how matching works | ⬜ |

## Account balance (`src/screens/accuracy/AccountDetailScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AD1 | Back, title = account name, eyebrow = account type, pull to refresh | ⬜ |
| AD2 | "Edit" header button → AccountSheet (name, opening balance) | ⬜ |
| AD3 | Range: 30 days / 90 days / 1 year | ⬜ |
| AD4 | Balance hero ("BALANCE" / "AMOUNT OWED" for cards), as-of date, Change, Money in, Money out (masked) | ⬜ |
| AD5 | Balance chart (tap a bar to see that day; a11y summary; masked) | ⬜ |
| AD6 | No payments on account → empty text | ⬜ |
| AD7 | Server note (InfoNote) | ⬜ |
| AD8 | "Busiest days" top 5 | ⬜ |
| AD9 | Exported `BalanceChart` | ⬜ |

## Your data (`src/screens/accuracy/DataPrivacyScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| DP1 | Back, title "Your data", eyebrow "Export · restore · delete", pull to refresh | ⬜ |
| DP2 | "Download export" → createFullExportLink → opens link; note with expiry (or demo note); error toast | ⬜ |
| DP3 | "Restore from export" → sheet: paste JSON, Restore → restoreAccount; 409 → "only into an empty account"; toast "Restored n records" | ⬜ |
| DP4 | Delete status loading / error (QueryView) | ⬜ |
| DP5 | Not scheduled: "Schedule deletion" → confirm → deleteMyAccount (7 days) | ⬜ |
| DP6 | "Delete immediately" → sheet: type DELETE → "Delete everything now" → deleteAccountNow → sign out | ⬜ |
| DP7 | Scheduled: badge, date, "Cancel deletion" (cancelDeletion), "Delete now instead" | ⬜ |
| DP8 | Footnote: download a copy before deleting | ⬜ |
