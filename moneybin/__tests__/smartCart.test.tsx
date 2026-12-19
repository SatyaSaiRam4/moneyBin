/**
 * Smart Cart: on-device store (offline, restart recovery, undo, sync), demo API rules (samples,
 * never an expense until paid, payment linking, duplicate prevention, product lookup), native
 * fallbacks and screens.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type { Api } from '../src/api/Api';
import { ApiError } from '../src/api/client';
import { createMockApi } from '../src/api/mock/mockApi';
import { compareBill } from '../src/api/mock/mockCarts';
import { MainApp } from '../src/navigation/AppNavigator';
import { useNav } from '../src/navigation/NavContext';
import { smartScan, ScanError } from '../src/native/smartScan';
import { CartStore, cartStore, memoryStorage } from '../src/services/cartStore';
import { cartScope } from '../src/services/useCartSync';
import { DataProvider } from '../src/state/DataContext';
import { PrefsProvider } from '../src/state/PrefsContext';
import { SessionProvider, useSession } from '../src/state/SessionContext';
import { ToastProvider } from '../src/state/ToastContext';
import { ThemeProvider } from '../src/theme';
import { duplicateCandidates } from '../src/screens/cart/FinishSheet';
import { formatMoney } from '../src/screens/cart/CartWidgets';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

let NOW = new Date('2026-12-12T06:30:00.000Z');
const mock = () => createMockApi({ latencyMs: 0, now: () => NOW });
const offline = () => new ApiError('network', 'offline', 0);

function freshStore() {
  const storage = memoryStorage();
  const store = new CartStore(storage, () => NOW);
  return { storage, store };
}

/** A cart on the phone, pushed to the demo API, and completed there. */
async function serverCart(
  api: ReturnType<typeof mock>,
  items: [string, number, number][],
  store = 'Test Mart',
) {
  const { store: s } = freshStore();
  await s.use('u1');
  const c = s.createCart({ store_name: store });
  for (const [name, price, qty] of items) {
    s.addItem(c.id, { name, unit_price_paise: price, qty_milli: qty });
  }
  const r = await s.flush(api);
  expect(r).toEqual({ synced: 1, failed: [], pending: 0 });
  return c.id;
}

// ---------------------------------------------------------------- store
describe('cart store (on the phone)', () => {
  beforeEach(() => {
    NOW = new Date('2026-12-12T06:30:00.000Z');
  });

  test('offline create/scan/edit, persisted and recovered after a restart', async () => {
    const { storage, store } = freshStore();
    await store.use('user-1');
    const c = store.createCart({
      store_name: 'Ratnadeep',
      budget_paise: 50000,
    });
    const milk = store.addItem(c.id, {
      name: 'Milk',
      barcode: '8901262150019',
      barcode_format: 'ean_13',
      unit_price_paise: 3000,
    });
    store.addItem(c.id, {
      name: 'Tomato',
      unit: 'kg',
      qty_milli: 750,
      unit_price_paise: 4000,
    });
    store.updateItem(c.id, milk.id, { qty_milli: 3000 });
    // the app is killed here — a new store instance reads the same encrypted storage
    await new Promise(r => setTimeout(() => r(null), 0));
    const restarted = new CartStore(storage, () => NOW);
    await restarted.use('user-1');
    const back = restarted.get(c.id)!;
    expect(back.store_name).toBe('Ratnadeep');
    expect(back.items.map(i => [i.name, i.qty_milli])).toEqual([
      ['Milk', 3000],
      ['Tomato', 750],
    ]);
    expect(back.dirty).toBe(true); // still unsent
    expect(restarted.pending).toBe(1);
    // another user on the same phone sees nothing
    await restarted.use('user-2');
    expect(restarted.list()).toEqual([]);
    // remembered product → offline "your last price"
    await restarted.use('user-1');
    expect(restarted.product('8901262150019')?.last_price_paise).toBe(3000);
    expect(restarted.searchProducts('tom')[0].name).toBe('Tomato');
  });

  test('delete + undo, duplicate barcode found, timestamps never tie', async () => {
    const { store } = freshStore();
    await store.use('u');
    const c = store.createCart();
    const a = store.addItem(c.id, {
      name: 'Butter',
      barcode: '8901262150019',
      unit_price_paise: 5600,
    });
    const b = store.addItem(c.id, { name: 'Bread', unit_price_paise: 4500 });
    expect(store.findByBarcode(c.id, '8901262150019')?.id).toBe(a.id);
    expect(b.client_updated_at > a.client_updated_at).toBe(true);
    const undo = store.deleteItem(c.id, a.id);
    expect(store.liveItems(c.id).map(i => i.name)).toEqual(['Bread']);
    expect(store.findByBarcode(c.id, '8901262150019')).toBeUndefined();
    undo();
    expect(store.liveItems(c.id).map(i => i.name)).toEqual(['Butter', 'Bread']);
    undo(); // second undo is a no-op
    expect(store.liveItems(c.id)).toHaveLength(2);
  });

  test('offline flush keeps everything; online flush syncs once (idempotent)', async () => {
    const api = mock();
    const { store } = freshStore();
    await store.use('u');
    const c = store.createCart({ store_name: 'DMart' });
    store.addItem(c.id, {
      name: 'Rice',
      unit_price_paise: 6000,
      qty_milli: 2000,
    });

    const down = {
      ...api,
      putCart: jest.fn().mockRejectedValue(offline()),
    } as unknown as Api;
    const r1 = await store.flush(down);
    expect(r1).toEqual({ synced: 0, failed: [], pending: 1 });
    expect(store.get(c.id)!.dirtyItems).toHaveLength(1);

    const spy = jest.spyOn(api, 'putCart');
    const r2 = await store.flush(api);
    expect(r2.synced).toBe(1);
    expect(store.pending).toBe(0);
    const server = await api.getCart(c.id);
    expect(server.items!.map(i => [i.name, i.qty_milli])).toEqual([
      ['Rice', 2000],
    ]);
    expect(server.estimated_total_paise).toBe(12000);
    // nothing new → no requests; replaying the same body is a no-op on the server
    await store.flush(api);
    expect(spy).toHaveBeenCalledTimes(1);
    const again = await api.putCart(c.id, spy.mock.calls[0][1]);
    expect(again.version).toBe(server.version);
  });

  test('an edit made while a sync is in flight stays pending', async () => {
    const api = mock();
    const { store } = freshStore();
    await store.use('u');
    const c = store.createCart();
    const it = store.addItem(c.id, {
      name: 'Eggs',
      unit_price_paise: 700,
      qty_milli: 6000,
    });
    const real = api.putCart;
    const slow = {
      ...api,
      putCart: async (id: string, body: Parameters<Api['putCart']>[1]) => {
        store.updateItem(c.id, it.id, { qty_milli: 12000 }); // user taps + during the request
        return real(id, body);
      },
    } as unknown as Api;
    await store.flush(slow);
    expect(store.get(c.id)!.dirtyItems).toEqual([it.id]);
    await store.flush(api);
    expect((await api.getCart(c.id)).items![0].qty_milli).toBe(12000);
    expect(store.pending).toBe(0);
  });

  test('a cart completed elsewhere: rejected sync adopts the server copy', async () => {
    const api = mock();
    const { store } = freshStore();
    await store.use('u');
    const c = store.createCart();
    store.addItem(c.id, { name: 'Soap', unit_price_paise: 4000 });
    await store.flush(api);
    await api.completeCart(c.id, { mode: 'none' });
    NOW = new Date(NOW.getTime() + 60_000);
    store.addItem(c.id, { name: 'Late item', unit_price_paise: 100 });
    const r = await store.flush(api);
    expect(r.failed).toHaveLength(1);
    expect(store.get(c.id)!.status).toBe('completed');
    expect(store.pending).toBe(0);
    // the late item never reached the completed cart
    expect((await api.getCart(c.id)).items!.map(i => i.name)).toEqual(['Soap']);
  });

  test('pull restores carts that exist only on the server', async () => {
    const api = mock();
    const { store } = freshStore();
    await store.use('demo');
    await store.pull(api);
    const active = store.list().filter(c => c.status === 'active');
    expect(active.map(c => c.store_name)).toEqual(['Ratnadeep Supermarket']);
    expect(active[0].synced).toBe(true);
    expect(store.product('8901262150019')).not.toBeNull();
  });

  test('scope: demo vs signed-in user', () => {
    expect(cartScope('demo', 'x')).toBe('demo');
    expect(cartScope('real', 'abc')).toBe('abc');
    expect(cartScope(null, undefined)).toBeNull();
  });
});

// ---------------------------------------------------------------- demo API
describe('demo API rules', () => {
  beforeEach(() => {
    NOW = new Date('2026-12-12T06:30:00.000Z');
  });

  test('sample carts: active, completed (linked), cancelled', async () => {
    const api = mock();
    const all = (await api.listCarts()).items;
    expect(all.map(c => c.status).sort()).toEqual([
      'active',
      'cancelled',
      'completed',
      'completed',
    ]);
    const done = all.filter(c => c.status === 'completed');
    expect(done.every(c => c.payment && c.transaction_id)).toBe(true);
    const active = all.find(c => c.status === 'active')!;
    const full = await api.getCart(active.id);
    expect(full.items!.some(i => i.unit_price_paise === null)).toBe(true); // unpriced item
    expect(full.totals.unpriced_count).toBeGreaterThan(0);
    expect(full.budget_paise).toBe(60000);
  });

  test('an unpaid cart is never an expense', async () => {
    const api = mock();
    const before = (await api.listTransactions({ limit: 500 })).total;
    const id = await serverCart(api, [['Atta', 32000, 1000]]);
    expect((await api.listTransactions({ limit: 500 })).total).toBe(before);
    await api.cancelCart(id);
    await api.resumeCart(id);
    await api.completeCart(id, { mode: 'none' });
    expect((await api.listTransactions({ limit: 500 })).total).toBe(before);
    const c = await api.getCart(id);
    expect(c.status).toBe('completed');
    expect(c.payment).toBeNull();
  });

  test('record payment: counted once, duplicate check, force, idempotent client_id', async () => {
    const api = mock();
    const before = (await api.listTransactions({ limit: 500 })).total;
    const a = await serverCart(api, [['Oil', 18500, 1000]], 'Ratnadeep');
    const done = await api.completeCart(a, {
      mode: 'record',
      amount_paise: 18500,
      client_id: 'cid-1',
    });
    expect(done.payment!.amount_paise).toBe(18500);
    // replay of the same request (lost response) → same payment, no second expense
    await api.completeCart(a, {
      mode: 'record',
      amount_paise: 18500,
      client_id: 'cid-1',
    });
    expect((await api.listTransactions({ limit: 500 })).total).toBe(before + 1);

    // another cart paid "the same" amount minutes later → probably the same payment
    const b = await serverCart(api, [['Oil', 18500, 1000]], 'Ratnadeep');
    let err: unknown;
    try {
      await api.completeCart(b, { mode: 'record', amount_paise: 18600 });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(409);
    const dups = duplicateCandidates(err);
    expect(dups![0].transaction_id).toBe(done.transaction_id);
    expect(dups![0].linked_cart_id).toBe(a);
    // it is linked to the first cart, so it can't be linked again
    await expect(
      api.completeCart(b, {
        mode: 'link',
        transaction_id: done.transaction_id!,
      }),
    ).rejects.toMatchObject({
      status: 409,
    });
    // the shopper says it really was a second purchase
    await api.completeCart(b, {
      mode: 'record',
      amount_paise: 18600,
      force: true,
    });
    expect((await api.listTransactions({ limit: 500 })).total).toBe(before + 2);
  });

  test('link an existing captured payment; candidates exclude payments of other carts', async () => {
    const api = mock();
    const id = await serverCart(api, [['Groceries', 99900, 1000]]);
    const tx = await api.createTransaction({
      amount_paise: 101000,
      direction: 'out',
      kind: 'purchase',
      occurred_at: NOW.toISOString(),
      note: 'Test Mart',
    });
    const cands = await api.getPaymentCandidates(id);
    expect(cands.items.map(c => c.transaction_id)).toContain(tx.id);
    const done = await api.completeCart(id, {
      mode: 'link',
      transaction_id: tx.id,
    });
    expect(done.payment!.transaction_id).toBe(tx.id);
    const other = await serverCart(api, [['Groceries', 99900, 1000]]);
    const c2 = await api.getPaymentCandidates(other);
    expect(c2.items.map(c => c.transaction_id)).not.toContain(tx.id);
    // linking never creates an expense
    expect(
      (await api.listTransactions({ limit: 500 })).items.filter(
        t => t.id === tx.id,
      ),
    ).toHaveLength(1);
  });

  test('product lookup: catalogue hit, unknown, invalid; your last price after a trip', async () => {
    const api = mock();
    const hit = await api.lookupProduct('8901063010031', 'ean_13');
    expect(hit.found).toBe(true);
    expect(hit.name).toContain('Parle');
    expect(
      (hit as unknown as Record<string, unknown>).price_paise,
    ).toBeUndefined(); // never a price
    const miss = await api.lookupProduct('4006381333931', 'ean_13');
    expect(miss.found).toBe(false);
    expect(miss.lookup).toBe('ok');
    await expect(
      api.lookupProduct('4006381333932', 'ean_13'),
    ).rejects.toMatchObject({ status: 422 });
    const id = await serverCart(api, [['Stabilo pen', 4500, 1000]]);
    await api.putCartItem(id, (await api.getCart(id)).items![0].id, {
      ...(await api.getCart(id)).items![0],
      barcode: '4006381333931',
      barcode_format: 'ean_13',
      client_updated_at: new Date(NOW.getTime() + 1000).toISOString(),
    });
    await api.completeCart(id, { mode: 'none' });
    const again = await api.lookupProduct('4006381333931', 'ean_13');
    expect(again.your_last?.price_paise).toBe(4500);
  });

  test('receipt comparison: matched items and differences', () => {
    const r = compareBill(
      [
        { name: 'Amul Butter 100g', line_total_paise: 5600 } as never,
        { name: 'Parle-G', line_total_paise: 1000 } as never,
      ],
      [
        { name: 'AMUL BUTTER 100G', amount_paise: 5800 },
        { name: 'CARRY BAG', amount_paise: 300 },
      ],
    );
    expect(r.matched).toHaveLength(1);
    expect(r.matched[0].difference_paise).toBe(200);
    expect(r.only_on_bill.map(x => x.name)).toEqual(['CARRY BAG']);
    expect(r.only_in_cart.map(x => x.name)).toEqual(['Parle-G']);
  });
});

// ---------------------------------------------------------------- native fallbacks
describe('scanner without the native module (jest)', () => {
  test('reports unsupported; never crashes', async () => {
    expect(smartScan.isSupported()).toBe(false);
    expect(await smartScan.hasCamera()).toBe(false);
    await expect(
      smartScan.scan('barcode', {
        title: '',
        barcode: '',
        mrp: '',
        hintBarcode: '',
        hintMrp: '',
        capture: '',
        torch: '',
        close: '',
        permissionDenied: '',
      }),
    ).rejects.toBeInstanceOf(ScanError);
    expect(await smartScan.decodeImage('file:///x.jpg')).toEqual([]);
  });

  test('money formatting per currency', () => {
    expect(formatMoney(123456)).toBe('₹1,234.56');
    expect(formatMoney(5000)).toBe('₹50');
    expect(formatMoney(199, 'USD')).toBe('$1.99');
  });
});

// ---------------------------------------------------------------- screens
describe('screens (demo mode)', () => {
  let navRef: ReturnType<typeof useNav> | null = null;
  let apiRef: Api | null = null;
  function Probe() {
    navRef = useNav();
    apiRef = useSession().api;
    return null;
  }
  const allText = (tree: ReactTestRenderer.ReactTestRenderer) =>
    tree.root
      .findAll(n => (n.type as unknown) === 'Text')
      .map(n => n.props.children)
      .flat(Infinity)
      .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
      .join(' ');

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function flush() {
    for (let i = 0; i < 6; i++) {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(600);
      });
    }
  }

  async function mount(privacyMode = false) {
    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <PrefsProvider initial={{ onboarded: true, privacyMode }}>
          <SessionProvider initialSession={{ mode: 'demo' }}>
            <ThemeProvider name={privacyMode ? 'light' : 'dark'}>
              <DataProvider>
                <ToastProvider>
                  <MainApp>
                    <Probe />
                  </MainApp>
                </ToastProvider>
              </DataProvider>
            </ThemeProvider>
          </SessionProvider>
        </PrefsProvider>,
      );
    });
    await flush();
    return tree!;
  }

  test('home entry, dashboard, active cart with sticky total, budget note, add + undo', async () => {
    const tree = await mount();
    expect(apiRef).not.toBeNull();
    const home = allText(tree);
    // Smart Cart moved off Home: it is the Shopping tab, plus a "Scan & shop" quick action
    expect(home).toContain('Scan & shop');
    expect(home).toContain('Shopping');

    await ReactTestRenderer.act(async () => {
      navRef!.push('SmartCart');
    });
    await flush();
    const dash = allText(tree);
    expect(dash).toContain('Trips in progress');
    // four big tiles in a fixed order, then trips in progress, then past trips
    const order = [
      'Quick calculator',
      'Speak your list',
      'Scan products',
      'Scan the full bill',
      'Trips in progress',
      'Past trips',
    ].map(x => dash.indexOf(x));
    expect(order.every(i => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const mode of [
      'Quick calculator',
      'Speak your list',
      'Scan products',
      'Scan the full bill',
    ]) {
      expect(dash).toContain(mode);
    }
    expect(dash).not.toContain('Prices I paid before'); // price history is no longer on the dashboard
    expect(dash).toContain('Ratnadeep Supermarket');
    expect(dash).toContain('Past trips');
    expect(dash).toContain('DMart');
    expect(dash).toContain('More Supermarket');

    const active = cartStore.list().find(c => c.status === 'active')!;
    await ReactTestRenderer.act(async () => {
      navRef!.push('CartSession', { id: active.id });
    });
    await flush();
    const text = allText(tree);
    expect(text).toContain('Amul Butter');
    expect(text).toContain('Price needed');
    // Smart Shopping samples: MRP-only estimate and a confirmed Buy 1 Get 1
    expect(text).toContain('Estimate from MRP');
    expect(text).toContain('Offer: Buy 1, get 1 free');
    expect(
      tree.root.findAllByProps({ testID: 'cart-bar-estimate' }).length,
    ).toBeGreaterThan(0);
    expect(
      tree.root.findAllByProps({ testID: 'cart-bar' }).length,
    ).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'tab-home' })).toHaveLength(0); // tab bar hidden
    expect(
      tree.root.findAllByProps({ testID: 'cart-budget-note' }).length,
    ).toBeGreaterThan(0);

    // quantity + and delete with Undo
    const first = cartStore.liveItems(active.id)[0];
    const totalBefore = allText(tree);
    await ReactTestRenderer.act(async () => {
      tree.root
        .findAllByProps({ testID: `cart-inc-${first.id}` })[0]
        .props.onPress();
    });
    await flush();
    expect(
      cartStore.get(active.id)!.items.find(i => i.id === first.id)!.qty_milli,
    ).toBe(first.qty_milli + (first.unit === 'pc' ? 1000 : 50));
    expect(allText(tree)).not.toEqual(totalBefore);
    await ReactTestRenderer.act(async () => {
      cartStore.deleteItem(active.id, first.id)();
    });
    expect(cartStore.liveItems(active.id).some(i => i.id === first.id)).toBe(
      true,
    );

    // discounts on the whole bill: unconfirmed first (not counted), then confirmed (counted once)
    const press = async (id: string) =>
      ReactTestRenderer.act(async () => {
        tree.root.findAllByProps({ testID: id })[0].props.onPress();
      });
    const totalNow = () => cartStore.list().find(c => c.id === active.id)!;
    await press('cart-bill-offers');
    await flush();
    expect(allText(tree)).toContain('Discounts on the whole bill');
    await ReactTestRenderer.act(async () => {
      tree.root
        .findAllByProps({ testID: 'bill-offer-value' })[0]
        .props.onChangeText('10');
    });
    await press('bill-offer-add');
    await flush();
    expect(totalNow().bill_offers).toHaveLength(1);
    expect(allText(tree)).toContain('Needs your OK');
    await press('bill-offer-remove-0');
    await ReactTestRenderer.act(async () => {
      tree.root
        .findAllByProps({ testID: 'bill-offer-value' })[0]
        .props.onChangeText('10');
    });
    await press('bill-offer-confirm');
    await press('bill-offer-add');
    await flush();
    expect(totalNow().bill_offers![0].confirmed).toBe(true);
    expect(allText(tree)).toMatch(/Used: −₹/);
    await press('sheet-close');
    await flush();
    expect(
      tree.root.findAllByProps({ testID: 'cart-bar-savings' }).length,
    ).toBeGreaterThan(0);

    // an item's sheet has MRP, shop price, an offer and the "Past prices" link
    const butter = cartStore
      .liveItems(active.id)
      .find(i => i.name === 'Amul Butter')!;
    await press(`cart-row-${butter.id}`);
    await flush();
    expect(allText(tree)).toContain('MRP (printed price)');
    expect(allText(tree)).toContain('Offer on this item');
    await press('cart-item-past-prices');
    await flush();
    expect(allText(tree)).toContain('Prices I paid before');
    await ReactTestRenderer.act(async () => {
      navRef!.pop();
    });
    await flush();

    // manual entry sheet opens (no camera in tests)
    await ReactTestRenderer.act(async () => {
      tree.root
        .findAllByProps({ testID: 'cart-add-manual' })[0]
        .props.onPress();
    });
    await flush();
    expect(
      tree.root.findAllByProps({ testID: 'cart-item-name' }).length,
    ).toBeGreaterThan(0);

    // finish → record what was paid → the cart leaves the phone, one expense recorded
    let before = 0;
    apiRef!.listTransactions({ limit: 500 }).then(p => (before = p.total));
    await ReactTestRenderer.act(async () => {
      tree.root.findAllByProps({ testID: 'cart-finish' })[0].props.onPress();
    });
    await flush();
    expect(allText(tree)).toContain('Did you pay already?');
    expect(allText(tree)).toContain('Step 1 of 2');
    await ReactTestRenderer.act(async () => {
      tree.root
        .findAllByProps({ testID: 'cart-finish-record' })[0]
        .props.onPress();
    });
    await flush();
    expect(allText(tree)).toContain('How much did you pay?');
    await flush();
    const amount = tree.root.findAllByProps({
      testID: 'cart-finish-amount',
    })[0];
    await ReactTestRenderer.act(async () => {
      amount.props.onChangeText('600');
    });
    await ReactTestRenderer.act(async () => {
      tree.root
        .findAllByProps({ testID: 'cart-finish-confirm' })[0]
        .props.onPress();
    });
    await flush();
    expect(cartStore.get(active.id)).toBeUndefined();
    let after = 0;
    let paid: number | undefined;
    apiRef!.listTransactions({ limit: 500 }).then(p => (after = p.total));
    apiRef!.getCart(active.id).then(c => (paid = c.payment?.amount_paise));
    await flush();
    expect(after).toBe(before + 1);
    expect(paid).toBe(60000);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  }, 60000);

  test('privacy mode masks cart totals; completed trip shows paid amount', async () => {
    const tree = await mount(true);
    await ReactTestRenderer.act(async () => {
      navRef!.push('SmartCart');
    });
    await flush();
    const dash = allText(tree);
    expect(dash).toContain('₹ ••••');
    expect(dash).not.toMatch(/₹\d/);

    let doneId = '';
    apiRef!
      .listCarts({ status: 'completed' })
      .then(r => (doneId = r.items[0].id));
    await flush();
    expect(doneId).not.toBe('');
    await ReactTestRenderer.act(async () => {
      navRef!.push('CartSession', { id: doneId });
    });
    await flush();
    const t = allText(tree);
    expect(t).toContain('Paid');
    expect(t).not.toMatch(/₹\d/);

    await ReactTestRenderer.act(async () => {
      navRef!.push('CartPrices');
    });
    await flush();
    expect(allText(tree)).toContain('Prices I paid before');
    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  }, 60000);
});
