# Feature inventory — People (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## People list (`src/screens/people/PeopleScreen.tsx`)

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

## Person detail (`src/screens/people/PersonDetailScreen.tsx`)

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

## Person accuracy (`src/screens/people/PersonAccuracy.tsx`)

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

## Result (People)

**Nothing removed.** Behind "More options" on the person page (`person-more`, 1 extra tap): by-kind
breakdown (PD22), UPI IDs / other names (PD23–PD24), merge history + separate again (PA1–PA2),
"paid back" check page + links (PA3–PA6), PDF report (PA7–PA11), CSV list (PD27), share group list
(PD28), join two people (PD29). Moved: header "Add" → big "Add a person" button (PE4); date range
moved down to the "Payments with {name}" section (PD5). Added: step-by-step "Add a person" with a
check step and done screen (PE17–PE22); confirm before forgiving a loan (PD20).

## Glossary additions (People)

| Don't say | Say (English) | Notes |
|---|---|---|
| Net outgoing | Difference (paid minus got) | Always followed by "This difference is NOT money owed" |
| Settled (loan) | ✓ Paid back | |
| Written off | Forgiven / Forget this money | |
| Disputed | ⚠ Not agreed / They don’t agree | |
| Alias | UPI IDs and other names | |
| Merge people | Join them (same person) / Separate again | |
| Settlement link | "Paid back" page | |
| Due date | Pay-back date | |
