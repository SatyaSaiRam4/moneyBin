> **Status note:** Historical (UI v3 Reports). Current status: `PROJECT_STATUS.md`.

# Feature inventory V3 — Reports (was Plan / Insights)

Nothing was deleted. Every route is still registered and every API method still exists; only the
entry points moved. "Reports tab" = `src/screens/reports/ReportsScreen.tsx` (two tabs: **Savings**,
**Where my money went**; two filter chips on both: dates + account; "Download report"; one small
"More tools" row).

| Before (Plan / Insights) | After |
|---|---|
| Plan tab → "How much can I spend each day?" (Safe to spend) | Hidden. Reports → More tools → "Daily spending money" (`SafeToSpend`) |
| Plan → Budgets (spending limits, per category, weekly/monthly, rollover, alert %) | **Reports → Where my money went → Monthly spending limit.** Progress bar per limit: green, amber from 80 %, red over 100 %; tap a line to change; "＋ Set a spending limit" (same step-by-step `BudgetSheet`). Route `Budgets` kept |
| Plan → budget alert banners | Same banner (`BudgetAlertBanner`) at the top of the spending-limit section |
| Plan → Goals (add, add money, delete) | **Reports → Savings → Savings goals**: add (`GoalCreateSheet`), **Add money** (`ContributeSheet`), **Change** (new small sheet: name / target, uses `updateGoal`), "x of n goals reached". Delete stays on the `Goals` route (kept) |
| Plan → Upcoming bills card, Regular bills (`Recurring`), Subscriptions, EMI | Entry points removed from Plan. Now under People → "Money to pay › Regular payments" (Builder C). Screens `Recurring`, `Subscriptions`, `UpcomingDues` kept |
| Plan tile "Where did my money go?" (Reports: day/week/month/year, by type, by shop) | Replaced by Reports → Where my money went (type · person · bank · app, ₹ and %, biggest payments, comparison with last month). The old screen stays as route `ReportsClassic` (Builder A) |
| Plan tile "Money coming back" (Refunds) | More tools → "Money coming back" (`Refunds`) |
| Plan tile "Small spends that add up" (MoneyLeaks) | More tools |
| Plan tile "Will my money last?" (Forecast, forecast comparison) | Hidden → More tools |
| Plan tile "Compare months" (ComparePeriods) | Hidden → More tools |
| Plan tile "Money for emergencies" (EmergencyFund) | Hidden → More tools |
| Plan tile "What I own and owe" (NetWorth) | Hidden → More tools |
| Plan tile "My year in money" (AnnualSummary) | Hidden → More tools |
| Plan tile "Salary day and settings" (PlanningSettings: salary day + learned category rules) | More tools → "Auto-sort rules" (`PlanningSettings`) |
| Plan tile "Bring in a bank statement" (Import) | Not in Reports (Import is reachable from Settings / Home). Route kept |
| Wealth planning, SIP / XIRR tools (`WealthPlanning.tsx`) | Hidden; code and routes kept (no entry point) |
| Plan tab itself (`PlanScreen`) | No longer reachable (Builder A removed the tab). Code and `Plan` route kept so nothing crashes |
| Export / person report (CSV, PDF) | Reports → **Download report**: dates (this month / last month / year / custom) · what (everything / one person / one bank account / one app) · file (PDF or CSV); shows what is in it; labelled "MoneyTrack report (not a bank statement)". Person PDF reuses the person-report PDF. Old export buttons (Settings, person page) unchanged |

## New numbers (backend, no migration)
`GET /v1/reports/savings`, `GET /v1/reports/spending`, `POST /v1/reports/export`,
`GET /v1/reports/download/{token}` — see `Backend/API_CONTRACT.md`. They use the same
`counting_transactions` + `finance` code as `/dashboard` (Home) and `/reports`, so totals match.
Self-transfers, loans and repayments never count. Demo mode has the same rules in
`src/api/mock/mockReports.ts`.
