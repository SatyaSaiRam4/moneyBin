# V5 UI pass: real icons, plain Settings, lighter screens

Nothing was removed. Rare things moved to "More" or became icons. Verified by `npx tsc`, `npx jest`
(`__tests__/uiConsistency.test.tsx` guards the rules below), `npx eslint .`. **Not seen on a device.**

## Icons (no emoji anywhere)
- `Icon` now draws ~55 more glyphs from Views (no font, no SVG): minus lock unlock eye eyeOff shield key
  language palette help info send camera image trash download upload refresh wallet goal repeat voice
  sparkle group clock tag link mail cash store scissors undo pause play stop calculator speaker folder
  health flag logout bolt moon sun checkCircle chat backspace user file note chart google checkbox
  checkboxOn copy (`components/iconExtra.tsx`).
- `glyph` props (Row, SwitchRow, IconTile, BigActionButton, ActionTile, EmptyState, StepButtons) now take an
  `IconName`. `Chip`, `Badge`, `Button`, `ListRow`, `MoreOptions` take `icon` (Chip also `dropdown`).
- ~1,000 emoji/pictograph occurrences replaced or removed (UI code, en/te/hi strings, Maya strings, the
  quick-answer card). Allowed text symbols: ₹ ✓ ↑ ↓ · — • (mask dots) › ‹. Only exception: `maya/speech.ts`
  (it strips emoji before speaking). Android `strings.xml` (en/te/hi) already had none.
- "Pick from my phone contacts" is now [contact icon] "Pick from contacts".

## Settings
Row = icon + title + ONE muted descriptor (≤ 5 words): Tracking "Saves your payments by itself" · Bank accounts
"Your banks and cash" · Alerts "Payment and bill reminders" · Maya "Voice and language" · Appearance "Light,
dark, language" · Privacy & security "App lock, hide amounts" · Account "Sign-in and phones" · Help "Contact us,
FAQ" (te/hi in `i18n/parts/ui-v5-ui.ts`). Tracking opens with "MoneyTrack saves payments from bank SMS and
PhonePe, Paytm, GPay alerts." Alerts: sections Payments / Reminders / quiet time, each switch has an icon.
Privacy: sections Protect / Your data. Maya settings switches have icons.

## Screens: before → after
| Screen | Before | After |
|---|---|---|
| Payment detail | 3 pastel tiles with truncated labels ("Ask Maya about this p…"), 2 big buttons for photo/voice, a sentence when empty | `ActionBar`: icon over a 1–2 word label (Ask Maya · Split · More; Bill photo · Voice note), full wording kept for TalkBack; empty sentence removed |
| Payment detail, joined records | paragraph + a card and an outline button per record | one `Section`, a row per record with a "Different" text action |
| Group detail | big button + 2 tiles with sub-lines + "Sections" label + wrapped chips | one `PrimaryButton`, `ActionBar` (Paid back · Invite), `SegmentedTabs` |
| Home | hand-made quick-action row | the shared `ActionBar` |
| Vault | text "Delete" button per file, paragraph under Auto-delete | trash `IconButton` per file, paragraph removed |
| Bank accounts | "press and hold" hint line | type icon per account (edit lives in the account page) |
| Review | emoji in tab chips/rows | icon chips, icon rows, icon select-all |
| Import / Reports | emoji labels | icons; Reports "More" tools got meaningful icons |
| Chips | 44 high | 40 high (hit area unchanged) |
| Segmented tabs | one line, shrinking text | wraps to 2 lines, never tiny |
| BigActionButton | own style | renders `PrimaryButton` (one button look, 56 pill) |
| `<Screen subtitle>` | 18 screens still passed it (ignored) | removed; test fails if it returns |

## New shared parts
`ActionBar`, `IconButton`, `Row.subtitle`, `ListRow.icon`, `Chip.icon/dropdown`, `Badge.icon`, `theme/brand.ts`
(fixed colours: Google mark, photo viewer, data defaults: no hex left outside `src/theme`).

## Tests added (`__tests__/uiConsistency.test.tsx`)
no pictographs in production strings/code and Android strings · no hex/rgba outside the theme · no `<Screen
subtitle>` · every `IconName` draws (compile-time exhaustive list) · Settings descriptors ≤ 5 words, translated
and visible · Tracking intro sentence.
