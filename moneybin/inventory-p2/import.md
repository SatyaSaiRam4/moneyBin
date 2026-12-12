# Feature inventory — Import (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Import statement (`src/screens/import/ImportScreen.tsx`)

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
