import {
  offlineMessageKey,
  offlineSupport,
  staleTime,
} from '../src/maya/offline';
import { routeIntent } from '../src/maya/router';

describe('Maya offline', () => {
  test.each([
    ['open people', 'yes'],
    ['privacy mode on', 'yes'],
    ['change language to telugu', 'yes'],
    ['hello', 'yes'],
    ['stop', 'yes'],
    ['I paid 200 cash for vegetables', 'queue'],
    ['how much did I spend this month', 'no'],
    ['who owes me money', 'no'],
    ['Sagar naku 500 pampinchadu', 'no'],
  ])('%s -> %s', (text, verdict) => {
    expect(offlineSupport(routeIntent(text))).toBe(verdict);
  });

  test('plain messages', () => {
    expect(offlineMessageKey(routeIntent('open people'))).toBe(
      'maya.offline.notice',
    );
    expect(offlineMessageKey(routeIntent('who owes me money'))).toBe(
      'maya.offline.later',
    );
    expect(offlineSupport(null)).toBe('no');
  });

  test('stale label time', () => {
    expect(staleTime(new Date(2026, 11, 19, 15, 40))).toBe('3:40 pm');
    expect(staleTime(new Date(2026, 11, 19, 0, 5))).toBe('12:05 am');
    expect(staleTime(new Date(2026, 11, 19, 12, 0))).toBe('12:00 pm');
  });
});
