/**
 * Pass 2 — "Where did my money go?" screens: plain titles and sentences, emergency money in
 * steps, and a confirm before hiding a repeating payment.
 */
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const SEEN = [
  'plan',
  'forecast',
  'compare',
  'emergency',
  'subscriptions',
  'networth',
];

test('Forecast and compare speak in plain sentences', async () => {
  const h = await renderApp({ seenGuides: SEEN });
  await h.go('plan', 'Forecast');
  expect(h.text()).toContain('Will my money last?');
  expect(h.text()).toMatch(/Your money should last|Money may run out around/);
  expect(h.text()).toMatch(/You should have about|You may be short by about/);
  await h.go('plan', 'ComparePeriods');
  expect(h.text()).toMatch(
    /You spent .* (more|less) than last time|about the same as last time/,
  );
  expect(h.text()).toContain('‹ Earlier');
  await h.unmount();
}, 30000);

test('Emergency money: months → saved so far → check → saved', async () => {
  const h = await renderApp({ seenGuides: SEEN });
  await h.go('plan', 'EmergencyFund');
  await h.press('ef-start');
  expect(h.text()).toContain('Step 1 of 3');
  await h.press('ef-months-9');
  expect(h.text()).toContain('How much have you set aside so far?');
  await h.type('ef-saved', '15000');
  await h.press('ef-next');
  expect(h.text()).toContain('Check and save');
  expect(h.text()).toContain('9 months');
  await h.press('ef-save');
  expect(h.text()).toContain('Your target is 9 months of needs.');
  const e = await h.settle(h.api.getEmergencyFund());
  expect(e.months).toBe(9);
  expect(e.saved_paise).toBe(1500000);
  await h.unmount();
}, 30000);

test('Hiding a repeating payment asks first', async () => {
  const h = await renderApp({ seenGuides: SEEN });
  const sugg = await h.settle(h.api.listRecurringSuggestions());
  await h.go('plan', 'Subscriptions');
  await h.press(`subs-dismiss-${sugg[0].key}`);
  expect(h.text()).toContain(`Hide ${sugg[0].name}?`);
  await h.unmount();
}, 30000);
