import type { AppSource } from '../../api/types';
import type { TxnListFilter } from '../../navigation/routes';
/** Pure helpers for the Reports tab: date ranges, budget colours, comparison, row -> Payments filter. */
import type { SpendGroup } from '../../api/reportsApi';
import {
  addDaysToKey,
  daysInMonth,
  isDayKey,
  istDayKey,
  shiftMonth,
} from '../../utils/date';

export type RangeKey =
  | 'today'
  | 'yesterday'
  | 'week'
  | 'month'
  | 'lastMonth'
  | 'last3'
  | 'last6'
  | 'year'
  | 'lastYear'
  | 'day'
  | 'custom';

export interface RangeSel {
  key: RangeKey;
  /** 'month' (and stepped months): a specific YYYY-MM. */
  month?: string;
  /** 'day' / 'custom': typed by the user. */
  from?: string;
  to?: string;
}

export const RANGE_KEYS: RangeKey[] = [
  'today',
  'yesterday',
  'week',
  'month',
  'lastMonth',
  'last3',
  'last6',
  'year',
  'lastYear',
  'day',
  'custom',
];

export const THIS_MONTH: RangeSel = { key: 'month' };

const monthEnd = (mk: string) => `${mk}-${String(daysInMonth(mk)).padStart(2, '0')}`;

/** Resolve a chip choice to inclusive IST day keys. `today` is injectable for tests. */
export function resolveRange(
  sel: RangeSel,
  today: string = istDayKey(new Date()),
): { from: string; to: string } {
  const thisMonth = today.slice(0, 7);
  switch (sel.key) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const y = addDaysToKey(today, -1);
      return { from: y, to: y };
    }
    case 'week': {
      const [y, m, d] = today.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      return { from: addDaysToKey(today, -((dow + 6) % 7)), to: today };
    }
    case 'month': {
      const mk = sel.month ?? thisMonth;
      return { from: `${mk}-01`, to: monthEnd(mk) };
    }
    case 'lastMonth': {
      const mk = shiftMonth(thisMonth, -1);
      return { from: `${mk}-01`, to: monthEnd(mk) };
    }
    case 'last3':
      return { from: `${shiftMonth(thisMonth, -2)}-01`, to: monthEnd(thisMonth) };
    case 'last6':
      return { from: `${shiftMonth(thisMonth, -5)}-01`, to: monthEnd(thisMonth) };
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    case 'lastYear': {
      const y = Number(today.slice(0, 4)) - 1;
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    }
    case 'day': {
      const d = sel.from && isDayKey(sel.from) ? sel.from : today;
      return { from: d, to: d };
    }
    default: {
      const from = sel.from && isDayKey(sel.from) ? sel.from : today;
      const to = sel.to && isDayKey(sel.to) ? sel.to : today;
      return from <= to ? { from, to } : { from: to, to: from };
    }
  }
}

/** The month a ‹ › step starts from. */
export function baseMonth(sel: RangeSel, today = istDayKey(new Date())): string {
  return resolveRange(sel, today).to.slice(0, 7);
}

/** Step to the earlier / later month (never into the future). */
export function stepMonth(
  sel: RangeSel,
  dir: -1 | 1,
  today = istDayKey(new Date()),
): RangeSel {
  const next = shiftMonth(baseMonth(sel, today), dir);
  if (next >= today.slice(0, 7)) {
    return { key: 'month' };
  }
  return { key: 'month', month: next };
}

export const canStepLater = (sel: RangeSel, today = istDayKey(new Date())) =>
  baseMonth(sel, today) < today.slice(0, 7);

export type BudgetState = 'ok' | 'near' | 'over';

/** Green until 80 %, amber from 80 % to 100 %, red over 100 %. */
export function budgetState(spent: number, limit: number): BudgetState {
  if (limit <= 0) {
    return 'ok';
  }
  const ratio = spent / limit;
  if (ratio > 1) {
    return 'over';
  }
  return ratio >= 0.8 ? 'near' : 'ok';
}

export type Compare =
  | { kind: 'none' }
  | { kind: 'same' }
  | { kind: 'more'; diff: number }
  | { kind: 'less'; diff: number };

/** One-sentence comparison with the period just before. */
export function compareSpend(now: number, before: number): Compare {
  if (before <= 0 && now <= 0) {
    return { kind: 'none' };
  }
  if (before <= 0) {
    return { kind: 'none' };
  }
  if (now === before) {
    return { kind: 'same' };
  }
  return now > before
    ? { kind: 'more', diff: now - before }
    : { kind: 'less', diff: before - now };
}

/** Filter passed to the Payments list when a report row is tapped. */
export function paymentsFilter(
  group: SpendGroup,
  key: string,
  range: { from: string; to: string },
  account: string,
): TxnListFilter {
  const f: TxnListFilter = {
    direction: 'out',
    from: range.from,
    to: range.to,
  };
  if (account !== 'all') {
    f.account_id = account;
  }
  if (key === 'none') {
    return f;
  }
  if (group === 'category') {
    f.category_id = key;
  } else if (group === 'person') {
    f.person_id = key;
  } else if (group === 'bank') {
    f.account_id = key;
  } else {
    f.app_source = key as AppSource;
  }
  return f;
}
