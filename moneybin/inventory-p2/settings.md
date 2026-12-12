# Feature inventory — Pass 2: Settings

Written **before** the redesign and ticked **after** it.
Legend: ✅ same screen (maybe re-worded) · ➡️ moved (where, extra taps) · 🔽 behind More options / a sheet.

## Settings home (`src/screens/settings/SettingsScreen.tsx`, tab `settings`, route `Settings`)

| # | Feature (before) | Now lives |
|---|---|---|
| SE1 | Title "Settings", eyebrow "Your account & privacy" | ✅ "Settings" + plain subtitle + 3-step guide (key `settings`, not auto-opened) |
| SE2 | Profile card: avatar, name (user / profile / "Demo user" / "You"), email or "Profile unavailable offline", badge (demo / email not verified / signed in), a11y label | ✅ Same card, now under "Your account"; badges in plain words ("Sample data — not your real money", "✓ Email checked") |
| SE3 | Profile card tap: real → Account screen; demo → profile name sheet (updateMe display_name, toast) | ✅ |
| SE4 | "Account & sign-in" row (sign-in methods subtitle) → Account (real users only) | ✅ "Name, password and sign-in" under the profile card |
| SE5 | Payment capture row: on / off / not available + last capture time → NotificationSettings | ✅ "Reading payment messages" section, plain status |
| SE6 | Accounts row → Accounts | ✅ "Bank accounts and cash" (Your money setup) |
| SE7 | Categories row → Categories | ✅ "Types of spending" |
| SE8 | Import bank CSV row → Import | ✅ "Bring in a bank statement" |
| SE9 | Review inbox row → Review | ✅ "Check new payments" |
| SE10 | Language row (current language) → language sheet (sets pref + updateMe locale) | ✅ Now the big main action "🔤 Change language" (`settings-language`, shows current language) |
| SE11 | Theme switch Noir / Ivory | ✅ "Colour of the app" chips 🌙 Dark / ☀️ Light (Easy settings) |
| SE12 | Privacy mode switch (hide amounts) | ✅ "Hide amounts" switch (Easy settings) |
| SE13 | Security row (app lock on/off subtitle) → Security | ✅ "Lock the app" row (Easy settings) |
| SE14 | Notifications & quiet hours row → NotificationSettings | ✅ "Reminders and quiet time" (Easy settings) |
| SE15 | AI assistant row → AiSettings (hard-coded English) | 🔽 More options › "AI helper (Ask)" — now translated (1 extra tap) |
| SE16 | Consents row → Consents | 🔽 More options › "What you allowed" (1 extra tap) |
| SE17 | Export my data (CSV) → exportData + Share sheet ("Preparing export…" while busy, error toast) | 🔽 More options › "Save my payments as a file (CSV)" (1 extra tap) |
| SE18 | Vault row → Vault | 🔽 More options › Vault row (1 extra tap) |
| SE19 | "Your data" row → DataPrivacy (hard-coded English) | 🔽 More options › "Your data" — now translated (1 extra tap) |
| SE20 | Delete account row (danger) → DataPrivacy | 🔽 More options › "Delete my account" (1 extra tap) |
| SE21 | Help center → Help | ✅ "Help and questions" |
| SE22 | Report a missing payment → Help (type missing_payment) | ✅ "A payment is missing" |
| SE23 | Send feedback → Help (type feedback) | ✅ "Tell us an idea or a problem" |
| SE24 | About MoneyTrack (version) → About | 🔽 More options › "About this app" (1 extra tap) |
| SE25 | Sign out / Leave demo button → ConfirmSheet → signOut | ✅ Big "🚪 Sign out" / "Close sample data and sign in" (`settings-signout`) → plain confirm |
| SE26 | Two-step delete ConfirmSheets (deleteMyAccount, toast, signOut) — present in code | ✅ Unchanged (plain words) |

## Settings sub-screens (`SettingsSubScreens.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| SS1 | Accounts: title, eyebrow, back, pull to refresh, header "Add" button | ✅ "Bank accounts and cash" + subtitle + guide; header "Add" became the big "➕ Add a bank or cash" (`accounts-add`) |
| SS2 | Accounts: empty state + "Add account" | ✅ Plain empty state with the same action |
| SS3 | Accounts list: label, type, masked number, opening balance; tap → AccountDetail; long-press → edit | ✅ + a visible hint "Press and hold a name to change or delete it"; spoken label translated |
| SS4 | Account sheet: type (Bank/Wallet/Cash/Card), name, last 4 digits (hint: never full number), opening balance (invalid error) | ✅ Now 5 steps: kind (big buttons) → name → last 4 → start money → check (`account-*`) |
| SS5 | Account sheet: create / update account, toast "Saved" | ✅ Check step → Save → SuccessPanel "“name” is ready" |
| SS6 | Account sheet: delete with ConfirmSheet, toast | ✅ "Delete this account" on the check step when editing → plain confirm |
| SS7 | Categories: title, back, refresh, header "Add" | ✅ "Types of spending" + subtitle + guide; header "Add" became big "➕ Add a new type" |
| SS8 | Categories list: colour dot, name, Built-in / Yours badge | ✅ Badges "Came with the app" / "Made by you" |
| SS9 | New category sheet: name → createCategory (gold colour), toast | ✅ Same sheet; big ✓ button |
| SS10 | Notifications: capture status card (on / off / not available), explanation, last capture, demo note | ✅ "Reminders and payment messages" + subtitle + guide; plain status |
| SS11 | Notifications: "Allow / Open notification access" → OS settings + notification_capture consent; error toast | ✅ Big button "Allow reading payment messages" / "Open phone settings for this" (`notif-capture`) |
| SS12 | Notifications: system notifications blocked card + "Allow notifications" (request, else open settings), re-check on resume | ✅ "The phone is blocking our reminders" + "Allow reminders" |
| SS13 | Alerts switches: ask what a payment was for, budget alerts, due reminders, weekly review digest | ✅ Plain titles ("Ask me what each payment was for", "When I near a spending limit", …) |
| SS14 | Quiet hours: switch, From / To (HH:MM validation), Save (toast) | ✅ "Quiet time"; fields say "From (like 22:00)"; error now a sentence instead of "HH:MM" |
| SS15 | Consents: title, eyebrow, refresh, 3 switches (capture, analytics, AI) with body + last changed; setConsent with toast | ✅ "What you allowed" + subtitle + guide; switching OFF now asks first (plain confirm) |
| SS16 | Consents footer | ✅ |
| SS17 | Help: 5 FAQs (tap to open / close, a11y) | ✅ Under "Common questions", with ▸/▾ marks; answers re-worded without jargon |
| SS18 | Help: contact form — type (missing / bug / feedback / other, preset from params), message (min 5 chars), no-secrets note, Send → postSupport | ✅ "Write to us": type as big chips, labelled message box, big "📤 Send message" |
| SS19 | Help: sent card + "Add the payment" (openAddPayment) + "Send another" | ✅ SuccessPanel + big "Add the payment" / "Write another message" |
| SS20 | About: brand, tagline, version, mode, server URL, time zone, footer | ✅ "About this app" + subtitle + guide; plain labels |

## Account (`AccountScreen.tsx`, route `Account`)

| # | Feature (before) | Now lives |
|---|---|---|
| SA1 | Demo: "You're exploring the demo" card + Leave demo & sign in | ✅ Plain words; big "Close sample data and sign in" |
| SA2 | Profile card: avatar, name / "No name yet", email, verified badge | ✅ |
| SA3 | Sign-in methods list (password / Google, Linked badge) | ✅ "How you sign in" |
| SA4 | Name field + Save name (updateName + updateMe, errors, toast) | ✅ "Your name" |
| SA5 | Change password: current (error if wrong), new (min length), show/hide toggle, Change password, toast | ✅ Plain labels; length error now translated |
| SA6 | Google-only note when no password | ✅ |
| SA7 | Sign out + ConfirmSheet | ✅ Big "🚪 Sign out" + plain confirm |

## Security (`SecurityScreen.tsx`, route `Security`)

| # | Feature (before) | Now lives |
|---|---|---|
| SC1 | Title, eyebrow, back | ✅ "Lock the app" + subtitle + 3-step guide |
| SC2 | App lock switch: on → PIN set-up; off → fingerprint confirm, else current PIN | ✅ Switch kept; plus a big "🔒 Lock the app with a PIN" button when the lock is off (`security-turn-on`) |
| SC3 | Change PIN (current → new → again) | ✅ "Change my PIN" |
| SC4 | Fingerprint unlock switch (only if device supports; none-enrolled hint) | ✅ "Open with fingerprint" |
| SC5 | Lock again after: immediately / 1 / 5 / 15 min | ✅ Big chips: Right away / 1 / 5 / 15 min |
| SC6 | Hide app content in recents switch (FLAG_SECURE) | ✅ "Hide the app in recent apps" |
| SC7 | Info note | ✅ Plain words |
| SC8 | PIN sheet: 4 / 6 digit choice, dots, error text (wrong PIN, too many tries, mismatch), PIN pad, hint | ✅ Now shows "Step n of 2/3" with a reason line; 4 / 6 numbers as chips; same PIN pad and errors |
| SC9 | Toasts: lock on / off / PIN changed | ✅ Plain words |

## Result

Nothing removed. Moved behind **More options** on Settings (1 extra tap): AI helper, What you allowed, Save my payments as a file, Vault, Your data, About this app, Delete my account.
New safety confirm: switching a permission off on "What you allowed".

## Glossary (settings)

| Before | Now |
|---|---|
| Privacy mode | Hide amounts |
| Theme Noir / Ivory | Colour of the app: Dark / Light |
| Security | Lock the app |
| Consents / consent | What you allowed |
| Notification capture | Reading payment messages |
| Accounts | Bank accounts and cash |
| Categories | Types of spending |
| Opening balance | Money at the start |
| Import bank CSV | Bring in a bank statement |
| Review inbox | Check new payments |
| Export my data (CSV) | Save my payments as a file (CSV) |
| Quiet hours | Quiet time |
| Demo mode | Sample data |
