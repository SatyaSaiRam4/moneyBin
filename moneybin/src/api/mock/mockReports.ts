/**
 * Demo mode: Financial Reports over the in-memory mock db, with the same rules as the server
 * (only successful, non-merged payments; self-transfers, loans and repayments never count).
 */
import type { ReportsApi, SpendRow } from '../reportsApi';
import type { Transaction } from '../types';
import {
  addDaysToKey,
  istDayKey,
  monthRange,
  shiftMonth,
} from '../../utils/date';
import type { MockDb } from './db';
import {
  inRange,
  isIncome,
  isSpend,
  outstandingOf,
  publicObligation,
} from './rules';

type Respond = <T>(fn: () => T) => Promise<T>;

const APP_LABELS: Record<string, string> = {
  phonepe: 'PhonePe',
  gpay: 'Google Pay',
  paytm: 'Paytm',
  bank: 'Bank message',
  cash: 'Cash',
  other: 'Other',
};

const dayDiff = (a: string, b: string) =>
  Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000,
  );

export function createMockReports(db: MockDb, respond: Respond): ReportsApi {
  const scoped = (from: string, to: string, account?: string) => {
    const cashIds = new Set(
      db.accounts.filter(a => a.type === 'cash').map(a => a.id),
    );
    return db.transactions.filter(t => {
      if (!inRange(t, from, to)) {
        return false;
      }
      if (!account || account === 'all') {
        return true;
      }
      if (account === 'cash') {
        return t.app_source === 'cash' || (!!t.account_id && cashIds.has(t.account_id));
      }
      return t.account_id === account;
    });
  };
  const sum = (txns: Transaction[], f: (t: Transaction) => boolean) =>
    txns.filter(f).reduce((s, t) => s + t.amount_paise, 0);

  return {
    getSavingsReport: q =>
      respond(() => {
        const txns = scoped(q.from, q.to, q.account_id);
        const income = sum(txns, isIncome);
        const expense = sum(txns, isSpend);
        const endMonth = q.to.slice(0, 7);
        const months = [5, 4, 3, 2, 1, 0].map(i => {
          const m = shiftMonth(endMonth, -i);
          const r = monthRange(m);
          const mt = scoped(r.from, r.to, q.account_id);
          return {
            month: m,
            income_paise: sum(mt, isIncome),
            expense_paise: sum(mt, isSpend),
          };
        });
        const expected = db.obligations
          .map(publicObligation)
          .filter(o => o.direction === 'receivable')
          .reduce((s, o) => s + outstandingOf(o), 0);
        return {
          from: q.from,
          to: q.to,
          income_paise: income,
          expense_paise: expense,
          left_over_paise: income - expense,
          savings_percent:
            income > 0 ? Math.round(((income - expense) * 100) / income) : null,
          months,
          expected_paise: expected,
          bank_balances: db.accounts
            .filter(a => a.type === 'bank' && a.reported_balance_paise != null)
            .map(a => ({
              account_id: a.id,
              label: a.nickname || a.bank_name || a.label,
              balance_paise: a.reported_balance_paise ?? null,
              as_of: a.reported_balance_at ?? null,
            })),
        };
      }),

    getSpendingReport: q =>
      respond(() => {
        const txns = scoped(q.from, q.to, q.account_id);
        const spend = txns.filter(isSpend);
        const rows = new Map<string, SpendRow>();
        const accountName = (id: string | null) =>
          db.accounts.find(a => a.id === id)?.label ?? 'No bank account';
        for (const t of spend) {
          let key: string;
          let label: string;
          if (q.group_by === 'category') {
            key = t.category_id ?? 'none';
            label = t.category_name ?? 'No type';
          } else if (q.group_by === 'person') {
            label = t.person_name ?? t.counterparty_raw ?? 'Someone else';
            key = t.person_id ?? label.trim().toLowerCase();
          } else if (q.group_by === 'bank') {
            key = t.account_id ?? 'none';
            label = accountName(t.account_id);
          } else {
            key = t.app_source ?? 'other';
            label = APP_LABELS[key] ?? key;
          }
          const cur = rows.get(key) ?? {
            key,
            label,
            total_paise: 0,
            count: 0,
            percent: 0,
          };
          cur.total_paise += t.amount_paise;
          cur.count += 1;
          rows.set(key, cur);
        }
        const list = [...rows.values()].sort(
          (a, b) => b.total_paise - a.total_paise,
        );
        const denom = list.reduce((s, r) => s + r.total_paise, 0) || 1;
        list.forEach(r => {
          r.percent = Math.round((r.total_paise * 100) / denom);
        });
        const days = dayDiff(q.from, q.to) + 1;
        const pTo = addDaysToKey(q.from, -1);
        const pFrom = addDaysToKey(q.from, -days);
        return {
          from: q.from,
          to: q.to,
          group_by: q.group_by,
          income_paise: sum(txns, isIncome),
          expense_paise: sum(txns, isSpend),
          rows: list,
          previous: {
            from: pFrom,
            to: pTo,
            expense_paise: sum(scoped(pFrom, pTo, q.account_id), isSpend),
          },
          biggest: [...spend]
            .sort((a, b) => b.amount_paise - a.amount_paise)
            .slice(0, 5)
            .map(t => ({
              id: t.id,
              label:
                t.person_name ??
                t.counterparty_raw ??
                t.category_name ??
                'Payment',
              amount_paise: t.amount_paise,
              date: istDayKey(t.occurred_at),
            })),
        };
      }),

    createReportExport: body =>
      respond(() => {
        const scoped2 = scoped(body.from ?? '0000-01-01', body.to ?? '9999-12-31');
        return {
          token: 'demo',
          path: '',
          expires_at: new Date(db.now().getTime() + 600000).toISOString(),
          filename: `moneytrack-report.${body.format}`,
          content_type: body.format === 'pdf' ? 'application/pdf' : 'text/csv',
          note: 'MoneyTrack report (not a bank statement)',
          count: scoped2.length,
          includes: [
            'Your payments for the dates you chose',
            'Totals: money got, spent, left over',
            'UPI IDs are hidden (sa****@okaxis)',
            'MoneyTrack report (not a bank statement)',
          ],
        };
      }),
  };
}
