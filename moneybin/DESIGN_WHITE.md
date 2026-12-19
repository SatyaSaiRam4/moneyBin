# MoneyTrack "Pearl" — the white look (UI v3)

Clean white, one deep-emerald accent, soft grey wells, round avatars, a bottom bar with words.
References: WhatsApp (lists, green accent), Google Pay (big white cards). The plain-words rules in
`DESIGN_SIMPLE.md` still apply (≥17sp body, ≥56dp targets, plain en/te/hi words, contrast ≥4.5:1).

## The one rule: never hard-code a colour
Use `const { colors } = useTheme()` or `useStyles(c => StyleSheet.create({...}))`. No `#hex`, no
`rgba()` in screens (the only exception is the white of text on a red badge). Run
`__tests__/whiteTheme.test.ts` after changing a palette: it checks every text colour ≥ 4.5:1.

## Palette (`src/theme/colors.ts`)
| token | Pearl (light, default) | Night (dark option) | use |
|---|---|---|---|
| `bg` / `surface` | #FFFFFF | #0E1116 / #171B22 | page / cards, rows, sheets |
| `surface2` | #F5F6F8 | #1F242C | grey wells: inputs, chips, search bar |
| `surface3` | #ECEEF2 | #2A303A | pressed, avatar fallback, neutral badge |
| `border` / `borderStrong` | #E6E8EC / #D3D7DE | #262C35 / #3A424E | hairlines / outlined buttons |
| `text` | #111827 | #F3F4F6 | main text |
| `textMuted` (= `textFaint`) | #5B6472 | #A8B0BD | captions, hints |
| `accent` | #0A7458 | #3CCB9C | primary button, active tab, links, FAB, switches |
| `accentSoft` | #E4F4EE | #12332A | selected chip, soft banner, icon medal |
| `onAccent` | #FFFFFF | #04261C | text on `accent` |
| `moneyIn` / `moneyOut` | #0A7458 / #C0262D | #3CCB9C / #FF8A8A | amounts (always with ↓ / ↑ and "Got" / "Paid") |
| `warning` / `warningBg` | #8A5300 / #FFF3DC | #F0B45A / #3A2C12 | "needs your answer" banners |

One accent only. No gold, no gradients. `gold`, `goldLight`, `goldMuted`, `onGold`, `hairlineGold`
are **deprecated aliases** that now point at the emerald accent so old code keeps working; write
`accent`, `accentSoft`, `onAccent`, `accentLine` in new code.

## Type (`type` in `src/theme/tokens.ts`) — system sans-serif, no serif
`title` 24 bold · `heading` 20 semibold · `body` 17 · `bodyStrong` 17 semibold · `lead` 18 ·
`small` 16 · `caption` 15 · `label` 15 semibold · `amountHero` 38 · `amountLarge` 28 · `button` 19 bold.
`type.serif` still exists but is just the medium-weight system font.

## Space and shape
`spacing` xs4 sm8 md12 lg16 xl20 xxl24. Page side padding 20. Cards `radii.xl` = 16 with a very
soft shadow (`softShadow`). Rows `ROW_HEIGHT` 64 (circular 44dp avatar + two lines + thin divider).
Touch ≥ `MIN_TOUCH` 56; main action `BIG_TOUCH` 64. Tab bar `TAB_BAR_HEIGHT` 64 (+ phone inset).

## Components (`src/components`)
- `Screen` — page frame. **On the first screen of every tab it draws the app bar itself**
  (your picture → Settings · title · optional 🔍 · 🔔 with unread badge): pass `title`, and
  `onSearch={() => …}` if the screen has search. Do not draw your own big title or `topBar` there.
  On pushed screens it draws "‹ Back" + a bold title.
- `AppBar` (rarely used directly), `SearchBar` (grey rounded field), `DateGroupHeader` ("Today",
  "Yesterday", "Mon, 8 Dec": pass `dayKey`), `Fab` (round "＋ words" button bottom-right above the tab
  bar; give `<Screen fabSpace>`), `Avatar` (initials on a pastel from a stable hash of the name),
  `Card` (`variant="gold"` = accent-bordered highlight), `ListRow` (+ `left={<Avatar/>}`),
  `TxnRow`, `Chip` (selected = accent-soft), `TextField`, `Sheet`, `SegmentedControl`, `Badge`,
  `SwitchRow`, `Button`, `BigActionButton`, `ActionTile`, `SectionHeader`, `PlainEmptyState`.
- Money: `AmountText direction="in|out"` always adds ↓ / ↑; rows also say "Got" / "Paid".

## Navigation (`src/navigation`)
Five tabs: `home · people · shopping · reports · maya` (`MainTab`). Roots: `Home`, `People`,
`SmartCart`, `Reports`, `Maya`. The old tab names `transactions`, `plan`, `settings` still work in
`pushInTab` / `switchTab` (mapped: Payments and Settings become screens on top of Home, Plan lives
under Reports). Opening a root route (`push('Maya')`, `pushInTab('home','People')`) jumps to its tab.
Settings is `nav.push('Settings')`; the bell is `nav.push('Notifications')`.

## Strings
New UI strings go in a new file under `src/i18n/parts/` (rows of `[en, te, hi]`) registered in
`parts/index.ts`. Never edit en/te/hi.ts unless an existing string changes.
