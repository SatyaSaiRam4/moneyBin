import type {
  PersonMonthTotal,
  PersonTimeline,
  PersonTimelineParams,
  PersonTimelineRow,
  Transaction,
} from '../types';
import { istDayKey } from '../../utils/date';

const APP_LABEL: Record<string, string> = {
  phonepe: 'PhonePe',
  gpay: 'Google Pay',
  paytm: 'Paytm',
  bank: 'Bank SMS',
  cash: 'Cash',
};

const sourceLabels = (t: Transaction): string[] => {
  const out: string[] = [];
  const add = (app: string | null | undefined) => {
    const l = app ? APP_LABEL[app] : undefined;
    if (l && !out.includes(l)) {
      out.push(l);
    }
  };
  (t.sources ?? []).forEach(s => add(s.app_source));
  add(t.app_source);
  return out;
};

/**
 * Same rules as the server (Backend/app/services/person_timeline.py): successful, non-merged,
 * not a self-transfer; months are IST; totals/months ignore direction and search.
 */
export function buildPersonTimeline(
  all: Transaction[],
  personId: string,
  params: PersonTimelineParams = {},
  accountLabel: (id: string | null) => string | null = () => null,
): PersonTimeline {
  const inPeriod = all.filter(t => {
    if (t.person_id !== personId) {
      return false;
    }
    if (t.status !== 'success' || t.merged_into_id) {
      return false;
    }
    if (t.kind === 'self_transfer') {
      return false;
    }
    const day = istDayKey(t.occurred_at);
    return (
      !(params.from && day < params.from.slice(0, 10)) &&
      !(params.to && day > params.to.slice(0, 10))
    );
  });
  const byMonth = new Map<string, PersonMonthTotal>();
  let got = 0;
  let paid = 0;
  inPeriod.forEach(t => {
    const month = istDayKey(t.occurred_at).slice(0, 7);
    const m = byMonth.get(month) ?? {
      month,
      got_paise: 0,
      paid_paise: 0,
      count: 0,
    };
    if (t.direction === 'in') {
      m.got_paise += t.amount_paise;
      got += t.amount_paise;
    } else {
      m.paid_paise += t.amount_paise;
      paid += t.amount_paise;
    }
    m.count += 1;
    byMonth.set(month, m);
  });
  const q = params.q?.trim().toLowerCase();
  const digits = q ? q.replace(/\D/g, '') : '';
  const rows = inPeriod
    .filter(t => !params.direction || t.direction === params.direction)
    .filter(t => {
      if (!q) {
        return true;
      }
      const hay = [t.note, t.purpose, t.reference]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return (
        hay.includes(q) ||
        (digits !== '' &&
          t.amount_paise >= Number(digits) * 100 &&
          t.amount_paise < Number(digits) * 100 + 100)
      );
    })
    .sort(
      (a, b) =>
        b.occurred_at.localeCompare(a.occurred_at) || b.id.localeCompare(a.id),
    );
  const limit = params.limit ?? 40;
  const start = params.cursor ? Number(params.cursor) || 0 : 0;
  const page = rows.slice(start, start + limit);
  return {
    items: page.map(
      (t): PersonTimelineRow => ({
        ...t,
        source_labels: sourceLabels(t),
        account_label: accountLabel(t.account_id),
      }),
    ),
    total: rows.length,
    limit,
    offset: start,
    next_cursor: start + limit < rows.length ? String(start + limit) : null,
    totals: {
      got_paise: got,
      paid_paise: paid,
      net_paise: got - paid,
      count: inPeriod.length,
    },
    months: [...byMonth.values()].sort((a, b) => b.month.localeCompare(a.month)),
  };
}
