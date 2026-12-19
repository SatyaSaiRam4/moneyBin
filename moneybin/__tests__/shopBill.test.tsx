/**
 * Smart Shopping "Scan the full bill": typed bill → check step (uncertain lines flagged) → save via
 * apply-bill (new cart, or completing an existing trip without duplicate items) → payment linking
 * that never makes a second expense → done text says "saved" only when backed up.
 */
import { ApiError } from '../src/api/client';
import { cartStore } from '../src/services/cartStore';
import { duplicateCandidates } from '../src/screens/cart/FinishSheet';
import { matchLines, parseBillQty } from '../src/screens/cart/BillScanScreen';
import { billCheck, parseShoppingBill } from '../src/utils/billParse';
import { totals } from '../src/utils/cartMath';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const DMART = `RATNADEEP SUPERMARKET
Bill No: 4521  Date: 10/12/2026  Time 18:42
Item Qty MRP Rate Amount
SONA MASOORI RICE 5KG 1 560.00 480.00 480.00
AMUL TAAZA MILK 500ML 2 30.00 30.00 60.00
TOMATO LOOSE 0.750 40.00 30.00
Lays Classic 52g 3 20.00 60.00
Clinic Plus Shampoo
1 350.00 280.00 280.00
Discount 20.00
Net Payable 890.00
You saved 160.00`;

const UNSURE = 'MY STORE\nItem Qty Rate Amount\nSugar 1kg 2 45.00 95.00\nOil 1L 1 140.00 140.00\nTotal 300.00';

async function typeBill(h: Awaited<ReturnType<typeof renderApp>>, text: string, params?: unknown) {
  await h.go('home', 'ShopBill', params);
  await h.type('bill-text', text);
  await h.press('bill-read');
}

test('typed bill: lines, store, total, shop savings shown as the shop’s claim; nothing to check', async () => {
  const h = await renderApp();
  await typeBill(h, DMART);
  const txt = h.text();
  expect(txt).toContain('Check the bill');
  expect(txt).toContain('SONA MASOORI RICE 5KG');
  expect(txt).toContain('Clinic Plus Shampoo');
  expect(txt).toContain('The shop says you saved');
  expect(txt).toContain('The lines add up to the bill total.');
  expect(h.tree.root.findAllByProps({ testID: 'bill-check-warning' })).toHaveLength(0);
  await h.unmount();
}, 30000);

test('uncertain lines and a total that does not add up are flagged in words', async () => {
  const h = await renderApp();
  await typeBill(h, UNSURE);
  const txt = h.text();
  expect(h.tree.root.findAllByProps({ testID: 'bill-check-warning' }).length).toBeGreaterThan(0);
  expect(txt).toContain('Please check these 2 lines');
  expect(txt).toContain('Check this line');
  expect(txt).toContain('Quantity × price does not match the amount');
  await h.unmount();
}, 30000);

test('save without a trip makes a new "bill" cart with every line', async () => {
  const h = await renderApp();
  const before = (await h.settle(h.api.listCarts())).items.map(c => c.id);
  await typeBill(h, DMART);
  await h.press('bill-save');
  expect(h.text()).toContain('Did you pay for this bill?');
  const after = (await h.settle(h.api.listCarts())).items;
  const made = after.find(c => !before.includes(c.id))!;
  expect(made.entry_mode).toBe('bill');
  const full = await h.settle(h.api.getCart(made.id));
  expect(full.items).toHaveLength(5);
  expect(full.bill_total_paise).toBe(89000);
  expect(full.items!.every(i => i.receipt_total_paise !== null)).toBe(true);
  await h.press('bill-pay-later');
  expect(h.text()).toContain('Bill saved');
  expect(h.text()).toContain('every line from the bill');
  await h.unmount();
}, 30000);

test('completing an existing trip matches its items instead of adding them twice', async () => {
  const h = await renderApp();
  const active = cartStore.list().find(c => c.status === 'active')!;
  expect(active).toBeTruthy();
  const liveBefore = active.items.filter(i => !i.deleted).length;
  const text =
    'RATNADEEP\nItem Qty Rate Amount\nAmul Butter 1 56.00 56.00\nIodised Salt 1 28.00 28.00\nDettol Soap 1 45.00 45.00\nTotal 129.00';
  await typeBill(h, text, { cartId: active.id });
  expect(h.text()).toContain('Same as “Amul Butter” in your list');
  expect(h.text()).toContain('New item');
  await h.press('bill-save');
  const full = await h.settle(h.api.getCart(active.id));
  const live = full.items!.filter(i => !i.deleted);
  expect(live).toHaveLength(liveBefore + 1); // only the soap is new
  expect(live.find(i => i.name === 'Amul Butter')!.receipt_total_paise).toBe(5600);
  expect(live.filter(i => i.name === 'Amul Butter')).toHaveLength(1);
  await h.press('bill-pay-later');
  expect(h.text()).toMatch(/your list/);
  await h.unmount();
}, 30000);

test('payment: recording a bill that was already paid is blocked; linking keeps one expense', async () => {
  const h = await renderApp();
  const api = h.api;
  const txs = (await h.settle(api.listTransactions({ limit: 500 }))).items;
  const paid = txs.find(
    x => x.direction === 'out' && x.status === 'success' && x.amount_paise > 10000,
  )!;
  const cartId = cartStore.createCart({ entry_mode: 'bill' }).id;
  await h.settle(cartStore.flush(api));
  const res = await h.settle(
    api.applyBill(cartId, {
      bill_total_paise: paid.amount_paise,
      items: [{ name: 'Groceries', amount_paise: paid.amount_paise }],
      client_updated_at: new Date().toISOString(),
    }),
  );
  expect(res.added).toBe(1);
  const countBefore = (await h.settle(api.listTransactions({ limit: 500 }))).total;
  let err: unknown = null;
  api
    .completeCart(cartId, { mode: 'record', amount_paise: paid.amount_paise, occurred_at: paid.occurred_at })
    .catch(e => (err = e));
  await h.flush();
  expect(err).toBeInstanceOf(ApiError);
  const dups = duplicateCandidates(err)!;
  expect(dups.map(d => d.transaction_id)).toContain(paid.id);
  const done = await h.settle(api.completeCart(cartId, { mode: 'link', transaction_id: paid.id }));
  expect(done.transaction_id).toBe(paid.id);
  expect((await h.settle(api.listTransactions({ limit: 500 }))).total).toBe(countBefore);
  await h.unmount();
}, 30000);

describe('pure helpers', () => {
  test('a lower bill is "saved" only with the bill lines behind it, otherwise just "less"', () => {
    const plain = totals([{ unit: 'pc', qty_milli: 1000, unit_price_paise: 10000 }]);
    expect(billCheck(plain, 9000)!.kind).toBe('less');
    const backed = totals([
      { unit: 'pc', qty_milli: 1000, unit_price_paise: 10000, receipt_total_paise: 9000 },
    ]);
    expect(billCheck(backed, 9000)!.kind).toBe('saved');
    expect(billCheck(plain, null)).toBeNull();
  });
  test('lines are pre-matched to the list by name', () => {
    const bill = parseShoppingBill(DMART);
    const m = matchLines(bill.lines, [
      { id: 'a', name: 'Sona Masoori Rice 5kg', line_total_paise: 0 },
      { id: 'b', name: 'Toothpaste', line_total_paise: 0 },
    ]);
    expect(m[0].match).toBe('a');
    expect(m.filter(l => l.match).length).toBe(1);
    expect(new Set(m.map(l => l.key)).size).toBe(m.length);
  });
  test('quantities typed in the line editor', () => {
    expect(parseBillQty('2')).toEqual({ unit: 'pc', qty_milli: 2000 });
    expect(parseBillQty('0.750')).toEqual({ unit: 'kg', qty_milli: 750 });
    expect(parseBillQty('abc')).toBeNull();
    expect(parseBillQty('0')).toBeNull();
  });
});
