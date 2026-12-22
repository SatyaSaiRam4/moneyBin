> **Status note:** Historical design system (v4). The visual rules in `DESIGN_WHITE.md` (Pearl) are the ones in use.

# MoneyTrack design system v4 — "Premium"

Feel: Revolut / Cred / Google Pay. Calm, whitespace, few elements per screen, ONE accent (emerald),
numbers are the hero. No explanatory paragraphs, no ⓘ, no status prose. Supersedes the look rules in
`DESIGN_WHITE.md` (palette and "never hard-code a colour" still apply).

## Numbers (`src/theme/tokens.ts`)
| what | value |
|---|---|
| screen padding `SCREEN_PAD` | 20 |
| spacing scale | 4 · 8 · 12 · 16 · 24 · 32 (`spacing.xs…xxxl`) |
| section gap `SECTION_GAP` | 24 |
| card | radius `radii.xl` 20, 1 px hairline `border` (#E8EBEF light), **no shadow** |
| shadows | only the FAB and `BottomSheet` |
| row | `ROW_HEIGHT` 64, compact `ROW_HEIGHT_COMPACT` 52 |
| icon tile `TILE` | 40×40, radius `radii.tile` 12, `accentSoft` |
| touch | ≥ `TOUCH` 48 dp; primary button `BUTTON_HEIGHT` 56 pill |

## Type (`type.*`, one family)
display 34/40 semibold (hero amount) · title 28/34 semibold (screen title) · heading 20/26 semibold
(section) · body 17/24 · label 15/20 medium · caption 13/18 muted (sparingly, never below 13).
Text colours: `text`, `textMuted`, `accent` only. Numbers tabular. Never fix heights around text (minHeight).

## Header (identical everywhere)
`<Screen title="…" back>`: a 48 dp back chevron (icon only, labelled for TalkBack) then the large Title.
**No subtitle, no eyebrow, no ⓘ** (the props still exist and are ignored). Tab roots keep the app bar
(avatar · title · mic · search · bell). Right-side actions are icons with accessibility labels.

## Components (`src/components`)
- `Section` — heading + ONE card of rows (draws the hairlines between rows).
- `Row` — icon tile (`icon` or `glyph`), title, optional single-line muted `value`, chevron, `dot`
  (accent dot = needs attention), `danger`, `compact`.
- `SwitchRow` — same look as `Row`, a switch on the right; the switch state is the only status.
- `SegmentedTabs` (alias of `SegmentedControl`) — 2–4 tabs, splits a big screen.
- `StatCard` — muted label over a big number.
- `PrimaryButton` — 56 high emerald pill (`variant` soft | danger). `TextButton` — plain text action.
- `Chip`, `BottomSheet` (= `Sheet`), `EmptyState` (icon + one line + one button), `Skeleton`.
- Aliases kept so old screens compile: `MenuRow`→`Row`, `BigActionButton`→pill button, `Card` variants
  (all the same hairline card), `SectionHeader` (heading style). New code uses the v4 names.

## Density rules
Essentials fit one screen height at 1× font; related things in one card or split with `SegmentedTabs`;
secondary options go in a "More" sheet or sub-screen; labels ≤ 6 words, no sentences; errors and empty
states are one short line. 1.3× font must wrap, not clip.

## Design v6 (header, tab bar, tones, tags, icons)

**Tones** (`src/theme/tones.ts`, `toneColors(palette, tone)`): `accent in out danger warn info violet teal rose slate gold neutral`.
Pick by meaning: in = money got (green) · out/danger = money paid (red) · warn = needs attention (amber) · info = facts, time (blue) ·
violet = people, PhonePe · teal = Maya, email · rose = receipts, photos · slate = banks, settings · gold = reports, highlights.
`IconTile` / `Row` / `ActionBar` take `tone`; with no `tone` the colour follows the icon (`toneForIcon`), so no screen is one colour.

**3D without shadows**: `IconTile` is layered colour only: tinted base, deeper lower 46 %, a soft glossy highlight on top, 1 px inner border.
Shadows stay forbidden except sheets and the FAB.

**Tag** `<Tag label tone icon? />`: small rounded chip. The TIME of a payment is an `info` (blue) tag, the SOURCE has its own tone
(Bank slate, PhonePe violet, Paytm blue, GPay amber, Email teal, Receipt rose, SMS slate). Never write the time into the purpose line.

**Payment row** (`TxnRow`, `showSource?` default true): avatar (red "?" when unnamed) · NAME (1 line) · purpose in small grey (1 line, purpose only) ·
[time tag][source tag] · amount with Got / Paid underneath in the money colour. Date headers (`DateGroupHeader`) are a small bold label with a hairline.

**Header** (`AppBar`, drawn by `<Screen>` on every tab root): LEFT logo · MIDDLE tappable search pill (`header-search`) · RIGHT bell with unread badge
(`header-bell`) and profile avatar (`header-settings`). No mic: Maya is the bottom tab. A tab's own title (People, Reports) is a small heading under the bar;
Home shows none.

**Tab bar**: Home (emerald) · People (violet) · Reports (amber) · Maya (teal). The active tab sits in a soft filled pill of its tone with a bold label; others are grey.

**Icons** (`Icon`, `fill?` prop for the duotone inner colour): v2 glyphs are duotone outlines with a soft fill: `home people profile reports maya search bell eye eyeOff sms`
(eye = almond + iris + pupil; eyeOff = dimmed eye with a slash). Views only: no fonts, no SVG, no emoji. Colours come from the theme.
Preview: `ICON_PREVIEW=/tmp/icons.html npx jest __tests__/iconPreview` then open it in a browser.
## v6 screens (D2)
- Colour tiles carry meaning, not decoration: use `tone` on `Row` / `IconTile` (teal tracking, slate banks, amber alerts, emerald Maya, violet looks, rose privacy, blue account, gold help; green = money in / To get, red = money out / To give).
- Search-first lists: never dump a long catalogue (banks); show what was chosen, and results only after typing.
- One short grey line + one coloured tag per list row (People: last payment + To get / To give tag).

## Density numbers (v6 density pass)
Row 58 (compact 48; payment row ~68 with two lines) · page padding 16 · between sections 16 · section title→card 8 · card padding 14 · date header top 12 · action tile 64 · hero card padding 12 · empty states 16 vertical.

## Final rules (polish v6 — these win over everything above)

**Status:** the last design round. Where this section disagrees with an earlier one, this section is right.

### Numbers (`src/theme/tokens.ts`)
| what | value |
|---|---|
| page padding `SCREEN_PAD` | 16 |
| between sections `SECTION_GAP` | 16 |
| section label → card `LABEL_GAP` | 8 |
| card padding `CARD_PAD` | 14 |
| card | radius `radii.card` = `radii.xl` = 16, `CARD_BORDER` 1 px in `border` (light `#DDE2E9`, dark `#2E3540`), white `surface` |
| hairline between rows | `divider` colour, inset after the icon / avatar |
| row | `ROW_HEIGHT` 60, compact `ROW_HEIGHT_COMPACT` 52, payment row ~64 |
| icon tile | `TILE_ROW` 36 (glyph 20) in rows, `TILE_HERO` 44 (glyph 24) in heroes and empty states |
| icon button | `ICON_BTN` 40 round, 1 px border (48 dp touch with hitSlop) |
| chip | `CHIP_HEIGHT` 36 |

### Type
screen title `type.title` 22/28 semibold (same on every screen, inline after the round back button) ·
section label `type.section` 13 bold, letter-spaced, muted, upper-case · row title `type.rowTitle` 16 ·
row sub `type.rowSub` 13 · row amount `type.rowAmount` 16 semibold · hero amount 38–48.

### Surfaces
- **Lists live in bordered cards.** `Section` (title + card of `Row`s), `TxnList` (card of `TxnRow`s), the People list,
  Dues list and the person timeline (one card per day) all use radius 16 + 1 px `border` + inset `divider` lines.
- **Hero / summary cards** use `HeroCard tone=…`: a soft two-layer tint of the tone (wash + deeper bottom band)
  with a 1 px tone border at 25 % alpha. Home summary (accent), payment detail (in / out), group balance and
  groups totals (in / out), Settings profile (accent).
- **Empty states** are one `EmptyCard`: bordered card · 44 tone tile · one bold line · optional short line ·
  at most one outline action (+ optional text link). `EmptyState` and `PlainEmptyState` both draw it.
- **Loading**: `LoadingSkeleton` draws the same bordered list card with grey bars.

### Controls
- ONE primary (filled) button per screen at most. Secondary = outline (`Button variant="outline"`, accent border +
  accent text; `PrimaryButton variant="soft"` is the same outline look). Danger = red outline.
- `Chip`: bordered when not selected, filled with its tone (white text) when selected; `tone` prop (Got = in, Paid = out).
- `SegmentedControl` options may carry `sub` (an amount) and `tone`: the totals ARE the filter
  (People: "All · To get ₹X · To give ₹Y"; Dues: "To get ₹X · To give ₹Y").
- Header actions are `IconButton`s (40 round, bordered).

### Tones by meaning
in = green · out = red · people = violet · reports = amber/gold · settings & banks = slate · Maya = teal ·
warn = amber · info = blue · app / tracking = accent emerald. Tiles carry these so no screen is monochrome grey.

### Payment row (`TxnRow`) — the same everywhere
LEFT: NAME (16 semibold, 1 line) over what-for (13 grey, 1 line; if empty an accent "Add what for" hint).
RIGHT: amount with ↑/↓ in the money colour over "3:50 PM · Bank" (13 muted) with a tiny source-coloured dot;
a status word (Pending / Failed / Check) sits before it in amber. **Tapping anywhere on the row opens THAT payment**
— rows never navigate to the person page (`onPressName` is ignored).

### Payment detail
Hero: avatar + name (tap = change / assign the name, with a small edit mark) · big amount · Got/Paid tag.
When and From cards hold the time and source (not repeated in the hero). What for + chips. Photo / voice.
More sheet (Ask Maya, Split, Type, Kind, Status — each once). At the very bottom ONE slim link
"All payments with <Name> ›" opens the person page (the old "With <Name>" history card is gone).

### No duplicates
A screen never shows two buttons that do the same thing (`__tests__/polishV6.test.tsx` renders the main screens and
fails on two buttons with the same label; per-row actions such as "Delete" on each file are allowed and carry a
TalkBack hint naming the item).
