/** Pure helpers for the person page: the period, and the YEAR → MONTH → day list. */
import type { PersonMonthTotal, PersonTimelineRow } from '../../api/types';
import { daysInMonth, istDayKey } from '../../utils/date';

export type PeriodSel =
  | { key: 'month' | 'lastMonth' | 'year' | 'all' }
  | { key: 'pick'; year: string; month?: string };

export const PERIOD_CHIPS: PeriodSel['key'][] = [
  'month',
  'lastMonth',
  'year',
  'all',
];

const pad = (n: number) => String(n).padStart(2, '0');

/** Inclusive IST day keys for the server (`from`/`to`); `{}` means every payment. */
export function periodRange(
  sel: PeriodSel,
  today: string = istDayKey(new Date()),
): { from?: string; to?: string } {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const monthSpan = (yy: number, mm: number) => ({
    from: `${yy}-${pad(mm)}-01`,
    to: `${yy}-${pad(mm)}-${pad(daysInMonth(`${yy}-${pad(mm)}`))}`,
  });
  switch (sel.key) {
    case 'month':
      return monthSpan(y, m);
    case 'lastMonth':
      return m === 1 ? monthSpan(y - 1, 12) : monthSpan(y, m - 1);
    case 'year':
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    case 'pick':
      return sel.month
        ? monthSpan(Number(sel.year), Number(sel.month))
        : { from: `${sel.year}-01-01`, to: `${sel.year}-12-31` };
    default:
      return {};
  }
}

export type Entry =
  | { type: 'year'; key: string; year: string }
  | { type: 'month'; key: string; month: string; total?: PersonMonthTotal }
  | { type: 'day'; key: string; day: string }
  | { type: 'row'; key: string; tx: PersonTimelineRow };

/**
 * Flatten the loaded rows (newest first) into year / month / day headers and payment rows.
 * `sticky` are the indices of the month headers (they stay pinned while their rows scroll).
 * Year headers appear only when the person's history spans more than one year.
 */
export function buildEntries(
  rows: PersonTimelineRow[],
  months: PersonMonthTotal[],
): { entries: Entry[]; sticky: number[] } {
  const totals = new Map(months.map(m => [m.month, m]));
  const manyYears =
    new Set([...months.map(m => m.month.slice(0, 4)), ...rows.map(r => istDayKey(r.occurred_at).slice(0, 4))])
      .size > 1;
  const entries: Entry[] = [];
  const sticky: number[] = [];
  let year = '';
  let month = '';
  let day = '';
  rows.forEach(tx => {
    const dk = istDayKey(tx.occurred_at);
    const mk = dk.slice(0, 7);
    if (manyYears && dk.slice(0, 4) !== year) {
      year = dk.slice(0, 4);
      entries.push({ type: 'year', key: `y${year}`, year });
    }
    if (mk !== month) {
      month = mk;
      day = '';
      sticky.push(entries.length);
      entries.push({ type: 'month', key: `m${mk}`, month: mk, total: totals.get(mk) });
    }
    if (dk !== day) {
      day = dk;
      entries.push({ type: 'day', key: `d${dk}`, day: dk });
    }
    entries.push({ type: 'row', key: tx.id, tx });
  });
  return { entries, sticky };
}

export type Balance = { kind: 'get' | 'give' | 'clear'; paise: number };

/** Net of open loans: >0 they will give you, <0 you will give them. */
export function balanceOf(receivable: number, payable: number): Balance {
  const net = receivable - payable;
  return net > 0
    ? { kind: 'get', paise: net }
    : net < 0
    ? { kind: 'give', paise: -net }
    : { kind: 'clear', paise: 0 };
}
