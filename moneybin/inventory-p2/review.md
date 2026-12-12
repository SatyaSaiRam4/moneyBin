# Feature inventory — Review and accuracy (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Review inbox (`src/screens/review/ReviewScreen.tsx`)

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

## Self-transfer and statement tabs (`src/screens/review/AccuracyTabs.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AT1 | Transfers intro text (moving money between own accounts is not spending) | ✅ Plain intro |
| AT2 | Suggestion card: rule badge, Likely/Possible badge, reason, payments (tap → detail) | ✅ Rule in words, "Likely" / "Maybe" |
| AT3 | "Yes, self-transfer / card payment" → confirmTransfer; "Not a transfer" → dismissTransfer; loading per button | ✅ Big "✓ Yes, my own money moved" / "✓ Yes, card bill payment" + "✕ No, it's not"; same calls, loading |
| AT4 | Transfers empty: "All clear" | ✅ Plain empty state |
| AT5 | Statements list: filename, period, rows, matched, gaps badge / ✓ Matches; tap → StatementRecon | ✅ Plain intro, "{from} – {to} · n lines · m match", "⚠ n differences" / "✓ All match", spoken sentence |
| AT6 | Statements empty: "No statements yet" + "Import statement" → Import | ✅ "No bank statements yet" + big "📄 Add a bank statement" → Import |

## Record health (`src/screens/accuracy/HealthScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| HE1 | Back, title "Record health", eyebrow, pull to refresh, loading / error | ✅ Title "Is everything written down?" + plain subtitle + guide |
| HE2 | Score ring (0–100, colour by score) + "HEALTH SCORE" + grade + n counted payments | ✅ Ring + "Records n/100 complete" + grade in plain words (Very good / Good / Okay / Needs a look) + "n payments counted"; whole card read as one sentence |
| HE3 | "Why this score" explanation lines (from server) | ✅ "Why this number" |
| HE4 | "To fix" list: label, description, count badge, −points; tap → Review tab | ✅ "Things to fix" (same rows, "−n points", spoken sentence). New big main button "✅ Fix the first thing" (`health-fix`) → first issue's Review tab |
| HE5 | "Looking good" list (count 0) | ✅ "All fine" / "✓ Nothing to do"; when nothing to fix, a plain "Everything is written down" panel |
| HE6 | Footnote: how the score is worked out | 🔽 "How is this number worked out?" (`health-how`, 1 tap) |
| HE7 | Exported `GRADE_LABEL` (used by Home) | ✅ unchanged |

## Statement check (`src/screens/accuracy/StatementReconScreen.tsx`)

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

## Account balance (`src/screens/accuracy/AccountDetailScreen.tsx`)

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

## Your data (`src/screens/accuracy/DataPrivacyScreen.tsx`)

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
