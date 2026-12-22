/**
 * Real-user audit (sweep): every screen of the app opens — in English, Telugu and Hindi, light and
 * dark — without the "This page could not open" fallback and without a raw translation key
 * (`people.title`, `grp.list.new` …) anywhere a person can see or hear it.
 */
import ReactTestRenderer from 'react-test-renderer';
import { SCREENS } from '../src/navigation/AppNavigator';
import type { RouteName } from '../src/navigation/routes';
import { renderApp, type Harness } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

/** A raw i18n key: lowercase segment, a dot, a word (not "1.5", not an e-mail, not a file name). */
export const RAW_KEY = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z][a-zA-Z0-9]*)+$/;
const NOT_KEYS = /\.(png|jpe?g|pdf|csv|xlsx|com|in|app|org|net|json)$/i;

/** Every string a person sees (Text) or hears (accessibility labels, placeholders). */
export function visibleStrings(tree: ReactTestRenderer.ReactTestRenderer): string[] {
  const out: string[] = [];
  tree.root.findAll(() => true).forEach(n => {
    if ((n.type as unknown) === 'Text') {
      [n.props.children]
        .flat(Infinity)
        .forEach((c: unknown) => typeof c === 'string' && out.push(c));
    }
    if (typeof n.type === 'string') {
      for (const p of ['accessibilityLabel', 'placeholder', 'accessibilityHint']) {
        if (typeof n.props[p] === 'string') {
          out.push(n.props[p]);
        }
      }
    }
  });
  return out.map(s => s.trim()).filter(Boolean);
}

export const rawKeys = (tree: ReactTestRenderer.ReactTestRenderer) =>
  visibleStrings(tree).filter(s => RAW_KEY.test(s) && !NOT_KEYS.test(s));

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
