> **Status note:** Historical. The Shopping section is obsolete: Shopping was REMOVED (19 Dec 2026). Current status: `PROJECT_STATUS.md`.

# Feature inventory V3 — People, Money lists, Payments, Shopping, Maya

Before → after. Nothing was deleted; every route and API method is still registered.

## People tab
| Before | After |
|---|---|
| Two summary cards (owed / owe), caption, big "Add a person" button, search field, one card of rows with a net badge | Search bar, chips **All · They owe me · I owe**, a "Money to receive and pay" row, chat-style rows (avatar, name, grey last activity, one green/red amount), floating "＋ Add person" (`people-add`) |
| People / Groups segmented switch | Same switch (`PeopleGroupsToggle`), Groups list unchanged |
| Questions only in Notifications / Home | One amber banner "N payments need your answer" → NeedsAnswer |
| Sorted by biggest balance | Sorted by latest payment (quiet people A–Z last) — `peopleList.ts` |

## Person page
| Before | After |
|---|---|
| Avatar, Edit, balance card, big main action + 3 tiles, loans, totals card, history list, More options | Avatar, ONE big balance sentence, action row (Request · Mark as paid back · Add payment), chat-style timeline (got = left green, paid = right red, grouped by day, tap → detail) |
| Edit, Lend/Borrow tiles, loans, totals + date range, by-kind, identities (aliases), accuracy, purposes/apps extras, export, share ledger, merge | All under **Details** (1 tap): Edit, other actions, loans, totals, identities, merge, export … |

## Money to receive / pay
Unchanged screen (already 3 lists: Money to receive, Money to pay, Regular payments). Reached from the new Money row on People and the Home balance chips. Repayment suggestions stay at the top of each list.

## Payments list
| Before | After |
|---|---|
| Search; chips Paid, Got, When, More filters, Clear (wrapping) | Search; ONE horizontal chip row: Got, Paid, When, Needs answer, Filters (n), Clear |
| No totals | Totals line "Paid ₹… · Got ₹…" for the shown payments (`paymentFilters.ts`) |
| Account filter missing | **Account** (each bank / cash) in Filters |
| Status, kind, app, category, needs-review in "More filters" | Same, in "Filters" |

## Payment detail
Hero keeps amount, who, when. Three badges (status, confirmed, kind) → one badge only when not confirmed/not counted. Kind and Status rows moved under More. New "Split" button next to Ask Maya. Edit person/category, purpose, bill photo / voice note, sources, delete unchanged.

## Shopping (Smart Cart)
| Before | After |
|---|---|
| Section title, tiles (Scan first), info note, big cards for trips with budget bars, "Past shopping trips" | Four tiles in the order Quick calculator · Speak your list · Scan products · Scan the full bill, one grey line, "Trips in progress" and "Past trips" as chat-style rows |
| Price history | Not on the dashboard; reached from an item's "Past prices" (`CartPrices` route kept) |
| New trip sheet | Unchanged: store, budget; currency / warning % already under More |

## Maya
| Before | After |
|---|---|
| Cards for every message, big gold mic with label, separate Send button, "You can say" chip list in the scroll | Chat background, user bubbles in brand colour (right), Maya bubbles soft grey with "M" avatar (left), confirmation card as a bubble (Yes / No / Change unchanged), status line (Listening… / Thinking… / Speaking…, "🎤 microphone is on"), 4 suggestion chips above the bar when empty, message bar: text box + round mic (becomes round Send when you type) + Stop while busy |
| Review, consent, timings panel (dev), retry, undo, interrupt | Unchanged |

## Hidden / not present
No premium or upsell screens exist in this codebase. Standalone price history is off every menu. Old Loans screens were already replaced by Money to receive / pay before this pass.
