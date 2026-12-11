/**
 * Demo-mode "Ask MoneyTrack": a small deterministic intent engine over the
 * in-memory mock db. Mirrors the server's rules — every figure is computed
 * from records, purposes are only what was recorded, unknown is said aloud.
 */
import type { Api } from '../Api';
import { ApiError } from '../client';
import type {
  AiAnswer,
  AiCitation,
  AiInsight,
  AiMessage,
  Person,
  Transaction,
  UUID,
} from '../types';
import {
  addDaysToKey,
  formatDate,
  istDayKey,
  istMonthKey,
  monthLabel,
  monthRange,
  shiftMonth,
} from '../../utils/date';
import { uuid } from '../../utils/id';
import { KIND_LABELS } from '../../utils/labels';
import { formatPaise } from '../../utils/money';
import type { MockDb } from './db';
import {
  budgetWithSpent,
  computePersonSummary,
  counts,
  isSpend,
} from './rules';

export const AI_DISCLAIMER =
  'Answers use only your MoneyTrack records and may be incomplete. Tap a citation to check. Not financial advice.';

const MONTH_NAMES = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const inr = (p: number) => formatPaise(p);

interface Draft {
  answer: string;
  citations: AiCitation[];
  tools_used: string[];
}

const txCite = (t: Transaction): AiCitation => ({
  type: 'transaction',
  id: t.id,
  label: `${t.person_name ?? 'Payment'} · ${formatDate(t.occurred_at)}`,
  amount_paise: t.amount_paise,
});

/** Recorded purpose only: note, category or a meaningful kind. Never guessed. */
export function recordedPurpose(t: Transaction): string | null {
  if (t.note) {
    return t.note;
  }
  if (t.category_name) {
    return t.category_name;
  }
  if (t.kind !== 'unclassified' && t.kind !== 'expense') {
    return KIND_LABELS[t.kind];
  }
  return null;
}

/** Resolve "this month" / "last month" / "in November" to a month key. */
export function monthFromQuestion(q: string, now: Date): string {
  const cur = istMonthKey(now);
  const lower = q.toLowerCase();
  if (/\blast month\b/.test(lower)) {
    return shiftMonth(cur, -1);
  }
  const idx = MONTH_NAMES.findIndex(m =>
    new RegExp(`\\b(${m}|${m.slice(0, 3)})\\b`).test(lower),
  );
  if (idx < 0) {
    return cur;
  }
  const [y, m] = cur.split('-').map(Number);
  const year = idx + 1 <= m ? y : y - 1;
  return `${year}-${String(idx + 1).padStart(2, '0')}`;
}

function matchPersons(db: MockDb, q: string): Person[] {
  const lower = q.toLowerCase();
  const exact = db.persons.filter(p =>
    new RegExp(`\\b${escape(p.display_name.toLowerCase())}\\b`).test(lower),
  );
  if (exact.length) {
    return exact;
  }
  return db.persons.filter(p => {
    const first = p.display_name.split(/\s+/)[0].toLowerCase();
    return first.length > 1 && new RegExp(`\\b${escape(first)}\\b`).test(lower);
  });
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function inMonth(t: Transaction, key: string) {
  const { from, to } = monthRange(key);
  const k = istDayKey(t.occurred_at);
  return k >= from && k <= to;
}

function personAnswer(
  db: MockDb,
  q: string,
  matches: Person[],
  now: Date,
): Draft {
  if (matches.length > 1) {
    return {
      answer: `I found ${matches.length} people who match: ${matches
        .map(p => p.display_name)
        .join(' and ')}. Which one did you mean?`,
      citations: matches.map(p => ({
        type: 'person',
        id: p.id,
        label: p.display_name,
      })),
      tools_used: ['get_person_summary'],
    };
  }
  const p = matches[0];
  const lower = q.toLowerCase();
  const s = computePersonSummary(db, p.id);
  const personCite: AiCitation = {
    type: 'person',
    id: p.id,
    label: p.display_name,
  };

  if (
    /\b(what for|for what|why|purpose|reason)\b|\bpa(y|id) .* for\b/.test(lower)
  ) {
    const hasMonth =
      /\b(this|last) month\b/.test(lower) ||
      MONTH_NAMES.some(m =>
        new RegExp(`\\b(${m}|${m.slice(0, 3)})\\b`).test(lower),
      );
    const key = monthFromQuestion(q, now);
    const txs = db.transactions
      .filter(
        t =>
          t.person_id === p.id &&
          counts(t) &&
          t.direction === 'out' &&
          (!hasMonth || inMonth(t, key)),
      )
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
    const when = hasMonth ? ` in ${monthLabel(key)}` : '';
    if (!txs.length) {
      return {
        answer: `I couldn't find any payments to ${p.display_name}${when}.`,
        citations: [personCite],
        tools_used: ['get_person_summary'],
      };
    }
    const shown = txs.slice(0, 4);
    const lines = shown.map(t => {
      const why = recordedPurpose(t);
      return `${inr(t.amount_paise)} on ${formatDate(t.occurred_at)} — ${
        why ? `“${why}”` : 'purpose not recorded (unknown)'
      }`;
    });
    const unknown = shown.filter(t => !recordedPurpose(t)).length;
    const more =
      txs.length > shown.length ? ` and ${txs.length - shown.length} more` : '';
    return {
      answer:
        `You paid ${p.display_name} ${txs.length} time${
          txs.length === 1 ? '' : 's'
        }${when}: ${lines.join('; ')}${more}.` +
        (unknown
          ? ' Where the purpose is unknown, I won’t guess — would you like to add a note?'
          : ''),
      citations: [personCite, ...shown.map(txCite)],
      tools_used: ['get_person_summary'],
    };
  }

  if (/\bowe|owes|owed|due|lent|borrow/.test(lower)) {
    const recv = s.receivable_outstanding_paise;
    const pay = s.payable_outstanding_paise;
    let answer: string;
    if (recv > 0) {
      answer = `${p.display_name} owes you ${inr(
        recv,
      )} from confirmed loans after repayments.`;
    } else if (pay > 0) {
      answer = `You owe ${p.display_name} ${inr(pay)} from confirmed loans.`;
    } else {
      answer = `${p.display_name} doesn't owe you anything — there are no open loans.`;
    }
    answer += ` In total you've sent ${inr(
      s.total_sent_paise,
    )} and received ${inr(
      s.total_received_paise,
    )}; money sent isn't debt unless it was recorded as a loan.`;
    return {
      answer,
      citations: [{ ...personCite, amount_paise: recv || pay || undefined }],
      tools_used: ['get_person_summary'],
    };
  }

  return {
    answer: `With ${p.display_name} you've sent ${inr(
      s.total_sent_paise,
    )} and received ${inr(s.total_received_paise)} across ${
      s.transaction_count
    } payments.`,
    citations: [personCite],
    tools_used: ['get_person_summary'],
  };
}

/** The demo answer engine. */
export function answerQuestion(db: MockDb, question: string): Draft {
  const now = db.now();
  const q = question.trim();
  const lower = q.toLowerCase();

  const people = matchPersons(db, q);
  if (people.length) {
    return personAnswer(db, q, people, now);
  }

  if (/\b(owes? me|owed to me|who owes)\b/.test(lower)) {
    const open = db.obligations.filter(
      o =>
        o.direction === 'receivable' &&
        (o.state === 'open' || o.state === 'disputed') &&
        o.outstanding_paise > 0,
    );
    if (!open.length) {
      return {
        answer: 'Nobody owes you money right now — there are no open loans.',
        citations: [],
        tools_used: ['get_obligations'],
      };
    }
    const total = open.reduce((s, o) => s + o.outstanding_paise, 0);
    return {
      answer: `${inr(total)} is owed to you: ${open
        .map(o => `${o.person_name} ${inr(o.outstanding_paise)}`)
        .join(', ')}.`,
      citations: open.map(o => ({
        type: 'person',
        id: o.person_id,
        label: o.person_name ?? 'Person',
        amount_paise: o.outstanding_paise,
      })),
      tools_used: ['get_obligations'],
    };
  }

  if (/\bbudget|over budget\b/.test(lower)) {
    const budgets = db.budgets.map(b => budgetWithSpent(db, b));
    if (!budgets.length) {
      return {
        answer: "You haven't set any budgets yet. Add one in Plan → Budgets.",
        citations: [],
        tools_used: ['get_budgets'],
      };
    }
    const over = budgets.filter(b => b.spent_paise > b.limit_paise);
    const parts = budgets
      .slice(0, 4)
      .map(
        b =>
          `${b.name}: ${inr(b.spent_paise)} of ${inr(
            b.limit_paise,
          )} (${Math.round((b.spent_paise * 100) / b.limit_paise)}%)`,
      );
    return {
      answer:
        (over.length
          ? `You're over on ${over.map(b => b.name).join(', ')}. `
          : "You're within all your budgets. ") +
        parts.join('; ') +
        '.',
      citations: [{ type: 'summary', label: 'Budgets' }],
      tools_used: ['get_budgets'],
    };
  }

  if (/\bsafe|per day|daily\b/.test(lower)) {
    const overall = db.budgets
      .map(b => budgetWithSpent(db, b))
      .find(b => b.period === 'monthly' && !b.category_id);
    if (!overall) {
      return {
        answer:
          "I can't tell a safe daily amount: there's no overall monthly budget and MoneyTrack doesn't read your bank balance. Try Plan → Safe to spend.",
        citations: [],
        tools_used: ['get_safe_to_spend'],
      };
    }
    const today = istDayKey(now);
    const { to } = monthRange(istMonthKey(now));
    const due = db.recurring
      .filter(r => r.active && r.next_due >= today && r.next_due <= to)
      .reduce((s, r) => s + r.amount_paise, 0);
    const days = Number(to.slice(8)) - Number(today.slice(8)) + 1;
    const left = overall.limit_paise - overall.spent_paise;
    const daily = Math.floor(Math.max(0, left - due) / Math.max(1, days));
    return {
      answer: `About ${inr(daily)} a day for the next ${days} days: ${inr(
        left,
      )} left in your monthly budget minus ${inr(due)} of bills still due.`,
      citations: [
        { type: 'summary', label: 'Safe to spend', amount_paise: daily },
      ],
      tools_used: ['get_safe_to_spend'],
    };
  }

  if (/\bbills?|recurring|subscriptions?|upcoming\b/.test(lower)) {
    const items = db.recurring
      .filter(r => r.active)
      .sort((a, b) => a.next_due.localeCompare(b.next_due));
    if (!items.length) {
      return {
        answer: 'No recurring bills are set up yet.',
        citations: [],
        tools_used: ['get_recurring'],
      };
    }
    return {
      answer: `Upcoming: ${items
        .slice(0, 4)
        .map(
          r => `${r.name} ${inr(r.amount_paise)} on ${formatDate(r.next_due)}`,
        )
        .join('; ')}.`,
      citations: [{ type: 'summary', label: 'Recurring bills' }],
      tools_used: ['get_recurring'],
    };
  }

  const key = monthFromQuestion(q, now);
  const cat = db.categories.find(c => {
    const n = c.name.toLowerCase();
    const first = n.split(/[\s&]+/)[0];
    return (
      lower.includes(n) ||
      (first.length > 2 && new RegExp(`\\b${escape(first)}\\b`).test(lower))
    );
  });
  if (cat) {
    const txs = db.transactions.filter(
      t => isSpend(t) && t.category_id === cat.id && inMonth(t, key),
    );
    const total = txs.reduce((s, t) => s + t.amount_paise, 0);
    const top = [...txs]
      .sort((a, b) => b.amount_paise - a.amount_paise)
      .slice(0, 3);
    return {
      answer: txs.length
        ? `You spent ${inr(total)} on ${cat.name} in ${monthLabel(
            key,
          )} across ${txs.length} payment${txs.length === 1 ? '' : 's'}.`
        : `Nothing was spent on ${cat.name} in ${monthLabel(key)}.`,
      citations: [
        {
          type: 'summary',
          label: `${cat.name} · ${monthLabel(key)}`,
          amount_paise: total,
        },
        ...top.map(txCite),
      ],
      tools_used: ['get_category_spend'],
    };
  }

  if (/\bspen[dt]|spending|expenses?|income|earn|cash ?flow\b/.test(lower)) {
    const txs = db.transactions.filter(t => inMonth(t, key));
    const spent = txs.filter(isSpend).reduce((s, t) => s + t.amount_paise, 0);
    return {
      answer: `In ${monthLabel(key)} you spent ${inr(
        spent,
      )}. Only successful payments count; loans, repayments and transfers aren't spending.`,
      citations: [
        {
          type: 'summary',
          label: `Summary ${monthLabel(key)}`,
          amount_paise: spent,
        },
      ],
      tools_used: ['get_period_summary'],
    };
  }

  return {
    answer:
      'I can answer questions about your spending, categories, people, loans, budgets and bills. Try one of the suggestions below.',
    citations: [],
    tools_used: [],
  };
}

export function mockInsights(db: MockDb): AiInsight[] {
  const now = db.now();
  const today = istDayKey(now);
  const month = istMonthKey(now);
  const prev = shiftMonth(month, -1);
  const day = Number(today.slice(8));
  const spentIn = (key: string, upToDay: number) =>
    db.transactions
      .filter(
        t =>
          isSpend(t) &&
          inMonth(t, key) &&
          Number(istDayKey(t.occurred_at).slice(8)) <= upToDay,
      )
      .reduce((s, t) => s + t.amount_paise, 0);
  const spent = spentIn(month, day);
  const prevSpent = spentIn(prev, day);
  const out: AiInsight[] = [];
  if (spent || prevSpent) {
    const pct = prevSpent
      ? Math.round((Math.abs(spent - prevSpent) * 100) / prevSpent)
      : 0;
    const more = spent > prevSpent;
    out.push({
      id: 'spend_change',
      kind: 'spend_change',
      title: 'Spending pace',
      body: prevSpent
        ? `${inr(spent)} spent this month so far — ${pct}% ${
            more ? 'more' : 'less'
          } than ${inr(prevSpent)} by the same day last month.`
        : `${inr(spent)} spent this month so far.`,
      amount_paise: spent,
      tone: more && pct >= 10 ? 'warning' : more ? 'neutral' : 'positive',
      action: { type: 'reports' },
    });
  }
  const byCat = new Map<string, number>();
  db.transactions
    .filter(t => isSpend(t) && inMonth(t, month))
    .forEach(t => {
      const k = t.category_name ?? 'Uncategorized';
      byCat.set(k, (byCat.get(k) ?? 0) + t.amount_paise);
    });
  const top = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top && spent > 0) {
    out.push({
      id: 'top_category',
      kind: 'top_category',
      title: `Biggest category: ${top[0]}`,
      body: `${inr(top[1])} on ${top[0]} this month — ${Math.round(
        (top[1] * 100) / spent,
      )}% of your spending.`,
      amount_paise: top[1],
      tone: 'neutral',
      action: { type: 'reports' },
    });
  }
  const horizon = addDaysToKey(today, 7);
  const bills = db.recurring
    .filter(r => r.active && r.next_due >= today && r.next_due <= horizon)
    .sort((a, b) => a.next_due.localeCompare(b.next_due));
  if (bills.length) {
    const total = bills.reduce((s, r) => s + r.amount_paise, 0);
    out.push({
      id: 'upcoming_dues',
      kind: 'upcoming_dues',
      title: 'Upcoming dues',
      body: `${bills.length} due this week, ${inr(total)} in total. Next: ${
        bills[0].name
      } on ${formatDate(bills[0].next_due)}.`,
      amount_paise: total,
      tone: 'warning',
      action: { type: 'plan' },
    });
  }
  const recv = db.obligations.filter(
    o =>
      o.direction === 'receivable' &&
      (o.state === 'open' || o.state === 'disputed') &&
      o.outstanding_paise > 0,
  );
  if (recv.length) {
    const total = recv.reduce((s, o) => s + o.outstanding_paise, 0);
    const big = [...recv].sort(
      (a, b) => b.outstanding_paise - a.outstanding_paise,
    )[0];
    out.push({
      id: 'owed_to_you',
      kind: 'owed_to_you',
      title: 'Owed to you',
      body: `${inr(total)} outstanding — ${big.person_name} owes ${inr(
        big.outstanding_paise,
      )}${recv.length > 1 ? ` and ${recv.length - 1} more` : ''}.`,
      amount_paise: total,
      tone: 'neutral',
      action: { type: 'person', id: big.person_id },
    });
  }
  const missing = db.transactions.filter(
    t =>
      counts(t) &&
      inMonth(t, month) &&
      t.direction === 'out' &&
      t.kind === 'unclassified' &&
      !t.note,
  );
  if (missing.length) {
    const total = missing.reduce((s, t) => s + t.amount_paise, 0);
    out.push({
      id: 'missing_purpose',
      kind: 'missing_purpose',
      title: 'Purpose not recorded',
      body: `${missing.length} payment${
        missing.length === 1 ? '' : 's'
      } this month (${inr(
        total,
      )}) have no purpose. Add one so you can find them later.`,
      amount_paise: total,
      tone: 'neutral',
      action: { type: 'review' },
    });
  }
  return out.slice(0, 5);
}

type Respond = <T>(fn: () => T) => Promise<T>;

/** AI methods for the mock Api (demo mode). */
export function createMockAi(
  db: MockDb,
  respond: Respond,
): Pick<
  Api,
  | 'askAi'
  | 'getAiHistory'
  | 'clearAiHistory'
  | 'getAiSuggestions'
  | 'getAiInsights'
> {
  let history: AiMessage[] = [];
  const consented = () => db.consents.some(c => c.scope === 'ai' && c.granted);

  return {
    askAi: (question: string, conversationId?: UUID) =>
      respond<AiAnswer>(() => {
        if (!consented()) {
          throw new ApiError('forbidden', 'Allow the AI assistant first', 403, {
            scope: 'ai',
          });
        }
        const q = question.trim();
        if (!q) {
          throw new ApiError('validation_error', 'Ask a question', 422);
        }
        const draft = answerQuestion(db, q);
        const conv = conversationId ?? uuid();
        const at = db.now().toISOString();
        const reply: AiMessage = {
          id: uuid(),
          conversation_id: conv,
          role: 'assistant',
          content: draft.answer,
          citations: draft.citations,
          tools_used: draft.tools_used,
          created_at: at,
        };
        history = [
          ...history,
          {
            id: uuid(),
            conversation_id: conv,
            role: 'user' as const,
            content: q,
            citations: [],
            tools_used: [],
            created_at: at,
          },
          reply,
        ].slice(-40);
        return {
          conversation_id: conv,
          message_id: reply.id,
          answer: draft.answer,
          citations: draft.citations,
          tools_used: draft.tools_used,
          disclaimer: AI_DISCLAIMER,
          created_at: at,
        };
      }),
    getAiHistory: (conversationId?: UUID) =>
      respond(() =>
        history.filter(
          m => !conversationId || m.conversation_id === conversationId,
        ),
      ),
    clearAiHistory: () =>
      respond(() => {
        const deleted = history.length;
        history = [];
        return { deleted };
      }),
    getAiSuggestions: () =>
      respond(() => {
        const items: string[] = [];
        const debtor = db.obligations.find(
          o => o.direction === 'receivable' && o.state === 'open',
        );
        if (debtor?.person_name) {
          items.push(`How much does ${debtor.person_name} owe me?`);
        }
        const last = monthLabel(shiftMonth(istMonthKey(db.now()), -1)).split(
          ' ',
        )[0];
        const ravi =
          db.persons.find(p => p.display_name === 'Ravi') ?? db.persons[0];
        if (ravi) {
          items.push(`What did I pay ${ravi.display_name} for in ${last}?`);
        }
        items.push(
          'How much did I spend on food this month?',
          'Who owes me money right now?',
          'How much can I safely spend per day?',
          'Am I over any budget?',
        );
        return {
          items: items.slice(0, 6),
          consent_granted: consented(),
          available: true,
        };
      }),
    getAiInsights: () => respond(() => mockInsights(db)),
  };
}
