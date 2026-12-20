> **Status note:** Historical (UI v3 text cut). The ⓘ tips it adds were later REMOVED (19 Dec 2026). Current status: `PROJECT_STATUS.md`.

# Text audit v3 — less text, plain examples

Owner request (19 Dec 2026): too much text on screens. Rules used: at most ONE short subtitle (≤10 words) or none; long explanations moved into the small ⓘ tip (≤2 short lines, en/te/hi); warnings and errors kept; a tiny grey example where a term needs it; Telugu and Hindi shortened by the same amount.

- Strings shortened or rewritten: **143** (English words 2304 → 1060, **54% fewer**).
- Strings removed: 590 (of which 588 were Shopping / Smart Cart). New strings: 66 (ⓘ tips in `src/i18n/parts/ui-tips.ts`, 3 languages each).
- 'How does this work?' pill + auto-opening sheets removed everywhere; every screen guide is now an ⓘ next to the title (≤ 2 lines, `tip.<guide key>`).
- The account chip (“All accounts ▾”) shows only with 2+ accounts (Home, Reports, Payments filters).

## Before → after (English; Telugu and Hindi changed with them)

| Key | Before | After |
|---|---|---|
| `acc.q.last4Hint` | You can skip this. It helps match bank messages. Never type the full account number. (15) | Optional. Last 4 digits only. (5) |
| `acc.q.openingHint` | You can skip this. Leave it empty if you don’t know. (11) | Optional. Leave empty if unsure. (5) |
| `accounts.noneBody` | Add your bank, wallet or cash so each payment can show where the money came from. (16) | Add your bank, wallet or cash. (6) |
| `acct.noneBody` | When you add or change a payment, pick this account. Then you will see the money go up and down here. (21) | No payments here yet. (4) |
| `acct.sub` | See how the money in this account went up and down. (11) | How this account’s money moved. (5) |
| `aiset.switchSub` | Only when you ask, a few hidden-away numbers go to Google’s AI (Gemini). (13) | Sent only when you ask. (5) |
| `auth.createSub` | Three short steps. Then we email you a 6-number code to check it’s you. (14) | 3 short steps, then a code by email. (8) |
| `auth.resetSub` | Type your account email. If we know it, we will send you a 6-number code. (15) | Type your email. We send a 6-number code. (8) |
| `auth.signInSub` | Sign in to see all your money in one place. (10) | Your money, in one place. (5) |
| `auth.waking` | Connecting… the first sign-in after a while can take up to a minute. (13) | Connecting… the first time can take a minute. (8) |
| `bank.balanceNote` | This is the balance your bank wrote in its last SMS. It is not a live balance. (17) | From the bank’s last SMS. Not live. (7) |
| `bank.noneBody` | When your bank sends an SMS about a payment, the account will show here. (14) | Bank SMS accounts show up here. (6) |
| `bank.sub` | Bank accounts MoneyTrack found from your bank SMS. Turn tracking on or off for each one. (16) | Accounts found from your bank SMS. (6) |
| `cons.sub` | Things you said yes to. You can switch any of them off. (12) | Things you said yes to. (5) |
| `consents.footer` | When you switch one off, it stops from now on. Older records stay until you delete them. (17) | Switching off stops it from now on. (7) |
| `contacts.hint` | Only the name and number you choose are used. Your address book is never uploaded. (15) | Only the name and number you pick are used. (9) |
| `data.exportBody` | One file with all your accounts, people, payments, loans, spending limits, goals and history. (14) | One file with all your records. (6) |
| `data.sub` | Save a copy of everything, move it to a new account, or delete your account. (15) | Save a copy, or delete your account. (7) |
| `detail.mergeSub` | Tap the copy. It is joined into this one and not counted again. You can undo. (16) | Tap the copy. It joins this one. You can undo. (10) |
| `grp.home.privacy` | Your payments stay private unless you share them. Others see the amount, type of spending and date — never your note, unless you choose. (24) | Others see amount, type and date. Never your note. (9) |
| `grp.inv.sub` | They can join from the link, even before they get the app. (12) | They can join from the link. (6) |
| `grp.join.privacy` | People in a group see the costs and pay-backs added to it. Your own payments stay private unless you share them. (21) | Group members see the group’s costs only. (7) |
| `grp.ledger.body` | This makes a small group of just you and {name}. You both add shared costs and see who needs to pay whom. {name} joins only if they accept your invite. (30) | A small group of you and {name}. {name} joins when they accept. (12) |
| `grp.ledger.note` | Your own payments with them are not shared. Only what you add to this group is seen by both of you. (21) | Your own payments with them stay private. (7) |
| `grp.list.noneBody` | Make a group to share the costs of a trip, your flat or your home. Friends don’t need the app — just type their names. (25) | Share costs of a trip or flat. Friends don’t need the app. (12) |
| `grp.new.budgetNote` | Family members see only what each person chooses to share: amount, type of spending and date. Notes stay private. (19) | Members see only what each person shares. (7) |
| `grp.new.typeHint` | Tap one. “Family / home” also lets you keep a monthly home budget. (13) | Tap one. (2) |
| `grp.new.whoHint` | You are added by yourself. Tap names, or type a new name. You can skip this. (16) | You are added. Tap or type names (optional). (8) |
| `grp.page.sub` | Shared costs in this group, and who needs to pay whom. (11) | Shared costs and who pays whom. (6) |
| `health.howBody` | The number starts at 100 and loses points for each kind of problem (only up to a limit for each kind). Spending without a type and payments without a note count by how many of all your payments they are. (40) | Starts at 100. Each kind of problem takes a few points off. (12) |
| `health.sub` | A number out of 100 that shows how complete your payment records are. (13) | How complete your records are. (5) |
| `help.sub` | Answers to common questions, and a way to write to us. (11) | Answers, and write to us. (5) |
| `home.demoNote` | You are looking at example data. Sign in from Settings to keep your own money records. (16) | This is example data. Sign in to use your own. (10) |
| `import.checkHint` | Tap a payment to leave it out or put it back. Then tap Save. (14) | Tap a payment to skip it. Then Save. (8) |
| `import.doneNote` | These payments don't say what they were for yet. Tap below to add that, so your people and spending limits stay right. (22) | Add a reason to these so your lists stay right. (10) |
| `import.how2` | Open it, select all, copy, and paste in the box below. The first line must have the column names. (19) | Open it, copy all, paste below. Line 1 = column names. (11) |
| `import.how3` | Next you check the columns and every payment. Nothing is saved until you tap Save. (15) | Next you check them. Nothing is saved until Save. (9) |
| `import.mapIntro` | We guessed which column in your file holds what. Tap a line to change it. (15) | We guessed the columns. Tap a line to change. (9) |
| `import.pickHint` | A CSV or PDF file from your bank, up to 5 MB. If the PDF has a password, we will ask for it. (23) | CSV or PDF, up to 5 MB. (7) |
| `import.previewNote` | Lines we can't read are left out. Payments that look like ones you already have are left out too — tap one to add it anyway. (26) | Unreadable lines and likely copies are left out. Tap one to add it. (13) |
| `import.privacyBody` | We only read dates, amounts, names and reference numbers. Account numbers in the file are not kept. (17) | We keep dates, amounts and names. Not account numbers. (9) |
| `import.sub` | Bring many old payments into the app at once, from your bank's file. (13) | Add many old payments from a bank file. (8) |
| `ins.ef.sub` | Money kept aside for bad days, like a job loss or a hospital bill. (14) | Money kept aside for bad days. (6) |
| `ins.fc.legend` | Gold bar = money left that day. ⚠ Amber bar = a bill is due that day. Red bar below the line = no money left. (26) | Green bar: money left. Amber: a bill is due. Red: no money. (12) |
| `ins.fc.sub` | See if your money lasts until month end or your next salary. (12) | Will your money last? (4) |
| `ins.lk.sub` | Small payments you make again and again. Decide which ones you can stop. (13) | Small spends that repeat. (4) |
| `ins.nw.sub` | What you own minus what you owe (this is called your net worth). (13) | What you own minus what you owe. (7) |
| `ins.ps.learnedHelp` | When you pick a type of spending for a payment, we remember it for that payee and suggest it next time. Remove anything that is wrong. (26) | We remember the type you pick for each payee. Remove wrong ones. (12) |
| `ins.ps.sub` | Tell us when your salary comes, so plans can count from salary to salary. (14) | The day your salary comes. (5) |
| `ins.sb.explain` | We look for the same payee, about the same amount (±10%), paid every week, month or year, at least 3 times. Nothing is added until you say yes. (28) | Same payee, similar amount, repeated 3+ times. Nothing is added until you say yes. (14) |
| `ins.sb.sub` | Payments that happen again and again. Add them to your bills so you get reminded. (15) | Payments that repeat. Add them to your bills. (8) |
| `ins.ud.foot` | EMI amounts left are guesses (EMIs left × EMI amount, so interest is included). Money you owe people comes from what you wrote down in People. (26) | EMIs left are a guess. “You owe” comes from People. (10) |
| `ins.ud.sub` | EMIs, card bills, other bills and money you owe, with their dates. (12) | Bills and dues, with dates. (5) |
| `ins.yr.chartNote` | Each bar is what you spent in that month. The gold bar is the month you spent most. (18) | Each bar is one month’s spending. (6) |
| `ins.yr.foot` | Only confirmed payments. Moving money between your own accounts, loans, investments and credit card bills are not counted as spending. (20) | Only confirmed payments. Moves between your own accounts are not spending. (11) |
| `lock.forgotBody` | To keep your money safe, we will sign you out. Sign in again to get back in — your data stays safe on our server. You can make a new PIN in Settings. (33) | We will sign you out for safety. Sign in again, then make a new PIN. (15) |
| `lock.forgotBodyNoSession` | The lock will be turned off. You can make a new PIN in Settings. (14) | The lock turns off. Make a new PIN in Settings. (10) |
| `media.emptyTx` | No bill photo or voice note yet. Take a photo of the bill, or say what it was for. (19) | No bill photo or voice note yet. (7) |
| `media.receipt.addSub` | We read it on your phone. The photo's location is removed. (11) | Read on your phone. Location removed. (6) |
| `media.voice.privacy` | Voice notes are locked safely on our server. Speaking to type uses your phone's own speech service. (17) | Voice notes are stored locked, only for you. (8) |
| `media.voice.subtitle` | Speak for up to 60 seconds. Say who it was with and why. (13) | Speak up to 60 seconds. (5) |
| `mn.sub` | Money people owe you, money you owe, and your regular payments. (11) | Money to receive, to pay, and regular bills. (8) |
| `na.entrySub` | Say who a payment was with, or what it was for (11) | Say who it was with, or why (7) |
| `nc.empty.body` | When a payment comes in or something needs you, it shows here. (12) | New payments show up here. (5) |
| `notif.body` | When a payment message comes on your phone, MoneyTrack writes it down. You only add who and why. You can always add payments yourself too. (25) | MoneyTrack notes payment messages. You add who and why. (9) |
| `notif.sub` | Let the app read payment messages, and choose which reminders you get. (12) | Payment messages and reminders. (4) |
| `notifSettings.explain` | The app reads payment messages from PhonePe, Google Pay, Paytm and bank apps to note the amount, who and when. It never reads OTPs, PINs or passwords. (27) | Reads payment messages for amount, who and when. Never OTPs or PINs. (12) |
| `notifSettings.paymentPromptSub` | Right after a payment — tap to add what it was for (12) | Tap to say what it was for (7) |
| `people.groupsSub` | Share costs with family or friends and see who owes whom. (11) | Share costs with friends or family. (6) |
| `people.new.payHint` | This helps us link their payments by themselves. You can skip this step. (13) | Optional. Helps match their payments. (5) |
| `people.noneBody` | People show up here when you add payments with them. You can also add someone now. (16) | Add someone to start. (4) |
| `people.onlyLoans` | Only money you lent or borrowed counts here. Normal payments to someone are not counted as owed. (17) | Only lent or borrowed money counts as owed. (8) |
| `people.sub` | See who owes you money and whom you owe. (9) | Who owes you, and whom you owe. (7) |
| `person.aliasesHint` | When a payment message shows one of these, we link it to this person. (14) | We link payments showing these to this person. (8) |
| `person.diffWhy` | It includes dinners, gifts and shared costs. Only money lent or borrowed (below) is owed. (15) | Includes dinners and gifts. Only loans are owed. (8) |
| `person.loansNone` | Nothing lent or borrowed. When you add a payment, choose “I lent money” to keep track of it. (18) | No loans. Choose “I lent money” when adding a payment. (10) |
| `person.unsorted` | {amount} in {n} payments has no reason yet. Open those payments and add a reason to keep this right. (19) | {amount} in {n} payments has no reason yet. (8) |
| `phone.sub` | Type your number. We will send a code to it by text message. (13) | We text a code to this number. (7) |
| `phones.sub` | Phones signed in to this account, and which one reads payment messages. (12) | Phones signed in to your account. (6) |
| `plan.b.note` | Only finished payments count. Money lent, borrowed, paid back or moved between your own accounts is not counted. (18) | Only finished payments count. (4) |
| `plan.b.q.warnHint` | We warn you when this much of the limit is used. (11) | We warn you at this much used. (7) |
| `plan.b.rollSub` | Money you did not spend is added to the next limit. (11) | Unspent money moves to next month. (6) |
| `plan.b.sub` | A limit warns you before you spend too much on something. (11) | We warn you before you overspend. (6) |
| `plan.g.sub` | Give your savings a name and watch it grow. No money is moved. (13) | Name it and watch it grow. (6) |
| `plan.r.hintText` | Tap a bill to change it. Press and hold to pause it or start it again. (16) | Tap to change. Hold to pause. (6) |
| `plan.r.q.loanHint` | With these we can show how many EMIs are left and stop reminders after the last one. (17) | Shows how many EMIs are left. (6) |
| `plan.r.sub` | Rent, loan instalments (EMI), card bills and subscriptions that come again and again. (13) | Rent, EMI, card bills, plans. (5) |
| `plan.rf.sub` | Refunds you are waiting for. Mark each one when the money comes back. (13) | Money you are waiting to get back. (7) |
| `plan.rp.caption` | Only finished payments. Money lent, borrowed, paid back or moved between your own accounts is not counted. (17) | Only finished payments count. (4) |
| `plan.s.sub` | How much you can spend each day until the month ends, after keeping money aside. (15) | How much you can spend each day. (7) |
| `plan.s.zero` | Your bills and plans are more than the money you have. Try saving less or keeping less aside this month. (20) | Bills are more than your money. Keep less aside. (9) |
| `plan.sub` | Set spending limits, save for things and see which bills are coming. (12) | Limits, goals and bills. (4) |
| `privacy.yours` | Your data is yours. You can save a copy or delete your account any time in Settings. (17) | Your data is yours. Save or delete it in Settings. (10) |
| `recon.howBody` | We match by reference number first, then the same amount and direction on the same day. Only payments that went through are compared. (23) | We match by reference, then amount and day. (8) |
| `recon.sub` | See what is on the bank statement but not in the app, and the other way round. (17) | Bank statement vs your records. (5) |
| `recovery.lostPhoneBody` | Sign in on another phone, open "Your phones" and remove the lost one. It is signed out and can no longer add payments to your account. (26) | Sign in on another phone, open “Your phones”, remove the lost one. (12) |
| `recovery.notBank` | A code on your mobile number only shows you have that SIM today. It does not prove you own a bank account. (22) | A code to your number does not prove you own a bank account. (13) |
| `recovery.passwordBody` | On the sign-in screen tap "Forgot password". We email a code to any email on your account. Type it and choose a new password. (24) | Tap “Forgot password”. We email a code. Type it, set a new password. (13) |
| `recovery.phoneBody` | Phone companies sometimes give an old number to a new person. So if your account also has Google or an email, we ask you to confirm one of those too, not just the number. (34) | Old numbers can go to new people, so we also ask for Google or email. (15) |
| `recovery.sub` | How to get back into your account if you lose a phone, a password or an email. (17) | If you lose a phone or password. (7) |
| `recovery.waitBody` | Sign in with your mobile number and tap "I can't use any of these". After a 7-day wait, the number alone opens your account. If you sign in with Google or email during the wait, it is cancelled. We email a warning too. (43) | Tap “I can’t use any of these”. After 7 days the number opens your account. Signing in another way cancels it. (21) |
| `recovery.waysBody` | Your account can open with Google, an email or a mobile number. Keep at least two. If you lose one, the other still opens the same account with all your money records. (32) | Keep two or more ways to sign in. Lose one, use the other. (13) |
| `rep.b.noneBody` | Set one for everything, or one for a type like food. (11) | Example: Food ₹5,000 a month. (5) |
| `rep.b.note` | Limits are counted for the current month. (7) | Counted for this month. (4) |
| `rep.b.sub` | We warn you before you spend too much. (8) | Example: Food limit ₹5,000 a month. (6) |
| `rep.dl.demo` | This is sample data, so nothing can be downloaded. With your own account the report opens here. (17) | Sample data can’t be downloaded. (5) |
| `rep.dl.hint` | Save a PDF or a file to keep or share (10) | PDF or file to keep or share (7) |
| `rep.g.noneBody` | Pick something to save for, like a phone or a trip. (11) | Example: a phone or a trip. (6) |
| `rep.s.banksHint` | Copied from your bank’s message. It is not live, so it may be old. (14) | From your bank’s last message. May be old. (8) |
| `rep.s.expectedHint` | People have to pay you back. It is not in “Left over”. (12) | People still owe you. Not in “Left over”. (8) |
| `rep.s.leftSub` | Money you got minus money you spent (7) | Example: got ₹5,000, paid ₹3,000 → left ₹2,000 (8) |
| `rep.s.monthsSub` | The last 6 months. (4) | Last 6 months. (3) |
| `rep.s.noBanks` | No bank message with a balance yet. (7) | No bank balance yet. (4) |
| `rep.s.pctNone` | No money came in on these dates, so there is no percent yet. (13) | No money came in, so no percent. (7) |
| `rep.s.savedHint` | Money you wrote down as saved. (6) | Money you noted as saved. (5) |
| `rep.w.noneBody` | Try other dates or all accounts. (6) | Try other dates. (3) |
| `review.intro.duplicates` | These look like the same payment written down twice. Join them, or keep both. (14) | Same payment twice? Join them, or keep both. (8) |
| `review.intro.missing` | These payments don't say what they were for. Pick a type of spending for them. (15) | Pick what these were for. (5) |
| `review.intro.person` | We couldn't tell who these payments were with. Tell us once and we will remember. (15) | Tell us who. We will remember. (6) |
| `review.intro.refunds` | You were waiting for this money to come back. Tell us if it came. (14) | Did this money come back? (5) |
| `review.st.intro` | Each bank statement you added is checked against your payments. Tap one to see the differences. (16) | Tap a statement to see differences. (6) |
| `review.sub` | Some payments need a quick look. Fix them here so your lists stay right. (14) | Payments that need a quick look. (6) |
| `review.transfers.intro` | Moving money between your own accounts, adding money to a wallet or paying your card bill is not spending. Nothing changes until you say yes. (25) | Moving money between your own accounts is not spending. Say yes to confirm. (13) |
| `sec.sub` | Ask for a PIN or fingerprint so only you can open the app. (13) | Lock the app with a PIN or fingerprint. (8) |
| `security.hideRecentsSub` | Shows a blank picture in the recent apps list and blocks screenshots (12) | Blank in recent apps, no screenshots (6) |
| `settings.captureOffSub` | Tap to allow — we read only UPI and bank messages (11) | Tap to allow reading bank messages (6) |
| `settings.lockOffSub` | Off · tap to ask for a PIN when the app opens (12) | Off · tap to set a PIN (7) |
| `settings.privacyModeSub` | Shows ₹ •••• instead of amounts — useful when people are around (12) | Shows ₹ •••• instead of amounts (6) |
| `setup.btnHint` | A few phone screens will open. Tap Allow on each one. (11) | Tap Allow on each phone screen. (6) |
| `setup.mic` | The microphone for Maya is asked the first time you talk to Maya. (13) | Maya asks for the microphone when you first talk. (9) |
| `setup.restrictedBody` | This happens when an app is not installed from the Play Store. Open App info, tap the ⋮ menu, choose “Allow restricted settings”, then come back and try again. (29) | Open App info › ⋮ menu › “Allow restricted settings”, then try again. (13) |
| `setup.sub` | Turn on 4 things once. Then MoneyTrack notes your payments for you. (12) | One tap turns on tracking. (5) |
| `setup.why1` | MoneyTrack reads bank messages and payment alerts on your phone to note your payments for you. (16) | MoneyTrack reads bank messages to note payments for you. (9) |
| `setup.why2` | It never reads personal chats or OTP codes. Your messages stay safe. (12) | Personal chats and OTPs are never read. (7) |
| `signin.sub` | Change your name or password, and see how you sign in. (11) | Your name, password and sign-in. (5) |
| `src.sub` | We saw this payment in more than one place and joined them into one. (14) | Seen in more than one place, joined into one. (9) |
| `track.batteryWhy` | This is your choice. Allowing it uses very little battery: MoneyTrack only wakes up when a message arrives. (18) | Uses very little battery. (4) |
| `track.privacy` | MoneyTrack never keeps the full text of your messages. OTP messages and personal chats are skipped without reading. (18) | We never keep your message text. OTPs are skipped. (9) |
| `track.sub` | Check that MoneyTrack can read your bank and payment messages, and fix it in one tap. (16) | Is MoneyTrack reading your payments? (5) |
| `vault.autoDeleteSub` | Old files are deleted by themselves after this time. This also applies to the files you already have. (18) | Old files are deleted by themselves. (6) |
| `vault.privacy` | 🔒 Files are locked safely on our server and open only for you. Bills and speech are read on your phone. (21) | 🔒 Files are locked and open only for you. (9) |
| `vault.sub` | Every bill photo and voice note you added to a payment, in one place. (14) | All your bill photos and voice notes. (7) |
| `ways.addSub` | Choose what to add. We will check that it is yours. (11) | Choose what to add. (4) |

## Removed strings

`rep.sub`, `tx.sub`

Shopping / Smart Cart strings removed: 588 (`cart.*`, `shop*`, `tab.shopping`, `h3.act.shop`, `up.s.*`).
