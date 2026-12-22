# Real-user audit (v6, December 2026)

How it was done: the whole app was rendered in jest with the app harness (`testUtils/appHarness`, demo mode, mock API). Each flow was walked the way a person uses it. Every check is now a permanent test, so a regression fails CI:

| Test file | What it covers |
|---|---|
| `__tests__/realUserSweep.test.tsx` | Every route in `SCREENS` opens in en (dark), te (light) and hi (dark). Checks: the screen really opens; no "This page could not open"; no "Couldn't load / Try again"; no `undefined`/`NaN`/`null`/`[object Object]`/`Infinity`; no raw i18n key in any Text, accessibility label, hint or placeholder. Every demo payment, person and group page is opened the same way in en and te. A unit check confirms the raw-key pattern. |
| `__tests__/realUserFlows.test.tsx` | Step-by-step flows (listed below). |
| `__tests__/realUserOnboarding.test.tsx` | Welcome → sign in → back, in en/te/hi. Banks you use: search → pick → Continue → finish. |
| `__tests__/realUserOverflow.test.tsx` | A 40-letter name and ₹12,34,56,789 on Home, All payments, Payment, People, Person, Dues and Reports. Every label that shows only the name or only the amount has `numberOfLines` or `adjustsFontSizeToFit`. |
| `__tests__/realUserTaps.test.tsx`, `realUserTaps2.test.tsx` | On 12 main screens, every button is tapped once, each time on a fresh screen. Checks: no crash, no raw key, no `undefined`/`NaN`. |
| `__tests__/tabToolbar.test.tsx` | The single tab-top pattern on all four tabs. |

The raw-key check uses `^[a-z]…(\.[a-zA-Z0-9]+)*\.[a-zA-Z]…$`, kept in `testUtils/rawKeys.ts`. It is stricter than `/^[a-z0-9]+\.[a-zA-Z0-9.]+$/`, so it does not flag "1.5", "v1.2" or e-mail addresses. It does catch `ui.month.12`.

## Flows → result → fixes

| Flow | Result | Fix |
|---|---|---|
| Onboarding: welcome → sign in → back; banks search/pick/continue | OK in en/te/hi | — |
| Home: month ‹ ›, eye, quick tiles, to-answer banner | OK | Month switcher and eye moved to the tab toolbar. › also refuses a future month in code, not only through `disabled` |
| Add payment (₹250 cash, no person → note → today → skip account → save → Done) | OK; saved as ₹250 out | — |
| Add payment with a prefilled person | OK; person step skipped | — |
| Payment page: rename sheet, what-for chip + Save, More → split / delete | OK | — |
| People: filters, search with no match, add person, duplicate banner → merge | OK | Duplicate add removed: the FAB sat inside the scroll view, so it scrolled away with the list. "+" is now in the toolbar |
| Person page: Add due → To get, More | OK | Month headers and day headers are now translated |
| Dues: add "to receive" with a new name → saved | OK | — |
| Groups: "+" → 4-step create → Open group → Add expense | OK | "+" in the toolbar starts a group. The empty state keeps a big "New group" button |
| Reports: both tabs, every More tool (10) opens | OK | Save/Spent switch moved to the toolbar. Month names are translated |
| Maya: typed question → answer bubble → New chat clears | OK | Toolbar: new chat + Maya settings (new) |
| Settings: every row opens; sign-out asks first; Appearance te/hi/en | OK | — |
| Notification centre (mark all), Needs-answer | OK | — |
| Dark mode, Telugu, Hindi on every screen | No crash, no raw keys | English day and month words fixed (see bugs) |
| Long name / huge amount | OK | Day total on All payments is limited to one line |

## Bugs found and fixed

1. **Inconsistent tab tops.** People, Reports and Maya each drew a different big title, and buttons sat on a separate row. Now every tab has the app bar plus one toolbar: the tab's switch on the left, round icon buttons on the right, and no title (`Screen` `toolbarLeft` + `right`).
2. **Duplicate "Add person"** (toolbar-less FAB plus the empty-state button). Also, the FAB was absolutely positioned inside the ScrollView, so it scrolled with the content. It is replaced by one toolbar "+".
3. **Telugu/Hindi showed English "Today" / "Yesterday" / "Fri, 11 Dec"** on All payments, person timelines and Home date groups. Fixed with the new `localDayHeading`.
4. **Person page month headers in English** ("November 2026"). They now use `monthName(t, …)`.
5. **People list "last paid" dates in English** ("18 Dec") in te/hi. Fixed with the new `localDate`.
6. **Reports month names in English** in te/hi: the date filter label, the "Spent" month header, and the Savings month rows and their accessibility labels.
7. **All payments day total could wrap under the day heading.** It is now one line.
8. **Home ›** relied only on `disabled` to stop it from moving into a future month. It is now also guarded in code.

## Not fixed (out of scope / data)

- Insight sentences (Health, Forecast, Compare, Money leaks, Annual summary, Net worth, Emergency fund) arrive as English text from the server. Translating them needs `Backend/` changes.
- Category names, merchant names and bank names are user or server data, so they are not translated.
- Full dates with a year ("22 Dec 2026", "21 Dec 2026, 8:34 PM") and the short month grid in the period picker still use English month abbreviations.
- The confirm step of Add payment shows the category in English ("Food & Dining"). It is the server's category name.

## Not verified on a device

- The toolbar's height and spacing on small phones (320 dp) and with large system font. In the toolbar, the segmented controls are 52 dp tall.
- The Maya settings button opening on top of the Maya tab with the keyboard open.
- TalkBack reading the Home eye as a switch (`IconButton` now accepts `accessibilityRole="switch"`).
- Telugu month names fitting the 64 dp column on Reports → Savings (`adjustsFontSizeToFit`).
