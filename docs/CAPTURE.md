# Automatic payment capture (Android)

MoneyTrack captures bank SMS in three layers (below): the live SMS broadcast, SMS-app notifications, and an inbox catch-up reader. Only **bank / commercial senders** are ever read. A bank SMS is captured from the notification your SMS app shows (Google Messages, Samsung Messages, AOSP Messaging, Motorola / OnePlus / Xiaomi messaging, Truecaller).

## Pipeline
1. **Listener** (`PaymentNotificationListener`, a `NotificationListenerService`). It is enabled by the user in *Settings › Notification access* and runs in its own service, even when the app UI is closed.
   - `CaptureSources` allowlist: UPI apps, bank apps and SMS apps. Any other package is dropped before anything is read.
   - Each source has a kind (`sms`, `upi_app`, `bank_app`), kept separate from the payment platform (`app_source`).
2. **Sender gate** (SMS apps only, `SmsSenders`). The notification **title** (sender) is read first.
   - Only commercial DLT headers continue: `AD-UNIONB`, `JM-UBOIIN`, `VM-SBIUPI`, `AX-HDFCBK-S`, short codes, and known bank headers.
   - Names, phone numbers and contacts are ignored **without reading the body**.
   - Bank headers map to a bank code from an extensible table.
3. **OTP classifier** (`OtpClassifier`).
   - It strips known warning footers ("Never Share OTP/PIN/CVV", "Do not share your OTP", "Not you? Call …").
   - It then rejects messages whose purpose is to deliver a code: a 4–8 digit code next to OTP / code / verification / password wording.
   - Requests, reminders, "will be debited" mandates and promos are not transactions.
4. **Parser** (`TxnParser` + per-bank `BankPatterns`, `PARSER_VERSION` 2.0.0). It extracts only what is in the text and never invents a field:
   - amount (`Rs:1.00`, `Rs.1.00/-`, `INR1.00`, `Rs 1,00,000.00`, `₹`) and direction (`unknown` allowed for bank SMS)
   - masked account suffix and bank
   - counterparty, UPI ID, reference / UTR
   - reported available balance (kept separate from the amount)
   - date/time (IST), status, channel and kind hint
5. **Encrypted queue** (`CaptureQueue`, EncryptedSharedPreferences). It holds parsed fields only, never raw text, and keeps them until the app uploads them.
   - The SMS `event_key` is a hash of header + body + day. The same SMS shown by two SMS apps, or re-posted, is queued once.
6. **JS drain** (`src/services/captureSync.ts`). The app uploads on start and on every return to the foreground.
   - Uploads go in batches of 100.
   - A rejected batch is retried one event at a time, so one bad event never blocks the queue.
   - Unsent events stay queued.
7. **Backend** `POST /v1/events/batch` does account matching, merge/enrichment, self-transfers and unsure events. See `Backend/API_CONTRACT.md` › Phase 1A. The dashboard refreshes after a sync that accepted or merged anything.

## Reliability
- `BootReceiver` (BOOT_COMPLETED, MY_PACKAGE_REPLACED) asks Android to rebind the listener when access is granted. The listener also requests a rebind when it is disconnected.
- **"Is tracking working?"** (Settings) shows:
  - notification access and whether the listener is connected
  - the last notification seen per source and the last capture
  - counts of skipped / not-understood messages and payments waiting
  - battery optimisation exemption, offered with a plain explanation and never forced
  - the default SMS app
  - It also has fix-it buttons.

## Privacy safeguards
- Raw notification text lives only in a local variable during parsing. It is never stored, logged or uploaded. Logs carry exception class names only.
- Personal conversations are never parsed (sender gate first).
- OTP messages are dropped.
- Diagnostics store timestamps and counts only.

## Google Play policy notes
- Notification listener access is a sensitive permission. The store listing and the in-app explanation must say plainly that it is used to record the user's own payments, on their request.
- `RECEIVE_SMS` and `READ_SMS` are restricted permissions: the SMS/Call Log permissions declaration is required, under the "SMS-based money management" core-functionality exception. The in-app explanation (Set up tracking › Bank messages) says plainly that only bank messages are read, to note the user's own payments.
- `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` can draw Play review. The app only offers the system dialog on a button press, falls back to the battery settings list, and works without it. If Play objects, remove the permission and keep the settings-list fallback.

## Android 15+ redacts OTP-looking notifications (found 14 Dec 2026, real device)

On a Motorola Edge 60 Fusion (Android 17), a real Union Bank SMS ("… Never Share OTP/PIN/CVV-Union Bank of India") reached the listener **redacted**: Android hides the sender and text of notifications it classifies as containing an OTP from notification listeners that don't hold the system-only `RECEIVE_SENSITIVE_NOTIFICATIONS` permission. The gate saw a non-bank title and counted it as "personal". Almost every Indian bank SMS carries this footer, so the notification path alone cannot capture bank SMS on modern Android.

Fix: `SmsReceiver` (RECEIVE_SMS, `SMS_RECEIVED` broadcast). It uses the same sender gate (DLT headers only, personal SMS dropped unread), the same parser, and the same event key as the notification path, so an SMS seen by both is queued once. 

Google Play: RECEIVE_SMS is a restricted permission. Publishing needs the Permissions Declaration Form under the "SMS-based money management" exception. Sideloaded installs on Android 13+ may need "Allow restricted settings" in the app's system info before the permission can be granted.


## Inbox catch-up reader (`READ_SMS`) — the third layer

Why: the live receiver only runs while the app is not in Android's "stopped" state and the permission is on. After a reinstall, a force-stop, a phone that was off, or before the first launch, bank SMS were simply never seen (production had zero SMS-sourced events). The catch-up reader reads what the live paths missed.

- `SmsInboxReader` / `SmsInboxCore` (Kotlin). `ContentResolver` on `Telephony.Sms.Inbox`.
- **Gate first, body second.** Query 1 returns only `_id`, `address`, `date`. Rows whose sender fails `SmsSenders` (`CaptureEngine.gateSender`) are dropped. Query 2 fetches the body of each remaining id, one at a time. Personal conversations are never read.
- Parsing is `CaptureEngine.parseSms`, so the event key (sender + normalised body + India day) is identical to the live receiver and notification paths; the encrypted queue and the backend (`events.event_key` unique) dedupe.
- **First run:** the last 90 days. **After that:** only rows with `_id` greater than the stored high-water mark (encrypted prefs `moneytrack_sms_inbox`; it advances over personal rows too so they are not listed again). Capped at 1500 bank messages per run. No prompt notifications for catch-up events.
- **When it runs:** right after the permission is granted (wizard / "Allow bank SMS"), on app start and every return to the foreground (`catchUpThenSync` in `captureSync.ts`, then the normal upload), and after boot / app update (`BootReceiver`, off the main thread).
- No message text is stored or logged. Only parsed fields enter the queue, as on the live path. Diagnostics keep the last read time and the count found.
- JS: `src/native/smsInbox.ts` (graceful no-op without the native module). The wizard's bank-SMS step asks `RECEIVE_SMS` + `READ_SMS` in ONE system dialog, handles "don't ask again" (opens App info) and "Restricted setting" on sideloaded installs, then runs the import and shows "Found N bank messages". When the wizard finishes it triggers an immediate upload (`kickCaptureSync`).
- "Is tracking working?" shows: Bank SMS permission, Last bank SMS read from your inbox, Messages waiting to be saved. The SMS-app name now falls back to the `smsto:` handler (`<queries>` entry added); a missing name no longer reads as a failure.

## Accounts without asking (backend)

A bank SMS that passed the phone's sender gate went to the user's own number, so the account it names is theirs. `capture.match_account`:
- unknown (bank, suffix) from `source: "sms"` → account created **confirmed**, label "Union Bank ••8266", the transaction attaches immediately, and one informational notification "Added Union Bank ••8266" (`notif.account_added.*`, action "Not mine") is created. "Not mine" = `POST /v1/accounts/{id}/decision {"decision":"reject"}`: the account is marked rejected, its payments are kept but detached, later SMS for it are kept aside (state `skipped`).
- A leftover `pending` account is confirmed by the next SMS for it.
- Still asked / held: same (bank, suffix) on two confirmed accounts (ambiguous → unassigned + review); events with no suffix; UPI-app notifications (no bank account on them, never create accounts).
- Migration `e5b1c4d8a7f3` (data only, idempotent) confirms existing pending accounts and attaches their payments; `capture.release_pending_accounts` is the same logic at runtime.
- PhonePe/GPay alert + bank SMS for the same payment still merge (same reference, or amount + window on different channels), so nothing is double counted.

## "Who was it?" notification (nameless payments only, no app screen)

One rule: **a payment that has a name needs no notification.** The name printed on the SMS / PhonePe / Paytm alert, a name from an earlier source of the same payment, or a name the user gave is simply used (change it later from the payment page, via contacts). Only a payment with NO name gets ONE one-line notification:

```
Got ₹500 · who sent it?            [Name]  [Contact]  [Maya]       (Paid ₹200 · who was it?)
```

- **Look:** title only (no body, no big style, no emoji), plain text action labels, own channel "Payment questions" (default importance: visible, the owner wants it noticed), `ic_stat_moneytrack`, lock screen shows only "Payment noted" (`setPublicVersion`), "Hide amounts" shows `₹•••`. Never held for quiet hours. A summary ("3 payments need a name") appears only when three or more wait. The old "what was it for?" push is gone: the purpose is only an in-app "needs your answer" question.
- **Name** = inline reply (`PaymentNameReceiver`, no UI). **Contact** = `ContactPickActivity` (translucent; `ACTION_PICK` on phone numbers, the picker hands back ONE contact with a one-time read grant, so no READ_CONTACTS permission; the number is saved as an identity of that person). **Maya** = `QuickMayaActivity` card: say "Munawar" or "Munawar for food", Maya proposes "Record this as Munawar · Food? Yes / No" (`POST /v1/maya/payment-note` with `kind:"name"`), nothing is saved before Yes.
- **What a name does** (`questions.give_name`): links the payment to that person (existing person, any letter case, else a new one), saves the identities it knows (UPI id, the contact's phone), closes the "who" question and its centre item, then the notification turns into one line `Got ₹500 · Munawar ✓` and clears. The next payment from the same UPI id / number is recognised by the existing identity matching.
- **Works with the app not open.** The name is stored encrypted on the phone first (`QuickPayStore`) and put on the still-queued event (`person_name`, `person_phone`), then a headless JS task (`PaymentNoteTaskService` → `paymentNoteTask.ts`) sends it with `POST /v1/events/name`. Offline / not uploaded yet (404) / signed out: it stays on the phone and rides with the event upload or the next app start.
- **Maya card with the app not open.** The card's API client comes from `src/quickpay/liveApi.ts`: the running app's client when there is one, otherwise a client built from the stored session. Tokens are refreshed ONCE (single-flight; the stored session is re-read on every start and a newer one is adopted; if a refresh is rejected for good, it is retried once with whatever the app stored meanwhile). A client with no token never sends a request: it throws `SignedOutError`, and the card says "Sign in to MoneyTrack first" with an "Open MoneyTrack" button. The raw server text (`missing bearer token`) is never shown.

### Why the owner got 3 notifications for one ₹1 (fixed)
1. The phone's duplicate ledger matched "same payment" by reference only when BOTH sides had one, otherwise by amount within 3 minutes. The Paytm alert (no reference), the Union SMS (reference, minutes later) and the PhonePe alert were three sightings that did not match, so each asked its own question.
2. On app open, `syncAlerts` turned every unread centre item (money in, who is this, what was it for) into yet another phone notification.
Now the phone has one persisted ledger of payments, and payment items are in-app only.

## Duplicate algorithm: one payment, many sightings

Sightings: bank SMS (live receiver), SMS-app notification, PhonePe / GPay / Paytm alert, inbox catch-up re-read. A payment is **one transaction (all sources listed) and one notification, in any arrival order and across restarts**.

**Server** (`capture.ingest`, per user):
1. Same `event_key` → already stored, nothing new (the catch-up re-read of a live SMS ends here, and never notifies).
2. Same normalised reference + same direction + same amount (+ compatible account) → merge, **no time limit**.
3. Otherwise: same direction + amount, **within 15 minutes** (`MERGE_WINDOW`), accounts not in conflict, **references not different**, a **different capture channel** than the sources already on the transaction → merge. If several transactions qualify, the one clearly nearest in time (≥ 60 s nearer than the next) wins; otherwise nothing is guessed: the new event becomes its own transaction flagged for review.
4. Never merged: different references, same channel twice (two SMS = two payments), different amount/direction, longer gaps without a shared reference. A ₹1 test sent twice in a row has two references (or two channels' worth of events) and stays two payments.
5. A later source enriches empty fields (name, reference, UPI id, account); when it brings a name, the "who was it?" centre item of that payment is closed.

**Phone** (`PromptLogic.decide`, JVM-tested): a ledger (encrypted, 24 h, 80 entries) of payments with their event keys, references, account, channels, "named" and "notified" flags. Every sighting is recorded, also those that never notify. Match rule = the server's (key, references equal/never different, 15 min + channel not yet seen). Outcomes: first sighting of a nameless fresh payment → notify; a sighting that brings the name → cancel the nameless notification; anything else → nothing. A name given by the user marks the entry named, so later sightings stay quiet.

Tests: `Backend/tests/test_payment_dedupe.py` (the three real formats in all 6 orders, catch-up re-read, same amount twice with different references, same amount far apart, equal references with a long gap, late nameless SMS then named Paytm alert, name APIs, backlog tidy) and `PromptLogicTest` (same cases for the notification layer).

## Notification Centre (in-app)
- One item per transaction per type (`txn:<id>:<type>`); when two payments are merged by the user, the loser's items are closed. "Who was it?" items exist ONLY for a payment with no name and no person, newer than 24 h (never for catch-up / imported payments); "what was it for?" is never a centre item. Payment items are in-app only (`notificationSync.IN_APP_ONLY`): they never become a second phone notification.
- The bell badge counts unread AND unresolved items. `notifications.tidy` (run by `POST /notifications/check` on app open, and once for everybody by migration `c3a9d1e7b5f2`) closes duplicates, answered / merged ones, "what was it for?" items and payment items older than 2 days. Rows are never deleted.
- List rows are one line: icon, `Got ₹500 · Ravi` / `Paid ₹200 · who was it?`, time; one small action on the right only when needed (Name, Yes / No, Not mine).
