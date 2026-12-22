# Feature inventory — v6 final polish (premium + consistency)

Every feature is still reachable; this pass changes look, layout and removes duplicated controls only.

## Shared components (structural consistency)
| component | before | after |
|---|---|---|
| `Card` | radius 20, hairline border | radius 16, 1 px `border` (stronger light `#DDE2E9` / dark `#2E3540`), padding 14 |
| `HeroCard` (new) | Home only had a half-opacity tint | tone wash + deeper bottom band + 1 px tone border; used by Home, payment detail, groups, Settings profile |
| `Section` / `SectionHeader` / `DateGroupHeader` | 20 pt headings, hairline card | 13 pt letter-spaced muted label above a 1 px bordered card; inset dividers after the tile |
| `Row` / `ListRow` | 40 tile, 17 pt title | 36 tile (20 glyph), 16 pt title, `divider` colour |
| `TxnRow` | name+amount line, then purpose + time tag + source tag + status on ONE cramped line; name/avatar opened the person | two columns: name / what-for (or "Add what for") on the left; amount / "time · source" with a source dot on the right; whole row opens the payment |
| `TxnList` (new) | rows with bottom hairlines on the page | one bordered card per day with inset dividers |
| `Chip` | 40 high, soft accent when selected | 36 high, bordered; filled with its tone when selected; `tone` prop |
| `SegmentedControl` | label only | optional `sub` amount + `tone` per option; selected segment has a tone border |
| `IconButton` | 48 bare icon | 40 round, bordered |
| `Button` outline / `PrimaryButton` soft | grey border / pale fill | accent outline with accent text (one filled primary per screen) |
| `EmptyState` / `PlainEmptyState` | big centred medal + big filled button(s) | one `EmptyCard`: bordered card, 44 tone tile, one line (+ short line), one outline action, optional text link |
| `LoadingSkeleton` | loose bars | bars inside the same bordered list card |
| `Screen` header | 48 back chevron, 28 pt title on its own line | 40 round bordered back + 22/28 title inline; tab titles 22 too |

## Screens
| screen | before → after | duplicates removed |
|---|---|---|
| Home | tinted Card; tiles Add · Dues · Maya; rows opened the person when the name was tapped | `HeroCard`; tiles Add · Dues · **Add due** (opens Dues with the add sheet); day label + bordered `TxnList`; bordered month buttons, account chip, Got/Paid boxes and answer banner | Maya tile (Maya is a tab) |
| Payments list | rows in plain cards; name opened the person | day label (13 caps) + `TxnList`; Got/Paid chips tinted green/red; whole row opens the payment | empty state's "Add payment" (the floating Add button is the one add; empty state offers Import) |
| Payment detail | name opened the person + separate "Change"; time and source tags in the hero AND in When/From; "With <Name>" history card + "See all" button; Splits row AND Splits header action in More | tone `HeroCard`; name tap = change/assign (edit mark); time/source only in When/From; ONE slim "All payments with <Name> ›" link at the very bottom | "Change" text button, duplicated time/source tags, history card, second Split action |
| People tab | warning banner "N to answer"; To get / To give chips on top AND All/To get/To give chips below; FAB + empty-state Add | ONE `SegmentedControl` "All · To get ₹X · To give ₹Y" + one info line + "All dues ›" link; tiny amber "N to answer" tag; people in one bordered card | top summary chips, bottom filter chips, the big banner (Home keeps it), FAB while the empty state shows its own Add |
| Person page | timeline rows loose | each day's rows form one bordered card; rows open the payment | — |
| Dues | To get / To give chips AND Receive/Pay tabs; header "+ Add due" AND list-end "+ Add due" | ONE segmented "To get ₹X · To give ₹Y"; header Add due; empty list = one compact row that adds | summary chips, list-end Add due |
| Groups / group detail | plain total cards | tone `HeroCard`s (green get back / red pay); payment pickers use `TxnList` | — |
| Reports | bare 44 header icons | bordered 40 `IconButton`s (Download, More tools) | — |
| Maya | big avatar was a second "Talk to Maya" button next to the mic | avatar decorative; suggestion chips teal-tinted with border; bubbles bordered | duplicate Talk button |
| Settings | profile card AND Account row both opened Account; Maya row green; sign-out plain text | profile = accent `HeroCard` (opens the name editor only in demo); Maya teal, Tracking accent; sign-out red outline button | second way to Account |
| Settings sub-screens, Notifications, Needs answer, Vault, Import, Regular, Plan/Budgets/Goals, Insights, Accuracy | — | inherit the new Card / Section / Row / Chip / Segmented / EmptyCard / header automatically; hairline borders replaced by 1 px | — |
| Onboarding | 48 bare back, 24 side padding | 40 round bordered back, 16 padding, 30 pt brand | — |

## Tests
`__tests__/polishV6.test.tsx`: TxnRow columns, "Add what for" hint, row press opens the payment (component, Home,
payments list), detail has no history card but has the link and the name opens the picker, People has one filter,
Dues has one Add due, no screen (27 routes incl. payment detail and person page) shows two buttons with the same label,
dark tokens for the new colours, bordered Section card. Older tests updated for the new tokens (rows 60/52, radius 16,
title 22, border `#DDE2E9`) and the removed duplicates.

## Not verifiable without a device
Real rendering of the tone wash / borders on AMOLED dark mode, font scaling at 1.3×, and TalkBack reading order of
the two-column row.
