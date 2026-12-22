/**
 * App lock, reminders planning, deep links, PDF password detection and translations.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { ApiError } from '../src/api/client';
import type { Budget, Obligation } from '../src/api/types';
import { en } from '../src/i18n/en';
import { hi } from '../src/i18n/hi';
import { te } from '../src/i18n/te';
import { translate, type StringKey as AnyKey } from '../src/i18n';
import type { StringKey } from '../src/i18n/en';
import { PARTS } from '../src/i18n/parts';
import { appLock, lockoutMs } from '../src/native/appLock';
import { normalizePhone } from '../src/native/contactPicker';
import { needsPdfPassword } from '../src/screens/import/ImportScreen';
import { closestTransaction, parseDeepLink } from '../src/services/deepLinks';
import {
  nextReminder,
  planBudgetAlerts,
  planObligationReminders,
} from '../src/services/reminderPlan';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const t = (k: AnyKey, v?: Record<string, string | number>) =>
  translate('en', k, v);

describe('translations', () => {
  const keys = Object.keys(en) as (keyof typeof en)[];
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
  test.each([
    ['te', te],
    ['hi', hi],
  ])('%s covers every key with matching placeholders', (_l, table) => {
    for (const k of keys) {
      expect(table[k]?.trim().length).toBeGreaterThan(0);
      expect([k, holes(table[k])]).toEqual([k, holes(en[k])]);
    }
  });
  test.each(PARTS.map((p, i) => [String(i), p] as const))('part #%s: te / hi cover every key with matching placeholders', (n, part) => {
    const partKeys = Object.keys(part.en) as (keyof typeof part.en)[];
    expect(partKeys.length).toBeGreaterThan(0);
    for (const k of partKeys) {
      // Parts don't redefine base keys, except Maya (part #0), which renames the old "Ask" labels on purpose,
      // and the LAST parts (People v5 glossary: "To get / To give", paid back…), which overrides on purpose.
      const isLast = PARTS.slice(-11).includes(part);
      if (n !== '0' && !isLast) {
        expect((en as Record<string, string>)[k]).toBeUndefined();
      }
      for (const table of [part.te, part.hi]) {
        expect(table[k]?.trim().length).toBeGreaterThan(0);
        expect([k, holes(table[k])]).toEqual([k, holes(part.en[k])]);
      }
      // a key the last part overrides shows the last part's wording
      const winner = [...PARTS].reverse().find(p => k in p.en)!.en[k];
      expect(translate('en', k as StringKey)).toBe(winner);
    }
  });
  test('interpolates', () => {
    expect(translate('hi', 'security.digits', { n: 4 })).toContain('4');
    expect(translate('te', 'tab.home')).not.toBe('Home');
  });
});

describe('reminders', () => {
  const now = new Date(2026, 11, 10, 12, 0);
  test('next reminder moves from the day before, to the day, to overdue', () => {
    expect(nextReminder('2026-12-12', now)?.when).toBe('tomorrow');
    expect(nextReminder('2026-12-11', now)?.when).toBe('today');
    expect(nextReminder('2026-12-08', now)?.when).toBe('overdue');
    expect(nextReminder('2026-11-01', now)).toBeNull();
  });
  test('only open loans with a due date remind', () => {
    const base = {
      person_id: 'p1',
      person_name: 'Ravi',
      direction: 'receivable',
      principal_paise: 200000,
      allocated_paise: 0,
      outstanding_paise: 200000,
      note: null,
      origin_transaction_id: null,
      created_at: '',
    } as const;
    const plans = planObligationReminders(
      [
        { ...base, id: 'a', due_date: '2026-12-12', state: 'open' },
        { ...base, id: 'b', due_date: null, state: 'open' },
        { ...base, id: 'c', due_date: '2026-12-12', state: 'settled' },
      ] as Obligation[],
      now,
      t,
    );
    expect(plans).toHaveLength(1);
    expect(plans[0].note.title).toBe('Ravi will give you ₹2,000');
    expect(plans[0].note.link).toBe('moneytrack://person/p1');
  });
  test('budget alerts fire once per period and level', () => {
    const b = {
      id: 'b1',
      name: 'Food',
      period: 'monthly',
      category_id: null,
      category_name: null,
      limit_paise: 1000000,
      spent_paise: 850000,
      alert_percent: 80,
      created_at: '',
    } as Budget;
    const first = planBudgetAlerts([b], {}, now, t);
    expect(first.notes).toHaveLength(1);
    expect(planBudgetAlerts([b], first.sent, now, t).notes).toHaveLength(0);
    const over = planBudgetAlerts(
      [{ ...b, spent_paise: 1100000 }],
      first.sent,
      now,
      t,
    );
    expect(over.notes[0].title).toContain('over budget');
  });
});

describe('deep links', () => {
  test('parses app and web links', () => {
    expect(
      parseDeepLink('moneytrack://payment/abc?a=45000&t=1700000000000'),
    ).toEqual({
      type: 'payment',
      eventKey: 'abc',
      amountPaise: 45000,
      at: 1700000000000,
    });
    expect(parseDeepLink('moneytrack://person/p1')).toEqual({
      type: 'person',
      id: 'p1',
    });
    expect(parseDeepLink('moneytrack://join/tok')).toEqual({
      type: 'join',
      token: 'tok',
    });
    expect(parseDeepLink('https://moneybin.onrender.com/j/tok')).toEqual({
      type: 'join',
      token: 'tok',
    });
    expect(parseDeepLink('https://example.com/j/x').type).toBe('unknown');
  });
  test('matches the closest outgoing transaction', () => {
    const at = Date.UTC(2026, 11, 10, 6, 0);
    const tx = (id: string, mins: number, amount = 45000) =>
      ({
        id,
        amount_paise: amount,
        direction: 'out',
        occurred_at: new Date(at + mins * 60000).toISOString(),
      } as never);
    expect(
      closestTransaction([tx('a', 9), tx('b', 1), tx('c', 0, 100)], 45000, at)
        ?.id,
    ).toBe('b');
    expect(closestTransaction([tx('a', 60)], 45000, at)).toBeNull();
  });
});

test('PDF password errors are recognised', () => {
  expect(
    needsPdfPassword(new ApiError('pdf_password_required', 'x', 400)),
  ).toBe(true);
  expect(
    needsPdfPassword(
      new ApiError('bad_request', 'PDF is password protected', 400),
    ),
  ).toBe(true);
  expect(needsPdfPassword(new ApiError('bad_request', 'Empty file', 400))).toBe(
    false,
  );
});

test('contact phone numbers are normalised', () => {
  expect(normalizePhone('+91 98765-43210')).toBe('9876543210');
  expect(normalizePhone('098765 43210')).toBe('9876543210');
});

test('PIN lockout grows after repeated failures', () => {
  expect(lockoutMs(4)).toBe(0);
  expect(lockoutMs(5)).toBe(30000);
  expect(lockoutMs(100)).toBe(900000);
});

function texts(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string')
    .join(' | ');
}

test('cold start with app lock shows the lock screen and the PIN unlocks it', async () => {
  await appLock.setPin('2580');
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <App
        initialSession={{ mode: 'demo' }}
        initialPrefs={{ onboarded: true, appLock: true, pinLength: 4 }}
      />,
    );
  });
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1000);
  });
  expect(
    tree!.root.findAllByProps({ testID: 'lock-screen' }).length,
  ).toBeGreaterThan(0);
  expect(texts(tree!)).toContain('Money Bin is locked');
  const press = async (k: string) => {
    await ReactTestRenderer.act(async () => {
      tree!.root.findAllByProps({ testID: `pin-${k}` })[0].props.onPress();
    });
  };
  for (const k of ['2', '5', '8', '0']) {
    await press(k);
  }
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(500);
  });
  expect(tree!.root.findAllByProps({ testID: 'lock-screen' })).toHaveLength(0);
  await ReactTestRenderer.act(async () => {
    tree!.unmount();
  });
});

test('home renders in Telugu', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <App
        initialSession={{ mode: 'demo' }}
        initialPrefs={{ onboarded: true, language: 'te' }}
      />,
    );
  });
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1500);
  });
  expect(texts(tree!)).toContain(translate('te', 'tab.home'));
  await ReactTestRenderer.act(async () => {
    tree!.unmount();
  });
});
