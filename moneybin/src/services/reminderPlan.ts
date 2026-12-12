/**
 * Pure planning for local reminders (B09 loans, D10/D12 bills & EMIs, D04 budgets).
 * No I/O here so it can be unit-tested; see localReminders.ts for the side effects.
 */
import type { Budget, Obligation, Recurring } from '../api/types';
import type { TFunction } from '../i18n';
import type { LocalNote } from '../native/localNotify';
import { formatPaise } from '../utils/money';

export const REMINDER_HOUR = 9;

export interface PlannedNote {
  note: LocalNote;
  at: number;
}

/** Local 09:00 on a YYYY-MM-DD day key. */
export function atHour(dayKey: string, hour = REMINDER_HOUR): Date {
  const [y, m, d] = dayKey.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hour, 0, 0, 0);
}

type When = 'tomorrow' | 'today' | 'overdue';

/**
 * The single next reminder moment for a due date: 09:00 the day before, then 09:00 on the day,
 * then (while still outstanding) 09:00 each following day for up to a week.
 */
export function nextReminder(
  dueKey: string,
  now: Date,
): { at: Date; when: When } | null {
  const due = atHour(dueKey);
  const before = new Date(due.getTime() - 86400000);
  if (now < before) {
    return { at: before, when: 'tomorrow' };
  }
  if (now < due) {
    return { at: due, when: 'today' };
  }
  const daysLate = Math.floor((now.getTime() - due.getTime()) / 86400000) + 1;
  if (daysLate > 7) {
    return null;
  }
  return {
    at: new Date(due.getTime() + daysLate * 86400000),
    when: 'overdue',
  };
}

export function planObligationReminders(
  obligations: Obligation[],
  now: Date,
  t: TFunction,
): PlannedNote[] {
  const out: PlannedNote[] = [];
  for (const o of obligations) {
    if (o.state !== 'open' || !o.due_date || o.outstanding_paise <= 0) {
      continue;
    }
    const next = nextReminder(o.due_date, now);
    if (!next) {
      continue;
    }
    const vars = {
      name: o.person_name,
      amount: formatPaise(o.outstanding_paise),
    };
    out.push({
      at: next.at.getTime(),
      note: {
        id: `due:${o.id}`,
        channel: 'reminders',
        group: 'due',
        snoozable: true,
        title: t(
          o.direction === 'receivable'
            ? 'notify.loanTheyOwe'
            : 'notify.loanYouOwe',
          vars,
        ),
        body: t(`notify.when.${next.when}`),
        link: `moneytrack://person/${o.person_id}`,
      },
    });
  }
  return out;
}

export function planBillReminders(
  items: Recurring[],
  now: Date,
  t: TFunction,
): PlannedNote[] {
  const out: PlannedNote[] = [];
  for (const r of items) {
    if (!r.active || !r.next_due) {
      continue;
    }
    const next = nextReminder(r.next_due, now);
    if (!next || next.when === 'overdue') {
      continue;
    }
    out.push({
      at: next.at.getTime(),
      note: {
        id: `bill:${r.id}`,
        channel: 'reminders',
        group: 'bills',
        snoozable: true,
        title: t('notify.bill', {
          name: r.name,
          amount: formatPaise(r.amount_paise),
        }),
        body: t(`notify.when.${next.when}`),
        link: 'moneytrack://recurring',
      },
    });
  }
  return out;
}

/** Period key so each budget alerts at most once per month/week and level. */
export function budgetPeriodKey(b: Budget, now: Date): string {
  if (b.period === 'weekly') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    return `w${start.getFullYear()}-${start.getMonth() + 1}-${start.getDate()}`;
  }
  return `m${now.getFullYear()}-${now.getMonth() + 1}`;
}

export function planBudgetAlerts(
  budgets: Budget[],
  sent: Record<string, string>,
  now: Date,
  t: TFunction,
): { notes: LocalNote[]; sent: Record<string, string> } {
  const notes: LocalNote[] = [];
  const nextSent = { ...sent };
  for (const b of budgets) {
    if (b.limit_paise <= 0) {
      continue;
    }
    const pct = Math.floor((b.spent_paise / b.limit_paise) * 100);
    const level =
      pct >= 100 ? 'over' : pct >= (b.alert_percent || 80) ? 'near' : null;
    if (!level) {
      continue;
    }
    const key = `${budgetPeriodKey(b, now)}:${level}`;
    if (sent[b.id] === key) {
      continue;
    }
    nextSent[b.id] = key;
    notes.push({
      id: `budget:${b.id}`,
      channel: 'budgets',
      group: 'budgets',
      title: t(level === 'over' ? 'notify.budgetOver' : 'notify.budgetNear', {
        name: b.name,
        pct,
      }),
      body: t('notify.budgetBody', {
        spent: formatPaise(b.spent_paise),
        limit: formatPaise(b.limit_paise),
      }),
      link: 'moneytrack://budgets',
    });
  }
  return { notes, sent: nextSent };
}
