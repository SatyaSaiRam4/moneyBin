# Feature inventory v6: design (D1)

| Area | Before | After |
|---|---|---|
| Header | Profile left, title, mic, search icon, bell | Logo left · search pill middle · bell (badge) + profile right · no mic |
| Bottom bar | Plain icons (`plan`, `mic`) in one accent | Home / People / Reports (bar chart) / Maya (voice mic): active tab in a tone-coloured filled pill, bold label |
| Eye (Home privacy) | Abstract leaf shape, bare | Real eye (almond, iris, pupil), slashed + dimmed when hidden; sits in a round tinted button on the hero card |
| Icon tiles | Flat `accentSoft` square, one colour | Layered 3D-feel tile (base, deeper lower half, gloss, inner border), 12 tones, colour by meaning (auto from the icon) |
| Payment row | `purpose · 3:20 PM · PhonePe` in one grey line; "Received/Sent" | Name · purpose only (grey) · blue time tag · source tag (own colour) · Got / Paid in red/green |
| Date header | Grey label | Small bold label + hairline |
| Home | Flat card, bare quick actions | Tinted hero surface, bigger numeral, quick actions with Add (green) / Dues (violet) / Maya (teal) tiles, banner with warn tile |
| Payment detail | Amount, grey meta line | Got/Paid + time + source tags on the hero; sections Name · What for · When · Where it came from with a plain "Saved automatically from your bank SMS / Added by you" line |
| Tab titles | Big title in the bar | Small heading under the bar (People, Reports); none on Home |

New public API: `Tag`, `sourceTone`, `txnSourceTag`, `IconTile` / `Row` / `ActionBar` `tone`, `IconTile size`, `Icon fill`, `TxnRow showSource`,
`ListRow meta / titleLines / subtitleLines`, theme `toneColors` `toneForIcon` `withAlpha` `SOURCE_TONES`, strings `d6.*` (`ui-v6-design.ts`).
Not verified on a device: no screenshots of real screens (icons / tiles / tags checked as an HTML render in headless Chrome only).

## Density + one-screen payment detail (E1)

| Area | Before | After |
|---|---|---|
| Home hero tint | 150px layer with a 60px bottom curve, cut through "Left over" | one full-card layer (`top:0,bottom:0`, 45% opacity), card padding 12, left-over number 48/54 |
| Home recent row | ~110px: title, grey purpose, separate tag line, amount + Got/Paid word | ~68px: avatar 40 · name + amount on one line · purpose + time tag + source tag on one line |
| Quick tiles / banner | 72px / 52px | 64px / 44px, gap 8 |
| Payment detail | big title, hero, Name card, Type row, What-for box, When card, From card, actions | back arrow only; hero (name, Change, amount, tags); ONE What-for input with quick chips; When + From side by side; Photo + Voice note card; "With <Name>" history (last 3) + See all; one More button |
| Type of spending | own row on the screen | derived from chip/text (category match on save); manual pick moved into More |
| Voice note | big tile + separate delete button | slim row (play + time + trash); recorder shows red dot "Recording · Tap to stop", then "Saved" |
| Shared tokens | ROW 64/52, SCREEN_PAD 20, SECTION_GAP 24, Card pad 16, section title top 24 | ROW 58/48, SCREEN_PAD 16, SECTION_GAP 16, Card pad 14, section title top 16, date header top 12 |
