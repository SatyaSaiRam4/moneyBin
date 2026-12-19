/**
 * Financial rules for demo mode — the same rules the backend contract specifies:
 *  - only status=success (and not merged) transactions count toward totals;
 *  - loan_given / loan_taken create obligations (receivable / payable);
 *  - repayment_received / repayment_made allocate FIFO to the person's oldest open obligation;
 *  - gifts never create obligations;
 *  - net outgoing (sent - received) is NOT debt.
 */
import type {
  Budget,
  Dashboard,
  KindTotal,
  Obligation,
  ObligationDirection,
  PersonSummary,
  Report,
  ReportGroupBy,
  ReviewInbox,
  SafeToSpend,
  SafeToSpendParams,
  Transaction,
  TxnKind,
  UUID,
} from '../types';
import {
  addDaysToKey,
  daysInMonth,
  istDayKey,
  istMonthKey,
  monthRange,
  remainingDaysInMonth,
} from '../../utils/date';
import { uuid } from '../../utils/id';
import type { Allocation, MockDb, StoredObligation } from './db';

export const counts = (t: Transaction): boolean =>
  t.status === 'success' && !t.merged_into_id;

/** Kinds that count as spending for budgets / expense totals. */
export const SPEND_KINDS: TxnKind[] = [
  'expense',
  'purchase',
  'shared_expense',
  'fee',
  'gift_given',
  'unclassified',
];
/** Kinds that count as income. */
export const INCOME_KINDS: TxnKind[] = [
  'income',
  'gift_received',
  'unclassified',
];

export const isSpend = (t: Transaction) =>
  counts(t) && t.direction === 'out' && SPEND_KINDS.includes(t.kind);
export const isIncome = (t: Transaction) =>
  counts(t) && t.direction === 'in' && INCOME_KINDS.includes(t.kind);

export const inRange = (t: Transaction, from?: string, to?: string) => {
  const k = istDayKey(t.occurred_at);
  return (!from || k >= from.slice(0, 10)) && (!to || k <= to.slice(0, 10));
};

const LOAN_TO_DIRECTION: Partial<Record<TxnKind, ObligationDirection>> = {
  loan_given: 'receivable',
  loan_taken: 'payable',
};
const REPAYMENT_TO_DIRECTION: Partial<Record<TxnKind, ObligationDirection>> = {
  repayment_received: 'receivable',
  repayment_made: 'payable',
};

/**
 * Recompute obligations derived from transactions and all FIFO allocations.
 * Manual obligations and manual settlements are preserved.
 */
export function rebuildDerived(db: MockDb): void {
  const txById = new Map(db.transactions.map(t => [t.id, t]));
  const personName = (id: UUID) =>
    db.persons.find(p => p.id === id)?.display_name ?? 'Unknown';

  // 1. auto obligations from loan transactions
  const keep: StoredObligation[] = [];
  for (const o of db.obligations) {
    if (!o.auto) {
      keep.push(o);
      continue;
    }
    const t = o.origin_transaction_id
      ? txById.get(o.origin_transaction_id)
      : undefined;
    if (t && counts(t) && t.person_id && LOAN_TO_DIRECTION[t.kind]) {
      o.principal_paise = t.amount_paise;
      o.person_id = t.person_id;
      o.direction = LOAN_TO_DIRECTION[t.kind]!;
      keep.push(o);
    }
  }
  for (const t of db.transactions) {
    const dir = LOAN_TO_DIRECTION[t.kind];
    if (!dir || !counts(t) || !t.person_id) {
      continue;
    }
    if (!keep.some(o => o.origin_transaction_id === t.id)) {
      keep.push({
        id: uuid(),
        person_id: t.person_id,
        person_name: '',
        direction: dir,
        principal_paise: t.amount_paise,
        allocated_paise: 0,
        outstanding_paise: t.amount_paise,
        due_date: null,
        state: 'open',
        note: t.note,
        origin_transaction_id: t.id,
        created_at: t.occurred_at,
        auto: true,
      });
    }
  }
  db.obligations = keep;
  const obIds = new Set(keep.map(o => o.id));

  // 2. keep valid manual allocations, drop auto ones
  db.allocations = db.allocations.filter(a => {
    const t = txById.get(a.transaction_id);
    return a.manual && obIds.has(a.obligation_id) && t && counts(t);
  });

  const allocatedTo = (oid: UUID) =>
    db.allocations
      .filter(a => a.obligation_id === oid)
      .reduce((s, a) => s + a.amount_paise, 0);
  const usedOf = (tid: UUID) =>
    db.allocations
      .filter(a => a.transaction_id === tid)
      .reduce((s, a) => s + a.amount_paise, 0);
  const isOpen = (o: StoredObligation) =>
    o.state === 'open' || o.state === 'disputed';

  // 3. FIFO auto-allocation of repayments, in chronological order
  const repayments = db.transactions
    .filter(t => counts(t) && t.person_id && REPAYMENT_TO_DIRECTION[t.kind])
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  for (const t of repayments) {
    let remaining = t.amount_paise - usedOf(t.id);
    const candidates = db.obligations
      .filter(
        o =>
          o.person_id === t.person_id &&
          o.direction === REPAYMENT_TO_DIRECTION[t.kind] &&
          o.state !== 'written_off' &&
          o.created_at <= t.occurred_at,
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    for (const o of candidates) {
      if (remaining <= 0) {
        break;
      }
      const room = o.principal_paise - allocatedTo(o.id);
      if (room <= 0) {
        continue;
      }
      const amt = Math.min(room, remaining);
      const alloc: Allocation = {
        obligation_id: o.id,
        transaction_id: t.id,
        amount_paise: amt,
        manual: false,
      };
      db.allocations.push(alloc);
      remaining -= amt;
    }
  }

  // 4. derived fields
  for (const o of db.obligations) {
    o.person_name = personName(o.person_id);
    o.allocated_paise = allocatedTo(o.id);
    o.outstanding_paise = Math.max(0, o.principal_paise - o.allocated_paise);
    if (o.outstanding_paise === 0 && isOpen(o)) {
      o.state = 'settled';
    } else if (o.outstanding_paise > 0 && o.state === 'settled') {
      o.state = 'open';
    }
  }
}

export function publicObligation(o: StoredObligation): Obligation {
  const out: Partial<StoredObligation> = { ...o };
  delete out.auto;
  return out as Obligation;
}

/** Outstanding counted toward "they owe me / I owe": open or disputed; write-offs excluded. */
export const outstandingOf = (o: Obligation) =>
  o.state === 'open' || o.state === 'disputed' ? o.outstanding_paise : 0;

export function computePersonSummary(
  db: MockDb,
  personId: UUID,
  range: { from?: string; to?: string } = {},
): PersonSummary {
  const person = db.persons.find(p => p.id === personId);
  if (!person) {
    throw new Error('not_found');
  }
  const txns = db.transactions.filter(
    t =>
      t.person_id === personId && counts(t) && inRange(t, range.from, range.to),
  );
  let sent = 0;
  let received = 0;
  let unclassifiedCount = 0;
  let unclassifiedPaise = 0;
  const byKind = new Map<string, KindTotal>();
  for (const t of txns) {
    if (t.direction === 'out') {
      sent += t.amount_paise;
    } else {
      received += t.amount_paise;
    }
    if (t.kind === 'unclassified') {
      unclassifiedCount += 1;
      unclassifiedPaise += t.amount_paise;
    }
    const key = `${t.kind}:${t.direction}`;
    const cur = byKind.get(key) ?? {
      kind: t.kind,
      direction: t.direction,
      total_paise: 0,
      count: 0,
    };
    cur.total_paise += t.amount_paise;
    cur.count += 1;
    byKind.set(key, cur);
  }
  const obligations = db.obligations
    .filter(o => o.person_id === personId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map(publicObligation);
  return {
    person,
    total_sent_paise: sent,
    total_received_paise: received,
    net_outgoing_paise: sent - received,
    transaction_count: txns.length,
    receivable_outstanding_paise: obligations
      .filter(o => o.direction === 'receivable')
      .reduce((s, o) => s + outstandingOf(o), 0),
    payable_outstanding_paise: obligations
      .filter(o => o.direction === 'payable')
      .reduce((s, o) => s + outstandingOf(o), 0),
    unclassified_count: unclassifiedCount,
    unclassified_paise: unclassifiedPaise,
    by_kind: [...byKind.values()].sort((a, b) => b.total_paise - a.total_paise),
    obligations,
  };
}

function weekStartKey(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 Sun
  return addDaysToKey(dayKey, -((dow + 6) % 7)); // Monday start
}

export function budgetWithSpent(
  db: MockDb,
  b: MockDb['budgets'][number],
): Budget {
  const today = istDayKey(db.now());
  const from =
    b.period === 'monthly' ? `${today.slice(0, 7)}-01` : weekStartKey(today);
  const spent = db.transactions
    .filter(t => isSpend(t) && inRange(t, from, today))
    .filter(t => !b.category_id || t.category_id === b.category_id)
    .reduce((s, t) => s + t.amount_paise, 0);
  return {
    ...b,
    category_name: b.category_id
      ? db.categories.find(c => c.id === b.category_id)?.name ?? null
      : null,
    spent_paise: spent,
  };
}

export function computeReconciliation(db: MockDb): ReviewInbox {
  const live = db.transactions.filter(t => !t.merged_into_id);
  const sorted = [...live].sort((a, b) =>
    b.occurred_at.localeCompare(a.occurred_at),
  );
  const nowMs = db.now().getTime();
  const missing_purpose = sorted.filter(
    t =>
      t.status === 'success' &&
      (t.kind === 'unclassified' ||
        (!t.category_id &&
          !t.note &&
          ['expense', 'purchase'].includes(t.kind))),
  );
  const uncertain_person = sorted.filter(
    t =>
      t.needs_review &&
      !t.person_id &&
      !!t.counterparty_raw &&
      !isMerchantLike(t),
  );
  const duplicate_candidates: ReviewInbox['duplicate_candidates'] = [];
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if (!a.needs_review && !b.needs_review) {
        continue;
      }
      const gap = Math.abs(
        new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime(),
      );
      if (gap > 10 * 60000) {
        continue;
      }
      if (
        a.amount_paise === b.amount_paise &&
        a.direction === b.direction &&
        (a.counterparty_raw ?? '').toLowerCase() ===
          (b.counterparty_raw ?? '').toLowerCase()
      ) {
        duplicate_candidates.push({
          a,
          b,
          reason: `Same amount, direction and payee ${Math.round(
            gap / 60000,
          )} min apart`,
        });
      }
    }
  }
  const pending_too_long = sorted.filter(
    t =>
      t.status === 'pending' &&
      nowMs - new Date(t.occurred_at).getTime() > 48 * 3600000,
  );
  return {
    missing_purpose,
    uncertain_person,
    duplicate_candidates,
    unmatched_refunds: db.refunds.filter(
      r => r.state === 'expected' || r.state === 'partial',
    ),
    pending_too_long,
  };
}

function isMerchantLike(t: Transaction): boolean {
  return t.kind !== 'unclassified' && !!t.category_id;
}

export function reviewCount(inbox: ReviewInbox): number {
  const ids = new Set<string>();
  inbox.missing_purpose.forEach(t => ids.add(t.id));
  inbox.uncertain_person.forEach(t => ids.add(t.id));
  inbox.pending_too_long.forEach(t => ids.add(t.id));
  return (
    ids.size +
    inbox.duplicate_candidates.length +
    inbox.unmatched_refunds.length
  );
}

export function computeDashboard(db: MockDb, month: string): Dashboard {
  const { from, to } = monthRange(month);
  const txns = db.transactions.filter(t => inRange(t, from, to));
  const income = txns.filter(isIncome).reduce((s, t) => s + t.amount_paise, 0);
  const expense = txns.filter(isSpend).reduce((s, t) => s + t.amount_paise, 0);

  const monthly = db.budgets.filter(b => b.period === 'monthly');
  const overall = monthly.find(b => !b.category_id);
  const budgetTotal = overall
    ? overall.limit_paise
    : monthly.length
    ? monthly.reduce((s, b) => s + b.limit_paise, 0)
    : null;

  const catTotals = new Map<
    string,
    { category_id: UUID | null; name: string; total_paise: number }
  >();
  txns.filter(isSpend).forEach(t => {
    const key = t.category_id ?? 'none';
    const cur = catTotals.get(key) ?? {
      category_id: t.category_id,
      name: t.category_name ?? 'Uncategorised',
      total_paise: 0,
    };
    cur.total_paise += t.amount_paise;
    catTotals.set(key, cur);
  });

  const isCurrent = month === istMonthKey(db.now());
  const lastDay = isCurrent
    ? Number(istDayKey(db.now()).slice(8, 10))
    : daysInMonth(month);
  const daily: Dashboard['daily_spend'] = [];
  for (let d = 1; d <= lastDay; d++) {
    const key = `${month}-${d < 10 ? '0' : ''}${d}`;
    daily.push({
      date: key,
      total_paise: txns
        .filter(t => isSpend(t) && istDayKey(t.occurred_at) === key)
        .reduce((s, t) => s + t.amount_paise, 0),
    });
  }

  const recent = db.transactions
    .filter(t => !t.merged_into_id)
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
    .slice(0, 8);

  const open = db.obligations.map(publicObligation);
  return {
    period: { from, to },
    income_paise: income,
    expense_paise: expense,
    cash_flow_paise: income - expense,
    budget_total_paise: budgetTotal,
    budget_spent_paise: expense,
    budget_remaining_paise: budgetTotal === null ? null : budgetTotal - expense,
    receivable_paise: open
      .filter(o => o.direction === 'receivable')
      .reduce((s, o) => s + outstandingOf(o), 0),
    payable_paise: open
      .filter(o => o.direction === 'payable')
      .reduce((s, o) => s + outstandingOf(o), 0),
    top_categories: [...catTotals.values()]
      .sort((a, b) => b.total_paise - a.total_paise)
      .slice(0, 5),
    recent,
    review_count: reviewCount(computeReconciliation(db)),
    last_sync_at: db.lastSyncAt,
    daily_spend: daily,
  };
}

export function computeReport(
  db: MockDb,
  p: { from: string; to: string; group_by: ReportGroupBy },
): Report {
  const txns = db.transactions.filter(t => inRange(t, p.from, p.to));
  const spend = txns.filter(isSpend);
  const rows = new Map<string, Report['rows'][number]>();
  for (const t of spend) {
    let key: string;
    let label: string;
    const day = istDayKey(t.occurred_at);
    switch (p.group_by) {
      case 'category':
        key = t.category_id ?? 'none';
        label = t.category_name ?? 'Uncategorised';
        break;
      case 'merchant':
        label = t.person_name ?? t.counterparty_raw ?? 'Unknown';
        key = label.toLowerCase();
        break;
      case 'day':
        key = day;
        label = day;
        break;
      case 'week':
        key = weekStartKey(day);
        label = key;
        break;
      default:
        key = day.slice(0, 7);
        label = key;
    }
    const cur = rows.get(key) ?? { key, label, total_paise: 0, count: 0 };
    cur.total_paise += t.amount_paise;
    cur.count += 1;
    rows.set(key, cur);
  }
  const list = [...rows.values()];
  if (p.group_by === 'category' || p.group_by === 'merchant') {
    list.sort((a, b) => b.total_paise - a.total_paise);
  } else {
    list.sort((a, b) => a.key.localeCompare(b.key));
  }
  return {
    from: p.from,
    to: p.to,
    income_paise: txns.filter(isIncome).reduce((s, t) => s + t.amount_paise, 0),
    expense_paise: spend.reduce((s, t) => s + t.amount_paise, 0),
    rows: list,
  };
}

export function computeSafeToSpend(
  db: MockDb,
  p: SafeToSpendParams,
): SafeToSpend {
  const now = db.now();
  const month = istMonthKey(now);
  const today = istDayKey(now);
  const { to } = monthRange(month);
  const recurringDue = db.recurring
    .filter(r => r.active && r.next_due >= today && r.next_due <= to)
    .reduce((s, r) => s + r.amount_paise, 0);
  const payables = db.obligations
    .filter(
      o =>
        o.direction === 'payable' &&
        (o.state === 'open' || o.state === 'disputed') &&
        !!o.due_date &&
        o.due_date <= to,
    )
    .reduce((s, o) => s + o.outstanding_paise, 0);
  const obligations = recurringDue + payables;
  const remaining_days = remainingDaysInMonth(now);
  const pool = Math.max(
    0,
    p.available_paise -
      p.essentials_paise -
      obligations -
      p.savings_paise -
      p.buffer_paise,
  );
  return {
    available_paise: p.available_paise,
    essentials_paise: p.essentials_paise,
    obligations_paise: obligations,
    savings_paise: p.savings_paise,
    buffer_paise: p.buffer_paise,
    remaining_days,
    safe_daily_paise: Math.floor(pool / Math.max(1, remaining_days)),
    assumptions: [
      'Uses the available balance you entered; bank balances are not read automatically.',
      'Includes recurring bills still due this month and money you owe that falls due this month.',
      'Essentials, savings and buffer are set aside before anything is called safe to spend.',
      'Pending and failed payments are ignored.',
      `Spread evenly over the ${remaining_days} day${
        remaining_days === 1 ? '' : 's'
      } left this month (IST).`,
    ],
  };
}
