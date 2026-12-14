/**
 * Phase 1B screens render in plain words: Your sign-in ways, Your phones, Account recovery.
 */
import { renderApp } from '../testUtils/appHarness';
import { en } from '../src/i18n/en';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const s = en as unknown as Record<string, string>;

test('Your phones, Your sign-in ways and Account recovery open', async () => {
  const h = await renderApp();
  await h.go('settings', 'YourPhones');
  expect(h.text()).toContain(s['phones.title']);
  await h.go('settings', 'SignInWays');
  expect(h.text().length).toBeGreaterThan(0);
  await h.go('settings', 'AccountRecovery');
  expect(h.text()).toContain('7');
  await h.unmount();
}, 30000);
