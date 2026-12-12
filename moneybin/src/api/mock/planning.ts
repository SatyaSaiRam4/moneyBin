/**
 * Demo-mode (in-memory) implementation of the insights & planning API.
 * Mirrors Backend/app/routers/planning.py rules on the mock database.
 */
import type { AccuracyApi } from '../accuracyTypes';
import type { Api } from '../Api';
import { ApiError } from '../client';
import type { PlanningApi } from '../planningApi';
import type {
  AnnualSummary,
  BudgetAlert,
  CategoryRule,
  CategorySuggestion,
  Comparison,
  CompareRow,
  DetectedSalary,
  Due,
  EmergencyFund,
  Forecast,
  ForecastDay,
  IncomeMode,
  Leak,
  LeakVerdict,
  NetWorthLine,
  RecurringSuggestion,
  RecurringType,
} from '../planningTypes';
import type { Budget, Recurring, Transaction, UUID } from '../types';
import { addDaysToKey, daysInMonth, istDayKey } from '../../utils/date';
import { uuid } from '../../utils/id';
import { formatPaise } from '../../utils/money';
import type { MockDb } from './db';
import { counts, isIncome, isSpend } from './rules';

export interface MockPlanningState {
  rules: CategoryRule[];
  settings: {
    salary_day: number | null;
    use_salary_cycle: boolean;
    income_mode: IncomeMode;
    emergency_months: number;
  };
  leakMarks: Record<string, LeakVerdict>;
  dismissed: string[];
}

const clone = <T>(v: T): T =>
  v === undefined ? v : JSON.parse(JSON.stringify(v));
const notFound = (what: string) =>
  new ApiError('not_found', `${what} not found`, 404);
const invalid = (msg: string) => new ApiError('validation_error', msg, 422);
const inr = (p: number) => formatPaise(Math.abs(p), { decimals: 'auto' });

// ---------------- pure helpers (same rules as the backend) ----------------
export function normalizeCounterparty(raw: string | null): string | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  let s = raw.trim().toLowerCase();
  if (s.includes('@') && !s.includes(' ')) {
    s = s.split('@')[0];
  }
  s = s.replace(/[^a-z0-9]+/g, ' ');
  const tokens = s
    .split(' ')
    .filter(t => t && !(/^\d+$/.test(t) && t.length >= 4));
  return tokens.join(' ').slice(0, 300) || null;
}

export const txKey = (t: Transaction): string | null =>
  t.person_id
    ? `person:${t.person_id}`
    : normalizeCounterparty(t.counterparty_raw);

const txLabel = (t: Transaction): string => {
  const l = (t.person_name ?? t.counterparty_raw ?? 'Unknown').trim();
  const short = l.includes('@') && !l.includes(' ') ? l.split('@')[0] : l;
  return short.slice(0, 80) || 'Unknown';
};

const titleCase = (s: string) =>
  s === s.toUpperCase()
    ? s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase())
    : s;

export const suggestionConfidence = (top: number, total: number) =>
  total <= 0 || top <= 0
    ? 0
    : Math.round(((top / total) * total * 100) / (total + 1)) / 100;

const pad = (n: number) => (n < 10 ? `0${n}` : String(n));

/** Day key of (y, m1) clamped to month length. */
const anchor = (y: number, m1: number, day: number) => {
  const t = new Date(Date.UTC(y, m1 - 1, 1));
  const yy = t.getUTCFullYear();
  const mm = t.getUTCMonth() + 1;
  const last = daysInMonth(`${yy}-${pad(mm)}`);
  return `${yy}-${pad(mm)}-${pad(Math.min(day, last))}`;
};

export function addMonthsKey(key: string, n: number, day?: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return anchor(y, m + n, day ?? d);
}

export function salaryCycleBounds(
  today: string,
  salaryDay: number,
): [string, string] {
  const [y, m] = today.split('-').map(Number);
  const thisAnchor = anchor(y, m, salaryDay);
  const start =
    thisAnchor <= today ? thisAnchor : addMonthsKey(thisAnchor, -1, salaryDay);
  return [start, addMonthsKey(start, 1, salaryDay)];
}

const daysBetween = (a: string, b: string) =>
  Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000,
  );

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const nextOcc = (key: string, cadence: string, day?: number) =>
  cadence === 'weekly'
    ? addDaysToKey(key, 7)
    : addMonthsKey(key, cadence === 'yearly' ? 12 : 1, day);

export function occurrencesBetween(
  nextDue: string,
  cadence: string,
  start: string,
  end: string,
  lastDate?: string | null,
): string[] {
  const out: string[] = [];
  const day = Number(nextDue.slice(8, 10));
  let d = nextDue;
  for (let n = 0; d <= end && n < 400; n++) {
    if (lastDate && d > lastDate) {
      break;
    }
    if (d >= start) {
      out.push(d);
    }
    d = nextOcc(d, cadence, day);
  }
  return out;
}

const monthlyEquivalent = (amount: number, cadence: string) =>
  cadence === 'weekly'
    ? Math.floor((amount * 52) / 12)
    : cadence === 'yearly'
    ? Math.floor(amount / 12)
    : amount;

function emiRemaining(r: Recurring, today: string): number | null {
  if (!r.start_date || !r.tenure_months) {
    return null;
  }
  const day = Number(r.start_date.slice(8, 10));
  let paid = 0;
  let d = r.start_date;
  while (d <= today && paid < r.tenure_months) {
    paid += 1;
    d = addMonthsKey(r.start_date, paid, day);
  }
  return Math.max(0, r.tenure_months - paid);
}

const emiLast = (r: Recurring) =>
  r.start_date && r.tenure_months
    ? addMonthsKey(
        r.start_date,
        r.tenure_months - 1,
        Number(r.start_date.slice(8, 10)),
      )
    : null;

export function detectSeries(
  points: [string, number][],
  today: string,
): {
  cadence: 'weekly' | 'monthly' | 'yearly';
  amount: number;
  occurrences: number;
  last: string;
  next: string;
  confidence: number;
} | null {
  if (points.length < 3) {
    return null;
  }
  const med = median(points.map(p => p[1]));
  const kept = points
    .filter(([, a]) => Math.abs(a - med) <= med * 0.1)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .filter((p, i, arr) => i === 0 || arr[i - 1][0] !== p[0]);
  if (kept.length < 3) {
    return null;
  }
  const intervals = kept.slice(1).map((p, i) => daysBetween(kept[i][0], p[0]));
  const mi = median(intervals);
  const cadence =
    mi >= 5 && mi <= 9
      ? 'weekly'
      : mi >= 25 && mi <= 35
      ? 'monthly'
      : mi >= 340 && mi <= 390
      ? 'yearly'
      : null;
  if (!cadence) {
    return null;
  }
  const tol = { weekly: 2, monthly: 5, yearly: 15 }[cadence];
  const expected = { weekly: 7, monthly: mi, yearly: 365 }[cadence];
  const regular =
    intervals.filter(i => Math.abs(i - expected) <= tol).length /
    intervals.length;
  if (regular < 0.6) {
    return null;
  }
  const last = kept[kept.length - 1][0];
  const day = cadence === 'weekly' ? undefined : Number(last.slice(8, 10));
  let next = nextOcc(last, cadence, day);
  while (next < today) {
    next = nextOcc(next, cadence, day);
  }
  const span = { weekly: 7, monthly: 31, yearly: 366 }[cadence];
  if (daysBetween(last, today) > 2 * span + tol) {
    return null;
  }
  return {
    cadence,
    amount: Math.round(median(kept.map(p => p[1]))),
    occurrences: kept.length,
    last,
    next,
    confidence: Math.round(Math.min(1, kept.length / 6) * regular * 100) / 100,
  };
}

const TIPS: Record<RecurringType, string> = {
  subscription:
    'To cancel: open the app or website you subscribed on → Account / Subscriptions → Cancel. For UPI AutoPay mandates, also revoke the mandate in your UPI app (Profile → AutoPay).',
  bill: 'Bills usually stop only when you close or change the service with the provider. If it is paid by AutoPay or standing instruction, update that in your UPI or bank app.',
  emi: 'EMIs end with the loan. To stop early, ask the lender about foreclosure/prepayment charges before cancelling the NACH mandate — skipping an EMI can hurt your credit score.',
  card_bill:
    'Card bills stop when the card balance is zero. Pay the full statement amount to avoid interest.',
};

function guessType(label: string, kind: string, amount: number): RecurringType {
  const s = ` ${label.toLowerCase()} `;
  if (kind === 'card_payment' || /credit card|card bill|cred /.test(s)) {
    return 'card_bill';
  }
  if (/emi|loan|bajaj|finance/.test(s)) {
    return 'emi';
  }
  if (/netflix|spotify|prime|hotstar|youtube|apple|cult|gym|zee5/.test(s)) {
    return 'subscription';
  }
  if (/electric|bescom|airtel|jio|broadband|water|gas|rent|insurance/.test(s)) {
    return 'bill';
  }
  return amount <= 200000 ? 'subscription' : 'bill';
}

const matchesRecurring = (
  key: string | null,
  amount: number,
  items: [string | null, number][],
) => {
  if (!key) {
    return false;
  }
  const first = key.split(' ')[0];
  return items.some(
    ([k, a]) =>
      !!k &&
      (k === key ||
        (k.split(' ')[0] === first && Math.abs(amount - a) <= a * 0.1)),
  );
};

const ESSENTIAL =
  /rent|grocer|bill|utilit|health|medic|education|school|petrol|fuel|loan|emi|insurance/i;

// ---------------- state ----------------
function initState(db: MockDb): MockPlanningState {
  // learn from the seed's categorised payments
  const map = new Map<string, CategoryRule>();
  db.transactions.forEach(t => {
    const key = txKey(t);
    if (!key || !t.category_id || !counts(t)) {
      return;
    }
    const id = `${key}|${t.category_id}`;
    const cur = map.get(id);
    if (cur) {
      cur.confirmations += 1;
      if (t.occurred_at > cur.last_confirmed_at) {
        cur.last_confirmed_at = t.occurred_at;
      }
    } else {
      map.set(id, {
        id: uuid(),
        counterparty_key: key,
        label: titleCase(txLabel(t)),
        category_id: t.category_id,
        category_name: t.category_name,
        confirmations: 1,
        last_confirmed_at: t.occurred_at,
      });
    }
  });
  // richer demo recurring items (D12) and goal types (D15/D16)
  const today = istDayKey(db.now());
  const types: Record<string, RecurringType> = {
    Netflix: 'subscription',
    'Bike EMI': 'emi',
    'Airtel postpaid': 'bill',
  };
  db.recurring.forEach(r => {
    r.type = r.type ?? types[r.name] ?? 'bill';
    if (r.name === 'Bike EMI') {
      r.principal_paise = 7500000;
      r.tenure_months = 24;
      r.start_date = addMonthsKey(r.next_due, -14);
    }
  });
  db.goals.forEach(g => {
    if (g.name === 'Emergency fund') {
      g.goal_type = 'emergency';
    } else if (g.name === 'Goa trip') {
      g.goal_type = 'sinking_fund';
      g.monthly_contribution_paise = 450000;
    } else {
      g.goal_type = g.goal_type ?? 'savings';
    }
  });
  const hdfc = db.accounts.find(a => a.label === 'HDFC Savings');
  if (hdfc && hdfc.current_balance_paise === undefined) {
    hdfc.current_balance_paise = 8642000;
    hdfc.balance_as_of = addDaysToKey(today, -2);
  }
  return {
    rules: [...map.values()],
    settings: {
      salary_day: 1,
      use_salary_cycle: false,
      income_mode: 'regular',
      emergency_months: 6,
    },
    leakMarks: {},
    dismissed: [],
  };
}

export function planningState(db: MockDb): MockPlanningState {
  if (!db.planning) {
    db.planning = initState(db);
  }
  return db.planning;
}

// ---------------- implementation ----------------
/** The core mock api (everything except the planning methods). */
export type BaseMockApi = Omit<Api, keyof PlanningApi | keyof AccuracyApi> & {
  db: MockDb;
};

export function withMockPlanning(
  base: BaseMockApi,
  latency: number,
): Omit<Api, keyof AccuracyApi> & { db: MockDb } {
  const db = base.db;
  const st = planningState(db);
  // originals, captured before the wrappers below replace them on `base`
  const orig = { ...base };
  const respond = <R>(fn: () => R): Promise<R> =>
    new Promise<R>((resolve, reject) => {
      const run = () => {
        try {
          resolve(clone(fn()));
        } catch (e) {
          reject(e);
        }
      };
      if (latency > 0) {
        setTimeout(run, latency);
      } else {
        Promise.resolve().then(run);
      }
    });
  const today = () => istDayKey(db.now());
  const live = () => db.transactions.filter(counts);
  const inDays = (t: Transaction, from: string, toExcl: string) => {
    const k = istDayKey(t.occurred_at);
    return k >= from && k < toExcl;
  };

  const learn = (t: Transaction) => {
    const key = txKey(t);
    if (!key || !t.category_id) {
      return;
    }
    const r = st.rules.find(
      x => x.counterparty_key === key && x.category_id === t.category_id,
    );
    const nowIso = db.now().toISOString();
    if (r) {
      r.confirmations += 1;
      r.last_confirmed_at = nowIso;
    } else {
      st.rules.push({
        id: uuid(),
        counterparty_key: key,
        label: titleCase(txLabel(t)),
        category_id: t.category_id,
        category_name: t.category_name,
        confirmations: 1,
        last_confirmed_at: nowIso,
      });
    }
  };

  const suggest = (t: Transaction): CategorySuggestion => {
    const key = txKey(t);
    const empty: CategorySuggestion = {
      transaction_id: t.id,
      category_id: null,
      category_name: null,
      confidence: 0,
      confirmations: 0,
      total_confirmations: 0,
      counterparty_key: key,
      basis: null,
    };
    const rules = key ? st.rules.filter(r => r.counterparty_key === key) : [];
    if (!rules.length) {
      return empty;
    }
    const total = rules.reduce((s, r) => s + r.confirmations, 0);
    const top = [...rules].sort(
      (a, b) =>
        b.confirmations - a.confirmations ||
        b.last_confirmed_at.localeCompare(a.last_confirmed_at),
    )[0];
    const n = top.confirmations;
    return {
      ...empty,
      category_id: top.category_id,
      category_name:
        db.categories.find(c => c.id === top.category_id)?.name ??
        top.category_name,
      confidence: suggestionConfidence(n, total),
      confirmations: n,
      total_confirmations: total,
      basis: `Based on ${n} past confirmation${n === 1 ? '' : 's'} for ${
        top.label
      }${total > n ? ` (${total - n} other)` : ''}`,
    };
  };

  const period = (
    preferCycle?: boolean,
  ): [string, string, 'month' | 'salary_cycle'] => {
    const t = today();
    const use = preferCycle ?? st.settings.use_salary_cycle;
    if (use && st.settings.salary_day) {
      const [s, e] = salaryCycleBounds(t, st.settings.salary_day);
      return [s, e, 'salary_cycle'];
    }
    const s = `${t.slice(0, 7)}-01`;
    return [s, addMonthsKey(s, 1, 1), 'month'];
  };

  const detectedSalary = () => {
    const t = today();
    const since = addMonthsKey(t, -6);
    const groups = new Map<
      string,
      {
        label: string;
        months: Map<string, [string, number]>;
        kinds: Set<string>;
      }
    >();
    live()
      .filter(
        x =>
          x.direction === 'in' &&
          (x.kind === 'income' || x.kind === 'unclassified') &&
          istDayKey(x.occurred_at) >= since,
      )
      .forEach(x => {
        const key = txKey(x);
        if (!key) {
          return;
        }
        const g = groups.get(key) ?? {
          label: titleCase(txLabel(x)),
          months: new Map(),
          kinds: new Set<string>(),
        };
        const d = istDayKey(x.occurred_at);
        const cur = g.months.get(d.slice(0, 7));
        if (!cur || x.amount_paise > cur[1]) {
          g.months.set(d.slice(0, 7), [d, x.amount_paise]);
        }
        g.kinds.add(x.kind);
        groups.set(key, g);
      });
    let best: DetectedSalary | null = null;
    groups.forEach((g, key) => {
      let rows = [...g.months.values()].sort((a, b) =>
        a[0].localeCompare(b[0]),
      );
      if (rows.length < 2) {
        return;
      }
      const med = median(rows.map(r => r[1]));
      rows = rows.filter(r => Math.abs(r[1] - med) <= 0.2 * med);
      if (rows.length < 2) {
        return;
      }
      const amount = Math.round(median(rows.map(r => r[1])));
      const day = Math.round(median(rows.map(r => Number(r[0].slice(8, 10)))));
      const conf =
        Math.min(1, rows.length / 4) *
        (g.kinds.size === 1 && g.kinds.has('income') ? 1 : 0.7);
      if (!best || amount > best.typical_amount_paise) {
        best = {
          counterparty_key: key,
          label: g.label,
          typical_amount_paise: amount,
          typical_day: day,
          months_seen: rows.length,
          last_credit_on: rows[rows.length - 1][0],
          confidence: Math.round(conf * 100) / 100,
          note: `Looks like salary: about ${inr(amount)} from ${
            g.label
          } around day ${day}, seen in ${
            rows.length
          } months. Detected, not confirmed.`,
        };
      }
    });
    return best;
  };

  const settingsOut = () => {
    const [s, e, ptype] = period();
    return {
      ...st.settings,
      current_period: { from: s, to: e },
      period_type: ptype,
      detected_salary: detectedSalary(),
    };
  };

  const recurringSigs = (activeOnly = false): [string | null, number][] =>
    db.recurring
      .filter(r => !activeOnly || r.active)
      .flatMap(r => [
        [r.counterparty_key ?? null, r.amount_paise] as [string | null, number],
        [normalizeCounterparty(r.name), r.amount_paise] as [
          string | null,
          number,
        ],
      ]);

  const dues = (start: string, end: string, includeOverdue = true): Due[] => {
    const t = today();
    const out: Due[] = [];
    db.recurring
      .filter(r => r.active)
      .forEach(r => {
        const type = r.type ?? 'bill';
        let dates = occurrencesBetween(
          r.next_due,
          r.cadence,
          start,
          end,
          type === 'emi' ? emiLast(r) : null,
        );
        if (includeOverdue && r.next_due < start) {
          dates = [r.next_due, ...dates];
        }
        const remaining = type === 'emi' ? emiRemaining(r, t) : null;
        dates.forEach(d =>
          out.push({
            source: 'recurring',
            id: r.id,
            name: r.name,
            type,
            amount_paise: r.amount_paise,
            due_date: d,
            days_left: daysBetween(t, d),
            overdue: d < t,
            cadence: r.cadence,
            remaining_installments: remaining,
            outstanding_estimate_paise:
              remaining === null ? null : remaining * r.amount_paise,
          }),
        );
      });
    db.obligations
      .filter(
        o =>
          o.direction === 'payable' &&
          (o.state === 'open' || o.state === 'disputed') &&
          !!o.due_date &&
          o.due_date <= end &&
          (includeOverdue || o.due_date >= start) &&
          o.outstanding_paise > 0,
      )
      .forEach(o =>
        out.push({
          source: 'obligation',
          id: o.id,
          name: `Pay back ${o.person_name ?? 'someone'}`,
          type: 'payable',
          amount_paise: o.outstanding_paise,
          due_date: o.due_date!,
          days_left: daysBetween(t, o.due_date!),
          overdue: o.due_date! < t,
          cadence: null,
          remaining_installments: null,
          outstanding_estimate_paise: o.outstanding_paise,
        }),
      );
    return out.sort(
      (a, b) =>
        a.due_date.localeCompare(b.due_date) || a.name.localeCompare(b.name),
    );
  };

  const accountBalance = (a: MockDb['accounts'][number]) => {
    if (
      a.current_balance_paise !== undefined &&
      a.current_balance_paise !== null
    ) {
      return {
        bal: a.current_balance_paise,
        basis: 'manual' as const,
        as_of: a.balance_as_of ?? null,
      };
    }
    let inflow = 0;
    let outflow = 0;
    live()
      .filter(t => t.account_id === a.id)
      .forEach(t => {
        if (t.direction === 'in') {
          inflow += t.amount_paise;
        } else {
          outflow += t.amount_paise;
        }
      });
    const bal =
      a.type === 'credit_card'
        ? a.opening_balance_paise + outflow - inflow
        : a.opening_balance_paise + inflow - outflow;
    return { bal, basis: 'calculated' as const, as_of: null };
  };

  const fullMonths = (n: number): [string, string][] => {
    const first = `${today().slice(0, 7)}-01`;
    const out: [string, string][] = [];
    for (let i = n; i >= 1; i--) {
      const s = addMonthsKey(first, -i, 1);
      out.push([s, addMonthsKey(s, 1, 1)]);
    }
    return out;
  };

  const emergency = (): EmergencyFund => {
    const essentialIds = new Set(
      db.categories.filter(c => ESSENTIAL.test(c.name)).map(c => c.id),
    );
    const history = fullMonths(3).map(([s, e]) => ({
      month: s.slice(0, 7),
      amount_paise: live()
        .filter(
          t =>
            isSpend(t) &&
            inDays(t, s, e) &&
            t.category_id &&
            essentialIds.has(t.category_id),
        )
        .reduce((x, t) => x + t.amount_paise, 0),
    }));
    let essential = Math.floor(
      history.reduce((x, h) => x + h.amount_paise, 0) / 3,
    );
    let basis: EmergencyFund['essential_basis'] = 'essential_categories';
    if (essential === 0) {
      essential = Math.floor(
        fullMonths(3).reduce(
          (x, [s, e]) =>
            x +
            live()
              .filter(t => isSpend(t) && inDays(t, s, e))
              .reduce((y, t) => y + t.amount_paise, 0),
          0,
        ) / 3,
      );
      basis = essential ? 'all_spending' : 'none';
    }
    const goal = db.goals.find(g => g.goal_type === 'emergency') ?? null;
    let target = essential * st.settings.emergency_months;
    if (goal && target === 0) {
      target = goal.target_paise;
    }
    const saved = goal?.saved_paise ?? 0;
    const names = db.categories
      .filter(c => essentialIds.has(c.id))
      .map(c => c.name)
      .sort();
    return {
      is_estimate: true,
      months: st.settings.emergency_months,
      suggested_months: 6,
      essential_monthly_paise: essential,
      essential_basis: basis,
      essential_categories: names,
      history,
      target_paise: target,
      saved_paise: saved,
      goal_id: goal?.id ?? null,
      progress: target
        ? Math.round(Math.min(1, saved / target) * 1000) / 1000
        : 0,
      months_covered: essential
        ? Math.round((saved / essential) * 10) / 10
        : null,
      assumptions: [
        basis === 'essential_categories'
          ? `Essential spending = average of the last 3 full months in essential categories (${names.join(
              ', ',
            )}).`
          : basis === 'all_spending'
          ? 'No essential-category spending found, so all spending is used as an upper estimate.'
          : 'Not enough history yet — record a few months of spending.',
        `Target = ${st.settings.emergency_months} months × essential spending (6 months is a common rule of thumb).`,
        'Saved amount comes from your Emergency fund goal; update it when you move money aside.',
      ],
    };
  };

  const carry = (b: MockDb['budgets'][number]): number => {
    if (!b.rollover) {
      return 0;
    }
    const t = today();
    let from: string;
    let to: string;
    if (b.period === 'weekly') {
      const d = new Date(`${t}T00:00:00Z`);
      const monday = addDaysToKey(t, -((d.getUTCDay() + 6) % 7));
      from = addDaysToKey(monday, -7);
      to = monday;
    } else {
      to = `${t.slice(0, 7)}-01`;
      from = addMonthsKey(to, -1, 1);
    }
    if (istDayKey(b.created_at) >= to) {
      return 0;
    }
    const spent = live()
      .filter(x => isSpend(x) && inDays(x, from, to))
      .filter(x => !b.category_id || x.category_id === b.category_id)
      .reduce((s, x) => s + x.amount_paise, 0);
    return Math.max(0, b.limit_paise - spent);
  };

  const withCarry = (b: Budget): Budget => {
    const stored = db.budgets.find(x => x.id === b.id);
    const c = stored ? carry(stored) : 0;
    return {
      ...b,
      rollover: !!stored?.rollover,
      carried_over_paise: c,
      effective_limit_paise: b.limit_paise + c,
    };
  };

  const suggestions = (): RecurringSuggestion[] => {
    const t = today();
    const since = addDaysToKey(t, -400);
    const existing = recurringSigs();
    const groups = new Map<string, Transaction[]>();
    live()
      .filter(
        x =>
          x.direction === 'out' &&
          !['self_transfer', 'loan_given', 'investment'].includes(x.kind) &&
          istDayKey(x.occurred_at) >= since,
      )
      .forEach(x => {
        const key = txKey(x);
        if (
          !key ||
          st.dismissed.includes(key) ||
          matchesRecurring(key, x.amount_paise, existing)
        ) {
          return;
        }
        groups.set(key, [...(groups.get(key) ?? []), x]);
      });
    const out: RecurringSuggestion[] = [];
    groups.forEach((ts, key) => {
      const s = detectSeries(
        ts.map(x => [istDayKey(x.occurred_at), x.amount_paise]),
        t,
      );
      if (!s) {
        return;
      }
      const latest = [...ts].sort((a, b) =>
        b.occurred_at.localeCompare(a.occurred_at),
      )[0];
      const name = titleCase(txLabel(latest));
      const type = guessType(name, latest.kind, s.amount);
      const lastLabel = new Date(`${s.last}T00:00:00Z`)
        .toUTCString()
        .slice(5, 16);
      out.push({
        key,
        name,
        amount_paise: s.amount,
        cadence: s.cadence,
        type,
        occurrences: s.occurrences,
        last_paid_on: s.last,
        next_due: s.next,
        confidence: s.confidence,
        category_id: latest.category_id,
        basis: `Paid ${s.occurrences} times, about ${s.cadence}, around ${inr(
          s.amount,
        )}; last on ${lastLabel}. Detected — please confirm.`,
        cancellation_tip: TIPS[type],
      });
    });
    return out.sort(
      (a, b) =>
        b.confidence - a.confidence || a.next_due.localeCompare(b.next_due),
    );
  };

  const catTotals = (from: string, to: string) => {
    const cats = new Map<string, number>();
    const merch = new Map<string, number>();
    live()
      .filter(x => isSpend(x) && inDays(x, from, to))
      .forEach(x => {
        const c = x.category_id ?? 'none';
        cats.set(c, (cats.get(c) ?? 0) + x.amount_paise);
        const mk = `${c}|${titleCase(txLabel(x))}`;
        merch.set(mk, (merch.get(mk) ?? 0) + x.amount_paise);
      });
    return { cats, merch };
  };

  const changeSentence = (
    name: string,
    c: number,
    p: number,
    top: string | null,
  ) => {
    const diff = c - p;
    let s: string;
    if (p === 0) {
      s = `${name}: new spending of ${inr(c)} (nothing in the previous period)`;
    } else if (c === 0) {
      s = `${name}: no spending this period (was ${inr(p)})`;
    } else {
      const pct = Math.abs(Math.round((diff * 100) / p));
      s = `${name} ${diff > 0 ? 'up' : 'down'} ${inr(diff)} (${
        diff > 0 ? '+' : '−'
      }${pct}%)`;
    }
    return `${s}${top ? `, mainly ${top}` : ''}.`;
  };

  const pct = (c: number, p: number) =>
    p === 0 ? null : Math.round(((c - p) * 1000) / p) / 10;

  const extra: PlanningApi = {
    getCategorySuggestion: id =>
      respond(() => {
        const t = db.transactions.find(x => x.id === id);
        if (!t) {
          throw notFound('Transaction');
        }
        return suggest(t);
      }),
    listCategorySuggestions: () =>
      respond(() =>
        db.transactions
          .filter(
            t =>
              !t.merged_into_id &&
              !t.category_id &&
              (t.status === 'success' || t.status === 'pending'),
          )
          .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
          .map(t => ({ transaction: t, suggestion: suggest(t) }))
          .filter(x => x.suggestion.category_id)
          .slice(0, 50),
      ),
    listCategoryRules: () =>
      respond(() =>
        [...st.rules].sort(
          (a, b) =>
            b.confirmations - a.confirmations || a.label.localeCompare(b.label),
        ),
      ),
    deleteCategoryRule: id =>
      respond(() => {
        if (!st.rules.some(r => r.id === id)) {
          throw notFound('Category rule');
        }
        st.rules = st.rules.filter(r => r.id !== id);
      }),
    getPlanningSettings: () => respond(settingsOut),
    updatePlanningSettings: patch =>
      respond(() => {
        if (
          patch.salary_day !== undefined &&
          patch.salary_day !== null &&
          (patch.salary_day < 1 || patch.salary_day > 31)
        ) {
          throw invalid('salary_day must be 1–31');
        }
        const next = { ...st.settings, ...patch };
        if (next.use_salary_cycle && !next.salary_day) {
          throw invalid('set salary_day before turning on the salary cycle');
        }
        st.settings = next;
        return settingsOut();
      }),
    getForecast: (params = {}) =>
      respond((): Forecast => {
        const t = today();
        const [start, end, ptype] = period(
          params.period === undefined
            ? undefined
            : params.period === 'salary_cycle',
        );
        const lastDay = addDaysToKey(end, -1);
        let balance = 0;
        let source: Forecast['balance_source'] = 'none';
        let note =
          'No accounts or available amount given, so the projection starts from ₹0. Enter your balance.';
        if (params.available_paise !== undefined) {
          balance = params.available_paise;
          source = 'user_entered';
          note = 'Starting balance is the amount you entered.';
        } else {
          const cash = db.accounts.filter(a => a.type !== 'credit_card');
          if (cash.length) {
            const parts = cash.map(accountBalance);
            balance = parts.reduce((s, p) => s + p.bal, 0);
            source = 'accounts';
            const manual = parts.filter(p => p.basis === 'manual').length;
            note = `Starting balance = ${
              cash.length
            } account(s): ${manual} balance(s) you entered, ${
              cash.length - manual
            } calculated as opening balance + recorded payments on that account.`;
          }
        }
        const sigs = recurringSigs(true);
        const from60 = addDaysToKey(t, -60);
        const discretionary = live()
          .filter(x => isSpend(x) && inDays(x, from60, t))
          .filter(x => !matchesRecurring(txKey(x), x.amount_paise, sigs))
          .reduce((s, x) => s + x.amount_paise, 0);
        const daily = Math.floor(discretionary / 60);
        const ds = dues(t, lastDay, false);
        const byDay = new Map<string, Due[]>();
        ds.forEach(d =>
          byDay.set(d.due_date, [...(byDay.get(d.due_date) ?? []), d]),
        );
        const days: ForecastDay[] = [];
        let bal = balance;
        let runout: string | null = null;
        for (let d = t; d <= lastDay; d = addDaysToKey(d, 1)) {
          const sched = byDay.get(d) ?? [];
          const net = -sched.reduce((s, x) => s + x.amount_paise, 0);
          bal = bal - daily + net;
          days.push({
            date: d,
            balance_paise: bal,
            spend_paise: daily,
            scheduled_paise: net,
            labels: sched.map(x => x.name),
          });
          if (runout === null && bal < 0) {
            runout = d;
          }
        }
        return {
          is_estimate: true,
          period: { from: start, to: end },
          period_type: ptype,
          starting_balance_paise: balance,
          balance_source: source,
          needs_balance: source === 'none',
          avg_daily_spend_paise: daily,
          scheduled_out_paise: ds.reduce((s, x) => s + x.amount_paise, 0),
          scheduled: ds.map(x => ({
            date: x.due_date,
            name: x.name,
            amount_paise: -x.amount_paise,
            source: x.source,
          })),
          ending_balance_paise: days.length
            ? days[days.length - 1].balance_paise
            : balance,
          lowest_balance_paise: days.reduce(
            (m, x) => Math.min(m, x.balance_paise),
            balance,
          ),
          runout_date: runout,
          lasts_period: runout === null,
          days,
          assumptions: [
            'This is an estimate, not a prediction of your bank balance.',
            note,
            `Daily spend = your average everyday spending over the last 60 days (${inr(
              discretionary,
            )} / 60 days), excluding payments to your recurring bills.`,
            `Scheduled: ${
              ds.length
            } recurring bill(s)/EMI(s) and payable(s) due before the ${
              ptype === 'salary_cycle' ? 'salary cycle' : 'month'
            } ends (${lastDay}).`,
            'Income (salary, repayments owed to you) is not added until it actually arrives.',
            'Self transfers, loans, investments and card payments are not counted as spending.',
          ],
        };
      }),
    getLeaks: () =>
      respond(() => {
        const t = today();
        const since = addDaysToKey(t, -89);
        const groups = new Map<
          string,
          { label: string; amounts: number[]; buckets: number[]; last: string }
        >();
        live()
          .filter(x => isSpend(x) && istDayKey(x.occurred_at) >= since)
          .forEach(x => {
            const key = txKey(x);
            if (!key) {
              return;
            }
            const g = groups.get(key) ?? {
              label: titleCase(txLabel(x)),
              amounts: [],
              buckets: [0, 0, 0],
              last: x.occurred_at,
            };
            g.amounts.push(x.amount_paise);
            const age = daysBetween(istDayKey(x.occurred_at), t);
            g.buckets[Math.min(2, Math.floor(age / 30))] += 1;
            if (x.occurred_at > g.last) {
              g.last = x.occurred_at;
            }
            groups.set(key, g);
          });
        const items: Leak[] = [];
        groups.forEach((g, key) => {
          const frequent =
            Math.max(...g.buckets) >= 4 && median(g.amounts) <= 50000;
          const verdict = st.leakMarks[key] ?? null;
          if (!frequent && verdict !== 'avoidable') {
            return;
          }
          const total = g.amounts.reduce((s, a) => s + a, 0);
          const n = g.amounts.length;
          const monthly = Math.floor(total / 3);
          items.push({
            key,
            merchant: g.label,
            reason: frequent ? 'frequent_small' : 'marked_avoidable',
            count: n,
            per_month_count: Math.round((n / 3) * 10) / 10,
            avg_amount_paise: Math.floor(total / n),
            monthly_cost_paise: monthly,
            yearly_cost_paise: monthly * 12,
            last_at: g.last,
            verdict,
            note: frequent
              ? `${n} small payments in the last 90 days (≈${(n / 3).toFixed(
                  1,
                )} a month, about ${inr(Math.floor(total / n))} each).`
              : 'You marked this as avoidable.',
          });
        });
        db.recurring
          .filter(r => r.active && r.type === 'subscription')
          .forEach(r => {
            const key = `recurring:${r.id}`;
            const monthly = monthlyEquivalent(r.amount_paise, r.cadence);
            items.push({
              key,
              merchant: r.name,
              reason: 'subscription',
              count: 0,
              per_month_count: 0,
              avg_amount_paise: r.amount_paise,
              monthly_cost_paise: monthly,
              yearly_cost_paise: monthly * 12,
              last_at: null,
              verdict: st.leakMarks[key] ?? null,
              note: "Subscription. We can't tell whether you still use it — worth a check.",
            });
          });
        items.sort(
          (a, b) =>
            Number(a.verdict === 'fine') - Number(b.verdict === 'fine') ||
            b.yearly_cost_paise - a.yearly_cost_paise,
        );
        const avoid = items
          .filter(i => i.verdict === 'avoidable')
          .reduce((s, i) => s + i.monthly_cost_paise, 0);
        const potential = items
          .filter(i => i.verdict !== 'fine')
          .reduce((s, i) => s + i.monthly_cost_paise, 0);
        return {
          window_days: 90,
          items,
          avoidable_monthly_paise: avoid,
          avoidable_yearly_paise: avoid * 12,
          potential_monthly_paise: potential,
          potential_yearly_paise: potential * 12,
          assumptions: [
            'Frequent small spends: the same merchant 4+ times in a 30-day stretch, typical amount ≤ ₹500, over the last 90 days.',
            'Monthly cost = last 90 days ÷ 3; yearly = monthly × 12 (an estimate if habits continue).',
            "Only you can decide what is avoidable — mark each item 'avoidable' or 'fine'.",
          ],
        };
      }),
    markLeak: (key, verdict) =>
      respond(() => {
        if (verdict) {
          st.leakMarks[key] = verdict;
        } else {
          delete st.leakMarks[key];
        }
      }),
    listRecurringSuggestions: () => respond(suggestions),
    confirmRecurringSuggestion: body =>
      respond(() => {
        const s = suggestions().find(x => x.key === body.key);
        if (!s && (!body.name || !body.amount_paise || !body.next_due)) {
          throw notFound('Suggestion');
        }
        const r: Recurring = {
          id: uuid(),
          name: body.name ?? s!.name,
          amount_paise: body.amount_paise ?? s!.amount_paise,
          cadence: body.cadence ?? s?.cadence ?? 'monthly',
          next_due: body.next_due ?? s!.next_due,
          category_id: body.category_id ?? s?.category_id ?? null,
          active: true,
          type: body.type ?? s?.type ?? 'bill',
          principal_paise: null,
          tenure_months: null,
          start_date: null,
          counterparty_key: body.key,
        };
        db.recurring.push(r);
        return r;
      }),
    dismissRecurringSuggestion: key =>
      respond(() => {
        if (!st.dismissed.includes(key)) {
          st.dismissed.push(key);
        }
      }),
    getUpcomingDues: (days = 30) =>
      respond(() => {
        const t = today();
        const items = dues(t, addDaysToKey(t, days));
        return {
          days,
          items,
          total_paise: items.reduce((s, i) => s + i.amount_paise, 0),
          overdue_count: items.filter(i => i.overdue).length,
        };
      }),
    comparePeriods: (params = {}) =>
      respond((): Comparison => {
        const t = today();
        const kind = params.period ?? 'month';
        let start: string;
        let end: string;
        let prevStart: string;
        let prevEnd: string;
        if (kind === 'custom') {
          if (!params.from || !params.to || params.to <= params.from) {
            throw invalid(
              'custom period needs from < to (YYYY-MM-DD, to exclusive)',
            );
          }
          start = params.from;
          end = params.to;
          const len = daysBetween(start, end);
          prevStart = addDaysToKey(start, -len);
          prevEnd = start;
        } else if (kind === 'salary_cycle') {
          if (!st.settings.salary_day) {
            throw invalid('set salary_day in planning settings first');
          }
          [start, end] = salaryCycleBounds(t, st.settings.salary_day);
          prevStart = addMonthsKey(start, -1, st.settings.salary_day);
          prevEnd = start;
        } else {
          start = `${params.month ?? t.slice(0, 7)}-01`;
          end = addMonthsKey(start, 1, 1);
          prevStart = addMonthsKey(start, -1, 1);
          prevEnd = start;
        }
        const cur = catTotals(start, end);
        const prev = catTotals(prevStart, prevEnd);
        const name = (id: string) =>
          id === 'none'
            ? 'Uncategorized'
            : db.categories.find(c => c.id === id)?.name ?? 'Uncategorized';
        const rows: CompareRow[] = [];
        new Set([...cur.cats.keys(), ...prev.cats.keys()]).forEach(cid => {
          const c = cur.cats.get(cid) ?? 0;
          const p = prev.cats.get(cid) ?? 0;
          const diff = c - p;
          let top: string | null = null;
          if (diff !== 0) {
            const deltas = new Map<string, number>();
            cur.merch.forEach((v, k) => {
              if (k.startsWith(`${cid}|`)) {
                const m = k.slice(cid.length + 1);
                deltas.set(m, (deltas.get(m) ?? 0) + v);
              }
            });
            prev.merch.forEach((v, k) => {
              if (k.startsWith(`${cid}|`)) {
                const m = k.slice(cid.length + 1);
                deltas.set(m, (deltas.get(m) ?? 0) - v);
              }
            });
            const best = [...deltas.entries()].sort((a, b) =>
              diff > 0 ? b[1] - a[1] : a[1] - b[1],
            )[0];
            if (best && best[1] !== 0 && best[1] > 0 === diff > 0) {
              top = best[0];
            }
          }
          rows.push({
            category_id: cid === 'none' ? null : cid,
            name: name(cid),
            current_paise: c,
            previous_paise: p,
            change_paise: diff,
            change_percent: pct(c, p),
            top_merchant: top,
            sentence: changeSentence(name(cid), c, p, top),
          });
        });
        rows.sort(
          (a, b) => Math.abs(b.change_paise) - Math.abs(a.change_paise),
        );
        const increases = rows
          .filter(r => r.change_paise > 0)
          .sort((a, b) => b.change_paise - a.change_paise)
          .slice(0, 3);
        const decreases = rows
          .filter(r => r.change_paise < 0)
          .sort((a, b) => a.change_paise - b.change_paise)
          .slice(0, 3);
        const totals = (from: string, to: string) => {
          const txs = live().filter(x => inDays(x, from, to));
          return {
            from,
            to,
            income_paise: txs
              .filter(isIncome)
              .reduce((s, x) => s + x.amount_paise, 0),
            expense_paise: txs
              .filter(isSpend)
              .reduce((s, x) => s + x.amount_paise, 0),
          };
        };
        const current = totals(start, end);
        const previous = totals(prevStart, prevEnd);
        const diff = current.expense_paise - previous.expense_paise;
        const inProgress = start <= t && t < end;
        const sentences = [
          previous.expense_paise === 0
            ? `You spent ${inr(
                current.expense_paise,
              )} this period; nothing was recorded in the previous one.`
            : `You spent ${inr(current.expense_paise)} this period — ${inr(
                diff,
              )} ${diff > 0 ? 'more' : 'less'} than the previous period (${
                diff >= 0 ? '+' : '−'
              }${Math.abs(
                Math.round(
                  pct(current.expense_paise, previous.expense_paise) ?? 0,
                ),
              )}%).`,
          ...increases.map(r => r.sentence),
          ...decreases.map(r => r.sentence),
        ];
        if (inProgress) {
          sentences.push(
            `This period is still running (${
              daysBetween(start, t) + 1
            } of ${daysBetween(
              start,
              end,
            )} days), so it is being compared with a complete previous period.`,
          );
        }
        return {
          period_type: kind,
          current,
          previous,
          expense_change_paise: diff,
          expense_change_percent: pct(
            current.expense_paise,
            previous.expense_paise,
          ),
          in_progress: inProgress,
          rows,
          increases,
          decreases,
          sentences,
        };
      }),
    getEmergencyFund: () => respond(emergency),
    setEmergencyFund: body =>
      respond(() => {
        if (body.months !== undefined) {
          if (body.months < 1 || body.months > 24) {
            throw invalid('months must be 1–24');
          }
          st.settings.emergency_months = body.months;
        }
        const info = emergency();
        let goal = db.goals.find(g => g.goal_type === 'emergency');
        if (!goal) {
          goal = {
            id: uuid(),
            name: 'Emergency fund',
            target_paise: Math.max(1, info.target_paise),
            saved_paise: 0,
            target_date: null,
            goal_type: 'emergency',
            monthly_contribution_paise: null,
            created_at: db.now().toISOString(),
          };
          db.goals.push(goal);
        } else if (info.target_paise) {
          goal.target_paise = info.target_paise;
        }
        if (body.saved_paise !== undefined) {
          goal.saved_paise = body.saved_paise;
        }
        return emergency();
      }),
    getIncomeBaseline: () =>
      respond(() => {
        const months = fullMonths(3).map(([s, e]) => ({
          month: s.slice(0, 7),
          amount_paise: live()
            .filter(x => isIncome(x) && inDays(x, s, e))
            .reduce((y, x) => y + x.amount_paise, 0),
        }));
        const lowest = Math.min(...months.map(m => m.amount_paise));
        const commitments = db.recurring
          .filter(r => r.active)
          .map(r => ({
            name: r.name,
            monthly_paise: monthlyEquivalent(r.amount_paise, r.cadence),
          }));
        const commit = commitments.reduce((s, c) => s + c.monthly_paise, 0);
        return {
          is_estimate: true as const,
          income_mode: st.settings.income_mode,
          months,
          lowest_income_paise: lowest,
          average_income_paise: Math.floor(
            months.reduce((s, m) => s + m.amount_paise, 0) / 3,
          ),
          commitments_monthly_paise: commit,
          commitments,
          suggested_spending_budget_paise: Math.max(0, lowest - commit),
          assumptions: [
            'Irregular-income mode budgets on your lowest month of the last 3 full months, not the average.',
            'Income = money in marked income, gifts received or not yet classified (loans/repayments excluded).',
            "Suggested spending budget = lowest month's income − recurring bills/EMIs (monthly equivalent).",
          ],
        };
      }),
    getNetWorth: () =>
      respond(() => {
        const t = today();
        const assets: NetWorthLine[] = [];
        const liabilities: NetWorthLine[] = [];
        db.accounts.forEach(a => {
          const { bal, basis, as_of } = accountBalance(a);
          const note =
            basis === 'manual'
              ? null
              : 'Opening balance + payments recorded on this account.';
          if (a.type === 'credit_card') {
            if (bal > 0) {
              liabilities.push({
                label: a.label,
                kind: 'credit_card',
                amount_paise: bal,
                basis,
                as_of,
                note,
                ref_id: a.id,
              });
            }
          } else {
            assets.push({
              label: a.label,
              kind: 'account',
              amount_paise: bal,
              basis,
              as_of,
              note,
              ref_id: a.id,
            });
          }
        });
        db.goals
          .filter(g => g.saved_paise > 0)
          .forEach(g =>
            assets.push({
              label: g.name,
              kind: 'goal',
              amount_paise: g.saved_paise,
              basis: 'manual',
              as_of: null,
              note: 'Goal savings (may overlap with an account balance).',
              ref_id: g.id,
            }),
          );
        const open = db.obligations.filter(
          o => o.state === 'open' || o.state === 'disputed',
        );
        const rec = open
          .filter(o => o.direction === 'receivable')
          .reduce((s, o) => s + o.outstanding_paise, 0);
        const pay = open
          .filter(o => o.direction === 'payable')
          .reduce((s, o) => s + o.outstanding_paise, 0);
        if (rec) {
          assets.push({
            label: 'Money owed to you',
            kind: 'receivable',
            amount_paise: rec,
            basis: 'calculated',
            as_of: null,
            note: 'Open loans you gave, minus repayments.',
            ref_id: null,
          });
        }
        if (pay) {
          liabilities.push({
            label: 'Money you owe people',
            kind: 'payable',
            amount_paise: pay,
            basis: 'calculated',
            as_of: null,
            note: 'Open loans you took, minus repayments.',
            ref_id: null,
          });
        }
        db.recurring
          .filter(r => r.active && r.type === 'emi')
          .forEach(r => {
            const left = emiRemaining(r, t);
            if (left !== null && left > 0) {
              liabilities.push({
                label: r.name,
                kind: 'emi',
                amount_paise: left * r.amount_paise,
                basis: 'calculated',
                as_of: null,
                note: `${left} EMI(s) left × ${inr(
                  r.amount_paise,
                )} (includes interest; an estimate).`,
                ref_id: r.id,
              });
            } else if (left === null && r.principal_paise) {
              liabilities.push({
                label: r.name,
                kind: 'emi',
                amount_paise: r.principal_paise,
                basis: 'manual',
                as_of: null,
                note: 'Loan principal you entered (add start date + tenure for a better figure).',
                ref_id: r.id,
              });
            }
          });
        const ta = assets.reduce((s, x) => s + x.amount_paise, 0);
        const tl = liabilities.reduce((s, x) => s + x.amount_paise, 0);
        return {
          assets,
          liabilities,
          total_assets_paise: ta,
          total_liabilities_paise: tl,
          net_worth_paise: ta - tl,
          assumptions: [
            "No live bank balances: 'manual' figures are what you entered; 'calculated' figures come from your opening balances and recorded payments.",
            'Investments, property and other assets are not included unless you add them as accounts or goals.',
            'EMI outstanding = remaining instalments × EMI amount, so it includes future interest.',
          ],
        };
      }),
    setAccountBalance: (id, body) =>
      respond(() => {
        const a = db.accounts.find(x => x.id === id);
        if (!a) {
          throw notFound('Account');
        }
        a.current_balance_paise = body.current_balance_paise;
        a.balance_as_of =
          body.current_balance_paise === null
            ? null
            : body.balance_as_of ?? today();
        return a;
      }),
    getAnnualSummary: year =>
      respond((): AnnualSummary => {
        const txs = live().filter(x =>
          istDayKey(x.occurred_at).startsWith(`${year}-`),
        );
        const income = txs
          .filter(isIncome)
          .reduce((s, x) => s + x.amount_paise, 0);
        const expense = txs
          .filter(isSpend)
          .reduce((s, x) => s + x.amount_paise, 0);
        const cats = new Map<string, [number, number]>();
        const merch = new Map<string, [number, number]>();
        const people = new Map<UUID, AnnualSummary['top_people'][number]>();
        const months = new Map<string, [number, number]>();
        for (let m = 1; m <= 12; m++) {
          months.set(`${year}-${pad(m)}`, [0, 0]);
        }
        let biggest: Transaction | null = null;
        txs.forEach(x => {
          const mk = istDayKey(x.occurred_at).slice(0, 7);
          const row = months.get(mk)!;
          if (isIncome(x)) {
            row[0] += x.amount_paise;
          }
          if (isSpend(x)) {
            row[1] += x.amount_paise;
            const c = x.category_id ?? 'none';
            const cr = cats.get(c) ?? [0, 0];
            cats.set(c, [cr[0] + x.amount_paise, cr[1] + 1]);
            const ml = titleCase(txLabel(x));
            const mr = merch.get(ml) ?? [0, 0];
            merch.set(ml, [mr[0] + x.amount_paise, mr[1] + 1]);
            if (!biggest || x.amount_paise > biggest.amount_paise) {
              biggest = x;
            }
          }
          if (x.person_id) {
            const p = people.get(x.person_id) ?? {
              person_id: x.person_id,
              name: x.person_name ?? 'Someone',
              sent_paise: 0,
              received_paise: 0,
              count: 0,
            };
            if (x.direction === 'out') {
              p.sent_paise += x.amount_paise;
            } else {
              p.received_paise += x.amount_paise;
            }
            p.count += 1;
            people.set(x.person_id, p);
          }
        });
        const top = (m: Map<string, [number, number]>, isCat: boolean) =>
          [...m.entries()]
            .filter(([, v]) => v[0] > 0)
            .sort((a, b) => b[1][0] - a[1][0])
            .slice(0, 5)
            .map(([k, v]) => ({
              id: isCat && k !== 'none' ? k : null,
              name: isCat
                ? db.categories.find(c => c.id === k)?.name ?? 'Uncategorized'
                : k,
              total_paise: v[0],
              share:
                expense > 0 ? Math.round((v[0] / expense) * 1000) / 1000 : 0,
              count: v[1],
            }));
        const monthRows = [...months.entries()].map(([month, v]) => ({
          month,
          income_paise: v[0],
          expense_paise: v[1],
        }));
        const active = monthRows.filter(m => m.expense_paise > 0);
        const big = active.length
          ? active.reduce((a, b) => (b.expense_paise > a.expense_paise ? b : a))
          : null;
        const low =
          active.length > 1
            ? active.reduce((a, b) =>
                b.expense_paise < a.expense_paise ? b : a,
              )
            : null;
        const rate =
          income > 0
            ? Math.round(((income - expense) * 1000) / income) / 10
            : null;
        const topCats = top(cats, true);
        const topPeople = [...people.values()]
          .sort(
            (a, b) =>
              b.sent_paise +
              b.received_paise -
              (a.sent_paise + a.received_paise),
          )
          .slice(0, 5);
        const MONTH_NAMES = [
          'January',
          'February',
          'March',
          'April',
          'May',
          'June',
          'July',
          'August',
          'September',
          'October',
          'November',
          'December',
        ];
        const highlights: string[] = [];
        if (txs.length) {
          highlights.push(`You recorded ${txs.length} payments in ${year}.`);
        }
        if (rate !== null) {
          highlights.push(
            rate >= 0
              ? `You kept ${Math.round(rate)}% of what came in.`
              : `You spent ${Math.abs(Math.round(rate))}% more than came in.`,
          );
        }
        if (topCats.length) {
          highlights.push(
            `${topCats[0].name} was your biggest category at ${inr(
              topCats[0].total_paise,
            )} (${Math.round(topCats[0].share * 100)}%).`,
          );
        }
        if (big) {
          highlights.push(
            `Your biggest spending month was ${
              MONTH_NAMES[Number(big.month.slice(5)) - 1]
            } (${inr(big.expense_paise)}).`,
          );
        }
        if (topPeople.length) {
          highlights.push(
            `You moved money most often with ${topPeople[0].name} (${topPeople[0].count} payments).`,
          );
        }
        const b = biggest as Transaction | null;
        return {
          year,
          income_paise: income,
          expense_paise: expense,
          savings_paise: income - expense,
          savings_rate: rate,
          transaction_count: txs.length,
          top_categories: topCats,
          top_merchants: top(merch, false),
          top_people: topPeople,
          months: monthRows,
          biggest_month: big,
          lowest_month: low,
          biggest_expense: b
            ? {
                transaction_id: b.id,
                label: titleCase(txLabel(b)),
                amount_paise: b.amount_paise,
                occurred_at: b.occurred_at,
              }
            : null,
          highlights,
        };
      }),
    getBudgetAlerts: async () => {
      const budgets = await orig.listBudgets();
      const items: BudgetAlert[] = [];
      budgets.map(withCarry).forEach(b => {
        const limit = b.effective_limit_paise ?? b.limit_paise;
        const spent = b.spent_paise;
        const level =
          spent > limit
            ? 'exceeded'
            : spent * 100 >= limit * b.alert_percent
            ? 'near'
            : null;
        if (!level) {
          return;
        }
        const p = Math.floor((spent * 100) / limit);
        const when = b.period === 'weekly' ? 'this week' : 'this month';
        items.push({
          budget_id: b.id,
          name: b.name,
          period: b.period,
          level,
          spent_paise: spent,
          limit_paise: limit,
          percent: p,
          alert_percent: b.alert_percent,
          message:
            level === 'exceeded'
              ? `${b.name}: over budget by ${inr(spent - limit)} ${when}.`
              : `${b.name}: ${p}% used ${when} (${inr(spent)} of ${inr(
                  limit,
                )}).`,
        });
      });
      return items.sort(
        (a, b) =>
          Number(a.level !== 'exceeded') - Number(b.level !== 'exceeded') ||
          b.percent - a.percent,
      );
    },
  };

  // wrap base methods: learn categories (C05), keep new fields (D12/D15/D16)
  const applyExtras = <O extends object>(
    target: O | undefined,
    extras: object,
  ) => {
    if (target) {
      Object.entries(extras).forEach(([k, v]) => {
        if (v !== undefined) {
          (target as Record<string, unknown>)[k] = v;
        }
      });
    }
  };
  const wrapped: Partial<BaseMockApi> = {
    createTransaction: async body => {
      const t = await orig.createTransaction(body);
      const stored = db.transactions.find(x => x.id === t.id);
      if (stored && body.category_id) {
        learn(stored);
      }
      return t;
    },
    updateTransaction: async (id, patch) => {
      const before = db.transactions.find(x => x.id === id)?.category_id;
      const t = await orig.updateTransaction(id, patch);
      const stored = db.transactions.find(x => x.id === id);
      if (stored && patch.category_id && patch.category_id !== before) {
        learn(stored);
      }
      return t;
    },
    listBudgets: async () => (await orig.listBudgets()).map(withCarry),
    createBudget: async body => {
      const b = await orig.createBudget(body);
      applyExtras(
        db.budgets.find(x => x.id === b.id),
        { rollover: body.rollover ?? false },
      );
      return withCarry({ ...b, rollover: body.rollover ?? false });
    },
    updateBudget: async (id, patch) =>
      withCarry(await orig.updateBudget(id, patch)),
    createGoal: async body => {
      const g = await orig.createGoal(body);
      const extras = {
        goal_type: body.goal_type ?? 'savings',
        monthly_contribution_paise: body.monthly_contribution_paise ?? null,
      };
      applyExtras(
        db.goals.find(x => x.id === g.id),
        extras,
      );
      return { ...g, ...extras };
    },
    createRecurring: async body => {
      const r = await orig.createRecurring(body);
      const extras = {
        type: body.type ?? 'bill',
        principal_paise: body.principal_paise ?? null,
        tenure_months: body.tenure_months ?? null,
        start_date: body.start_date ?? null,
      };
      applyExtras(
        db.recurring.find(x => x.id === r.id),
        extras,
      );
      return { ...r, ...extras };
    },
  };
  return Object.assign(base, extra, wrapped) as Omit<Api, keyof AccuracyApi> & {
    db: MockDb;
  };
}
