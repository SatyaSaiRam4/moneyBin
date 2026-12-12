# Feature inventory — Import (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Import statement (`src/screens/import/ImportScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| IM1 | Title "Import statement" + eyebrow "Step n of 4"; Back on step 1 / done leaves, otherwise goes one step back | ⬜ |
| IM2 | File card: "Choose a statement file" + body (CSV or PDF, 5 MB, password PDFs ok) | ⬜ |
| IM3 | "Choose file" → document picker; shows "{name} · {kb} KB" after picking | ⬜ |
| IM4 | Picked CSV: parsed, empty file → "no rows" error; else column guess + go to column step | ⬜ |
| IM5 | Picked PDF: uploaded with createImportFile; demo mode → "sign in for PDF" message | ⬜ |
| IM6 | PDF password sheet: body, password field (secure), wrong-password error, "Open statement"; closing clears password | ⬜ |
| IM7 | Error card (compact) on the first step | ⬜ |
| IM8 | "Or paste CSV text" section with 3 how-to lines | ⬜ |
| IM9 | CSV text box (multiline) + "Found n columns and m rows" | ⬜ |
| IM10 | Continue (disabled until ≥ 2 rows) → guesses columns → column step | ⬜ |
| IM11 | "Paste a sample statement" fills sample CSV | ⬜ |
| IM12 | Column step: intro text; row per field (Date, Amount, Debit, Credit, Description, Reference) with example value or hint, Mapped / Not set badge | ⬜ |
| IM13 | Tap a field → OptionSheet of file columns with "e.g." example; pick or clear | ⬜ |
| IM14 | Warning when Date + (Amount or Debit/Credit) are not set; Preview disabled | ⬜ |
| IM15 | "Statement account (optional)" chips (toggle one account) + caption | ⬜ |
| IM16 | "Preview import" → createImport (with account); failed job shows server reason; error card with retry | ⬜ |
| IM17 | Preview: Rows / Errors / Duplicates counters | ⬜ |
| IM18 | Preview note: error rows can't be imported, duplicates skipped by default | ⬜ |
| IM19 | Row card: name, row n, date, reference, amount (masked in privacy mode), error line, duplicate line | ⬜ |
| IM20 | Tap a row to include / skip it (checkbox, a11y state); error rows disabled | ⬜ |
| IM21 | "Import n payments" → confirmImport(skip) → invalidate; disabled at 0; error with retry | ⬜ |
| IM22 | Done: "Import complete", "{added} added · {skipped} skipped", note about adding a purpose | ⬜ |
| IM23 | Done: "Reconcile with your records" → StatementRecon {importId} | ⬜ |
| IM24 | Done: "Review imported payments" → Review (missing purpose) in Payments tab | ⬜ |
| IM25 | Done: "Done" → back | ⬜ |
| IM26 | Privacy note (what is read, account numbers not stored) on every step | ⬜ |
| IM27 | Exported `needsPdfPassword` helper | ⬜ |
