/** Real-user audit helper: tap every button of one screen (see __tests__/realUserTaps*.test.tsx). */
import ReactTestRenderer from 'react-test-renderer';
import type { RouteName } from '../src/navigation/routes';
import { renderApp, type Harness } from './appHarness';
import { rawKeys } from './rawKeys';

export type Tab = 'home' | 'people' | 'reports' | 'maya';

/** testIDs of the pressables on the current top screen (not the tab bar / app bar). */
function buttons(h: Harness): string[] {
  const ids = h.tree.root
    .findAll(n => typeof n.props.testID === 'string' && typeof n.props.onPress === 'function')
    .map(n => n.props.testID as string)
    .filter(id => !/^(tab-|header-)/.test(id));
  return [...new Set(ids)];
}

export async function tapAll(lang: 'en' | 'te', tab: Tab, name: RouteName, params: (h: Harness) => Promise<unknown>) {
  const h = await renderApp({
    language: lang,
    seenGuides: ['home', 'people', 'reports-save', 'reports-spent', 'groups', 'maya', 'add'],
  });
  const p = await params(h);
  const open = async () => {
    await ReactTestRenderer.act(async () => {
      h.nav.closeAddPayment();
      h.nav.resetTab(tab);
    });
    await h.flush();
    if (name !== ({ home: 'Home', people: 'People', reports: 'Reports', maya: 'Maya' } as const)[tab]) {
      await h.go(tab, name, p);
    } else {
      await ReactTestRenderer.act(async () => h.nav.switchTab(tab));
      await h.flush();
    }
  };
  await open();
  const ids = buttons(h);
  const problems: string[] = [];
  for (const id of ids) {
    await open();
    if (!h.has(id)) {
      continue; // only shown in some states
    }
    try {
      await h.press(id);
    } catch (e) {
      problems.push(`${id}: threw ${(e as Error).message}`);
      continue;
    }
    const text = h.text();
    if (/This page could not open/.test(text)) {
      problems.push(`${id}: crashed`);
    }
    const bad = text.match(/\b(undefined|NaN|\[object Object\])\b/);
    if (bad) {
      const i = text.indexOf(bad[0]);
      problems.push(`${id}: shows "${bad[0]}" …${text.slice(Math.max(0, i - 50), i + 30)}…`);
    }
    const keys = rawKeys(h.tree);
    if (keys.length) {
      problems.push(`${id}: raw keys ${[...new Set(keys)].join(', ')}`);
    }
  }
  await h.unmount();
  return { problems, count: ids.length };
}

const firstTx = async (h: Harness) => ({ id: (await h.settle(h.api.listTransactions({ limit: 5 }))).items[0].id });
const firstPerson = async (h: Harness) => ({ id: (await h.settle(h.api.listPersons('Sagar K')))[0].id });
const firstGroup = async (h: Harness) => ({ id: (await h.settle(h.api.groups.list({})))[0].id });
const none = async () => undefined;

export const SCREENS: [string, Tab, RouteName, (h: Harness) => Promise<unknown>][] = [
  ['Home', 'home', 'Home', none],
  ['Payment', 'home', 'TransactionDetail', firstTx],
  ['All payments', 'home', 'Transactions', none],
  ['People', 'people', 'People', none],
  ['Person', 'people', 'PersonDetail', firstPerson],
  ['Dues', 'people', 'Money', none],
  ['Group', 'people', 'GroupDetail', firstGroup],
  ['Reports', 'reports', 'Reports', none],
  ['Maya', 'maya', 'Maya', none],
  ['Settings', 'home', 'Settings', none],
  ['Alerts', 'home', 'Notifications', none],
  ['To answer', 'home', 'NeedsAnswer', none],
];

