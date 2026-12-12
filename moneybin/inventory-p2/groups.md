# Feature inventory — Groups (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Groups list (`src/screens/groups/GroupsSection.tsx`, shown in People › Groups)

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

## Join an invite (`JoinGroupSheet.tsx`, `deepLinks.ts`)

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

## Share a list with a person (`ShareLedgerButton.tsx`, on Person page › More options)

| # | Feature (before) | Now lives |
|---|---|---|
| L1 | "Share ledger with {name}" button opens sheet | ✅ "🤝 Share costs with {name}" (glossary: ledger → list/costs) (`person-share-ledger`) |
| L2 | Explainer: private two-person group; joins only by accepting | ✅ Plain explainer |
| L3 | Note: personal payments not shared | ✅ |
| L4 | "Create & send invite" → shareLedgerWithPerson → system share → opens GroupDetail | ✅ Big "📤 Make the group and send the invite" (`share-ledger-go`), same call → share → opens group |

## Group page (`GroupDetailScreen.tsx`)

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

## Add / edit a cost (`ExpenseEditorSheet.tsx`)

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

## Cost details, pay back, invite, settings (`GroupSheets.tsx`)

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
