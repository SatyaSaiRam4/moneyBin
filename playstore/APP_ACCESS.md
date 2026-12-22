# App access (App content → App access)

Select: **"All or some functionality in my app is restricted"** and add the instructions below.
**Never commit the reviewer password to this repo.** Type it only into Play Console.

## Instruction 1 — quick look without an account (paste)
> On the sign-in screen tap "Try with sample data" (below the sign-in buttons). The full app opens with example
> payments, people, dues and reports; no account or internet is needed. Home shows "This is example data".
> SMS and notification tracking are not used in sample mode.

## Instruction 2 — real account (paste, fill the placeholders in Play Console only)
> On the sign-in screen, under "or sign in with your email", enter email: <REVIEWER_EMAIL> and password:
> <REVIEWER_PASSWORD>, then sign in.
> The account already has sample payments. To see SMS tracking: Settings → Tracking → "Bank messages (SMS)" →
> Allow. Only SMS from bank senders (e.g. VM-HDFCBK) are recorded; any real UPI payment from a bank account on
> this phone appears within seconds. Maya: tap the Maya tab and ask "How much did I spend this month?".
> No OTP, location or payment is required.

## Owner must do before submitting
1. Create the reviewer account on the production backend: email + password sign-in, email verified, **no
   2-step phone code** (reviewers cannot receive SMS codes). Use a mailbox you control, e.g.
   `moneybin.review@<your-domain>`.
2. Seed it: Settings → "Bring back from a copy" with a sample export, or add ~15 payments / 3 people / 1 due by hand.
3. Turn on Maya's AI consent for it so the reviewer sees full answers.
4. Keep the account working (don't delete it; the deletion purge would remove it).
5. Confirm the server is awake: Render free instances sleep; the first request can take ~50 s. Mention in the
   instructions if needed: "First sign-in may take up to a minute while the server wakes."
