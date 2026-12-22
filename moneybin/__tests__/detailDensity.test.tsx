/** Density + one-screen payment detail: hero surface, compact row, single "What for", history card. */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import { renderApp } from '../testUtils/appHarness';
import { TxnRow } from '../src/components';
import { PrefsProvider } from '../src/state/PrefsContext';
import { ThemeProvider, ROW_HEIGHT, ROW_HEIGHT_COMPACT } from '../src/theme';
import type { Transaction } from '../src/api/types';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const byId = (h: { tree: ReactTestRenderer.ReactTestRenderer }, id: string) =>
  h.tree.root.findAllByProps({ testID: id });

test('Home hero: the tint covers the whole card (top and bottom 0), no partial layer', async () => {
  const h = await renderApp({}, 'light');
  const tint = byId(h, 'home-hero-tint')[0];
  const s = StyleSheet.flatten(tint.props.style);
  expect(s.position).toBe('absolute');
  expect([s.top, s.bottom]).toEqual([0, 0]);
  expect(s.height).toBeUndefined();
  expect(s.borderBottomLeftRadius).toBeUndefined();
  await h.unmount();
}, 30000);

test('density tokens: rows 60 / 52', () => {
  expect([ROW_HEIGHT, ROW_HEIGHT_COMPACT]).toEqual([60, 52]);
});

const BASE = {
  id: 't1', direction: 'out', amount_paise: 25000, status: 'success', kind: 'payment',
  occurred_at: '2026-12-20T09:50:00.000Z', person_id: 'p1', person_name: 'Munawar',
  counterparty_raw: 'Munawar', purpose: 'books', app_source: 'phonepe', source: 'notification',
  splits: [], needs_review: false,
} as unknown as Transaction;

test('TxnRow: left column name + purpose; right column amount + "time · source"', async () => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ theme: 'light' } as never}>
        <ThemeProvider name="light"><TxnRow t={BASE} /></ThemeProvider>
      </PrefsProvider>,
    );
  });
  const left = tree.root.findByProps({ testID: 'txn-left' });
  const right = tree.root.findByProps({ testID: 'txn-right' });
  const txt = (n: ReactTestRenderer.ReactTestInstance) =>
    n.findAll(x => (x.type as unknown) === 'Text').map(x => String(x.props.children).replace(/,/g, '')).join('|');
  expect(txt(left)).toContain('Munawar');
  expect(txt(left)).toContain('books');
  expect(txt(left)).not.toContain('250');
  expect(txt(left)).not.toContain('PhonePe');
  expect(txt(right)).toContain('250');
  expect(txt(right)).toContain('PhonePe');
  expect(txt(right)).toMatch(/\d:\d\d/);
});

async function openPersonPayment() {
  const h = await renderApp({}, 'light');
  const page = await h.settle(h.api.listTransactions({ q: 'Sagar' }));
  const tx = page.items.find(x => x.person_id)!;
  await h.go('home', 'TransactionDetail', { id: tx.id });
  return { h, tx };
}

test('detail: one "What for" input, no "Choose a type" row, chips fill the field and save', async () => {
  const { h } = await openPersonPayment();
  expect(h.text()).not.toMatch(/Choose a type|Type of spending/);
  expect(byId(h, 'detail-note').filter(n => typeof n.type === 'string' || n.props.multiline).length).toBeGreaterThan(0);
  expect((h.text().match(/What for/g) ?? []).length).toBe(1);
  await h.pressText('Groceries');
  const input = byId(h, 'detail-note').find(n => n.props.value !== undefined)!;
  expect(input.props.value).toBe('Groceries');
  expect(h.has('detail-save-note')).toBe(true);
  await h.unmount();
}, 30000);

test('detail: When and From sit side by side; no duplicated "Added by you"', async () => {
  const { h } = await openPersonPayment();
  const row = byId(h, 'detail-when-from')[0];
  expect(StyleSheet.flatten(row.props.style).flexDirection).toBe('row');
  expect(byId(h, 'detail-when').length).toBeGreaterThan(0);
  expect(byId(h, 'detail-from').length).toBeGreaterThan(0);
  expect((h.text().match(/Added by you/g) ?? []).length).toBe(0);
  await h.unmount();
}, 30000);

test('detail: voice + photo buttons side by side; no history card, one "All payments with" link', async () => {
  const { h, tx } = await openPersonPayment();
  expect(h.has('add-receipt')).toBe(true);
  expect(h.has('add-voice-note')).toBe(true);
  expect(byId(h, 'detail-history')).toHaveLength(0);
  expect(h.text()).toContain(`All payments with ${tx.person_name}`);
  await h.press('detail-all-with');
  const stack = h.nav.stacks.home;
  const top = stack[stack.length - 1] as { name: string; params?: { id?: string } };
  expect(top.name).toBe('PersonDetail');
  expect(top.params?.id).toBe(tx.person_id);
  await h.unmount();
}, 30000);

test('detail: a payment without a person has no history card', async () => {
  const h = await renderApp({}, 'light');
  const page = await h.settle(h.api.listTransactions({ limit: 50 }));
  const tx = page.items.find(x => !x.person_id);
  if (!tx) {
    return;
  }
  await h.go('home', 'TransactionDetail', { id: tx.id });
  expect(byId(h, 'detail-history')).toHaveLength(0);
  await h.unmount();
}, 30000);
