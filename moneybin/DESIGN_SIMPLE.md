# Simple UI — design rules for MoneyTrack

Who we design for: people who are **not tech-savvy**, including **older people**. If a 70-year-old
who has never used a finance app cannot tell what a screen is for and what to tap next within a few
seconds, the screen is not done.

Pass 1 (done): foundation, onboarding, Home, tab bar / chrome, Add payment, Payments list + detail,
Smart Cart. **Pass 2** (to do, same rules): People, Groups, Plan, Insights / Reports, Settings, AI
(Ask), Import, Review, Attachments / Vault, Accuracy / Health, Auth, App lock.

Before changing any screen: list every feature in `FEATURE_INVENTORY.md` first, then tick each row
with where it lives afterwards. **Never remove functionality.** Rare options may go behind
"More options" — reachable in ≤ 2 taps from where they were.

---

## 1. Rules

### Size and touch
- Body text **17 sp** (`type.body`); one-line explainers **18 sp** (`type.lead`); button labels
  **19 sp bold** (`type.button`). Nothing a user must read below **15 sp** (`type.caption`).
- Every tappable thing **≥ 56 dp** (`MIN_TOUCH`). The one main action on a screen is **64 dp**
  (`BIG_TOUCH`, used by `BigActionButton`).
- Use `minHeight`, never a fixed `height` around text — the phone's font size setting must be able
  to grow it. Allow 2–3 lines for names and titles (`numberOfLines={2}` or more, not 1).
- `TileGrid` switches to one column when the font scale is ≥ 1.3.

> **UI v3:** the colours below are the old Noir/Ivory table. The current look is the white "Pearl" theme — see `DESIGN_WHITE.md` for the live palette. The rules (sizes, words, contrast ≥ 4.5 : 1) are unchanged.

### Contrast (≥ 4.5 : 1 on every surface, both themes)
| Token | Noir & Champagne (dark) | Ivory (light) |
|---|---|---|
| `text` | #F4EFE6 | #1A1814 |
| `textMuted` | #B5AFA5 (7.8–9 : 1) | #55514A (≥ 5.9 : 1) |
| `textFaint` | #A29C92 (≥ 5.5 : 1) | #5C574F (≥ 5.4 : 1) |
| `gold` | #D4B483 | #76561F (≥ 5 : 1) |
| `goldLight` | — | #7A5A24 (≥ 4.7 : 1) |
| `moneyIn` / `moneyOut` / `warning` (ivory) | — | #1E6646 / #983A36 / #7A4E08 |

Never put important information in colour alone — add a word or sign ("Money paid", "⚠ Price needed").

### One main action, with words
- Each screen has **one big main action** (`BigActionButton`, primary). Everything else is
  secondary or a tile.
- **No icon-only buttons for anything important.** Always icon/emoji **+ words**: "‹ Back",
  "✕ Close", "✕ Cancel", "＋ Add a payment", "🙈 Hide amounts".

### Plain words
- Use the glossary below. Short sentences. Talk to the user: "You paid ₹500 to Ravi".
- Sentence case. No ALL CAPS labels.
- Telugu / Hindi: simple spoken words people use every day (పేమెంట్, ఇచ్చారు / వచ్చింది;
  पेमेंट, पैसे दिए / मिले, खर्चा) — not formal or bookish words.

### Every screen explains itself
- A **subtitle**: one sentence saying what this screen is for (`Screen subtitle`).
- A **"? How does this work?"** button with a 3-step picture guide (`Screen guide`).
- The guide **opens by itself on the first visit** only on the main "doing" screens (Home, Smart
  Cart, Add payment so far). It is remembered on the phone (`prefs.seenGuides`) and can always be
  reopened with the button.

### Steps, not forms
- Long tasks become **steps**: "Step 1 of N" + progress bar + title + one hint (`StepHeader`), and
  big **Back / Next** at the bottom (`StepButtons`). One question per step.
- End with a plain **check** screen ("Tap a line to change it") and then a **done** screen with one
  sentence saying what happened (`SuccessPanel`) — not just a toast.

### Empty states
- Say what is missing and what to do, with a big button: "No payments yet. Tap below to add your
  first one. [＋ Add a payment]" (`PlainEmptyState`).

### Safe actions
- Anything that deletes or cancels: a plain confirm ("Delete this payment? You can undo it for 5
  seconds after.") **and** an Undo toast where the code allows it. Red = `variant="danger"`.

### Hiding rare things
- `MoreOptions` ("More options ▾" / "See more") for rare settings. Opens by itself
  (`initiallyOpen`) if the thing already uses a hidden value (e.g. an item with a brand).
- Lists with many filters: keep 2–3 common chips visible, the rest in a "More filters (n)" sheet
  that shows how many are switched on.

### Accessibility
- Every pressable: `accessibilityRole`, a spoken `accessibilityLabel` (full sentence, not "+"),
  and an `accessibilityHint` when what happens is not obvious. Toggles use role `switch` /
  `accessibilityState={{ checked }}`; expanders use `accessibilityState={{ expanded }}`.
- Group a number with its meaning into one accessible element ("You spent ₹12,400 this month").
- Privacy mode (hidden amounts) must also hide amounts in accessibility labels — use
  `useMoneyText` / `MoneyText` from `screens/insights/widgets`.

### Keep
- All routes, API calls, offline queue, demo mode, privacy mode, both themes, en / te / hi.
- Stable `testID`s for every main action (tests and future automation use them).

---

## 2. Building blocks (`src/components`, exported from `index.ts`)

```tsx
import {
  BigActionButton, ActionTile, TileGrid, HowItWorks, HowItWorksSheet, HelpButton, useGuide,
  StepHeader, StepButtons, PlainEmptyState, MoreOptions, SuccessPanel, Fab, Screen,
} from '../../components';
```

**Screen** — title, subtitle and guide in one place. Back now shows "‹ Back".
```tsx
<Screen
  title={t('people.title')}
  subtitle={t('people.sub')}             // one plain sentence
  guide={{
    key: 'people',                        // stable id, remembered when seen
    autoOpen: false,                      // true only on main "doing" screens
    steps: [
      { glyph: '👤', text: t('people.guide.1') },
      { glyph: '💸', text: t('people.guide.2') },
      { glyph: '✅', text: t('people.guide.3') },
    ],
  }}
  back
>
```

**BigActionButton** — the main action (64 dp). `variant`: `primary` | `secondary` | `danger`.
```tsx
<BigActionButton glyph="✍️" label={t('home.add')} hint={t('home.addHint')}
  onPress={...} testID="people-add" />
```
`hint` is a small second line (also read aloud). `disabled` / `loading` supported.

**ActionTile / TileGrid** — "What do you want to do?" picture tiles (2 columns; 1 at big fonts).
```tsx
<TileGrid>
  <ActionTile glyph="🤝" title={...} subtitle={...} onPress={...} highlight={n > 0} testID="..." />
</TileGrid>
```

**HowItWorks / useGuide** — use directly when a screen does not use `Screen` (e.g. a modal):
```tsx
<HowItWorks guide={{ key: 'add', autoOpen: true, title: t('add.guide.title'), steps }} />
// or, for a custom trigger:
const g = useGuide('import', true);   // { visible, open, close, seen }
<HelpButton onPress={g.open} />
<HowItWorksSheet visible={g.visible} onClose={g.close} steps={steps} />
```
The guide button has `testID="guide-open-{key}"`; the sheet button is `guide-got-it`.

**StepHeader / StepButtons**
```tsx
<StepHeader step={2} total={4} title={t('import.mapTitle')} subtitle={t('import.mapHint')} />
...
<StepButtons onBack={back} onNext={next} nextDisabled={!valid} nextTestID="import-next" />
```
Labels default to "Back" / "Next"; pass `nextLabel` for the last step ("Save this payment").

**PlainEmptyState**
```tsx
<PlainEmptyState glyph="🤝" title={t('people.none')} body={t('people.noneBody')}
  actionLabel={t('people.add')} actionGlyph="＋" onAction={...}
  secondaryLabel={...} onSecondary={...} />
```

**MoreOptions**
```tsx
<MoreOptions label={t('simple.moreOptions')} initiallyOpen={hasAdvanced} testID="x-more">
  ...rare controls...
</MoreOptions>
```

**SuccessPanel** — the "done" screen at the end of a flow.
```tsx
<SuccessPanel title={t('add.saved')} sentence={t('add.savedSentence', {...})}>
  <BigActionButton label={t('add.done')} onPress={close} />
</SuccessPanel>
```

**Fab** — now shows words: `<Fab onPress={...} label={t('home.add')} />` (testID `fab`).
Use `fabSpace` on the `Screen` so the last row is not hidden.

Other shared changes: `Sheet` close is "✕ Close" (`sheet-close`); `Button`, `Chip`, `TextField`
min height 56 dp (Chip `compact` 44 dp — use only inside dense rows where the row itself is
tappable); `SectionHeader` action shows "label ›"; `EmptyState` uses a primary button.

Theme tokens: `MIN_TOUCH` (56), `BIG_TOUCH` (64), `type.lead`, `type.button` in
`src/theme/tokens.ts`.

---

## 3. Writing strings (i18n)

- Add every new key to `src/i18n/en.ts` **and** `te.ts` **and** `hi.ts` (te/hi are typed
  `Record<StringKey, string>`, so tsc catches a missing key). Same `{placeholders}` in all three —
  the parity test in `__tests__/nativeFeatures.test.tsx` checks this.
- Pass 1 keys are at the end of each file under `// Simple UI (plain words)`. Reuse: `simple.*`
  (How does this work?, Got it, Next, Back, More options…), `ui.status.*`, `ui.kind.*`,
  `ui.source.*`, `ui.received` ("Got"), `ui.sent` ("Paid"), `onb.step` ("Step {n} of {total}").
- Guide steps: 3 sentences, each starting with a verb ("Tap…", "Type…", "Check…").
- Ask a native speaker to read new Telugu / Hindi before release.

---

## 4. Glossary — say this, not that

| Don't say | Say (English) | Notes |
|---|---|---|
| Transaction(s) | Payment(s) | Tab is "Payments" |
| Sent / Debit / Outflow | Money paid / I paid | |
| Received / Credit / Inflow | Money got / I got money | |
| Expenses | You spent / Spending | |
| Income | Money you got | |
| Net cash flow | Left over | |
| Obligation / Receivable / Payable | Money someone owes you / Money you owe | "Who owes me / I owe" |
| Settle / Settlement | Paid back ("mark as paid back") | Pass 2: People / Groups |
| Ledger / Records | Your list / What you wrote down | |
| Reconcile | Check the bill | Smart Cart bill check |
| Insights / Analytics | Where did my money go? | |
| Forecast | Bills coming up / What's coming | |
| Sync / Synced | Saved to your account | Offline queue: "{n} changes waiting for internet" |
| Pending (status) | Not done yet | |
| Success / Completed | Done | |
| Failed | Failed / didn't go through | |
| Reversed / Refunded | Sent back / Money returned | |
| Refund expected | Waiting for money back | |
| Category | Type of spending | |
| Kind | What kind | e.g. Spending, Money I lent, Money I borrowed, Paid money back, Gift I gave |
| Loan (out / in) | I lent money / I borrowed | Direction-aware labels |
| Repayment | Paid money back / Got my money back | |
| Merge / Duplicate | This came twice – join the copy | "Separate it again" for unmerge |
| Split | Split into parts | |
| Review / Needs review | Check / Needs a look | |
| Record health / Accuracy | Is everything written down? / Records n/100 complete | |
| Source evidence | Where this payment came from | |
| UTR | Reference number (UTR) | |
| Capture (notification access) | Reading payment messages: on / off | |
| Estimate (cart) | Total so far | |
| Unpriced | Price needed | |
| Finish cart | I'm done shopping | |
| Link payment | Yes – find my payment | |
| Record payment | Yes – add the payment now | |
| Session / Trip | Shopping trip | |
| MRP / GST | MRP (printed price) / Tax (GST) | Keep the acronym, add plain words |
| Vault / Attachments | Bill photos and voice notes | |
| Privacy mode | Hide amounts | |
| Demo mode | Sample data | |
| Net outgoing | Difference (paid minus got) | Always followed by "This difference is NOT money owed" |
| Settled (loan) | ✓ Paid back |  |
| Written off | Forgiven / Forget this money |  |
| Disputed | ⚠ Not agreed / They don’t agree |  |
| Alias | UPI IDs and other names |  |
| Merge people | Join them (same person) / Separate again |  |
| Settlement link | "Paid back" page |  |
| Due date | Pay-back date |  |
| Budget | Spending limit |  |
| Safe to spend | How much can I spend each day? / Daily spending money |  |
| Recurring | Regular bills |  |
| Sinking fund | A cost that comes every year | Explained once in the goal step |
| EMI | Loan instalment (EMI) | Keep acronym with plain words |
| Rollover | Unused money carries over |  |
| Alert % | Warn me at n% |  |
| Refund lost | It will not come back |  |
| Net worth | What I own and owe |  |
| Cash-flow forecast | Will my money last? |  |
| Compare periods / variance | Compare with before / difference |  |
| Money leaks | Small spends that add up |  |
| Detected subscriptions | Repeating payments we found |  |
| Upcoming dues | Bills coming up |  |
| Emergency fund | Emergency money |  |
| Assets / Liabilities | You own / You owe |  |
| Savings rate | Part of your money you kept |  |
| Salary cycle | From salary to salary |  |
| Learned category rules | Types of spending we learned |  |
| Calculated / Manual balance | Worked out / Typed |  |
| Theme Noir / Ivory | Colour of the app: Dark / Light |  |
| Security | Lock the app |  |
| Consents / consent | What you allowed |  |
| Notification capture | Reading payment messages |  |
| Accounts | Bank accounts and cash |  |
| Categories | Types of spending |  |
| Opening balance | Money at the start |  |
| Import bank CSV | Bring in a bank statement |  |
| Review inbox | Check new payments |  |
| Export my data (CSV) | Save my payments as a file (CSV) |  |
| Quiet hours | Quiet time |  |
| Explore demo | Try with sample data |  |
| Verify & continue | Check code and continue |  |
| Resend code / Resend in | Send the code again / Send again in |  |
| Send reset code | Send me a code |  |
| Waking up the server | Connecting… |  |
| Reset app lock? | Forgot your PIN? |  |

---

## 5. Pass-2 checklist (per screen)

1. Add the screen's rows to `FEATURE_INVENTORY.md` **before** editing.
2. `subtitle` + `guide` (3 steps) on the `Screen`. `autoOpen` only for main doing screens.
3. One `BigActionButton` for the main action; icon + words everywhere else.
4. Replace jargon using the glossary; add en/te/hi strings together.
5. Long forms → `StepHeader` / `StepButtons`; end with a check + `SuccessPanel`.
6. Empty → `PlainEmptyState` with a button.
7. Delete / cancel → `ConfirmSheet` (plain words) + Undo where possible.
8. Rare options → `MoreOptions` (≤ 2 taps).
9. Check 56 dp / 17 sp / `minHeight`, a11y labels, privacy masking, both themes, font scale 1.3.
10. Tick the inventory; run `npx tsc --noEmit`, `npx jest`, `npx eslint .`, `./gradlew assembleRelease`.
