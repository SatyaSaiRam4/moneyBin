# Maya capability matrix

What Maya can do for each part of MoneyTrack, how, and what protects the user. Status words: **works** = implemented and covered by automated tests (not yet tried on a phone); **model** = only through Gemini (needs the `ai` consent, counts toward the daily limit); **phone** = answered on the phone with no network; **not yet** = not built. Nothing here has been verified on a real device or with a real Gemini key.

Languages: all rows work in English, Telugu and Hindi, in native script or English letters, and mixed (the parser and the templates are tested in all three; see docs/MAYA.md §8). "Confirm" = a card with Yes / No / Change; Maya never saves without a tap (or a safe voice "yes", MAYA.md §10) and never sends money.

Permissions: **mic** = Android `RECORD_AUDIO` (only for speaking; typing always works). **Account** = signed in. **AI consent** = the `ai` consent, needed only when a turn goes to Gemini. Everything else needs no extra permission.

| Feature (screen) | Navigate (examples) | Read-only questions | Changes (all need confirm) | Offline | Permissions |
|---|---|---|---|---|---|
| **Home** | "open home" · "home le chalo" · "होम खोलो" (phone) | today / yesterday / this month spending: "how much did I spend today" (**phone → server**, no model) | – | navigate: phone | – |
| **Payments (Transactions)** | "show payments" · "payments chupinchu" · "लेनदेन दिखाओ" (phone) | list or total by date (today … this year, "Dec 12", "last Tuesday", "last 7 days"), by bank ("union", "yoona"), by app (PhonePe, GPay, Paytm), by direction, by category, by person: "show Union Bank payments this month", "gpay se is mahine kitna kharcha" (**works**, no model) | add cash: "I paid 200 cash for vegetables" (phone if no person; else server). Delete: "delete the last payment" / "delete the 500 payment". Correct: "change the last payment to 600" / "change it to 600" / category. Link person: "link the last payment to Sagar". All **works**. | add cash with no person: phone, queued until online. The rest needs internet | – |
| **Payment detail** | – ("Ask Maya about this payment" button opens Maya with that payment) | "who is this from", "what was it for" (**model**, with the payment as context) | link person, correct, delete (as above) | no | – |
| **Review / unknown payments** | "open review" (phone) | "which payments need review" (phone → server list) · "who is this unknown payment from" · "review pending payments" starts the one-by-one walkthrough (phone) | each answer in the walkthrough is applied to the payment asked about (existing flow) | walkthrough: phone (answers sync later) | – |
| **People** | "open people" · "लोग खोलो" (phone) | "how much did I send Sagar", "how much did Ravi give me", "Sagar history", "Sagar ki history dikhao" (**works**; Sagar / సాగర్ / सागर all match; two Rameshes → "which one?") | add person: "add Kiran as a new person"; link payment to person | no | – |
| **Money (to receive / to pay)** | "open dues" (phone) | "who owes me", "whom do I owe", "what is overdue", "dues this week", "naku evaru baaki" (**works**) | create: "Sagar owes me 2000 by Friday", "I owe Priya 800". Repayment: "Sagar returned 500", "maine Priya ko 300 wapas diye" (settles the oldest open amount first; refuses if the person has nothing open). **works** | no | – |
| **Reminders** | "remind me about dues" opens Upcoming dues (**works**) | – | sending reminders to other people: **not yet** | navigate: phone | – |
| **Reports** | "open reports", "generate a report", "download my report", "report banao" (phone: opens Reports; the app's own buttons do the download) | "where does my money go", "spending by category", "how much did I save this month", "compare November and December", "compare this month with last month" (**works**, no model) | – | navigate: phone | – |
| **Budgets · Goals · Safe to spend · Recurring · Forecast · Subscriptions · Plan** | "open budgets", "goals dikhao", "బడ్జెట్ చూపించు", "open recurring", "open forecast" (phone / server) | "how much is left in my budget", "what is my safe to spend" (**model**; tools `budgets`, `safe_to_spend`, `recurring` exist) | creating budgets or goals by voice: **not yet** | navigate: phone | – |
| **Accounts / Categories** | "open accounts", "open categories" (phone) | which bank an amount came into: filter by bank in the payments questions | add or edit accounts and categories by voice: **not yet** | navigate: phone | – |
| **Groups / split** | – (no Groups navigation yet) | "split 1200 among 4", "split 900 equally between Sagar and Ravi" (**works**: exact paise, shares add up to the total) | recording group expenses by voice: **not yet** | no | – |
| **Tracking (auto-capture of bank SMS)** | "is tracking working", "check sms tracking" → Tracking check screen (**works**) | – | switching tracking on or off by voice: **not yet** (needs the SMS permission screens) | navigate: phone | SMS permission is granted in the app, never by Maya |
| **Settings** | "open settings" · "సెట్టింగ్స్ తెరువు" (phone) | – | **language**: "change language to Telugu" / "hindi mein bolo" (phone). **privacy mode**: "privacy mode on", "hide my amounts" (phone) | phone | – |
| **Security (app lock, PIN, biometrics, account deletion, export, log out)** | "turn off app lock" → Maya refuses and opens Settings | – | **never by voice**: always done by the user on the authenticated screen | – | App lock / biometrics always apply |
| **Help & how-it-works** | "open help" (phone) | "how does privacy mode work", "explain reports", "tracking kaise kaam karta hai", "review ante enti" (**model**, 2 short sentences) | – | no | AI consent |
| **Vault (bills, receipts, voice notes)** | "show my receipts", "open vault" (phone) | – | – | navigate: phone | – |
| **Import** | "open import" (phone) | – | – | navigate: phone | – |
| **Notifications / alerts** | "open notifications" (server) | – | – | no | – |
| **Greeting · stop · cancel** | "hello", "namaste", "stop", "ruko", "cancel that" | – | cancels the waiting card | phone | – |
| **Money questions with no matching command** | – | anything else about the user's own data (**model**, tools only, evidence-checked) | proposals only | no | AI consent |

## Follow-ups (short context, server)
"what about yesterday?", "and last month?" (same question, new period) · "only Union Bank", "gpay only" (adds a filter) · "show me those" (lists the payments behind the last total) · "change it to 600" (replaces the waiting card with a new amount) · "cancel that" (cancels the waiting card) · "what about Ravi?" (after a person question). Context is the last answer's intent and filters, kept 15 minutes.

## Offline behaviour
(Enforced in code since the 20 Dec 2026 audit: `src/maya/offline.ts` → `offlineBlock`, called before any routed command runs. A command that needs the server answers "That needs internet. I will not guess…" instead of failing or guessing; tested in `__tests__/mayaOffline.test.ts`.)

The phone says plainly: *"You're offline. I can still help with some actions."* It can open screens, change language, switch privacy mode, greet, stop, and record a cash payment **with no person** (card + Yes; the save is queued until internet returns). Read-only information from the last sync may be shown only with the label *"Saved on your phone, as of 3:40 pm. It may be out of date."* Anything else says it needs internet and **does not guess**. The policy lives in `moneybin/src/maya/offline.ts` (tested); wiring the queue and the cached-answer label into the Maya screen is the voice builder's part and is **awaiting integration**.

## Not built (honest list)
Creating budgets / goals / accounts / categories by voice; group expense entry; switching tracking on or off; sending reminders to people; reading cached totals offline (policy and strings exist, no cache wired); streaming answers sentence by sentence (see docs/MAYA.md §4: possible over SSE with every sentence passing the amount check first, not built because the app has no streaming client yet).
