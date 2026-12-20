/** The "All accounts" chip only shows when the user has 2 or more accounts. */
import { renderApp } from '../testUtils/appHarness';
import { showAccountChip } from '../src/utils/accountChip';
import type { Account } from '../src/api/types';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const acc = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `a${i}` }) as Account);

test('rule: hidden for 0 and 1 accounts, shown for 2 or more', () => {
  expect(showAccountChip(undefined)).toBe(false);
  expect(showAccountChip(acc(0))).toBe(false);
  expect(showAccountChip(acc(1))).toBe(false);
  expect(showAccountChip(acc(2))).toBe(true);
  expect(showAccountChip(acc(5))).toBe(true);
});

test('Home shows the chip when there are several accounts (demo data)', async () => {
  const h = await renderApp({}, 'light');
  const n = (await h.settle(h.api.listAccounts())).length;
  expect(n).toBeGreaterThanOrEqual(2);
  expect(h.has('home-account-chip')).toBe(true);
  await h.unmount();
}, 30000);

test('Reports: with one account there is no account chip', async () => {
  const h = await renderApp({}, 'light');
  const list = await h.settle(h.api.listAccounts());
  for (const a of list.slice(1)) {
    await h.settle(h.api.deleteAccount(a.id));
  }
  expect(await h.settle(h.api.listAccounts())).toHaveLength(1);
  await h.press('tab-reports');
  expect(h.text()).toContain('This month');
  expect(h.text()).not.toContain('This month All accounts');
  await h.unmount();
}, 30000);

test('Reports: with two accounts the chip is there', async () => {
  const h = await renderApp({}, 'light');
  await h.press('tab-reports');
  expect(h.text()).toContain('This month All accounts');
  await h.unmount();
}, 30000);
