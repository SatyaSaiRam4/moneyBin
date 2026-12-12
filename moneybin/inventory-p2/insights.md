# Feature inventory — Pass 2: "Where did my money go?" (insights)

Written **before** the redesign and ticked **after** it.
Legend: ✅ same screen (maybe re-worded) · ➡️ moved (where, extra taps) · 🔽 behind More options / a sheet.

## Forecast (`src/screens/insights/ForecastCompare.tsx` › ForecastScreen, route `Forecast`)

| # | Feature (before) | Now lives |
|---|---|---|
| FC1 | Title "Cash-flow forecast", eyebrow "Estimate · how long your money lasts", back | ✅ "Will my money last?" + plain subtitle + guide |
| FC2 | Pull to refresh | ✅ |
| FC3 | Period switch: This month / Salary cycle (segmented) | ✅ Month end / Next salary |
| FC4 | Tapping "Salary cycle" without salary day → opens PlanningSettings | ✅ |
| FC5 | Hint "Set your salary day…" when no salary day | ✅ Plain hint |
| FC6 | "Money available now (optional)" ₹ field + Apply / Update button (invalid → disabled; empty → use accounts) | ✅ Field + "✓ Use this amount" / "✓ Update the amount" button now under it with words (`forecast-apply`) |
| FC7 | Warning when balance unknown (needs_balance) | ✅ Plain warning |
| FC8 | Hero card: until month end / next salary + end date, "Estimate" badge, "Lasts the cycle" / "Runs out around {date}" (red), card a11y label | ✅ "✓ Your money should last" / "⚠ Money may run out around {date}" + new one-line sentence ("You should have about ₹x left at the end") |
| FC9 | Projected end balance (red if < 0) + lowest point | ✅ "Left at the end" / "Lowest point" |
| FC10 | Projected balance bar chart (amber = bill day, red = below zero), dates, peak (masked in privacy), a11y summary, "No days left" | ✅ "Your money, day by day" + legend in words |
| FC11 | Inputs: starting balance, average everyday spend (60 days), bills/EMIs/dues before end | ✅ "What we counted" |
| FC12 | Scheduled list (name, date, amount) + "All dues" → UpcomingDues | ✅ "Bills coming up" + "All bills" |
| FC13 | Assumptions card (masked) | ✅ |
| FC14 | Loading / error states (QueryView) | ✅ |

## Compare periods (ForecastCompare.tsx › CompareScreen, route `ComparePeriods`)

| # | Feature (before) | Now lives |
|---|---|---|
| FC15 | Title "Compare periods", eyebrow, back, pull to refresh | ✅ "Compare with before" + subtitle + guide |
| FC16 | Month / Salary cycle switch | ✅ By month / By salary |
| FC17 | Warning when salary cycle chosen but no salary day | ✅ + a "⚙️ Set my salary day" button |
| FC18 | Month navigation ‹ › (icon-only arrows; next disabled at this month) | ✅ Buttons with words "‹ Earlier" / "Later ›" |
| FC19 | Hero: spent this period (dates), previous amount, ↑/↓ % badge (colour + arrow), "still running" note | ✅ Plus a plain sentence ("You spent ₹x more than last time (n% more)"); badge in words |
| FC20 | "In plain words" server sentences (masked) | ✅ "In plain words" |
| FC21 | By category rows: name, ↑/↓ % or "new" (colour), two bars, amounts now / was, "Mainly {merchant}" | ✅ "By type of spending"; ↑ n% more / ↓ n% less / ＋ New this time; one spoken sentence per row |
| FC22 | Empty "Nothing to compare" | ✅ Plain empty state |
| FC23 | Loading / error | ✅ |

## Year in review (ForecastCompare.tsx › AnnualSummaryScreen, route `AnnualSummary`)

| # | Feature (before) | Now lives |
|---|---|---|
| FC24 | Title "{year} in review", eyebrow, back, pull to refresh | ✅ "Your year {year}" + subtitle + guide |
| FC25 | Year navigation ‹ › (icon-only; next disabled at this year) | ✅ "‹ Year before" / "Next year ›" with words |
| FC26 | Empty: nothing recorded → "Import CSV" → Import | ✅ Plain empty state + "Bring in a bank statement" |
| FC27 | Savings rate % (a11y), came in / spent / kept (red if < 0) | ✅ "Part of your money you kept" + plain sentence; Money you got / You spent / Left over |
| FC28 | Highlights (server sentences, masked) | ✅ |
| FC29 | Month-by-month bar chart (highlight biggest), biggest month, lightest month | ✅ + a line explaining the bars; month names translated |
| FC30 | Top categories breakdown | ✅ "Top types of spending" |
| FC31 | Where you spent most (merchants) | ✅ |
| FC32 | People list (sent / received) → People › PersonDetail | ✅ Subtitle says "you paid ₹x · you got ₹y" |
| FC33 | Biggest single spend card → Payments › TransactionDetail | ✅ "Biggest single payment" |
| FC34 | Footnote "Confirmed payments only…" | ✅ Plain footnote |

## Money leaks (`MoneyHabits.tsx` › MoneyLeaksScreen, route `MoneyLeaks`)

| # | Feature (before) | Now lives |
|---|---|---|
| MH1 | Title "Money leaks", eyebrow, back, pull to refresh | ✅ "Small spends that add up" + subtitle + guide |
| MH2 | Hero: "You could save a year" (avoidable) or "If these habits continue" (potential) yearly + monthly | ✅ "You could save in a year" + one sentence for the month |
| MH3 | Empty "No leaks spotted" (window days) | ✅ Plain empty state |
| MH4 | Leak card: merchant, note (masked), badge (subscription / n× month / avoidable), monthly, yearly, last paid | ✅ Badge in words ("n times a month", "Can cut"); spoken label with month + year cost |
| MH5 | Mark Avoidable / It's fine chips (toggle, toast), dim when fine | ✅ "✂️ I can cut this" / "👍 It's fine" |
| MH6 | Assumptions card | ✅ |

## Detected bills (`MoneyHabits.tsx` › SubscriptionsScreen, route `Subscriptions`)

| # | Feature (before) | Now lives |
|---|---|---|
| MH7 | Title "Detected bills", eyebrow, back, refresh, header "My bills" → Recurring | ✅ "Repeating payments we found" + subtitle + guide; "📋 My bills" button moved from the header into the page (`subs-my-bills`) |
| MH8 | Explanation (same payee ±10%, 3 times, nothing added until you confirm) | ✅ Plain words |
| MH9 | Empty "Nothing new detected" + "See my bills" → Recurring | ✅ Plain empty state + "See my bills" |
| MH10 | Card: name, basis (masked), amount, cadence, next due, % match | ✅ "Next payment {date}", "n% sure", how often in words |
| MH11 | "Looks like" type chips: Subscription / Bill / EMI / Card bill | ✅ "What is it?" — full-size chips with plain names |
| MH12 | "How to cancel" expander with tip | ✅ "❓ How to cancel it" |
| MH13 | "Add to bills" (confirmRecurringSuggestion with type) | ✅ Big "✓ Add to my bills" |
| MH14 | "Not recurring" (dismissRecurringSuggestion, toast "Hidden") | ✅ "✕ Not a repeating bill" — **now asks first** (plain confirm) |

## Upcoming dues (`MoneyHabits.tsx` › UpcomingDuesScreen, route `UpcomingDues`)

| # | Feature (before) | Now lives |
|---|---|---|
| MH15 | Title "Upcoming dues", eyebrow, back, refresh, header "Manage" → Recurring | ✅ "Bills coming up" + subtitle + guide; "📋 Manage my bills" moved from the header into the page (`dues-manage`) |
| MH16 | 30 / 60 / 90 days switch | ✅ |
| MH17 | Hero: total due in next n days, count, overdue count | ✅ "To pay in the next n days" + count + "⚠ n late" |
| MH18 | Empty "Nothing due" + "Add a bill" → Recurring | ✅ Plain empty state + "Add a bill" |
| MH19 | Due row: name, type · when (overdue/today/tomorrow/in n days), EMIs left, amount, Overdue / Soon badges, EMI left ≈ amount | ✅ Translated kind + when; "⚠ Late" / "⏰ Soon"; spoken label with the amount (masked) |
| MH20 | Row tap → Recurring (recurring source) or People tab (loans) | ✅ |
| MH21 | Footnote about EMI estimates and loans | ✅ Plain footnote |

## Emergency fund (`WealthPlanning.tsx` › EmergencyFundScreen, route `EmergencyFund`)

| # | Feature (before) | Now lives |
|---|---|---|
| WP1 | Title, eyebrow, back, refresh (also reloads income baseline) | ✅ "Emergency money" + subtitle + guide |
| WP2 | Progress ring % + saved + target + months covered | ✅ |
| WP3 | How many months? 3 / 6 (suggested) / 9 / 12 → setEmergencyFund(months) | ➡️ In the new 2-step flow: big "Start / Update my emergency money" (`ef-start`) → Step 1 "How many months?" (3 / 6 suggested / 9 / 12) — 1 extra tap |
| WP4 | Essential spending a month + basis + month history | ✅ "Needs in a month" |
| WP5 | "Total set aside so far" ₹ field + Save / Create goal (setEmergencyFund months + saved) ; "no money is moved" | ➡️ Same flow, Step 2 "How much have you set aside so far?" → check → "Saved" screen; "no money is moved" note kept |
| WP6 | Assumptions card | ✅ |
| WP7 | Irregular income switch → updatePlanningSettings(income_mode) | ✅ "My income changes from month to month" |
| WP8 | Irregular: safe monthly budget, lowest month marker, month list, bills & EMIs, assumptions; loading / error | ✅ + one plain sentence "You can safely spend about ₹x a month" |

## Net worth (`WealthPlanning.tsx` › NetWorthScreen, route `NetWorth`)

| # | Feature (before) | Now lives |
|---|---|---|
| WP9 | Title "Net worth", eyebrow, back, refresh | ✅ "What I own and owe" + subtitle explaining net worth once + guide |
| WP10 | Hero: net worth (red if < 0), assets, liabilities | ✅ "You own" / "You owe" + plain sentence |
| WP11 | Empty "Nothing to add up yet" + "Add accounts" → Settings › Accounts | ✅ Plain empty state + "Add my accounts" |
| WP12 | Assets list / Liabilities list: label, manual/calculated, date, note (masked), amount, badge | ✅ "Things you own" / "Money you owe"; "✍️ Typed" / "🧮 Worked out" |
| WP13 | Tap account / card → balance sheet: enter balance → setAccountBalance | ✅ Big "Save balance" → "Balance saved" done screen |
| WP14 | "Use calculated balance instead" (manual only) → setAccountBalance(null) | ✅ "Use the worked-out balance instead" — **now asks first** |
| WP15 | Hint "Tap an account or card…" + "What's counted" assumptions | ✅ |

## Planning settings (`WealthPlanning.tsx` › PlanningSettingsScreen, route `PlanningSettings`)

| # | Feature (before) | Now lives |
|---|---|---|
| WP16 | Title, eyebrow, back, refresh (settings + rules) | ✅ "Salary day and learning" + subtitle + guide |
| WP17 | Salary detected card (% sure, note masked) + "Use day N" | ✅ "We found your salary" + "✓ Use day N" |
| WP18 | Info when no salary detected | ✅ |
| WP19 | Salary day field (1–31 validation, hint) + "Save salary day" (empty clears + turns off cycle) | ✅ Big "Save salary day" (`ps-save`) |
| WP20 | "Plan by salary cycle" switch (disabled without salary day; period dates) | ✅ "Plan from salary to salary" |
| WP21 | Learned categories list (label → category · confirmations), loading / error / empty | ✅ "Types of spending we learned" |
| WP22 | "Forget" rule → ConfirmSheet → deleteCategoryRule | ✅ "🗑 Forget" → plain confirm |

## Widgets (`src/screens/insights/widgets.tsx`, used on Home, Plan, Review, payment detail)

| # | Feature (before) | Now lives |
|---|---|---|
| IW1 | useMaskedText / useMoneyText (privacy masking) | ✅ (+ new `MoneyText`) |
| IW2 | DUE_TYPE_LABEL / dueWhen (English only) | ✅ Now translated (`dueTypeLabel`, `dueWhen(d, t)`); old English exports kept |
| IW3 | AssumptionsCard: title, "Estimate" badge, bullets (masked) | ✅ "How we worked this out" |
| IW4 | BudgetAlertBanner: over budget / near limit (colour + words), message masked → Plan › Budgets | ✅ "⚠ Over budget / Close to the limit" |
| IW5 | UpcomingDuesCard: loading, error, empty → Recurring, rows (amount, Overdue / Soon), footer "Next 30 days" total → UpcomingDues | ✅ Translated rows, "⚠ Late" / "⏰ Soon" |
| IW6 | CategorySuggestionChip: suggested category, past count, % sure, Accept | ✅ "✓ Use this" |
| IW7 | CategorySuggestionsCard: "Learned from your choices", Accept all, per-row ✓ accept (icon-only) | ✅ "✓ Use all" and per-row "✓ Use" with words (was icon-only) |

## Result (Insights — "Where did my money go?")

**Nothing removed.** Nothing new is hidden behind "More options" here. Moved: the emergency-money
months choice and "set aside" field now live in a 2-step flow behind one big button (WP3, WP5;
1 extra tap). The header buttons "My bills" / "Manage" moved into the page as labelled buttons
(MH7, MH15). Added: a plain one-line sentence on every number screen, confirms before hiding a
repeating payment (MH14) and before dropping a typed balance (WP14), and words on every arrow
button.

## Glossary additions (Insights)

| Don't say | Say (English) | Notes |
|---|---|---|
| Cash-flow forecast | Will my money last? | |
| Compare periods / variance | Compare with before / difference | |
| Money leaks | Small spends that add up | |
| Detected subscriptions | Repeating payments we found | |
| Upcoming dues | Bills coming up | |
| Emergency fund | Emergency money | |
| Net worth | What I own and owe ("what you own minus what you owe") | Term explained once in the subtitle |
| Assets / Liabilities | You own / You owe | |
| Savings rate | Part of your money you kept | |
| Salary cycle | From salary to salary | |
| Learned category rules | Types of spending we learned | |
| Calculated / Manual balance | Worked out / Typed | |
