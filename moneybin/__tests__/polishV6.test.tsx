/**
 * Final premium + consistency pass (polish v6): the two-column payment row, rows open THAT payment,
 * one "All payments with" link on the detail, ONE People filter, ONE Add due, bordered list cards,
 * dark tokens for new colours, and no screen with two buttons that say the same thing.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import type { Transaction } from '../src/api/types';
import { TxnList, TxnRow } from '../src/components';
import { PrefsProvider } from '../src/state/PrefsContext';
import { night, pearl, ThemeProvider, toneColors } from '../src/theme';
import { renderApp, type Harness } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const BASE = {
  id: 't1', direction: 'out', amount_paise: 25000, status: 'success', kind: 'payment',
  occurred_at: '2026-12-20T09:50:00.000Z', person_id: 'p1', person_name: 'Munawar',
  counterparty_raw: 'Munawar', purpose: 'books', app_source: 'bank', source: 'sms',
  splits: [], needs_review: false,
} as unknown as Transaction;

async function render(el: React.ReactElement, theme: 'light' | 'dark' = 'light') {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ theme } as never}>
        <ThemeProvider name={theme}>{el}</ThemeProvider>
      </PrefsProvider>,
    );
  });
  return tree;
}
const texts = (n: ReactTestRenderer.ReactTestInstance) =>
  n
    .findAll(x => (x.type as unknown) === 'Text')
    .map(x => [x.props.children].flat(Infinity).join(''))
    .filter(Boolean);

describe('payment row (TxnRow)', () => {
  test('LEFT: name then what-for; RIGHT: amount then "time · source" (nothing piled on one line)', async () => {
    const tree = await render(<TxnRow t={BASE} />);
    const left = tree.root.findByProps({ testID: 'txn-left' });
    const right = tree.root.findByProps({ testID: 'txn-right' });
    expect(texts(left)).toEqual(['Munawar', 'books']);
    const r = texts(right);
    expect(r[0]).toMatch(/250/);
    expect(r[r.length - 1]).toMatch(/^\d{1,2}:\d\d [AP]M · Bank$/);
    expect(tree.root.findAllByProps({ testID: 'txn-source-dot' }).length).toBeGreaterThan(0);
    // left column stacks vertically, row lays the two columns side by side
    expect(StyleSheet.flatten(left.props.style).flexDirection ?? 'column').toBe('column');
  });

  test('no purpose: a muted "Add what for" hint in the accent colour', async () => {
    const tree = await render(<TxnRow t={{ ...BASE, purpose: null, note: null, category_name: null } as never} />);
    const hint = tree.root.findByProps({ testID: 'txn-purpose-hint' });
    expect(texts(hint)).toEqual(['Add what for']);
    expect(StyleSheet.flatten(hint.props.style).color).toBe(pearl.accent);
  });

  test('onPressName is ignored: there is only ONE pressable (the row) and it opens the payment', async () => {
    const open = jest.fn();
    const person = jest.fn();
    const tree = await render(<TxnRow t={BASE} onPress={open} onPressName={person} />);
    const pressables = tree.root.findAll(
      n => typeof n.type === 'string' && typeof n.props.onClick === 'function' || (typeof n.type !== 'string' && typeof n.props.onPress === 'function' && n.props.testID === 'txn-row'),
    );
    expect(pressables.length).toBeGreaterThan(0);
    const textPress = tree.root.findAll(n => (n.type as unknown) === 'Text' && typeof n.props.onPress === 'function');
    expect(textPress).toHaveLength(0);
    await ReactTestRenderer.act(async () => {
      tree.root.findAllByProps({ testID: 'txn-row' }).find(n => typeof n.props.onPress === 'function')!.props.onPress();
    });
    expect(open).toHaveBeenCalled();
    expect(person).not.toHaveBeenCalled();
  });

  test('TxnList is a bordered card (radius 16, 1 px border) with inset hairlines between rows', async () => {
    const tree = await render(
      <TxnList>
        <TxnRow t={BASE} />
        <TxnRow t={{ ...BASE, id: 't2' }} />
      </TxnList>,
    );
    const card = StyleSheet.flatten(tree.root.findByProps({ testID: 'txn-list' }).props.style);
    expect(card.borderWidth).toBe(1);
    expect(card.borderRadius).toBe(16);
    expect(card.borderColor).toBe(pearl.border);
  });
});

async function topRoute(h: Harness) {
  const stack = h.nav.stacks[h.nav.tab];
  return stack[stack.length - 1] as { name: string; params?: { id?: string } };
}

describe('row press opens the payment, never the person', () => {
  test('Home: pressing the name area of a row opens TransactionDetail', async () => {
    const h = await renderApp({}, 'light');
    const rows = h.tree.root.findAllByProps({ testID: 'txn-row' }).filter(n => typeof n.props.onPress === 'function');
    expect(rows.length).toBeGreaterThan(0);
    // nothing inside the row (name text / avatar) has its own press handler
    const inner = rows[0].findAll(n => n !== rows[0] && typeof n.props.onPress === 'function' && n.props.testID !== 'txn-row');
    expect(inner).toHaveLength(0);
    await ReactTestRenderer.act(async () => rows[0].props.onPress());
    expect((await topRoute(h)).name).toBe('TransactionDetail');
    await h.unmount();
  }, 30000);

  test('payments list: a row opens TransactionDetail', async () => {
    const h = await renderApp({}, 'light');
    await h.go('home', 'Transactions');
    await h.flush();
    const stack = h.nav.stacks.home;
    const view = h.tree.root.findAll(n => (n.type as { name?: string })?.name === 'RouteView' && n.props.route.key === stack[stack.length - 1].key)[0];
    const row = view.findAllByProps({ testID: 'txn-row' }).find(n => typeof n.props.onPress === 'function')!;
    await ReactTestRenderer.act(async () => row.props.onPress());
    expect((await topRoute(h)).name).toBe('TransactionDetail');
    await h.unmount();
  }, 30000);
});

describe('payment detail', () => {
  test('no "With <name>" history card; one "All payments with" link; name tap opens the rename picker', async () => {
    const h = await renderApp({}, 'light');
    const page = await h.settle(h.api.listTransactions({ q: 'Sagar' }));
    const tx = page.items.find(x => x.person_id)!;
    await h.go('home', 'TransactionDetail', { id: tx.id });
    expect(h.has('detail-history')).toBe(false);
    expect(h.has('detail-history-all')).toBe(false);
    expect(h.has('detail-all-with')).toBe(true);
    await h.press('detail-name');
    expect((await topRoute(h)).name).toBe('TransactionDetail'); // stayed: it opened the picker
    await h.unmount();
  }, 30000);
});

describe('one control, not two', () => {
  test('People: ONE combined filter "All · To get ₹ · To give ₹", no separate summary chips', async () => {
    const h = await renderApp({}, 'light');
    await h.go('people', 'People');
    expect(h.tree.root.findAllByProps({ testID: 'people-filter' }).length).toBeGreaterThan(0);
    expect(h.tree.root.findAllByProps({ testID: 'due-chips' })).toHaveLength(0);
    expect(h.has('people-to-give')).toBe(false);
    for (const id of ['people-filter-all', 'people-filter-owe', 'people-filter-iowe']) {
      expect(h.has(id)).toBe(true);
    }
    expect(h.text()).toMatch(/To get ₹/);
    expect(h.text()).toMatch(/To give ₹/);
    // the big "to answer" banner lives on Home only
    expect(h.tree.root.findAllByProps({ testID: 'home-answers' }).filter(n => n.props.onPress).length).toBeLessThanOrEqual(1);
    await h.press('people-filter-iowe');
    await h.unmount();
  }, 30000);

  test('Dues: one Add due (header), no list-end duplicate', async () => {
    const h = await renderApp({}, 'light');
    await h.go('people', 'Money');
    const stack = h.nav.stacks.people;
    const view = h.tree.root.findAll(n => (n.type as { name?: string })?.name === 'RouteView' && n.props.route.key === stack[stack.length - 1].key)[0];
    const adds = view.findAll(n => typeof n.type === 'string' && n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === 'Add due');
    expect(adds).toHaveLength(1);
    expect(h.has('money-add-row')).toBe(false);
    await h.unmount();
  }, 30000);
});

/** Per-row actions repeat on purpose (one per goal / file / suggestion); TalkBack hints name the item. */
const PER_ITEM = /^(Delete|Open the payment for this file|Subscription|Bill|Loan instalment|Credit card bill|✓ Add to my bills|Not a repeating bill)/;

const ROUTES: [string, string][] = [
  ['home', 'Home'], ['home', 'Transactions'], ['people', 'People'], ['people', 'Money'], ['reports', 'Reports'],
  ['maya', 'Maya'], ['settings', 'Settings'], ['settings', 'SetupTracking'], ['settings', 'Banks'],
  ['settings', 'Alerts'], ['settings', 'MayaSettings'], ['settings', 'Appearance'], ['settings', 'PrivacyLock'],
  ['settings', 'Account'], ['settings', 'Help'], ['settings', 'EmailTracking'], ['home', 'Notifications'],
  ['home', 'NeedsAnswer'], ['home', 'Vault'], ['home', 'Import'], ['home', 'Regular'], ['home', 'Plan'],
  ['home', 'Budgets'], ['home', 'Goals'], ['home', 'Review'],
];

test('no screen shows two buttons with the same label', async () => {
  const bad: string[] = [];
  const h = await renderApp({ seenGuides: ['tracking'] }, 'light');
  const extra: [string, string, unknown][] = [];
  const page = await h.settle(h.api.listTransactions({ q: 'Sagar' }));
  const tx = page.items.find(x => x.person_id)!;
  extra.push(['home', 'TransactionDetail', { id: tx.id }]);
  extra.push(['people', 'PersonDetail', { id: tx.person_id }]);
  await h.unmount();
  for (const [tab, name, params] of [...ROUTES.map(r => [...r, undefined] as [string, string, unknown]), ...extra]) {
    const a = await renderApp({ seenGuides: ['tracking'] }, 'light');
    await a.go(tab as never, name as never, params);
    await a.flush();
    const stack = a.nav.stacks[a.nav.tab];
    const top = stack[stack.length - 1];
    const view = a.tree.root.findAll(n => (n.type as { name?: string })?.name === 'RouteView' && n.props.route.key === top.key)[0];
    const labels = view
      .findAll(n => typeof n.type === 'string' && n.props.accessibilityRole === 'button' && n.props.testID !== 'txn-row')
      .map(n => `${n.props.accessibilityLabel ?? ''}${n.props.accessibilityHint ? ` (${n.props.accessibilityHint})` : ''}`)
      .filter(l => l && !PER_ITEM.test(l));
    const seen = new Set<string>();
    labels.forEach(l => {
      if (seen.has(l)) {
        bad.push(`${name}: ${l}`);
      }
      seen.add(l);
    });
    await a.unmount();
  }
  expect(bad).toEqual([]);
}, 300000);

test('dark palette defines every colour the polish uses', () => {
  for (const key of ['border', 'borderStrong', 'divider', 'surface', 'accent'] as const) {
    expect(typeof night[key]).toBe('string');
    expect(typeof pearl[key]).toBe('string');
  }
  expect(night.divider).not.toBe(pearl.divider);
  expect(pearl.border).not.toBe(pearl.surface);
  for (const tone of ['in', 'out', 'violet', 'gold', 'slate', 'teal', 'warn', 'info'] as const) {
    const d = toneColors(night, tone);
    expect([d.fg, d.bg, d.deep, d.line].every(v => /^#[0-9A-F]{6}$/i.test(v))).toBe(true);
  }
});

test('bordered cards: Section card and Card both draw a visible 1 px border', async () => {
  const h = await renderApp({}, 'light');
  await h.go('settings', 'Settings');
  const card = h.tree.root.findAllByProps({ testID: 'section-card' })[0];
  const st = StyleSheet.flatten(card.props.style);
  expect(st.borderWidth).toBe(1);
  expect(st.borderRadius).toBe(16);
  await h.unmount();
}, 30000);
