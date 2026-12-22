/** E2: compact bank empty row, duplicate-people banner, Dues list-first layout, new strings. */
import { StyleSheet } from 'react-native';
import { PART_TABLES } from '../src/i18n/parts';
import { findDuplicatePeople, normName } from '../src/screens/people/PeopleScreen';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const has = (h: { tree: { root: { findAllByProps: (p: object) => unknown[] } } }, id: string) =>
  h.tree.root.findAllByProps({ testID: id }).length > 0;

test('new strings exist in en/te/hi and the English avoids "owe"', () => {
  for (const k of ['dd.line', 'dd.empty', 'pp.dup', 'pp.merge', 'perm.required', 'perm.optional', 'perm.allow', 'perm.openSettings', 'perm.why.sms']) {
    for (const l of ['en', 'te', 'hi'] as const) {
      expect(PART_TABLES[l][k]?.length).toBeGreaterThan(1);
    }
    expect(PART_TABLES.en[k]).not.toMatch(/\bowe[sd]?\b/i);
  }
});

test('name matching ignores case and extra spaces', () => {
  expect(normName('  Munawar   Gait ')).toBe('munawar gait');
  const mk = (id: string, n: string) => ({ id, display_name: n }) as never;
  expect(findDuplicatePeople([mk('1', 'Ravi'), mk('2', 'Munawar Gait'), mk('3', 'munawar  gait')])?.map((p: { id: string }) => p.id)).toEqual(['2', '3']);
  expect(findDuplicatePeople([mk('1', 'Ravi'), mk('2', 'Sam')])).toBeNull();
});

describe('screens', () => {
  test('Banks you use: empty state is ONE compact row (48), no illustrated block', async () => {
    const h = await renderApp({ seenGuides: ['tracking'] });
    await h.go('settings', 'Banks');
    expect(h.text()).toContain('No bank chosen yet');
    expect(h.text()).not.toContain('Search above and tap your bank');
    const node = h.tree.root.findAllByProps({ testID: 'bank-empty' })[0];
    expect(StyleSheet.flatten(node.props.style).height).toBe(48);
    await h.unmount();
  }, 30000);

  test('People: "2 people look the same · Merge" banner opens the merge confirm', async () => {
    const h = await renderApp({}, 'light');
    await h.settle(h.api.createPerson({ display_name: 'Munawar Gait' }));
    await h.settle(h.api.createPerson({ display_name: 'munawar  gait' }));
    await h.go('people', 'People');
    expect(has(h, 'people-dup')).toBe(true);
    expect(h.text()).toContain('2 people look the same');
    await h.press('people-dup-merge');
    expect(h.text()).toContain('Merge');
    await h.unmount();
  }, 30000);

  test('People tab uses ONE combined filter (no two-chip strip) and one hint line', async () => {
    const h = await renderApp({}, 'light');
    await h.go('people', 'People');
    expect(has(h, 'due-chips')).toBe(false);
    expect(has(h, 'people-filter')).toBe(true);
    expect(has(h, 'people-due-hint')).toBe(true);
    await h.unmount();
  }, 30000);
});
