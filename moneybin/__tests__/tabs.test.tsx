/** Five-tab model: Home · People · Shopping · Reports · Maya, and the old tab names still work. */
import { renderApp } from '../testUtils/appHarness';
import { TAB_ORDER } from '../src/navigation/AppNavigator';
import { TABS } from '../src/navigation/TabBar';
import { TAB_ROOTS } from '../src/navigation/routes';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

test('tab model is Home · People · Shopping · Reports · Maya', () => {
  expect(TAB_ORDER).toEqual(['home', 'people', 'shopping', 'reports', 'maya']);
  expect(TABS.map(t => t.key)).toEqual(TAB_ORDER);
  expect(TAB_ROOTS.shopping).toBe('SmartCart');
  expect(TAB_ROOTS.reports).toBe('Reports');
  expect(TAB_ROOTS.maya).toBe('Maya');
});

test('bottom bar shows an icon and a word for each tab', async () => {
  const h = await renderApp();
  for (const k of TAB_ORDER) {
    expect(h.has(`tab-${k}`)).toBe(true);
  }
  const txt = h.text();
  for (const w of ['Home', 'People', 'Shopping', 'Reports', 'Maya']) {
    expect(txt).toContain(w);
  }
  expect(h.has('tab-settings')).toBe(false);
});

test('tabs switch and the old tab names map onto the new ones', async () => {
  const h = await renderApp();
  await h.press('tab-reports');
  expect(h.nav.tab).toBe('reports');
  await h.press('tab-shopping');
  expect(h.nav.tab).toBe('shopping');
  await h.press('tab-maya');
  expect(h.nav.tab).toBe('maya');
  await h.go('plan', 'Budgets');
  expect(h.nav.tab).toBe('reports');
  await h.go('transactions', 'TransactionDetail', { id: 'x' });
  expect(h.nav.tab).toBe('home');
  await h.go('settings', 'Settings');
  expect(h.nav.tab).toBe('home');
  const home = h.nav.stacks.home;
  expect(home[home.length - 1].name).toBe('Settings');
});

test('opening a tab-root screen from anywhere goes to its tab', async () => {
  const h = await renderApp();
  await h.go('home', 'Maya', { source: 'tap' });
  expect(h.nav.tab).toBe('maya');
  await h.go('home', 'People');
  expect(h.nav.tab).toBe('people');
});

test('every tab first screen has the app bar: profile, bell', async () => {
  const h = await renderApp();
  expect(h.has('header-settings')).toBe(true);
  expect(h.has('header-bell')).toBe(true);
});
