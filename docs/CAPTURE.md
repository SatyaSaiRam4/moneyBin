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

## "What was it for?" notification (no app screen)

When a payment is captured on its own (`CaptureSink.handle` → `PaymentPrompt.onCaptured` → `quickpay/PaymentAsk`), the phone posts ONE small, quiet notification:

```
Paid ₹1 · Union ••8266                 (Got ₹500 · … for money in)
To BOSET · What was it for?            [Add note]  [🎙 Maya]
```

- **Rules** (pure Kotlin, `quickpay/PromptLogic`, JVM-tested): only confirmed `in`/`out` events (never unsure/pending/failed), never older than 1 hour (inbox catch-up stays silent), nothing when the event already has a purpose. Once per payment: ledger in encrypted prefs, key = event key, else reference, else (direction, amount) within 3 minutes — so the bank SMS + the PhonePe alert for one payment ask once. Several waiting → one summary "N payments to sort".
- **Look:** own channel "Payment questions" (low importance: no sound, no heads-up banner, user can raise it), `ic_stat_moneytrack`, brand accent, standard style, max two actions. Lock screen shows only "Payment noted" (`setPublicVersion`); "Hide amounts" replaces the amount with `₹•••`. Quiet hours hold it until they end (WorkManager, key only — no payment data in WorkManager). Switch: Settings → Alerts → "Payment noted: ask what it was for" (default on). No notification permission → silently skipped. Words follow the app language (`qp.n.*` strings mirrored to native with the other notify config; `values-te`/`values-hi` are the fallback).
- **Add note** = inline reply (`RemoteInput`, mutable broadcast PendingIntent) → `PaymentNoteReceiver`: the words are stored on the phone at once (encrypted `QuickPayStore`; also put on the still-queued event as `purpose`, so `POST /events/batch` carries it), the notification says "Saved on this phone", then `PaymentNoteTaskService` (Headless JS task `PaymentNote`) sends it with the app's own API client (`quickpay/liveApi.ts`: reuses the running app's client, else builds one from the secure-store session, same failover) to `POST /v1/events/note`, and the notification becomes "Noted: Food ✓" and disappears after 4 s. 404 (not uploaded yet) or offline → stays on the phone and is retried when the app syncs. If Android refuses the background start, the next app open sends it.
- **🎙 Maya** = `QuickMayaActivity` (translucent, own task, singleInstance, not in Recents, never over the lock screen) hosting the `QuickMaya` React root in the same JS runtime: listens at once (SpeechRecognizer via the existing module, language from the app), shows partial text, then "Record this as Food? Yes / No" from `POST /v1/maya/payment-note` (a normal Maya card; nothing is saved before Yes). A spoken yes goes through the existing voice-confirm guards (`source:'voice'`, confidence, speech-end gap, server may demand a tap); a tap always works. "Type instead" is one link. Payment not on the server yet → Yes keeps the words on the phone like a note.
- **Privacy:** parsed fields only, never message text; no audio stored; nothing logged but class names.
- **Not done:** the notification is not withdrawn automatically when the purpose is set from another screen of the app (it goes away on tap/swipe/answer); a cached "confirmed identities" list to pre-fill names was not built (the name line comes from the parsed text).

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
