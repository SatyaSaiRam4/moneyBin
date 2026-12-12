# Feature inventory — Groups (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Groups list (`src/screens/groups/GroupsSection.tsx`, shown in People › Groups)

| # | Feature (before) | Now lives |
|---|---|---|
| G1 | People / Groups toggle (segmented, a11y "People or groups") | |
| G2 | "Groups owe you" total (↓, privacy-masked) | |
| G3 | "You owe groups" total (↑, privacy-masked) | |
| G4 | "New group" button → Create group sheet | |
| G5 | "Join with link" button → Paste link sheet | |
| G6 | Loading skeleton | |
| G7 | Error state with retry | |
| G8 | Empty: "No groups yet" + explainer + "Create a group" | |
| G9 | Group row: monogram, name, type · members · total spent, balance badge (owed / owe / settled), "n to confirm" badge, chevron, a11y label | |
| G10 | Tap row → GroupDetail {id} | |
| G11 | Archived groups listed separately under "Archived" (muted monogram) | |
| G12 | "Show / Hide archived groups" toggle (refetches with include_archived) | |
| G13 | Create sheet: Name (max 120) | |
| G14 | Create sheet: Type chips (Trip / Roommates / Household / Event / Shared) | |
| G15 | Create sheet: Household monthly budget (optional, amount check) + privacy note | |
| G16 | Create sheet: pick members from your people (first 12) | |
| G17 | Create sheet: add someone by typed name; remove typed names (✕ chip) | |
| G18 | Create sheet: "you're added automatically" | |
| G19 | Create: groups.create(name, type, budget for household, members) → toast "{name} created" → opens GroupDetail | |
| G20 | Paste link sheet: paste `moneytrack://join/…` or `https://…/j/…` or bare token, error if not a link, "Continue" → Join sheet | |

## Join an invite (`JoinGroupSheet.tsx`, `deepLinks.ts`)

| # | Feature (before) | Now lives |
|---|---|---|
| J1 | Deep links `moneytrack://join/{token}` and `https://…/j/{token}` open the join sheet (cold start + while running), each token once per run | |
| J2 | Join sheet only mounts when signed in / demo (api present) | |
| J3 | Loading skeleton while previewing | |
| J4 | Invite expired (410) / used (409) / not valid (404) messages + Close | |
| J5 | Other errors: error state with retry | |
| J6 | Preview: monogram, group name, type · member count | |
| J7 | "{inviter} invited you (to join as “{name}”)" | |
| J8 | Privacy note: members see group costs; personal payments stay private | |
| J9 | "Invite valid until {date}" | |
| J10 | Already a member → "Open group" | |
| J11 | "Join group" → groups.join → toast "Welcome to {group}" → opens GroupDetail | |
| J12 | "Not now" | |

## Share a list with a person (`ShareLedgerButton.tsx`, on Person page › More options)

| # | Feature (before) | Now lives |
|---|---|---|
| L1 | "Share ledger with {name}" button opens sheet | |
| L2 | Explainer: private two-person group; joins only by accepting | |
| L3 | Note: personal payments not shared | |
| L4 | "Create & send invite" → shareLedgerWithPerson → system share → opens GroupDetail | |

## Group page (`GroupDetailScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| GD1 | Back, title = group name, eyebrow = type, pull to refresh, loading / error | |
| GD2 | Header "Settings" button → Group settings sheet | |
| GD3 | Member avatars (up to 6, faded if not on app), "n members · ₹X spent in total" | |
| GD4 | Archived note "read-only" | |
| GD5 | Balance card: You are owed / You owe / All settled (amount) | |
| GD6 | "Add expense" (disabled when archived) → expense editor | |
| GD7 | "Settle up" → settle-up sheet (empty) | |
| GD8 | "Invite" (owners / admins only) → invite sheet | |
| GD9 | Note: n expenses added by others need your confirmation | |
| GD10 | Section switch: Household (family only, default there) / Expenses / Balances / Activity | |
| GD11 | Expenses: expenses + settlements in date order | |
| GD12 | Settlement row: "X paid Y", date · payment · note, amount | |
| GD13 | Expense row: description, date · who paid ₹X (or several paid), you lent / you owe / not involved, "Confirm?" or Disputed / Awaiting badge, tap → detail | |
| GD14 | Expenses empty: "No expenses yet" + Add expense (not when archived) | |
| GD15 | Balances: "Simplify debts" switch (saves to group for admins) + explainer | |
| GD16 | Balances: suggested payments "A → B" amount, "Record" (if involved or admin) → settle-up prefilled | |
| GD17 | Balances: "Everyone is settled" empty | |
| GD18 | Balances: members — paid · share, gets back / owes / settled | |
| GD19 | Activity: list with symbol, summary, relative time; empty "No activity yet" | |
| GD20 | Household: month ‹ › switch | |
| GD21 | Household: spending this month, budget progress bar, left / over, "No shared budget set" | |
| GD22 | Household: group expenses · shared payments line | |
| GD23 | Household: by member totals | |
| GD24 | Household: "Shared with the household" + "Share a payment" (not archived), privacy caption | |
| GD25 | Household: shared item rows (type, who · date · note, amount), "Make private" for mine | |
| GD26 | Household: "Nothing shared this month" | |
| GD27 | Share-a-payment sheet: "Include the note" switch (off), list of your last 40 paid payments not yet shared, tap → share, "make private any time" | |
| GD28 | Export CSV report via system share (error toast on failure) | |
| GD29 | Leaving the group pops back | |

## Add / edit a cost (`ExpenseEditorSheet.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| E1 | One long form, title Add expense / Edit expense, group name subtitle | |
| E2 | "Already paid? Add it from your payments" → payment picker (last 40 paid, not merged); fills amount, description, type; you become the payer; "Unlink" | |
| E3 | Note: reports count only your share of a linked payment | |
| E4 | "What was it for?" (max 200) | |
| E5 | Amount (₹) with error "Enter an amount like 1250" / "Can't be more than the payment" | |
| E6 | Category chips (Food, Groceries, Travel, Rent, Bills, Shopping, Entertainment, Petrol, Other) — tap again to clear | |
| E7 | Paid by: one member, or "Multiple people" with amounts each + adds-up line | |
| E8 | Paid by fixed to "You (from your payment)" when linked | |
| E9 | Split method: Equally / Exact ₹ / % / Shares (values reset on change) | |
| E10 | Include / leave out each member (checkbox) + value field per member + live owed amount | |
| E11 | Live line: "Enter the amount…" / "✓ Adds up to ₹X" / left to assign / over | |
| E12 | "Fill evenly" (not for equal) | |
| E13 | Edit: prefilled from the cost; note "members will be asked to confirm the change" | |
| E14 | Save → addExpense (with transaction_id when linked) / updateExpense; toast; close | |

## Cost details, pay back, invite, settings (`GroupSheets.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| S1 | Cost detail: title, date · added by, amount, status badge, method · type · from your payment, note | |
| S2 | Cost detail: each person — paid · share, dispute reason, Pending / Disputed / Confirmed | |
| S3 | Needs me: "{name} says your share is ₹X" + Confirm (toast) / Dispute | |
| S4 | Dispute: "What's wrong?" (max 500) + Send dispute (toast) + Cancel | |
| S5 | Edit (if can_edit) → editor | |
| S6 | Delete (if can_edit) → confirm "Delete this expense?" (+ linked note) → toast | |
| S7 | "Every change is recorded in the group's activity" | |
| S8 | Settle up: who paid chips, who received chips, amount (hint: full balance / partial fine), note, errors (same person / not you and not admin), Record payment → toast | |
| S9 | Settle up: "doesn't move money" note | |
| S10 | Invite: "Invite as" new member or a not-joined name + explainer | |
| S11 | Invite: open-link warning (14 days) | |
| S12 | Invite: "Create & share link" → createInvite → system share (WhatsApp, SMS…) | |
| S13 | Settings (admin): rename + Save | |
| S14 | Settings (admin): Simplify debts switch | |
| S15 | Settings (admin, household): monthly budget + Save (amount check, empty = no limit) | |
| S16 | Settings: members list — role (Owner / Admin), on app / not joined, balance | |
| S17 | Settings (admin): per member Invite (not joined) / Make admin / Make member (owner only) / Remove (confirm) | |
| S18 | Settings (admin, not archived): add someone by name | |
| S19 | Settings: "Export CSV report" | |
| S20 | Settings: Created date | |
| S21 | Settings (admin): Archive (confirm) / Unarchive | |
| S22 | Settings (not owner): Leave group (confirm) → pops back | |
| S23 | Share invite message text (Join "{group}" on MoneyTrack…, app link, web link, 14 days) | |
