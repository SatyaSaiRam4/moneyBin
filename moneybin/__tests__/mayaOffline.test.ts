import {
  offlineBlock,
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

  test('offlineBlock: runs what the phone can do alone, blocks the rest, never blocks online', () => {
    expect(
      offlineBlock(routeIntent('how much did I spend this month'), true),
    ).toBeNull();
    expect(
      offlineBlock(routeIntent('how much did I spend this month'), false),
    ).toBe('maya.offline.later');
    expect(offlineBlock(routeIntent('open people'), false)).toBeNull();
    expect(
      offlineBlock(routeIntent('I paid 200 cash for vegetables'), false),
    ).toBeNull();
    expect(
      offlineBlock(routeIntent('Sagar naku 500 pampinchadu'), false),
    ).toBeNull(); // not routed locally: useMaya says the offline line
    expect(offlineBlock(null, false)).toBeNull(); // unrouted text goes to the "you are offline" line in useMaya
  });
});
