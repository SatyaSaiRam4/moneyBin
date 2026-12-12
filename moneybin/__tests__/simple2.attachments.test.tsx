/**
 * Pass 2 — Bill photos and voice notes, shared pickers and price history: plain words, delete-all
 * behind More options with a plain confirm, person picker with a labelled search box, price list
 * that opens and closes an item with words.
 */
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

test('Vault: plain title, storage used, auto-delete; delete all behind More options and asks first', async () => {
  const h = await renderApp();
  await h.go('settings', 'Vault');
  const text = h.text();
  expect(text).toContain('Bill photos and voice notes');
  expect(text).toContain('Storage used');
  expect(text).toContain('Auto-delete after');
  expect(text).toContain('Keep forever');
  expect(h.has('vault-delete-all')).toBe(false);
  await h.press('vault-more');
  await h.press('vault-delete-all');
  expect(h.text()).toContain('Delete all bill photos and voice notes?');
  await h.press('confirm-cancel');
  const usage = await h.settle(h.api.getAttachmentUsage());
  expect(usage.count).toBeGreaterThan(0);
  await h.unmount();
}, 30000);

test('Person picker has a labelled search box and words on every row', async () => {
  const h = await renderApp();
  await h.go('home', 'Review', { tab: 'person' });
  await h.pressText('Who is this?');
  expect(h.text()).toContain('Find a person');
  expect(h.text()).toContain('Who is “');
  await h.unmount();
}, 30000);

test('Prices I paid before: tap an item to see every purchase, close it with words', async () => {
  const h = await renderApp();
  await h.go('home', 'CartPrices');
  expect(h.text()).toContain('Prices I paid before');
  expect(h.text()).toContain('Find an item');
  const rows = await h.settle(h.api.getProductHistory());
  expect(rows.length).toBeGreaterThan(0);
  await h.pressText(rows[0].name);
  expect(h.text()).toContain(`Every time you bought ${rows[0].name}`);
  await h.press('cart-prices-close');
  expect(h.text()).not.toContain(`Every time you bought ${rows[0].name}`);
  await h.unmount();
}, 30000);
