# Feature inventory v6: screens (design builder D2)

Scope: People, Settings, Onboarding, Banks, Dues, Reports and the other secondary screens. Nothing was removed.

| Screen | Before | After |
|---|---|---|
| Banks you use (onboarding + Settings → Banks) | Every bank listed at once, with limits | Empty search shows NO list: search box, one hint line, and **Your banks** (chosen banks as rows with Out / In pills and a remove button; calm empty state with a bank tile when none). Type 1+ letters: matches by name or short name, at most 8 rows, "Keep typing to narrow the list" if more. Choosing a bank keeps the search, adds it to Your banks. Skip / Continue, "Missed a payment? Add it", Verified / RBI badges unchanged. |
| Dues (`Money`) | Flat totals, "Money to receive" button at the bottom, no explanation | Compact "How this works" card at the top (once; "Got it" hides it via `seenGuides: dues-explainer`), a tiny "How this works" row (opens the same text in a sheet), summary card with green (To get) / red (To give) tile, primary **Add due** button right under it, each row tagged To get / To give with the source ("added by you" / "from Maya" / "from a loan payment"). |
| People tab | One grey stats strip, amount on the right | Two tone cards (To get green, To give red) that open Dues, one-line "A due is added by you or by Maya, never from an SMS", rows: avatar, name, grey "Got ₹500 · 12 Dec", and a coloured tag "To get ₹X" / "To give ₹X". Add person button, search, filters unchanged. |
| Person page | Plain hero | Header card: name, sentence, To get / To give tone tiles, **Add due** (asks To get or To give, person preselected), "How this works"; action bar, filters, year → month → day timeline now uses the shared `TxnRow`. Old-server fallbacks and crash guards untouched. |
| Settings | One flat list, same tile colour | Sections (Tracking and banks / Maya and look / Safety and account / Help), tinted tiles per meaning: tracking teal, banks slate, alerts amber, Maya emerald, appearance violet, privacy rose, account blue, help gold. Profile card: avatar, name, masked email, "Primary account" tag. |
| Settings → Tracking | Intro paragraph + hero | One status card (Working green / Needs a permission amber) + the one Turn-on button + coverage rows with tones (SMS teal, apps violet, email blue, banks slate). |
| Reports → More tools | All rows one tile colour | Each tool has its own tone (regular amber, refunds teal, safe-to-spend green, fund rose, net worth blue, forecast violet, year gold, leaks red). |

Strings: `src/i18n/parts/ui-v6-screens.ts` (en / te / hi), registered last.
Tests: `__tests__/uiV6Screens.test.tsx`, `__tests__/bankCoverageScreens.test.tsx`.

Notes
- A due's source is inferred (no source field on the API): loan / EMI category → "from a loan payment", has an origin payment → "from Maya", else "added by you".
- The Home quick action hint belongs to D1's `src/screens/home/**`; use `<DueSourceHint />` from `src/screens/people/DuesExplainer.tsx`.
- `src/components/Tag.tsx` and the extended `Tone` union in `Premium.tsx` are temporary shims for D1's versions.

## E2 pass: Dues list-first, required permissions, density (before → after)

| Screen | Before | After |
|---|---|---|
| Dues (To get / To give) | Big dismissible explainer card, big total card with "How this works", big centred "Add due" button, big empty state | ONE strip of two 48px chips ("To get ₹X" green, "To give ₹Y" red), one muted line with an "i" (opens the details sheet), the two tabs, then the LIST straight away. "+ Add due" is a 36px pill in the header (right) and the last row of the list. Empty = one muted row "No dues yet · Tell Maya “Ravi borrowed 500”". Gaps ≤ 12. |
| People tab | Two 112px summary cards, filter chips wrap | Same two-chip strip + one-line hint; filters in one scrollable row; rows 56px; banner "2 people look the same · Merge" (identical lowercase/space-collapsed names) opens the merge confirm (first person kept). |
| Person page, dues part | Two tone blocks + big soft button + link | Same two-chip strip, 44px "Add due", one info line. |
| Onboarding → Tracking | "Turn everything on" hero, Continue always on, "Do this later" | Alerts, SMS and notification access are REQUIRED (tag "Required", one plain reason, "Allow" → after a refusal "Open settings", re-checked on return). Keep-running is "Optional". Continue disabled until every required one is on. No "later". Demo (sample data) never reaches this step. Settings → Tracking keeps the one-button view. |
| Banks you use | Illustrated empty block (~150px) | One 48px row: small bank icon + "No bank chosen yet". |
| Settings, Groups, Plan, Onboarding | Section gaps 24–32 | 12–16 |
