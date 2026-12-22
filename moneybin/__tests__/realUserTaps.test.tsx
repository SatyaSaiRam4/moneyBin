/**
 * Real-user audit (taps): on each main screen, tap every button once (fresh screen each time) and
 * check nothing crashes, nothing shows a raw translation key and no "undefined" / "NaN" appears.
 */
import { SCREENS, tapAll } from '../testUtils/tapAll';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

describe.each(['en'] as const)('%s', lang => {
  test.each(SCREENS.slice(0, 6))('%s: every button', async (_label, tab, name, params) => {
    const r = await tapAll(lang, tab, name, params);
    expect(r.count).toBeGreaterThan(0);
    expect(r.problems).toEqual([]);
  }, 300000);
});
