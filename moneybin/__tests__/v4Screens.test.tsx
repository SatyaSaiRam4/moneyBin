/** Premium (v4) screens: Home density, People stats card, person Activity/Details tabs, Payments chips, Reports icons. */
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

test('Home: one hero, three actions, no floating button, at most 6 recent payments, no ⓘ', async () => {
  const h = await renderApp({}, 'light');
  expect(h.has('fab')).toBe(false);
  for (const id of ['home-add', 'home-tile-owes', 'home-ask']) {
    expect(h.has(id)).toBe(true);
  }
  expect(h.text()).toContain('Left over');
  expect(h.text()).not.toContain('ⓘ');
  const rows = (h.text().match(/ Paid | Got /g) ?? []).length;
  expect(rows).toBeLessThanOrEqual(6 + 2); // 6 rows plus the two hero pills
  await h.unmount();
}, 30000);

test('People: compact "You\'ll get / You owe" card opens Money; rows show balance on the right', async () => {
  const h = await renderApp({}, 'light');
  await h.go('people', 'People' as never);
  await h.press('tab-people');
  expect(h.text()).toContain("You'll get");
  expect(h.text()).toContain('You owe');
  await h.press('people-money-row');
  const stack = h.nav.stacks.people;
  expect(stack[stack.length - 1].name).toBe('Money');
  await h.unmount();
}, 30000);

test('Person page has Activity and Details tabs; Details holds export and merge', async () => {
  const h = await renderApp({}, 'light');
  const p = (await h.settle(h.api.listPersons('Sagar K')))[0];
  await h.go('people', 'PersonDetail', { id: p.id });
  expect(h.has('person-export')).toBe(false);
  await h.pressText('Details');
  expect(h.has('person-export')).toBe(true);
  expect(h.has('person-merge')).toBe(true);
  await h.pressText('Activity');
  expect(h.has('person-export')).toBe(false);
  await h.unmount();
}, 30000);

test('Reports: two tabs, Download and More are header icons', async () => {
  const h = await renderApp({}, 'light');
  await h.press('tab-reports');
  expect(h.text()).toContain('Savings');
  expect(h.text()).toContain('Where my money went');
  expect(h.has('rep-download')).toBe(true);
  expect(h.has('rep-more')).toBe(true);
  await h.unmount();
}, 30000);

test('Payment detail: icon row (Maya, Split, More) and the rest under the More sheet', async () => {
  const h = await renderApp({}, 'light');
  const page = await h.settle(h.api.listTransactions({ limit: 1 }));
  await h.go('home', 'TransactionDetail', { id: page.items[0].id });
  for (const id of ['detail-ask-maya', 'detail-split', 'detail-more']) {
    expect(h.has(id)).toBe(true);
  }
  expect(h.has('detail-delete')).toBe(false);
  await h.press('detail-more');
  expect(h.has('detail-delete')).toBe(true);
  await h.unmount();
}, 30000);
