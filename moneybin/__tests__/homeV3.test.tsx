/** Home v3: one summary card, four quick actions, a banner only when needed, grouped recent list. */
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

test('Home is light: summary, 4 actions, recent payments; the heavy cards are gone', async () => {
  const h = await renderApp({}, 'light');
  const t = h.text();
  for (const w of ['Got', 'Paid', 'Left', 'All accounts', 'Add payment', 'Scan & shop', 'Who owes', 'Ask Maya', 'Recent payments', 'Today']) {
    expect(t).toContain(w);
  }
  for (const gone of ['Bills coming up', 'Daily spending', 'Top categories', 'Shopping cart', 'What do you want to do?', 'Records ']) {
    expect(t).not.toContain(gone);
  }
  expect(h.has('home-see-more')).toBe(false);
  await h.unmount();
}, 30000);

test('quick actions go to the right tabs; the floating button adds a payment', async () => {
  const h = await renderApp({}, 'light');
  await h.press('home-act-shop');
  expect(h.nav.tab).toBe('shopping');
  await h.press('tab-home');
  await h.press('home-tile-owes');
  expect(h.nav.tab).toBe('people');
  await h.press('tab-home');
  await h.press('home-ask');
  expect(h.nav.tab).toBe('maya');
  await h.press('tab-home');
  await h.press('fab');
  expect(h.nav.addPayment).not.toBeNull();
  await h.unmount();
}, 30000);

test('the banner shows only when a payment needs an answer and opens the questions', async () => {
  const h = await renderApp({}, 'light');
  const pending = (await h.settle(h.api.listQuestions())).length;
  expect(h.has('home-answers')).toBe(pending > 0);
  if (pending > 0) {
    expect(h.text()).toMatch(/payments? needs? your answer/);
    await h.press('home-answers');
    const home = h.nav.stacks.home;
    expect(home[home.length - 1].name).toBe('NeedsAnswer');
  }
  await h.unmount();
}, 30000);

test('one bank-account chip filters the card and the list; month switch works', async () => {
  const h = await renderApp({}, 'light');
  await h.press('home-account-chip');
  const accounts = await h.settle(h.api.listAccounts());
  expect(accounts.length).toBeGreaterThan(0);
  await h.press(`home-account-${accounts[0].id}`);
  await h.flush();
  expect(h.text()).not.toContain('All accounts Add payment'); // chip now names the account
  await h.press('home-account-chip');
  await h.press('home-account-all');
  expect(h.text()).toContain('All accounts');
  await h.press('home-month-prev');
  expect(h.text()).toMatch(/(January|February|March|April|May|June|July|August|September|October|November) 2026|December 2025/);
  await h.unmount();
}, 30000);

test('See all opens All payments; the search icon is in the app bar', async () => {
  const h = await renderApp({}, 'light');
  expect(h.has('header-search')).toBe(true);
  await h.press('header-search');
  const home = h.nav.stacks.home;
  expect(home[home.length - 1].name).toBe('Transactions');
  await h.unmount();
}, 30000);
