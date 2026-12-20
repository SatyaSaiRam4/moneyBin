> **Status note:** Historical (People v5 before → after). Current status: `PROJECT_STATUS.md`.

# People v5: before → after

Rule: nothing is deleted. Rare things moved under **More**; old routes still open (aliases).

## Person page (`PersonDetail`)
| Before | After |
|---|---|
| Chat bubbles, only this person's *linked* payments, last 100, fixed ranges (all/30d/90d/year) | ONE merged list across PhonePe, Google Pay, Paytm, bank SMS, cash, imports; merged duplicates once; paged (40 at a time, "Show more" / scroll) |
| No months | Period chips `This month · Last month · This year · All` + month/year picker; YEAR → MONTH (pinned header with `Got · Paid · Net`) → day |
| No filter / search | `All · Got · Paid` + search by amount (rupees) / note / purpose |
| 4 emoji tiles + Activity/Details tabs | Round icon actions: Add payment, Mark as paid back, Remind, Edit name, Merge, More |
| Rename = typed only | Edit name: type, or **Pick from contacts** (name + phone saved as a confirmed identity; old name kept as alias) |
| Name tap only on People list | Tap a name on Home, Payments, payment detail → person page. A raw name with no person opens a **draft page** with one button **Add to People** (creates the person, links every payment with that name/UPI id, saves the identities) |
| Header: avatar + sentence + 3 buttons | Avatar, name (tap = rename), ONE sentence (`Munawar will give you ₹500` / `You will give Munawar ₹200` / `All clear`), `Got ₹ · Paid ₹` for the period |
| Details tab (loans, totals-by-range, kinds, names, accuracy, profile, share, export, merge, delete) | Under **More → Details**: loans, by-kind, saved names, accuracy, payment details, groups, paid-back history, share page. **More** also has Export and Delete. The "totals by range" card and the red "difference is not a loan" warning card are gone (the period `Got · Paid` line replaces them). |

## Wording (en / te / hi)
`They owe me` → **To get** · `I owe` → **To give** · "Who owes" → **Dues** · Money title → **Dues**, tabs **To get / To give** ·
repayment → **paid back** · obligation / settle / ledger never shown · People rows: amount + tiny `to get` / `to give`.
Applied in: People, person page, Money, Home action, Reports hint, Maya chips and spoken replies, alerts, loan notes, shared page text,
person export (CSV/PDF), groups totals, tips. Net-worth screens keep "own and owe" (accounting maths, hidden under Reports → More tools).

## Regular payments
Before: Money → Regular tab → 3 buttons (Bills & EMIs / Subscriptions / Coming up) + 3 screens.
After: ONE list `Regular payments` (bills, EMIs, subscriptions; chips All / Bills / EMIs / Subscriptions; next-30-days total;
"Found in your payments" suggestions; add / change / pause by long-press; loan dues from People appear too).
Entry points: **To give** → Regular payments, **Reports → More tools → Regular payments**.
Aliases: `Recurring`, `UpcomingDues`, `Subscriptions` (opens the Subscriptions chip) → the same screen. Old screen code kept, unreferenced.

## Groups
Only inside People (People | Groups switch, "Share costs with…" on a person page, join link). No other entry point exists.
List decluttered: one primary button `New group`, a text link `Join with a link`, emoji removed, totals `To get / To give`.

## Advanced tools
SIP / wealth / net worth / emergency fund / cash-flow forecast / compare / annual / leaks / safe-to-spend / refunds / rules are reachable
ONLY from **Reports → More tools** (a plain icon list). The old `Plan` screen is not linked from anywhere. Nothing deleted.

## Money (Dues)
Two tabs (To get / To give). Rows: avatar, name, one muted line, amount at the right. The empty-state, buttons and sheet text shortened.
Regular tab removed (its content is the Regular payments screen; `Money {tab:'regular'}` still opens it).

## Icons
New drawn glyphs: contact, bank, phone, calendar, receipt, arrowIn, arrowOut, merge, edit, share. Empty states draw an icon instead of an emoji.

## Backend
`GET /v1/persons/{id}/transactions?from&to&direction&q&cursor&limit` → items + `months` + `totals` (see `Backend/API_CONTRACT.md`, "Person timeline").
