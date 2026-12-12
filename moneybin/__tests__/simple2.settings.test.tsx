/**
 * Pass 2 — Settings: plain words, big "Change language", rare items behind More options,
 * "Add a bank or cash" in steps, and a plain lock set-up.
 */
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

test('Settings: plain subtitle, big language button, rare items behind More options', async () => {
  const h = await renderApp();
  await h.go('settings', 'Settings');
  const txt = h.text();
  expect(txt).toContain(
    'Change the language, how the app looks, the lock and your account.',
  );
  expect(h.has('settings-language')).toBe(true);
  expect(txt).toContain('Hide amounts');
  expect(txt).toContain('Lock the app');
  expect(txt).toContain('Help and questions');
  // Rare items are hidden until "More options" is opened.
  expect(txt).not.toContain('Delete my account');
  await h.press('settings-more');
  expect(h.text()).toContain('Delete my account');
  expect(h.text()).toContain('Save my payments as a file (CSV)');
  expect(h.text()).toContain('About this app');
  // Leaving the sample data asks first, in plain words.
  await h.press('settings-signout');
  expect(h.text()).toContain('Close the sample data?');
  await h.unmount();
}, 30000);

test('Add a bank or cash: kind → name → last 4 → start money → check → saved', async () => {
  const h = await renderApp({ seenGuides: ['accounts'] });
  await h.go('settings', 'Accounts');
  expect(h.text()).toContain('Where your money is kept');
  await h.press('accounts-add');
  expect(h.text()).toContain('Step 1 of 5');
  expect(h.text()).toContain('What kind is it?');
  await h.press('account-kind-cash');
  expect(h.text()).toContain('Step 2 of 5');
  await h.type('account-name-field', 'Purse cash');
  await h.press('account-next');
  expect(h.text()).toContain('Step 3 of 5');
  await h.press('account-next');
  expect(h.text()).toContain('Step 4 of 5');
  await h.type('account-opening', 'abc');
  expect(h.text()).toContain('Please type a correct amount');
  await h.type('account-opening', '500');
  await h.press('account-next');
  expect(h.text()).toContain('Check and save');
  expect(h.text()).toContain('💵 Cash');
  expect(h.text()).toContain('Not given');
  await h.press('account-save');
  expect(h.text()).toContain('“Purse cash” is ready.');
  const list = await h.settle(h.api.listAccounts());
  const made = list.find(a => a.label === 'Purse cash');
  expect(made?.type).toBe('cash');
  expect(made?.opening_balance_paise).toBe(50000);
  await h.unmount();
}, 30000);

test('Lock the app: a big "turn on" button opens a plain step-by-step PIN set-up', async () => {
  const h = await renderApp({ seenGuides: ['security'] });
  await h.go('settings', 'Security');
  expect(h.text()).toContain(
    'Ask for a PIN or fingerprint so only you can open the app.',
  );
  await h.press('security-turn-on');
  expect(h.text()).toContain('Step 1 of 2');
  expect(h.text()).toContain('Make a new PIN');
  expect(h.text()).toContain('You will type this PIN each time you open the app.');
  await h.unmount();
}, 30000);

test('Help: pick what it is about, write, send → plain "Sent" panel', async () => {
  const h = await renderApp({ seenGuides: ['help'] });
  await h.go('settings', 'Help', { type: 'bug' });
  expect(h.text()).toContain('Common questions');
  expect(h.text()).toContain('What is it about?');
  await h.type('help-message', 'The button did nothing');
  await h.press('help-send');
  expect(h.text()).toContain('✓ Sent — thank you');
  expect(h.has('help-add-payment')).toBe(true);
  await h.unmount();
}, 30000);
