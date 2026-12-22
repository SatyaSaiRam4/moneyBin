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

## Multi-source capture (e-mail alerts, bank-app alerts, shared receipts)

Sources, each kept on the payment (`sources[].source` / `package_name`): `sms` (bank SMS), `notification` (UPI / payment-app and official bank-app alerts), `email` (bank transaction e-mails shown as a mail-app notification), `receipt` (text the user shares to Money Bin). Bank-statement import and Maya manual entry are unchanged.

- **E-mail = NotificationListenerService only** (the existing `PaymentNotificationListener`): Gmail, Outlook, Yahoo, Samsung / Mi / Proton / K-9 mail apps. A separate **"Email alerts" switch, ON by default** (it is the same Android notification access the payment apps already use, so nobody is asked again; the user can switch it off in Settings → Tracking → Email alerts and it then stays off), independent of the payment-app switch. A stored value exists only after the user touched the switch (`CaptureSwitches.isUserSet`), so installs that never touched it flip to ON on update and an explicit "off" is never overridden. Nothing else changes: bank / payment senders only, nothing else read or stored, parsed fields only. The *sender* shown by the mail app must be a known bank / payment sender (names + domains in `EmailAlerts.kt`) or look like one AND carry a transaction word in the subject; anything else is dropped before its text is read, stored or logged. Mail that asks to click / verify / log in, statements, offers and OTPs are dropped. Parsed with the same `TxnParser` (amount, in/out, bank, counterparty, reference, masked account, time from the text else the notification time). The mail text is never stored; only parsed fields go to the encrypted queue and `POST /events/batch`.
- **Too thin to read** ("You have a new transaction alert", no amount): never a transaction. A minimal *review item* (`review_only`: source, bank if known, time; amount only if printed) is uploaded: server state `review` + one Notification-Centre item (`notif.email_review.*`); with a printed amount it joins the existing "money in or out?" list.
- **Shared receipts**: `ShareReceiverActivity` (transparent, no service, `text/plain` only) parses the shared text with the same parser; unreadable text becomes a review item. A toast says what happened.
- **Per-source switches** (`CaptureSwitches`, encrypted prefs; JS wrapper `src/native/captureSources.ts`, native `CaptureSourcesModule`): Bank SMS, Payment apps (UPI + bank apps), Email alerts. A disabled source captures and logs nothing (checked in `SmsReceiver`, `SmsInboxReader`, and the listener before parsing). Defaults: all three ON until the user switches one off.
- **One payment, many sources**: reference first (equal = one payment at any distance in time, different = never); else same direction + amount inside the 15-minute window on a *different* channel, with no conflicting reference, compatible account **and no conflicting bank or account suffix**. Never on the amount alone. Same logic on the phone (`PromptLogic`, now bank-aware) and the server (`capture.py`). An e-mail arriving hours after the SMS merges through the shared reference, or (no reference) through the one 6-hour e-mail rule below.
- **Privacy**: only parsed fields leave the phone; the server schema has no raw-text field and drops unknown keys; no LLM module reads captured events (`tests/test_capture_privacy.py`). Play: notification listener access is already declared; e-mail reading is a user choice inside that, stated on the Email alerts screen (`cap6.email.privacy`). No new permission.
- **Limits (honest)**: it sees only what the mail app puts in the notification; the mail app must have notifications on for that mail (Gmail label notifications / Outlook focused inbox: see the in-app guide); some phones truncate or hide the preview; it cannot read the mailbox; never 100%.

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
- **No back-fill.** The reader never reads history on its own. Recording needs a **starting point** (`SmsInboxReader.start`, set by `ensureRecordingStarted` in `src/services/captureStart.ts` for the profile that owns tracking on this phone):
  - **new profile** (server has no captured events): starts at sign-in = now minus a 5-minute clock grace. Home shows an empty state until a payment arrives.
  - **returning profile** (reinstall, new phone): `GET /v1/events/watermark` → reads inbox SMS newer than `last_event_at − 2 days` (message time, not upload time). The overlap is safe: event keys dedupe in the queue and on the server.
  - **cannot ask the server** (offline): nothing is guessed and nothing is read from the inbox until it can; live capture (receiver / notifications) is unaffected; retried on the next foreground.
  - Phones that already had a stored high-water mark (older app versions) keep it.
  - **Explicit opt-in:** Tracking → More → "Add my last 3 months of bank messages" (`SmsInboxReader.importHistory`, confirmation sheet). It reads 90 days regardless of the mark, never moves the starting point, and is harmless to repeat (same event keys).
- **After the starting point:** only rows with `_id` greater than the stored high-water mark. **The mark only advances past messages that were parsed or deliberately skipped** (personal / non-bank sender, OTP, balance / promo / request): never past a bank message whose body could not be read (it is retried), never past rows beyond the per-run cap (1500 bank messages per pass, oldest first, up to 10 passes per run; the rest waits for the next run). A pass that throws leaves the mark untouched.
- **Kept for review, not discarded:** a bank SMS that clearly moves money (an amount + "txn / transaction / UPI / payment / debit / credit / A/c …") but whose direction cannot be read is queued with `direction:"unknown"`; the server stores it as an *unsure* event (Tracking → "Messages we could not fully read": money came in / went out / ignore). Requests, reminders, mandates, promos, balance-only and OTP messages are still skipped on purpose.
- No message text is stored or logged. Only parsed fields enter the queue, as on the live path. Diagnostics keep the last read time and the count found.
- JS: `src/native/smsInbox.ts` (graceful no-op without the native module). The wizard's bank-SMS step asks `RECEIVE_SMS` + `READ_SMS` in ONE system dialog, handles "don't ask again" (opens App info) and "Restricted setting" on sideloaded installs, then starts recording (no history import, so no "Found N bank messages" for new users; that line appears only after the explicit 3-month import). When the wizard finishes it triggers an immediate upload (`kickCaptureSync`).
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
Got ₹500 · who sent it?                                  [Maya]       (Paid ₹200 · who was it?)
Munawar paid ₹500 · what for?                            [Maya]       (Paid ₹200 to Ravi · what for?)
```

- **Look:** title only (no body, no big style, no emoji), plain text action labels, own channel "Payment questions" (default importance: visible, the owner wants it noticed), `ic_stat_moneytrack`, lock screen shows only "Payment noted" (`setPublicVersion`), "Hide amounts" shows `₹•••`. Never held for quiet hours. A summary ("3 payments need a name") appears only when three or more wait. The old "what was it for?" push is gone: the purpose is only an in-app "needs your answer" question.
- **Text + ONE Maya button** (since Dec 2026): no Name / Contact / Type buttons, no inline reply. The button and a tap on the notification body both open the Maya card (`QuickMayaActivity`), never the app. The card does everything: name → what for, one sentence ("I paid Munawar for books"), a small **Contacts** chip (system picker via `contactPicker`, ONE contact with a one-time read grant, no READ_CONTACTS; the number is saved as an identity of that person; unverified that the picker returns into the singleInstance card on real phones), and Type instead. `PaymentNameReceiver`, `PaymentNoteReceiver` and `ContactPickActivity` stay compiled for notifications already on screen from older builds; the card's offline queue still uses the headless sender and `NameActions`. After saving: one line `Got ₹500 · Munawar · books ✓` that clears by itself. **Maya** = `QuickMayaActivity` card: say "Munawar" or "Munawar for food", Maya proposes "Record this as Munawar · Food? Yes / No" (`POST /v1/maya/payment-note` with `kind:"name"`), nothing is saved before Yes.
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
3b. **The one long window (e-mail after SMS).** A bank e-mail alert is often notified hours after the SMS. With no reference conflict, an e-mail up to **6 hours AFTER** a bank SMS of the same payment (`EMAIL_LATE_WINDOW`) merges when: same direction + amount, the payment already has an SMS source and no e-mail, there is positive bank / account evidence (the e-mail's bank code is among the payment's banks, or its account suffix is among its suffixes), no bank / account / name conflict, and exactly ONE candidate qualifies (two SMS candidates = nothing guessed). Never the other way round (an SMS hours after an e-mail only merges through a shared reference). The payment keeps the SMS time. Same rule on the phone (`PromptLogic.emailLate`).
3c. **Name conflict.** Two alerts that print different names (no word in common, e.g. "Ravi Kumar" / "Sita Devi") a minute apart are two payments. A missing name never conflicts.
4. Never merged: different references, same channel twice (two SMS = two payments), different amount/direction, longer gaps without a shared reference (except 3b). A ₹1 test sent twice in a row has two references (or two channels' worth of events) and stays two payments.
5. A later source enriches empty fields (name, reference, UPI id, account); when it brings a name, the "who was it?" centre item of that payment is closed.

**Late merge (safety net, server).** `services/late_merge.py` runs after every saved event (`merge_around`, inside a savepoint, never loses the payment) and for a whole profile on demand (`merge_all`). It applies the same rules pair-wise to payments ALREADY saved apart (any arrival order, hours apart, a reference that only arrived later): equal references always, different never, otherwise the window / 3b rules; a group is merged only when every pair is compatible (a clique), otherwise it is left alone. It is idempotent and **non-destructive**: the copy gets `merged_into_id` exactly like the app's manual merge (so it never counts, lists, asks or shows in the centre), its sources and events move to the survivor, empty fields are filled, nothing is deleted, "these are different" / unmerge still work. The survivor is the one with a reference, then the most sources, a person, a purpose, the oldest. Open centre items and "needs your answer" questions of the copy are closed.

Owner clean-up of duplicates saved before this fix (Render service → Shell):

```
cd Backend
python scripts/merge_duplicate_events.py --owner <profile-uuid>            # dry run (default): lists what would merge
python scripts/merge_duplicate_events.py --owner <profile-uuid> --apply    # really merges (safe to re-run)
```

**Names said as sentences** (server `parse_name_purpose`, app `parseNamePurpose`, phone `NameParse.split`; one shared corpus `name_split_corpus.json`): a verb of giving / receiving after the name ends it ("Shekhar sent on rupee" → Shekhar, "Ravi sent 500 for rent" → Ravi / rent, "రవి 500 పంపాడు" → రవి, "राम ने 500 भेजे" → राम); words after the verb are dropped unless they hold "for X" / కోసం / के लिए, and amounts are never part of a name or purpose. People saved as sentences before this fix:

```
cd Backend
python scripts/repair_sentence_names.py --owner <profile-uuid>            # dry run (default): lists renames / merges
python scripts/repair_sentence_names.py --owner <profile-uuid> --apply    # renames; a merge is only proposed (do it in the app)
```

**Phone message guard** (`DupGuard`, in `CaptureQueue.enqueue`): the event key hashes text + day (SMS) or post time (alerts), so a re-read across midnight or a re-posted notification could arrive under a second key and, as "same channel twice", become a second payment. The guard compares the parsed FIELDS (channel, package, sender, direction, amount, reference, name, bank, account, balance, printed time; no text is stored): anchored messages (reference / balance / printed time) are the same message whenever re-read, unanchored ones within 2 minutes.

**Phone** (`PromptLogic.decide`, JVM-tested): a ledger (encrypted, 24 h, 80 entries) of payments with their event keys, references, account, channels, "named" and "notified" flags. Every sighting is recorded, also those that never notify. Match rule = the server's (key, references equal/never different, 15 min + channel not yet seen). Outcomes: first sighting of a nameless fresh payment → notify; a sighting that brings the name → cancel the nameless notification; anything else → nothing. A name given by the user marks the entry named, so later sightings stay quiet.

Tests: `Backend/tests/test_payment_dedupe.py` (the three real formats in all 6 orders, catch-up re-read, same amount twice with different references, same amount far apart, equal references with a long gap, late nameless SMS then named Paytm alert, name APIs, backlog tidy) and `PromptLogicTest` (same cases for the notification layer).

## Notification Centre (in-app)
- One item per transaction per type (`txn:<id>:<type>`); when two payments are merged by the user, the loser's items are closed. "Who was it?" items exist ONLY for a payment with no name and no person, newer than 24 h (never for catch-up / imported payments); "what was it for?" is never a centre item. Payment items are in-app only (`notificationSync.IN_APP_ONLY`): they never become a second phone notification.
- The bell badge counts unread AND unresolved items. `notifications.tidy` (run by `POST /notifications/check` on app open, and once for everybody by migration `c3a9d1e7b5f2`) closes duplicates, answered / merged ones, "what was it for?" items and payment items older than 2 days. Rows are never deleted.
- List rows are one line: icon, `Got ₹500 · Ravi` / `Paid ₹200 · who was it?`, time; one small action on the right only when needed (Name, Yes / No, Not mine).
Backend: `EventIn.purpose`, `POST /v1/events/note`, `POST /v1/maya/payment-note`; the Notification Centre keeps one item per payment (`txn:<id>:missing_purpose`) and closes it from any place (see `Backend/API_CONTRACT.md` → Payment notes).

## Accounts on one phone, first run, waiting payments (owner's review, 20 Dec 2026)

**Rules**
- Payment tracking on a phone belongs to ONE profile (the first to register the phone). The queue is encrypted, **owner-tagged**, and survives sign-out, app updates and reboots. A profile uploads only events tagged for **itself** (never another profile's). Untagged older events belong to the phone's bound owner.
- A profile that is NOT the tracking owner still uploads the events tagged for it (read while it owned tracking). This closes the incident where a main account was blocked from uploading 62 saved payments because a second account owned tracking.
- **Primary** = the profile's first verified sign-in way (`is_first` on `GET /v1/auth/identities`); added ways show **Linked**. Profiles are never merged; an unrelated account that signs in is a different profile with its own empty data.
- `GET /v1/devices/capture-owner` names the owner of THIS phone, masked (`s***@gmail.com`; phones `***42`). The app shows `Tracking for: s***@gmail.com · This phone` (Account, Tracking).
- **Signing in on a phone whose tracking belongs to another profile** opens ONE bottom sheet once: "Payments on this phone are tracked for …". `Keep it there` (default, changes nothing) or `Track for this account` (needs "Confirm it's you"; a checkbox "Also move N waiting payments here", ON by default only when the old owner has waiting payments, with the warning "They will leave the other account"). Order: server `POST /v1/devices/{id}/capture {enabled:true, confirm_switch:true, moved_waiting:N}` first (audit `bind_capture` + `capture_moved_away`), then native `setOwner(new)` and, only with consent, `retagQueue(old, new)`. If the server or the re-check refuses, the phone is untouched.
- **Sign-out** and **Delete account** show a sheet first (never silent): what stays safe, that tracking pauses and new payments are kept on the phone, that another account does not take over tracking unless the person moves it, and the number of waiting payments. Signing in again with the same account resumes tracking and uploads what waited.
- **Session expiry** (refresh refused) returns to sign-in with "Please sign in again. Your payments are safe on this phone." The queue is untouched.

**Waiting payments and retries** (`captureHealth.ts`, `captureSync.ts`)
- Tracking → More → Troubleshooting (and the Tracking screen) show one line: "N payments waiting to be saved" + one reason: no connection, server busy, sign in again, belongs to another account, phone removed, some messages need a look. Payments pushed out of a full queue are counted and shown.
- Automatic retry with backoff (30 s, 1 min, 2 min, 5 min, 10 min, then every 15 min) while the reason is a passing one (offline / server). Other reasons need the person and are shown instead.
- Queue cap raised to 5000 events; if it ever overflows, the oldest are counted (`overflowDropped`), their keys are forgotten so an inbox read can bring them back, and the app says so.

**Capture gaps reviewed**
| Case | Result |
|---|---|
| owner mismatch / other account signed in | events stay queued for their owner, never uploaded under another account |
| token refresh fails mid-upload (401) | everything not yet acked stays queued; reason "sign in again" |
| one bad event (400/422) | retried one by one; good ones saved, the refused one kept; reason "some messages need a look" |
| queue cap | 5000, overflow counted and shown, keys forgotten for re-read |
| inbox mark passes an unparsed SMS | fixed: advances only past parsed / deliberately skipped rows |
| bank SMS "not understood" | direction-unknown ones go to the unsure list instead of being dropped |
| clock skew | start point never later than now; 5-minute grace; server watermark capped at now |
| duplicate suppression | server merges only different channels within 3 min; same channel twice = two payments; more than one candidate → separate payment flagged for review |
| failover mid-upload | the retried batch is idempotent by event key (`duplicates`), nothing doubled or lost |
| offline for days | queue keeps everything; retry with backoff; uploaded on return |
| reboot with the app never opened | listener rebind + inbox catch-up run (BootReceiver); **upload waits until the app is opened once** (no headless uploader yet) |
| permission revoked then re-granted | inbox mark untouched while revoked; the catch-up reads what arrived meanwhile; UPI-app notifications received while the listener was off cannot be recovered |
| **open** | two byte-identical bank SMS on the same day (no time / ref / balance in the text) share one event key and collapse into one; real bank SMS carry a time, ref or balance, so this is rare |
| **open** | deleting an account leaves its owner-tagged queue on the phone (harmless, never uploaded) |
