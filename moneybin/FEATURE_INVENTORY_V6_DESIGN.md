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
