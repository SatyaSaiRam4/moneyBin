import type { Transaction } from '../src/api/types';
import {
  applyLocalFilters,
  paymentTotals,
} from '../src/screens/transactions/paymentFilters';

const X = (
  id: string,
  d: 'in' | 'out',
  amt: number,
  account_id: string | null,
  status = 'success',
) =>
  ({ id, direction: d, amount_paise: amt, account_id, status }) as Transaction;

const items = [
  X('1', 'out', 420000, 'a'),
  X('2', 'in', 100000, 'b'),
  X('3', 'out', 5000, null),
  X('4', 'out', 999, 'a', 'failed'),
];

test('totals count only payments that went through', () => {
  expect(paymentTotals(items)).toEqual({ paid: 425000, got: 100000 });
});

test('account filter and hidden payments', () => {
  expect(applyLocalFilters(items, { accountId: 'a' }).map(x => x.id)).toEqual([
    '1',
    '4',
  ]);
  expect(applyLocalFilters(items, { accountId: 'none' }).map(x => x.id)).toEqual(
    ['3'],
  );
  expect(
    applyLocalFilters(items, { hiddenIds: new Set(['1', '2']) }).map(x => x.id),
  ).toEqual(['3', '4']);
});
