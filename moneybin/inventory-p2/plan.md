# Feature inventory — Plan area (pass 2)

Written **before** the redesign (base commit f71b958) and ticked **after** it.
Legend: ✅ same screen (maybe re-worded) · ➡️ moved (where, taps) · 🔽 behind "More options" or a sheet.

## Plan (src/screens/plan/PlanScreen.tsx)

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

## Budgets (src/screens/plan/BudgetsGoals.tsx — BudgetsScreen, BudgetSheet)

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

## Savings goals (src/screens/plan/BudgetsGoals.tsx — GoalsScreen, GoalCreateSheet, ContributeSheet)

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

## Plan tools (src/screens/plan/PlanTools.tsx)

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

## Result (Plan)

**Nothing removed.** Behind Plan › "More money tools" (`plan-more`, 1 extra tap): Compare months
(PL16), Money for emergencies (PL19), What I own and owe (PL20), My year in money (PL21), Salary day
and settings (PL22). Moved: header "New" buttons → big buttons at the top of Budgets / Goals /
Regular bills. Forms became one-question steps with a check step and a done screen: spending limit,
savings goal, regular bill, daily spending money. Added: confirm before "It will not come back"
(PT18); refund total now hidden in privacy mode (PL23).

## Glossary additions (Plan)

| Don't say | Say (English) | Notes |
|---|---|---|
| Budget | Spending limit | |
| Safe to spend | How much can I spend each day? / Daily spending money | |
| Recurring | Regular bills | |
| Sinking fund | A cost that comes every year | Explained once in the goal step |
| EMI | Loan instalment (EMI) | Keep acronym with plain words |
| Rollover | Unused money carries over | |
| Alert % | Warn me at n% | |
| Refund lost | It will not come back | |
| Net worth | What I own and owe | |
| Cash-flow forecast | Will my money last? | |
