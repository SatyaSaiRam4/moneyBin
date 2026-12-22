/**
 * Real-user audit (sweep): every screen of the app opens — in English, Telugu and Hindi, light and
 * dark — without the "This page could not open" fallback and without a raw translation key
 * (`people.title`, `grp.list.new` …) anywhere a person can see or hear it.
 */
import ReactTestRenderer from 'react-test-renderer';
import { SCREENS } from '../src/navigation/AppNavigator';
import type { RouteName } from '../src/navigation/routes';
import { renderApp, type Harness } from '../testUtils/appHarness';
import { RAW_KEY, rawKeys } from '../testUtils/rawKeys';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const TAB_OF: Partial<Record<RouteName, 'home' | 'people' | 'reports' | 'maya'>> = {
  People: 'people',
  PersonDetail: 'people',
  GroupDetail: 'people',
  Money: 'people',
  Reports: 'reports',
  Maya: 'maya',
  Ask: 'maya',
};

async function paramsFor(h: Harness, name: RouteName): Promise<unknown> {
  switch (name) {
    case 'TransactionDetail':
      return { id: (await h.settle(h.api.listTransactions({ limit: 5 }))).items[0].id };
    case 'PersonDetail':
      return { id: (await h.settle(h.api.listPersons()))[0].id };
    case 'GroupDetail':
      return { id: (await h.settle(h.api.groups.list({})))[0].id };
    case 'AccountDetail':
      return { id: (await h.settle(h.api.listAccounts()))[0].id };
    case 'StatementRecon':
      return { importId: 'missing-import' };
    default:
      return undefined;
  }
}

const ROUTES = Object.keys(SCREENS) as RouteName[];

async function sweep(lang: 'en' | 'te' | 'hi', theme: 'dark' | 'light') {
  const h = await renderApp(
    { language: lang, seenGuides: ['home', 'people', 'reports-save', 'reports-spent', 'groups', 'maya'] },
    theme,
  );
  const problems: string[] = [];
  for (const name of ROUTES) {
    const params = await paramsFor(h, name);
    const tab = TAB_OF[name] ?? 'home';
    await h.go(tab, name, params);
    const text = h.text();
    // (StatementRecon is opened with an id that does not exist: its calm error card is right)
    const failed =
      name === 'StatementRecon' ? /This page could not open/ : /This page could not open|Couldn.t load this|Try again/;
    if (failed.test(text)) {
      const i = text.search(failed);
      problems.push(`${name}: failed → ${text.slice(Math.max(0, i - 80), i + 120)}`);
    }
    const stack = h.nav.stacks[h.nav.tab];
    const top = stack[stack.length - 1]?.name;
    if (top !== (name === 'Ask' ? 'Maya' : name)) {
      problems.push(`${name}: did not open (top is ${top})`);
    }
    const bad = text.match(/\b(undefined|NaN|null|\[object Object\]|Infinity)\b/);
    if (bad) {
      const i = text.indexOf(bad[0]);
      problems.push(`${name}: shows "${bad[0]}" → …${text.slice(Math.max(0, i - 60), i + 40)}…`);
    }
    const keys = rawKeys(h.tree);
    if (keys.length) {
      problems.push(`${name}: raw keys ${[...new Set(keys)].join(', ')}`);
    }
    // back to a clean stack for the next screen
    await ReactTestRenderer.act(async () => {
      h.nav.resetTab(tab);
    });
  }
  await h.unmount();
  return problems;
}

test.each([
  ['en', 'dark'],
  ['te', 'light'],
  ['hi', 'dark'],
] as const)('every screen opens in %s (%s) with no crash and no raw key', async (lang, theme) => {
  expect(await sweep(lang, theme)).toEqual([]);
}, 240000);

test('the raw-key check catches keys and leaves normal text alone', () => {
  for (const k of ['people.title', 'grp.list.new', 'ui.month.12', 'tb.mayaSettings']) {
    expect(RAW_KEY.test(k)).toBe(true);
  }
  for (const s of ['1.5', 'Mr. Rao', 'lakshmi@okaxis', 'Netflix', '₹1,000.50', 'v1.2']) {
    expect(RAW_KEY.test(s)).toBe(false);
  }
});

test.each(['en', 'te'] as const)('every demo payment, person and group page opens cleanly (%s)', async lang => {
  const h = await renderApp({ language: lang, seenGuides: ['home', 'people', 'groups'] });
  const txs = (await h.settle(h.api.listTransactions({ limit: 500 }))).items;
  const persons = await h.settle(h.api.listPersons());
  const groups = await h.settle(h.api.groups.list({ include_archived: true }));
  expect(txs.length).toBeGreaterThan(20);
  const problems: string[] = [];
  const check = (what: string) => {
    const text = h.text();
    if (/This page could not open|Couldn.t load this/.test(text)) {
      problems.push(`${what}: failed`);
    }
    const bad = text.match(/\b(undefined|NaN|null|\[object Object\])\b/);
    if (bad) {
      problems.push(`${what}: shows ${bad[0]}`);
    }
    const keys = rawKeys(h.tree);
    if (keys.length) {
      problems.push(`${what}: raw keys ${[...new Set(keys)].join(', ')}`);
    }
  };
  const open = async (tab: 'home' | 'people', name: RouteName, params: unknown, what: string) => {
    await h.go(tab, name, params);
    check(what);
    await ReactTestRenderer.act(async () => h.nav.resetTab(tab));
  };
  for (const x of txs) {
    await open('home', 'TransactionDetail', { id: x.id }, `payment ${x.id} (${x.kind}/${x.status}/${x.source})`);
  }
  for (const p of persons) {
    await open('people', 'PersonDetail', { id: p.id }, `person ${p.display_name}`);
  }
  for (const g of groups) {
    await open('people', 'GroupDetail', { id: g.id }, `group ${g.name}`);
  }
  expect(problems).toEqual([]);
  await h.unmount();
}, 300000);
