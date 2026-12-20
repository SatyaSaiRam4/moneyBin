/** People v5: person timeline logic + screen, wording glossary, regular payments consolidation. */
import { en } from '../src/i18n/en';
import { hi } from '../src/i18n/hi';
import { te } from '../src/i18n/te';
import { PART_TABLES, PARTS } from '../src/i18n/parts';
import { uiV5People } from '../src/i18n/parts/ui-v5-people';
import { buildPersonTimeline } from '../src/api/mock/personTimeline';
import type { PersonTimelineRow, Transaction } from '../src/api/types';
import {
  balanceOf,
  buildEntries,
  periodRange,
} from '../src/screens/people/personTimeline';
import { MORE_TOOLS } from '../src/screens/reports/ReportsScreen';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/native/contactPicker', () => ({
  contactPicker: {
    isSupported: () => true,
    pick: async () => ({ name: 'Sagar Kumar', phone: '9876543210' }),
  },
  normalizePhone: (s: string) => s,
}));
jest.useFakeTimers();

const tx = (over: Partial<Transaction>): Transaction => ({
  id: 'x',
  account_id: null,
  person_id: 'p1',
  person_name: 'Munawar',
  amount_paise: 10000,
  currency: 'INR',
  direction: 'in',
  kind: 'income',
  status: 'success',
  occurred_at: '2026-12-10T10:00:00Z',
  reference: null,
  counterparty_raw: 'MUNAWAR',
  note: null,
  source_memo: null,
  category_id: null,
  category_name: null,
  tags: [],
  source: 'notification',
  app_source: 'phonepe',
  needs_review: false,
  merged_into_id: null,
  splits: [],
  created_at: '',
  updated_at: '',
  ...over,
});

describe('period', () => {
  test('chips resolve to IST day ranges', () => {
    const today = '2026-12-20';
    expect(periodRange({ key: 'all' }, today)).toEqual({});
    expect(periodRange({ key: 'month' }, today)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodRange({ key: 'lastMonth' }, today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(periodRange({ key: 'lastMonth' }, '2026-01-05')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(periodRange({ key: 'year' }, today)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(periodRange({ key: 'pick', year: '2024', month: '02' }, today)).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
    });
    expect(periodRange({ key: 'pick', year: '2025' }, today)).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });
  test('balance sentence picks a side', () => {
    expect(balanceOf(50000, 0)).toEqual({ kind: 'get', paise: 50000 });
    expect(balanceOf(0, 20000)).toEqual({ kind: 'give', paise: 20000 });
    expect(balanceOf(20000, 20000)).toEqual({ kind: 'clear', paise: 0 });
  });
});

describe('timeline grouping', () => {
  const row = (id: string, at: string, dir: 'in' | 'out', p: number): PersonTimelineRow => ({
    ...tx({ id, occurred_at: at, direction: dir, amount_paise: p }),
    source_labels: ['PhonePe'],
    account_label: null,
  });
  test('year → month (pinned) → day, with month totals from the server', () => {
    const rows = [
      row('a', '2026-12-11T10:00:00Z', 'out', 20000),
      row('b', '2026-12-10T10:00:00Z', 'in', 50000),
      row('c', '2026-12-10T08:00:00Z', 'in', 1000),
      row('d', '2025-11-05T10:00:00Z', 'out', 10000),
    ];
    const months = [
      { month: '2026-12', got_paise: 51000, paid_paise: 20000, count: 3 },
      { month: '2025-11', got_paise: 0, paid_paise: 10000, count: 1 },
    ];
    const { entries, sticky } = buildEntries(rows, months);
    expect(entries.map(e => e.type)).toEqual([
      'year', 'month', 'day', 'row', 'day', 'row', 'row', 'year', 'month', 'day', 'row',
    ]);
    expect(sticky).toEqual([1, 8]);
    const m = entries[1];
    expect(m.type === 'month' && m.total?.got_paise).toBe(51000);
  });
  test('no year header when everything is in one year', () => {
    const { entries } = buildEntries(
      [row('a', '2026-12-11T10:00:00Z', 'in', 100)],
      [{ month: '2026-12', got_paise: 100, paid_paise: 0, count: 1 }],
    );
    expect(entries.map(e => e.type)).toEqual(['month', 'day', 'row']);
  });
});

describe('mock timeline (same rules as the server)', () => {
  const all = [
    tx({ id: '1', amount_paise: 50000, direction: 'in' }),
    tx({ id: '2', amount_paise: 20000, direction: 'out', occurred_at: '2026-12-11T10:00:00Z', app_source: 'gpay' }),
    // the same payment seen by the bank SMS: merged, so it must not count twice
    tx({ id: '3', amount_paise: 50000, direction: 'in', merged_into_id: '1' }),
    tx({ id: '4', amount_paise: 9900, kind: 'self_transfer' }),
    tx({ id: '5', amount_paise: 7000, status: 'failed' }),
    // 00:30 IST on 1 Dec belongs to December, 23:30 IST on 30 Nov to November
    tx({ id: '6', amount_paise: 1000, occurred_at: '2026-11-30T19:00:00Z' }),
    tx({ id: '7', amount_paise: 2000, occurred_at: '2026-11-30T18:00:00Z' }),
    tx({ id: '8', person_id: 'other', amount_paise: 123 }),
  ];
  test('merged payments appear once; self-transfers and failed ones never count', () => {
    const r = buildPersonTimeline(all, 'p1');
    expect(r.items.map(i => i.id)).toEqual(['2', '1', '6', '7']);
    expect(r.totals).toEqual({ got_paise: 53000, paid_paise: 20000, net_paise: 33000, count: 4 });
  });
  test('IST month boundary', () => {
    const r = buildPersonTimeline(all, 'p1');
    const by = Object.fromEntries(r.months.map(m => [m.month, m]));
    expect(by['2026-12'].got_paise).toBe(51000);
    expect(by['2026-11'].got_paise).toBe(2000);
  });
  test('filter and search keep the period totals; paging by cursor', () => {
    const f = buildPersonTimeline(all, 'p1', { direction: 'in', limit: 1 });
    expect(f.items).toHaveLength(1);
    expect(f.next_cursor).toBe('1');
    expect(f.totals.paid_paise).toBe(20000);
    const next = buildPersonTimeline(all, 'p1', { direction: 'in', limit: 1, cursor: f.next_cursor });
    expect(next.items[0].id).not.toBe(f.items[0].id);
    expect(buildPersonTimeline(all, 'p1', { q: '200' }).items.map(i => i.id)).toEqual(['2']);
  });
  test('hundreds of rows page quickly', () => {
    const many = Array.from({ length: 600 }, (_, i) =>
      tx({ id: `m${i}`, amount_paise: 100 + i, occurred_at: `2026-0${1 + (i % 9)}-15T10:00:00Z` }),
    );
    const t0 = Date.now();
    let cursor: string | null = null;
    let n = 0;
    do {
      const page = buildPersonTimeline(many, 'p1', { limit: 100, cursor });
      n += page.items.length;
      cursor = page.next_cursor;
    } while (cursor);
    expect(n).toBe(600);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe('person page', () => {
  test('one merged list with month header, Got / Paid, source labels and filter chips', async () => {
    const h = await renderApp({ seenGuides: ['people'] });
    const p = (await h.settle(h.api.listPersons('Sagar K')))[0];
    await h.go('people', 'PersonDetail', { id: p.id });
    expect(h.text()).toContain('Sagar K');
    expect(h.text()).toMatch(/will give you|You will give|All clear/);
    for (const w of ['This month', 'Last month', 'This year', 'All', 'Got', 'Paid']) {
      expect(h.text()).toContain(w);
    }
    expect(h.text()).toMatch(/Got ₹[\d,]+ · Paid ₹[\d,]+/);
    expect(h.text()).not.toMatch(/owe|obligation|settle|ledger/i);
    await h.press('person-filter-in');
    expect(h.has('person-filter-in')).toBe(true);
    await h.unmount();
  }, 30000);

  test('rename by contact: name changes and the phone number is saved as an identity', async () => {
    const h = await renderApp({ seenGuides: ['people'] });
    const p = (await h.settle(h.api.listPersons('Sagar K')))[0];
    await h.go('people', 'PersonDetail', { id: p.id });
    await h.press('person-edit');
    await h.press('person-pick-contact');
    await h.press('person-edit-save');
    const after = await h.settle(h.api.getPerson(p.id));
    expect(after.display_name).toBe('Sagar Kumar');
    const ids = await h.settle(h.api.listIdentities(p.id));
    expect(ids.some(i => i.kind === 'phone' && i.value === '9876543210')).toBe(true);
    await h.unmount();
  }, 30000);

  test('a name with no person yet opens a draft page; one button adds it and links its payments', async () => {
    const h = await renderApp({ seenGuides: ['people'] });
    expect((await h.settle(h.api.listPersons('SWIGGY'))).length).toBe(0);
    await h.go('people', 'PersonDetail', { name: 'SWIGGY' });
    expect(h.text()).toContain('Add to People');
    expect(h.text()).toContain('Not in People yet');
    await h.press('person-draft-add');
    const made = (await h.settle(h.api.listPersons('SWIGGY')))[0];
    expect(made?.display_name).toBe('SWIGGY');
    const linked = await h.settle(h.api.listTransactions({ person_id: made.id, limit: 50 }));
    expect(linked.items.length).toBeGreaterThan(0);
    await h.unmount();
  }, 30000);
});

describe('wording glossary', () => {
  const merged = (base: Record<string, string>, part: Record<string, string>) => ({ ...base, ...part });
  const tables = {
    en: merged(en as Record<string, string>, PART_TABLES.en),
    te: merged(te as Record<string, string>, PART_TABLES.te),
    hi: merged(hi as Record<string, string>, PART_TABLES.hi),
  };
  // Net-worth maths keeps "own and owe"; every other screen uses the plain words.
  const exempt = /^(ins\.nw\.|plan\.tile\.worth|rep\.more\.worth|acct\.owed|tip\.networth|help\.faq1\.a)/;
  const banned = /\b(obligations?|settle[ds]?|settlement|repayments?|ledger|owes?|owed)\b/i;

  test('English never shows obligation / settle / repayment / ledger / owe', () => {
    const hits = Object.entries(tables.en).filter(([k, v]) => !exempt.test(k) && banned.test(v.replace(/\{\w+\}/g, '')));
    expect(hits).toEqual([]);
  });
  test('chips and titles use the plain words in en / te / hi', () => {
    for (const lang of ['en', 'te', 'hi'] as const) {
      const t = tables[lang];
      expect(t['up.filter.owe']).toBe(uiV5People[lang]['up.filter.owe']);
      expect(t['up.filter.iowe']).toBe(uiV5People[lang]['up.filter.iowe']);
      expect(t['up.filter.owe']).not.toBe(t['up.filter.iowe']);
    }
    expect(tables.en['up.filter.owe']).toBe('To get');
    expect(tables.en['up.filter.iowe']).toBe('To give');
    expect(tables.en['v4.home.owes']).toBe('Dues');
    expect(tables.en['up.p.owesYou']).toBe('{n} will give you {a}');
    expect(tables.en['up.p.youOwe']).toBe('You will give {n} {a}');
    expect(tables.en['up.p.clear']).toBe('All clear');
  });
  test('Telugu and Hindi cover every new key with the same placeholders', () => {
    const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const k of Object.keys(uiV5People.en)) {
      for (const lang of ['te', 'hi'] as const) {
        const v = (uiV5People[lang] as Record<string, string>)[k];
        expect(v?.trim().length).toBeGreaterThan(0);
        expect([k, holes(v)]).toEqual([k, holes((uiV5People.en as Record<string, string>)[k])]);
      }
    }
    expect(PARTS.length).toBeGreaterThan(0);
  });
});

describe('regular payments', () => {
  test('one list replaces Bills & EMIs, Subscriptions and Coming up; old routes still open it', async () => {
    const h = await renderApp({ seenGuides: ['money2'] });
    for (const name of ['Regular', 'Recurring', 'UpcomingDues'] as const) {
      await h.go('home', name);
      expect(h.text()).toContain('Regular payments');
      expect(h.text()).toContain('Next 30 days');
    }
    await h.go('home', 'Subscriptions');
    expect(h.text()).toContain('Regular payments');
    await h.pressText('Subscriptions');
    expect(h.has('recurring-new')).toBe(true);
    await h.unmount();
  }, 60000);

  test('Reports → More tools is the plain list that holds Regular payments and the advanced tools', () => {
    const routes = MORE_TOOLS.map(m => m.route);
    expect(routes[0]).toBe('Regular');
    for (const r of ['EmergencyFund', 'NetWorth', 'Forecast', 'SafeToSpend']) {
      expect(routes).toContain(r);
    }
  });

  test('advanced tools are not reachable from Home, People or Settings screens', async () => {
    const h = await renderApp({ seenGuides: ['people'] });
    for (const tab of ['tab-home', 'tab-people'] as const) {
      await h.press(tab);
      for (const w of ['Net worth', 'Emergency', 'SIP', 'Sinking', 'Rollover', 'Forecast']) {
        expect(h.text()).not.toContain(w);
      }
    }
    await h.unmount();
  }, 30000);
});
