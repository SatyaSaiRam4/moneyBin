# Feature inventory — Pass 2: Sign-in and app lock

Written **before** the redesign and ticked **after** it.
Legend: ✅ same screen (maybe re-worded) · ➡️ moved (where, extra taps) · 🔽 behind More options / a sheet.

## Auth flow (`src/screens/auth/AuthFlow.tsx`, shown in the onboarding "login" step)

| # | Feature (before) | Now lives |
|---|---|---|
| AU1 | `AuthFlow({ initialView })` with views signin / signup / verify / forgot / reset; onboarding moves on by itself once signed in | ✅ Same props and views; onboarding still moves on by itself after sign-in |
| AU2 | Sign in: title, subtitle, notice (e.g. "not verified, new code sent") | ✅ Plain subtitle ("Sign in to see all your money in one place.") + "How does this work?" guide (key `signin`, not auto-opened) |
| AU3 | Google button + "or with email" divider (only with a Google client ID on Android) | ✅ Divider now "or sign in with your email" |
| AU4 | Sign in: email + password (show / hide), inline errors before any request, submit on keyboard "go" | ✅ |
| AU5 | "Forgot password?" link → forgot view | ✅ |
| AU6 | Server errors in plain words (offline, timeout, wrong password, rate limit, …); unverified → verify view | ✅ Re-worded ("That code isn't right or is too old…") |
| AU7 | "Waking up the server…" hint after 5 s | ✅ "Connecting… the first sign-in after a while can take up to a minute." |
| AU8 | "New to MoneyTrack? Create account" → sign up | ✅ "First time here? Create account" |
| AU9 | "Just looking?" card + Explore demo (startDemo) | ✅ "Just want to look around?" + big "👀 Try with sample data" (`explore-demo`) |
| AU10 | Sign up: one page with name, email, password (show / hide), strength meter, terms line, "email delivery off" warning, inline errors, Create account | ✅ Now 3 steps: name → email → password (strength, terms line, email-off warning kept); "Next" explains what is missing instead of greying out; final "✓ Create my account" (`signup-next`, `signup-submit`) + guide (key `signup`) |
| AU11 | Sign up: email already registered → inline error + "Sign in instead" | ✅ Goes back to the email step with the message + "Sign in instead" |
| AU12 | Sign up: "Already have an account? Sign in" | ✅ |
| AU13 | Verify: 6-box code (paste, auto-submit when full), email shown, notice, errors (wrong code clears boxes), Verify & continue | ✅ "Type the 6-number code…", big "✓ Check code and continue" |
| AU14 | Resend row: countdown "Resend in m:ss", Resend code, "Sending…", rate-limit message restarts countdown | ✅ "Didn't get the email?" / "Send again in m:ss" / "Send the code again" |
| AU15 | "Use a different email" link | ✅ |
| AU16 | Forgot: email, Send reset code, Back to sign in | ✅ Big "✉️ Send me a code" |
| AU17 | Reset: code boxes + new password (show / hide, strength), Save & sign in, resend row, different email | ✅ "Code from the email", big "✓ Save and sign in" |
| AU18 | `authError`, `useSlowHint`, `passwordStrength`, `resetAuthConfigCache` exports | ✅ Unchanged |

## Code input (`CodeInput.tsx`) and Google button (`GoogleButton.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| CI1 | Six numeric boxes, focus moves on typing, paste fills from the current box, backspace moves back, onComplete | ✅ Unchanged |
| GB1 | "Continue with Google" button with loading / disabled states | ✅ Unchanged |

## App lock (`src/screens/lock/LockScreen.tsx`, `AppLockGate.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| LG1 | Gate shows the lock screen on start and after the timeout in background; FLAG_SECURE applied | ✅ Unchanged |
| LG2 | "Forgot PIN?" → confirm "Reset app lock?" (signed in: sign out + clear lock; no session: just turn lock off) | ✅ "Forgot your PIN?" / "Sign out and remove the lock" |
| LK1 | Lock screen: title "MoneyTrack is locked", "Enter your PIN", PIN dots, PIN pad | ✅ "Type your PIN to open it" |
| LK2 | Fingerprint prompt on open (if turned on) + "Use fingerprint" button; failure message | ✅ Plain failure message |
| LK3 | Wrong PIN message + shake; too many tries → wait countdown | ✅ "That PIN is not right. Try again." / "Too many tries. Try again in n seconds." |
| LK4 | "Forgot PIN?" link | ✅ Bigger text, now labelled for screen readers (`lock-forgot`) |

## Result

Nothing removed, nothing moved. Sign-up became three steps; every main button is a big labelled button.
The reset view (code + new password) stays on one page: the 6 boxes fill themselves from the email and it is the same flow people already know.

## Glossary (sign-in and lock)

| Before | Now |
|---|---|
| Explore demo | Try with sample data |
| Verify & continue | Check code and continue |
| Resend code / Resend in | Send the code again / Send again in |
| Send reset code | Send me a code |
| Waking up the server | Connecting… |
| Reset app lock? | Forgot your PIN? |
