import type { Person, Transaction } from '../src/api/types';
import {
  buildPeopleRows,
  lastActivityMap,
  totalsOf,
  type NetPos,
} from '../src/screens/people/peopleList';

const P = (id: string, name: string) => ({ id, display_name: name }) as Person;
const T = (person_id: string, at: string, d: 'in' | 'out', amt: number) =>
  ({ person_id, occurred_at: at, direction: d, amount_paise: amt }) as Transaction;

const persons = [P('a', 'Asha'), P('b', 'Bala'), P('c', 'Chitra'), P('d', 'Dev')];
const positions = new Map<string, NetPos>([
  ['a', { receivable: 200000, payable: 0, hasAny: true }],
  ['b', { receivable: 0, payable: 50000, hasAny: true }],
  ['c', { receivable: 1000, payable: 1000, hasAny: true }],
]);
const last = lastActivityMap([
  T('a', '2026-12-01T10:00:00Z', 'in', 100),
  T('a', '2026-12-10T10:00:00Z', 'out', 500),
  T('b', '2026-12-15T10:00:00Z', 'in', 300),
]);

test('last activity keeps the newest payment per person', () => {
  expect(last.get('a')).toEqual({
    at: '2026-12-10T10:00:00Z',
    amount: 500,
    direction: 'out',
  });
});

test('people are sorted by latest activity, quiet people A–Z at the end', () => {
  const rows = buildPeopleRows(persons, positions, last, 'all');
  expect(rows.map(r => r.person.id)).toEqual(['b', 'a', 'c', 'd']);
});

test('filters: They owe me / I owe use the net balance', () => {
  expect(
    buildPeopleRows(persons, positions, last, 'owe').map(r => r.person.id),
  ).toEqual(['a']);
  const iowe = buildPeopleRows(persons, positions, last, 'iowe');
  expect(iowe.map(r => r.person.id)).toEqual(['b']);
  expect(iowe[0].net).toBe(-50000);
});

test('totals add up what is owed to you and what you owe', () => {
  expect(totalsOf(positions)).toEqual({ receive: 200000, pay: 50000 });
});
