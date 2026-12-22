/**
 * One top pattern on every tab: app bar (logo · search · bell · you), then ONE slim toolbar —
 * the tab's own switch on the LEFT, round icon buttons on the RIGHT. No big tab title and no
 * second "add" button floating over the list.
 */
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const count = (h: Awaited<ReturnType<typeof renderApp>>, testID: string) =>
  h.tree.root.findAllByProps({ testID }).filter(n => typeof n.type === 'string').length;

test('every tab root: app bar + one toolbar, no big title', async () => {
  const h = await renderApp({ seenGuides: ['home', 'people', 'reports-save', 'reports-spent'] });
  const cases: [string, string, string[]][] = [
    ['home', 'Home', ['home-month-prev', 'home-privacy']],
    ['people', 'People', ['people-add']],
    ['reports', 'Reports', ['rep-download', 'rep-more']],
    ['maya', 'Maya', ['maya-settings']],
  ];
  for (const [tab, route, buttons] of cases) {
    await h.go(tab as never, route as never);
    expect(h.has('header-search')).toBe(true);
    expect(h.tree.root.findAllByProps({ testID: 'tab-toolbar' }).length).toBeGreaterThan(0);
    expect(h.tree.root.findAllByProps({ testID: 'tab-title' })).toHaveLength(0);
    buttons.forEach(b => expect(h.has(b)).toBe(true));
  }
  await h.unmount();
}, 60000);

test('People: the "+" is the only add button; on Groups it starts a group', async () => {
  const h = await renderApp({ seenGuides: ['people'] });
  await h.go('people', 'People');
  expect(count(h, 'people-add')).toBe(1);
  expect(h.text()).not.toContain('Add person');
  await h.press('people-section-groups');
  expect(h.has('groups-new')).toBe(true);
  expect(h.has('people-add')).toBe(false);
  await h.press('groups-new');
  expect(h.text()).toMatch(/group/i);
  await h.unmount();
}, 30000);

test('Maya settings opens from the Maya toolbar', async () => {
  const h = await renderApp();
  await h.go('maya', 'Maya');
  await h.press('maya-settings');
  const stack = h.nav.stacks[h.nav.tab];
  expect(stack[stack.length - 1].name).toBe('MayaSettings');
  await h.unmount();
}, 30000);
