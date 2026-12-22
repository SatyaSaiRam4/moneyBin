# Sensitive permissions: Play Console declarations, prominent disclosure, reviewer video

Merged release manifest (checked 22 Dec 2026, `app/build/intermediates/merged_manifests/release`):
INTERNET, POST_NOTIFICATIONS, USE_BIOMETRIC, USE_FINGERPRINT (from androidx.biometric), RECORD_AUDIO, VIBRATE,
FOREGROUND_SERVICE, FOREGROUND_SERVICE_MICROPHONE, RECEIVE_BOOT_COMPLETED, **RECEIVE_SMS**, **READ_SMS**,
**REQUEST_IGNORE_BATTERY_OPTIMIZATIONS**, WAKE_LOCK, ACCESS_NETWORK_STATE, DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION.
Services: notification listener (`BIND_NOTIFICATION_LISTENER_SERVICE`), voice interaction (default assistant),
Quick Settings tile, microphone foreground service.
**Not present:** READ_CONTACTS, CAMERA, location, READ_CALL_LOG, AD_ID, QUERY_ALL_PACKAGES, accessibility service.

---

## 1. SMS permissions declaration form (App content → Sensitive app permissions → SMS and Call Log)

**Which permissions:** `READ_SMS`, `RECEIVE_SMS`. (No Call Log permissions.)

**Core functionality** (select): **"SMS-based money management"**
(Play's permitted exception: apps that track and manage budgeting from SMS-based financial transactions.)

**Describe the core functionality (paste):**
> Money Bin is a personal expense tracker for India. Its core feature is building the user's spending and money
> record automatically from the transaction SMS that Indian banks send for every debit and credit (UPI, card,
> ATM, NEFT/IMPS). RECEIVE_SMS lets the app record a payment the moment the bank's SMS arrives; READ_SMS lets it
> pick up bank SMS that arrived while the app was not running (from the last time it ran), and — only if the user
> taps "Add my last 3 months of bank messages" — the last 90 days. Before reading any message body the app checks
> the sender: only bank and commercial senders (DLT headers like VM-HDFCBK, short codes) are read; messages from
> phone numbers and saved contacts (personal chats) are never opened, and OTP messages are discarded. The message
> is parsed on the device and only the payment details (amount, debit/credit, date, merchant or person name, UPI ID,
> bank, last 4 digits of the account, reference) are uploaded to the user's own account; the SMS text is never
> uploaded or stored. Users can decline SMS access, turn it off at any time, and add payments by hand or from
> payment-app alerts and bank statements instead.

**Why can't a less sensitive alternative be used?** (paste)
> Many Indian banks send transaction alerts only by SMS, and Android 15+ hides OTP-looking notifications (every
> bank SMS contains an OTP-style footer) from notification listeners, so reading the notification is not enough.
> The SMS Retriever / User Consent APIs only handle one-time codes for a single message and cannot read ongoing
> bank alerts. Without RECEIVE_SMS/READ_SMS the app cannot record bank payments without manual typing, which is the
> problem it exists to solve.

**Demo video link:** upload the video below to YouTube (Unlisted) or Drive (anyone with link) and paste the URL.

**Is the app the default SMS handler?** No (not required for the money-management exception).

## 2. Foreground service declaration (App content → Foreground service permissions)
Required because targetSdk ≥ 34 and the app declares `FOREGROUND_SERVICE_MICROPHONE`.
- Type: **Microphone**. Task: "Hey Maya" hands-free wake word, which the user turns on in Settings → Maya.
- Description (paste):
> When the user turns on "Say Hey Maya anytime" (off by default), a foreground service with a persistent
> notification listens for the wake word "Hey Maya" using an on-device keyword model (Vosk). No audio is recorded,
> stored or sent anywhere; when the phrase is heard the app opens Maya so the user can ask about their money. The
> notification has a Stop button and the feature can be turned off in settings at any time. It is started only
> from the visible app.
- User impact if deferred/interrupted: the wake word would not be heard; the user can still tap the Maya button.
- Video: include shots 10–11 below (turning it on, the ongoing notification, saying "Hey Maya").

## 3. Notification listener (no Play form, but disclose + explain in review notes)
`PaymentNotificationListener` reads notifications **only** from an allow-list of UPI, bank, wallet, SMS and email
apps (`capture/CaptureSources.kt`) to record payment alerts; everything else is ignored on the device. Access is
granted by the user in Android Settings → Notification access (never at install). Same "parsed fields only"
rule as SMS. Bank-alert emails seen in email-app notifications are on by default under this access
(`docs/CAPTURE.md`) — the prominent disclosure must mention it (see §6).

## 4. RECORD_AUDIO (runtime prompt, no form)
Used only when the user taps the mic (talk to Maya, dictate a note, record a voice note ≤60 s) or turns on
"Hey Maya". Speech-to-text is Android's SpeechRecognizer (offline preferred; Google's online recogniser may be used
for Telugu/Hindi). Voice notes are uploaded encrypted to the user's account.

## 5. REQUEST_IGNORE_BATTERY_OPTIMIZATIONS — **risk: remove before submitting**
Play only allows this permission for a short list of use cases (Play policy "Use of the REQUEST_IGNORE_BATTERY_
OPTIMIZATIONS permission"); an expense tracker is not on it and apps get rejected for it.
The app already has the permission-free fallback (`NotificationCaptureModule.kt:265`,
`Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS`). **Fix (owner of capture code):** remove the
`<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS"/>` line from the manifest and
open the battery-optimisation list page directly (the user picks Money Bin → "Don't optimise"). Update the
"Is tracking working?" copy to say "find Money Bin in the list".

---

## 6. Prominent disclosure check (Play User Data policy) — **NOT compliant yet**

### What the app shows today
Onboarding → "Tracking" step and Settings → Tracking (`src/screens/settings/TrackingWizard.tsx:164-238`,
`TrackingScreens.tsx:151-163`), one row per permission with an "Allow" button and a "Required" tag:
- Title: "Bank messages (SMS)" — reason: "Needed to read your bank SMS" (`src/i18n/parts/ui-shell.ts:86`,
  `ui-v6-dues.ts:38-47`)
- Title: "Payment alerts from apps" — reason: "Needed for GPay, PhonePe and bank-app alerts"
- Caption: "Only bank messages are read. Never chats." (`src/i18n/parts/ui-v4.ts:25`)
- Footer: "Allow the required ones to continue." (`ui-v6-dues.ts:28`)
- Tapping "Allow" (or "Turn everything on") goes **straight** to the Android SMS dialog / Notification-access page
  (`src/services/trackingSetup.ts:158-175`).

### What is missing (each is a Play requirement)
1. **What data is collected and how it is used/sent**: nothing says payment details are **uploaded to our server
   / the user's account**, or that only amount/name/bank/last-4/reference leave the phone.
2. **Shown immediately before the permission request, in its own dialog/screen, with an explicit consent
   action** ("Agree"/"Allow") and a **decline** option; tapping "Allow" on a list row is not a clear consent to a
   described collection, and "Turn everything on" skips it entirely.
3. **No forced grant**: onboarding marks SMS and notification access "Required" and keeps Continue disabled until
   both are granted (`TrackingWizard.tsx:164-238`). Add "Not now — I'll add payments myself" so the user can
   continue without them.
4. Notification access disclosure must also mention **bank-alert emails** from email apps (on by default).

### Text to add (one sheet per permission, shown each time before the system prompt)
**SMS sheet** — title "Read bank SMS?"
> Money Bin reads SMS from banks and payment services (like VM-HDFCBK) to record your payments automatically.
> Messages from people and OTPs are never read.
> The message is read on this phone. Only the payment details — amount, paid/received, date, shop or person name,
> UPI ID, bank, last 4 digits of the account and reference — are saved to your Money Bin account on our server.
> The message text is never uploaded.
> You can turn this off any time in Settings → Tracking.
Buttons: **[Allow SMS access]** (then the Android dialog) · **[Not now]**

**Payment alerts sheet** — title "Read payment alerts?"
> Money Bin reads notifications from UPI, bank and wallet apps (like PhonePe, Google Pay, Paytm, BHIM) and bank-alert
> emails in your email app, to record payments. Other notifications are ignored.
> Only the payment details are saved to your Money Bin account on our server — never the notification or email text.
> On the next screen, find Money Bin and switch it on. You can turn it off any time.
Buttons: **[Continue]** (then Notification access settings) · **[Not now]**

Telugu / Hindi versions must be added to `src/i18n` alongside (same meaning). The "Hey Maya" sheet
(`MayaSettingsScreen.tsx:129,472`) is already a proper disclosure and can be the visual model.

---

## 7. Reviewer demo video (~60–75 s, screen recording, no voice-over needed; add captions)
Record on a real phone with a fresh install of the release build (`adb shell screenrecord /sdcard/demo.mp4`).
Use the reviewer test account (see `APP_ACCESS.md`). Hide nothing in the permission dialogs.

| # | Time | Shot | On-screen caption |
|---|---|---|---|
| 1 | 0–5 s | Launcher → open Money Bin → sign-in screen | "Money Bin: expense tracker for Indian bank SMS" |
| 2 | 5–12 s | Sign in with the reviewer account | "Sign in" |
| 3 | 12–20 s | Onboarding → Tracking step → tap "Allow" on Bank messages → **prominent disclosure sheet** visible | "We explain what is read and what is saved" |
| 4 | 20–25 s | Tap "Allow SMS access" → Android SMS permission dialog → Allow | "User grants READ_SMS / RECEIVE_SMS" |
| 5 | 25–35 s | Make a real ₹1 UPI payment (any UPI app); the bank's debit SMS arrives (a fake SMS from a phone number is ignored by design: only bank DLT senders are read) | "Bank sends its usual debit SMS" |
| 6 | 35–42 s | Money Bin shows the new payment on Home / the "Who was it?" notification | "Payment recorded from the SMS: amount, bank, account last 4" |
| 7 | 42–48 s | Open the payment detail | "Only these details are stored — never the message text" |
| 8 | 48–55 s | People tab → the person → balance | "Core feature: money by person, dues, reports" |
| 9 | 55–62 s | Settings → Tracking → switch SMS off / "Not now" path; add a payment by hand | "Optional: the app works without SMS" |
| 10 | 62–68 s | Settings → Maya → "Say Hey Maya anytime" → disclosure → on → ongoing notification | "Microphone foreground service (opt-in)" |
| 11 | 68–75 s | Say "Hey Maya" → Maya opens → ask "How much did I spend today?" | "Wake word heard on device; nothing recorded" |

Tip: shot 5 — Play reviewers accept a real transaction from your own account; blur the account digits in editing
if needed, or use the hide-amounts eye on Home.
