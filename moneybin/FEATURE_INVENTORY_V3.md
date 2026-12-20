> **Status note:** Historical (UI v3 tab layout). Shopping rows are obsolete: Shopping was REMOVED (19 Dec 2026); tabs are Home · People · Reports · Maya. Current status: `PROJECT_STATUS.md`.

# Feature inventory v3 — what moved, merged or removed (before → after)

Nothing that holds user data, an API method, a route or a feature was deleted. Screens were hidden
behind simpler ones or merged. Old tab names (`transactions`, `plan`, `settings`) still work in
`pushInTab` / `switchTab`, so every deep link (`moneytrack://…`, invite links, notification links)
and every old caller keeps working.

## Navigation
| Before | After |
|---|---|
| 5 tabs: Home · Payments · People · Plan · Settings (gold pill, floating bar) | 5 tabs: **Home · People · Shopping · Reports · Maya** (flat white bar, icon + word, accent colour for the active one) |
| Payments tab | Home → "See all" and the 🔍 icon → `Transactions` ("All payments"), pushed on Home |
| Plan tab (budgets, goals, forecast…) | **Reports** tab (`ReportsScreen`, a temporary hub that links to Plan, the old report list, Forecast, Bills coming up, Health, Check new payments) — the Reports builder replaces it; `Plan` and all its sub-screens are unchanged routes |
| Settings tab | Your picture (left of the app bar on every tab) → `Settings`, pushed |
| Smart Cart card on Home, `SmartCart` pushed | **Shopping** tab root = `SmartCart`; Home keeps a "Scan & shop" quick action |
| Maya as pushed route from Home tile | **Maya** tab root; `push('Maya')` / `Ask` jump to the tab |
| Old route `Reports` (category report list) | route `ReportsClassic` (same screen); `Reports` is now the tab's first screen |
| Header: `AppHeaderBar` (⚙️ Settings · MoneyTrack · 🔔 Alerts, big pills) | `AppBar` drawn by `Screen` on every tab's first screen: picture → Settings, title, 🔍 (when the screen has search), 🔔 with unread badge. `AppHeaderBar.tsx` is kept but no longer used |

## Home
| Before | After |
|---|---|
| Greeting, date, subtitle, "How does this work?" guide | Removed (title "MoneyTrack") |
| "You spent / received / left over" hero | One summary card: month switch ‹ ›, **Got / Paid / Left**, "All accounts ▾" chip (picks one bank account: totals and list filter to it) |
| Hide amounts pill | Small "🙈 Hide amounts" on the card (+ Settings → Privacy & lock) |
| Big "Add a payment" button | Quick action **Add payment** + floating "＋ Add payment" button |
| New bank account question card | Same card, shown only when a new account was found |
| Tiles: Shopping cart, Who owes, Where it went, Ask, All payments, Check payments | 4 quick actions: Add payment · Scan & shop (→ Shopping) · Who owes (→ People) · Ask Maya (→ Maya). Where it went → Reports tab. All payments → See all. Check payments → Settings → Bank accounts → More → "Check new payments" (also on Reports hub) |
| Budget alert banner, Budget ring card | Reports → Plan (budgets) |
| "Bills coming up", daily-spend chart, top categories | Reports hub (Bills coming up) / Reports builder's screens |
| Record checks: health score, to-review count, pending offline sync, last sync, tracking on/off | Reports → "Is my record complete?" (Health); tracking on/off → Settings → Set up tracking (+ Details). Pending-sync still shows as a badge on the payment row; the offline banner stays |
| Recent payments (flat card) | **Recent payments**, grouped by day (Today / Yesterday / date), max 15, "See all" |
| New: banner "N payments need your answer" (→ questions flow) | only when there are questions |

## Settings (WhatsApp-style: profile + 7 rows + Sign out)
| Before (one long screen) | After |
|---|---|
| Big "Change language" button + language sheet | Appearance → Language |
| Theme chips (Dark / Light) | Appearance → Light / Dark / **Match phone** (new `system` value; existing saved choices kept) |
| Hide amounts switch | Privacy & lock |
| Lock the app → `Security` | Privacy & lock |
| Reminders and quiet time → `NotificationSettings` | **Alerts**: four switches, Quiet time switch with from/to; More → "Kinds of alerts" (`NotificationTypes`) and "All alert settings" (`NotificationSettings`, unchanged) |
| Profile card, Account (name/password/sign-in), Your phones | Profile row at top (→ `Account`, or rename in sample mode); **Sign-in & phones** lists Name & password (`Account`), Ways to sign in (`SignInWays`), Your phones, Account recovery |
| Payment capture rows, "Is tracking working?" | **Set up tracking** (one button) with "Details: is tracking working?" at the bottom; row shows ✓ All on / Needs setup |
| Money: Accounts, My bank accounts, Types of spending, Bring in a statement, Check new payments | **Bank accounts** → "More money settings": Bank accounts and cash, Types of spending, Bring in a statement, Check new payments |
| Help, Report a missing payment, Send feedback | **Help & feedback** (one screen; the message type chips include "missing payment" and "feedback"; links from deep links `Help` + `type` still preselect) + "About this app" row |
| More: AI helper, What you allowed, Export CSV, Bill photos, Your data, About, Delete account | **Privacy & lock** (AI helper, What you allowed, Save as CSV, Bill photos, Your data, Delete my account); About → Help |
| Sign out (big button) | Plain red "Sign out" row at the bottom ("Close sample data" in demo) |
| "How does this work?" guide, subtitle | Removed |
| Dead `delete1` / `delete2` sheets (never opened; delete goes through Your data) | Removed |

## Set up tracking (new)
One screen, one big **Turn everything on**: alerts (POST_NOTIFICATIONS) → bank SMS (RECEIVE_SMS, "don't ask again" opens app info, "Restricted setting" help) → payment-notification access → battery. Auto-advances after each system screen, live ✓/○ checklist, Google-Play explanation (2 plain lines) above the button. Microphone for Maya is asked on first use of Maya (not here). Replaces the scattered prompts: onboarding "notification" step, the one-off POST_NOTIFICATIONS ask stays as a silent fallback in `NativeBridges`.

## Onboarding & sign-in
| Before (6 steps) | After (3 steps) |
|---|---|
| Welcome (tagline, sub, 3 points) | Welcome (3 short points + language chips) |
| Language step | Chips on Welcome; full list in Appearance |
| Login | Sign-in (Google / email; phone only if the server enables it); "How does this work?" guide removed |
| Privacy step (what we capture / never) | Two plain lines in Set up tracking; full list in Privacy & lock → What you allowed |
| Notification step | Set up tracking wizard (also after sign-in on a new phone) |
| "How do you want to start?" (add by hand / import / sample) | Removed: Add payment = FAB, Import = Bank accounts → More, sample data = small link "Try with sample data" on sign-in (goes straight to Home) |
| "Just looking?" demo card | Small link |

## Look
Gold "Noir & Champagne" and the Playfair serif are gone: white **Pearl** theme (default for new installs), restyled dark **Night**, one emerald accent, system sans-serif. Old colour names (`gold`, `goldLight`, `goldMuted`, `onGold`, `hairlineGold`) are kept as aliases of the accent so nothing breaks. Playfair font files removed from `android/app/src/main/assets/fonts`.
