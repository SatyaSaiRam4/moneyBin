/**
 * Smart Shopping modes: Quick calculator (keypad → ₹585 → a shopping trip) and Speak your list
 * (typed fallback: ₹620 → ₹600 → Undo → ₹880, each-or-total question, saved as a voice trip).
 */
import { cartStore, cartTotals } from '../src/services/cartStore';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const totalText = (h: Awaited<ReturnType<typeof renderApp>>, id: string) =>
  h.tree.root
    .findAllByProps({ testID: id })[0]
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .join('');

test('Quick calculator: 120 + 250 + 45 × 3 + 80 = ₹585, then a shopping trip with 4 items', async () => {
  const h = await renderApp();
  await h.go('home', 'ShopCalc');
  expect(h.text()).toContain('Quick calculator');
  for (const k of ['1', '2', '0', '+', '2', '5', '0', '+', '4', '5', '×', '3', '+', '8', '0']) {
    await h.press(`calc-key-${k}`);
  }
  expect(totalText(h, 'calc-total')).toContain('₹585');
  const before = cartStore.list().length;
  await h.press('calc-to-cart');
  const carts = cartStore.list();
  expect(carts.length).toBe(before + 1);
  const cart = carts.find(c => c.entry_mode === 'calculator')!;
  expect(cart.items.filter(i => !i.deleted)).toHaveLength(4);
  expect(cartTotals(cart).total_paise).toBe(58500);
  expect(cart.items.map(i => i.name)).toEqual(['Item 1', 'Item 2', 'Item 3', 'Item 4']);
  await h.unmount();
}, 30000);

test('Quick calculator: typed sum, keypad error in plain words, remove a line with Undo', async () => {
  const h = await renderApp();
  await h.go('home', 'ShopCalc');
  await h.press('calc-key-%');
  expect(h.text()).toContain('Tap “− Discount” before %.');
  await h.press('calc-type-more');
  await h.type('calc-typed', '100 + 200 ++');
  await h.press('calc-typed-use');
  expect(h.text()).toContain('Something is missing after a + or ×.');
  await h.type('calc-typed', 'rice 500 + milk 30 x 2');
  await h.press('calc-typed-use');
  expect(totalText(h, 'calc-total')).toContain('₹560');
  await h.press('calc-line-1');
  await h.press('calc-edit-remove');
  await h.press('confirm-yes');
  expect(totalText(h, 'calc-total')).toContain('₹500');
  await h.pressText('Undo');
  expect(totalText(h, 'calc-total')).toContain('₹560');
  await h.unmount();
}, 30000);

test('Speak your list (typed): ₹620 → remove one biscuit ₹600 → Undo ₹620 → shampoo ₹880, saved as a voice trip', async () => {
  const h = await renderApp();
  await h.go('home', 'ShopVoice');
  expect(h.text()).toContain('Speak your list');
  const say = async (s: string) => {
    await h.type('voice-text', s);
    await h.press('voice-use');
  };
  await say('add rice 500, two milk packets 30 each and three biscuits 20 each');
  expect(totalText(h, 'voice-total')).toContain('₹620');
  await say('remove one biscuit packet');
  expect(totalText(h, 'voice-total')).toContain('₹600');
  await h.pressText('Undo');
  expect(totalText(h, 'voice-total')).toContain('₹620');
  await say('remove one biscuit packet');
  await say('add shampoo 280');
  expect(totalText(h, 'voice-total')).toContain('₹880');
  await say('what is my total');
  expect(h.text()).toContain('Your total is ₹880');

  // never guess: "two milk 60" asks each or for all
  await say('two milk 60');
  expect(h.text()).toContain('Is ₹60 for each, or for all 2?');
  await h.press('voice-ask-all');
  expect(totalText(h, 'voice-total')).toContain('₹940');

  const before = cartStore.list().length;
  await h.press('voice-save');
  const cart = cartStore.list().find(c => c.entry_mode === 'voice');
  expect(cartStore.list().length).toBe(before + 1);
  expect(cartTotals(cart!).total_paise).toBe(94000);
  await h.unmount();
}, 30000);

test('Speak your list: unknown words are shown, a missing price is asked, never guessed', async () => {
  const h = await renderApp();
  await h.go('home', 'ShopVoice');
  await h.type('voice-text', 'add sugar');
  await h.press('voice-use');
  expect(h.text()).toContain('What is the price of sugar?');
  await h.press('voice-ask-no-price');
  expect(h.text()).toContain('⚠ Price needed');
  await h.type('voice-text', 'blah blah');
  await h.press('voice-use');
  expect(h.text()).toContain('I did not understand');
  await h.unmount();
}, 30000);

test('Speak to add inside a trip: the list starts from the cart and changes are saved back', async () => {
  const h = await renderApp();
  const c = cartStore.createCart({ store_name: 'Kirana' });
  cartStore.addItem(c.id, { name: 'Biscuits', qty_milli: 3000, unit_price_paise: 2000 });
  cartStore.addItem(c.id, { name: 'Tomato', unit: 'kg', qty_milli: 500, unit_price_paise: 4000 });
  await h.go('home', 'ShopVoice', { cartId: c.id });
  expect(totalText(h, 'voice-total')).toContain('₹60');
  await h.type('voice-text', 'remove one biscuit packet and apply 10% discount');
  await h.press('voice-use');
  expect(totalText(h, 'voice-total')).toContain('₹36');
  await h.press('voice-save');
  const saved = cartStore.get(c.id)!;
  const live = saved.items.filter(i => !i.deleted);
  expect(live.find(i => i.name === 'Biscuits')!.qty_milli).toBe(2000);
  expect(live.find(i => i.name === 'Tomato')!.qty_milli).toBe(500); // weights untouched
  expect(saved.bill_offers).toEqual([
    { kind: 'bill_percent', bps: 1000, confirmed: true, id: 'voice-discount' },
  ]);
  // 40 + 20 (tomato) = 60, minus 10% = 54
  expect(cartTotals(saved).total_paise).toBe(5400);
  await h.unmount();
}, 30000);
