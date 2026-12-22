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

## v6 screens (D2)
- Colour tiles carry meaning, not decoration: use `tone` on `Row` / `IconTile` (teal tracking, slate banks, amber alerts, emerald Maya, violet looks, rose privacy, blue account, gold help; green = money in / To get, red = money out / To give).
- Search-first lists: never dump a long catalogue (banks); show what was chosen, and results only after typing.
- One short grey line + one coloured tag per list row (People: last payment + To get / To give tag).
