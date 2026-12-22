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
