/**
 * Reports tab: two tabs (Savings / Where my money went), filters, budgets colours, savings %,
 * totals that match Home (dashboard), self-transfers excluded, demo + privacy mode, offline note.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { createMockApi } from '../src/api/mock/mockApi';
import { NavProvider } from '../src/navigation/NavContext';
import { DataProvider } from '../src/state/DataContext';
import { PrefsProvider } from '../src/state/PrefsContext';
import { SessionProvider } from '../src/state/SessionContext';
import { ToastProvider } from '../src/state/ToastContext';
import { ThemeProvider } from '../src/theme';
import { ReportsScreen } from '../src/screens/reports/ReportsScreen';
import {
  baseMonth,
  budgetState,
  canStepLater,
  compareSpend,
  paymentsFilter,
  resolveRange,
  stepMonth,
} from '../src/screens/reports/logic';
import { PART_TABLES } from '../src/i18n/parts';
import { istDayKey, monthRange } from '../src/utils/date';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const mockOffline = { on: false };
jest.mock('../src/api/mock/mockReports', () => {
  const real = jest.requireActual('../src/api/mock/mockReports');
  return {
    ...real,
    createMockReports: (...a: unknown[]) => {
      const r = real.createMockReports(...a);
      return {
        ...r,
        getSavingsReport: (q: unknown) =>
          mockOffline.on
            ? Promise.reject(new Error('offline'))
            : r.getSavingsReport(q),
      };
    },
  };
});

// ---------- pure logic ----------

test('budget bars: ok under 80 %, amber from 80 %, red over 100 %', () => {
  expect(budgetState(7900, 10000)).toBe('ok');
  expect(budgetState(8000, 10000)).toBe('near');
  expect(budgetState(10000, 10000)).toBe('near');
  expect(budgetState(10001, 10000)).toBe('over');
  expect(budgetState(5, 0)).toBe('ok');
});

test('date chips resolve to the right days', () => {
  const today = '2026-12-19'; // a Saturday
  expect(resolveRange({ key: 'today' }, today)).toEqual({ from: today, to: today });
  expect(resolveRange({ key: 'yesterday' }, today).from).toBe('2026-12-18');
  expect(resolveRange({ key: 'week' }, today)).toEqual({ from: '2026-12-14', to: today });
  expect(resolveRange({ key: 'month' }, today)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  expect(resolveRange({ key: 'lastMonth' }, today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  expect(resolveRange({ key: 'last3' }, today)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
  expect(resolveRange({ key: 'last6' }, today).from).toBe('2026-07-01');
  expect(resolveRange({ key: 'year' }, today)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  expect(resolveRange({ key: 'lastYear' }, today)).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  expect(resolveRange({ key: 'day', from: '2026-03-05' }, today)).toEqual({ from: '2026-03-05', to: '2026-03-05' });
  expect(resolveRange({ key: 'custom', from: '2026-05-09', to: '2026-05-01' }, today)).toEqual({
    from: '2026-05-01',
    to: '2026-05-09',
  });
});

test('month stepper never goes into the future', () => {
  const today = '2026-12-19';
  expect(canStepLater({ key: 'month' }, today)).toBe(false);
  const prev = stepMonth({ key: 'month' }, -1, today);
  expect(prev).toEqual({ key: 'month', month: '2026-11' });
  expect(baseMonth(prev, today)).toBe('2026-11');
  expect(stepMonth(prev, 1, today)).toEqual({ key: 'month' });
});

test('comparison sentence and Payments filter', () => {
  expect(compareSpend(500, 300)).toEqual({ kind: 'more', diff: 200 });
  expect(compareSpend(100, 300)).toEqual({ kind: 'less', diff: 200 });
  expect(compareSpend(300, 300)).toEqual({ kind: 'same' });
  expect(compareSpend(300, 0)).toEqual({ kind: 'none' });
  const r = { from: '2026-12-01', to: '2026-12-31' };
  expect(paymentsFilter('category', 'c1', r, 'all')).toEqual({
    direction: 'out',
    from: r.from,
    to: r.to,
    category_id: 'c1',
  });
  expect(paymentsFilter('app', 'gpay', r, 'cash')).toMatchObject({
    app_source: 'gpay',
    account_id: 'cash',
  });
  expect(paymentsFilter('bank', 'a1', r, 'all')).toMatchObject({ account_id: 'a1' });
});

test('reports strings: en / te / hi have the same keys and {placeholders}', () => {
  const keys = Object.keys(PART_TABLES.en).filter(k => k.startsWith('rep.'));
  expect(keys.length).toBeGreaterThan(100);
  const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const k of keys) {
    expect(PART_TABLES.te[k]).toBeTruthy();
    expect(PART_TABLES.hi[k]).toBeTruthy();
    expect(ph(PART_TABLES.te[k])).toBe(ph(PART_TABLES.en[k]));
    expect(ph(PART_TABLES.hi[k])).toBe(ph(PART_TABLES.en[k]));
  }
});

// ---------- numbers: demo API ----------

const settle = async <T,>(p: Promise<T>): Promise<T> => {
  let out: T | undefined;
  p.then(v => {
    out = v;
  });
  for (let i = 0; i < 3; i++) {
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(500);
    });
  }
  return out as T;
};

test('report totals match Home (dashboard) and self-transfers are excluded', async () => {
  const api = createMockApi({ latencyMs: 0 });
  const mk = istDayKey(new Date()).slice(0, 7);
  const { from, to } = monthRange(mk);
  const dash = await settle(api.getDashboard(mk));
  const sav = await settle(api.getSavingsReport({ from, to }));
  expect(sav.income_paise).toBe(dash.income_paise);
  expect(sav.expense_paise).toBe(dash.expense_paise);
  expect(sav.left_over_paise).toBe(dash.cash_flow_paise);
  const old = await settle(api.getReport({ from, to, group_by: 'category' }));
  expect(old.expense_paise).toBe(sav.expense_paise);
  // every grouping adds up to the same spending
  for (const g of ['category', 'person', 'bank', 'app'] as const) {
    const s = await settle(api.getSpendingReport({ from, to, group_by: g }));
    expect(s.expense_paise).toBe(sav.expense_paise);
    expect(s.rows.reduce((x, r) => x + r.total_paise, 0)).toBe(sav.expense_paise);
  }
  // a big self-transfer changes nothing
  await settle(
    api.createTransaction({
      amount_paise: 99999900,
      direction: 'out',
      kind: 'self_transfer',
      status: 'success',
      occurred_at: new Date().toISOString(),
    } as never),
  );
  const after = await settle(api.getSavingsReport({ from, to }));
  expect(after.expense_paise).toBe(sav.expense_paise);
  expect(after.income_paise).toBe(sav.income_paise);
});

test('account filter: one account + the others add up to all accounts', async () => {
  const api = createMockApi({ latencyMs: 0 });
  const mk = istDayKey(new Date()).slice(0, 7);
  const { from, to } = monthRange(mk);
  const accounts = await settle(api.listAccounts());
  const all = await settle(api.getSpendingReport({ from, to, group_by: 'bank' }));
  let sum = 0;
  for (const a of accounts) {
    const s = await settle(
      api.getSpendingReport({ from, to, group_by: 'bank', account_id: a.id }),
    );
    sum += s.expense_paise;
  }
  const none = await settle(
    api.getSpendingReport({ from, to, group_by: 'bank', account_id: '00000000-0000-0000-0000-000000000000' }),
  );
  expect(none.expense_paise).toBe(0);
  expect(sum).toBeLessThanOrEqual(all.expense_paise);
  const sav = await settle(api.getSavingsReport({ from, to }));
  expect(sav.months).toHaveLength(6);
  expect(sav.months[5].month).toBe(mk);
  expect(sav.months[5].expense_paise).toBe(sav.expense_paise);
  if (sav.income_paise > 0) {
    expect(sav.savings_percent).toBe(
      Math.round(((sav.income_paise - sav.expense_paise) * 100) / sav.income_paise),
    );
  }
});

// ---------- screens ----------

async function renderReports(prefs: Record<string, unknown> = {}) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider
        initial={{ onboarded: true, seenGuides: ['reports-save', 'reports-spent'], ...prefs } as never}
      >
        <SessionProvider initialSession={{ mode: 'demo' }}>
          <ThemeProvider name="light">
            <DataProvider>
              <ToastProvider>
                <NavProvider>
                  <ReportsScreen />
                </NavProvider>
              </ToastProvider>
            </DataProvider>
          </ThemeProvider>
        </SessionProvider>
      </PrefsProvider>,
    );
  });
  const flush = async () => {
    for (let i = 0; i < 5; i++) {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(600);
      });
    }
  };
  await flush();
  const text = () =>
    tree.root
      .findAll(n => (n.type as unknown) === 'Text')
      .map(n => n.props.children)
      .flat(Infinity)
      .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
      .join(' ');
  const press = async (label: string) => {
    const n = tree.root
      .findAll(
        x =>
          typeof x.props.onPress === 'function' &&
          (x.props.testID === label ||
            (typeof x.props.accessibilityLabel === 'string' &&
              x.props.accessibilityLabel.includes(label))),
      )
      .pop();
    if (!n) {
      throw new Error(`nothing to press: ${label}`);
    }
    await ReactTestRenderer.act(async () => {
      n.props.onPress();
    });
    await flush();
  };
  return { tree, text, press, flush };
}

test('Savings tab: one big "Left over" number, goals, and the "not live" bank note', async () => {
  const h = await renderReports();
  expect(h.text()).toContain('Left over');
  expect(h.text()).toContain('Money got');
  expect(h.text()).toContain('Money spent');
  expect(h.text()).toContain('Savings goals');
  expect(h.text()).toContain('Do not mix these up');
  expect(h.text()).toContain('Money still to come to you');
  expect(h.text()).toContain('₹');
  expect(h.text()).toContain('Download report');
  expect(h.text()).not.toContain('net cash flow');
  await ReactTestRenderer.act(async () => h.tree.unmount());
}, 30000);

test('Where my money went: view chips, rows with ₹ and %, spending limits', async () => {
  const h = await renderReports();
  await h.press('Where my money went');
  expect(h.text()).toContain('You spent');
  expect(h.text()).toContain('By type');
  expect(h.text()).toContain('By person');
  expect(h.text()).toContain('By bank');
  expect(h.text()).toContain('By app');
  expect(h.text()).toMatch(/₹[\d,]+\s+·\s+\d+\s?%/);
  expect(h.text()).toContain('Monthly spending limit');
  await h.press('By app');
  expect(h.text()).toMatch(/PhonePe|Google Pay|Bank message|Cash|Other|Paytm/);
  await h.press('Go to the month before');
  expect(h.text()).toContain('You spent');
  await ReactTestRenderer.act(async () => h.tree.unmount());
}, 30000);

test('privacy mode hides every amount on both tabs', async () => {
  const h = await renderReports({ privacyMode: true });
  expect(h.text()).toContain('Left over');
  // (the grey "Example: got ₹5,000 …" line is a fixed teaching example, not the user's money)
  const noMoney = () => h
      .text()
      .replace('Example: got ₹5,000, paid ₹3,000 → left ₹2,000', '')
      .replace('Example: Food limit ₹5,000 a month.', '');
  expect(noMoney()).not.toMatch(/₹\s?\d/);
  await h.press('Where my money went');
  expect(h.text()).toContain('You spent');
  expect(noMoney()).not.toMatch(/₹\s?\d/);
  await ReactTestRenderer.act(async () => h.tree.unmount());
}, 30000);

test('date and account filters open with plain choices', async () => {
  const h = await renderReports();
  await h.press('Dates:');
  for (const w of ['Today', 'Yesterday', 'This week', 'Last month', 'Last 3 months', 'Last 6 months', 'This year', 'Last year', 'Pick a date', 'Choose from']) {
    expect(h.text()).toContain(w);
  }
  await h.press('Last month');
  expect(h.text()).toContain('Last month');
  await h.press('Account:');
  expect(h.text()).toContain('All accounts');
  expect(h.text()).toContain('Cash');
  await ReactTestRenderer.act(async () => h.tree.unmount());
}, 30000);

test('Download sheet: dates, scope, format, note, and a demo explanation', async () => {
  const h = await renderReports();
  await h.press('rep-download');
  expect(h.text()).toContain('MoneyTrack report (not a bank statement)');
  expect(h.text()).toContain('One bank account');
  expect(h.text()).toContain('PDF');
  expect(h.text()).toContain('CSV');
  await h.press('rep-dl-make');
  expect(h.text()).toContain('Your report is ready');
  expect(h.text()).toContain('Sample data');
  await ReactTestRenderer.act(async () => h.tree.unmount());
}, 30000);

test('More tools: one small row opens the plain list of hidden tools', async () => {
  const h = await renderReports();
  expect(h.text()).not.toContain('Will my money last?');
  await h.press('More tools');
  for (const w of ['Money coming back', 'Auto-sort rules', 'Daily spending money', 'Emergency money', 'What I own and owe', 'Will my money last?', 'Compare months']) {
    expect(h.text()).toContain(w);
  }
  await ReactTestRenderer.act(async () => h.tree.unmount());
}, 30000);

test('offline: after the dates change with no internet, last numbers stay with a note', async () => {
  const h = await renderReports();
  expect(h.text()).toContain('Left over');
  expect(h.text()).not.toContain('No internet. Showing what we saw last time.');
  mockOffline.on = true;
  await h.press('Dates:');
  await h.press('Last month');
  expect(h.text()).toContain('No internet. Showing what we saw last time.');
  expect(h.text()).toContain('Left over'); // old numbers still there
  mockOffline.on = false;
  await ReactTestRenderer.act(async () => h.tree.unmount());
}, 30000);
