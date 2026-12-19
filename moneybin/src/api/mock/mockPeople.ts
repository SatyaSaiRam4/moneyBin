/**
 * Demo-mode implementation of PeopleApi (identities, questions, Money to receive / pay, repayment
 * matching, Notification Centre). Obligations / transactions come from the shared mock db so the
 * rest of the demo stays consistent; everything here is sample data, never sent anywhere.
 */
import { ApiError } from '../client';
import type {
  AppNotification,
  MoneyListItem,
  NotificationPrefs,
  NotificationType,
  PeopleApi,
  PersonIdentity,
  Question,
  RepaymentSuggestion,
} from '../peopleTypes';
import { NOTIFICATION_TYPES } from '../peopleTypes';
import type { Obligation, Transaction, UUID } from '../types';
import { uuid } from '../../utils/id';
import type { MockDb } from './db';
import { publicObligation, rebuildDerived } from './rules';

const PURPOSES = [
  'food',
  'groceries',
  'rent',
  'bills',
  'travel',
  'shopping',
  'medical',
  'gift',
  'loan',
  'repayment',
  'salary',
  'family',
  'other',
];

type Respond = <T>(fn: () => T) => Promise<T>;

const nf = (what: string) => new ApiError('not_found', `${what} not found`, 404);

export function createMockPeople(
  db: MockDb,
  now: () => Date,
  respond: Respond,
): PeopleApi {
  const iso = () => now().toISOString();
  const identities: Record<UUID, PersonIdentity[]> = {};
  const questions: (Question & { answer?: unknown })[] = [];
  const notes: AppNotification[] = [];
  const matches: RepaymentSuggestion[] = [];
  const prevKind: Record<UUID, Transaction['kind']> = {};
  const prefs: NotificationPrefs = {
    types: Object.fromEntries(
      NOTIFICATION_TYPES.map(t => [t, true]),
    ) as NotificationPrefs['types'],
    purpose_reminder_limit: 3,
  };
  let seeded = false;

  const addNote = (
    type: NotificationType,
    params: Record<string, unknown>,
    entity_type: string | null,
    entity_id: UUID | null,
    needed: boolean,
  ) => {
    const n: AppNotification = {
      id: uuid(),
      type,
      title_key: `notif.${type}.title`,
      body_key: `notif.${type}.body`,
      params,
      entity_type,
      entity_id,
      action_state: needed ? 'needed' : 'none',
      created_at: iso(),
      read_at: null,
      resolved_at: null,
      maya_link: '',
    };
    n.maya_link = `moneytrack://maya?context=${n.id}`;
    notes.unshift(n);
    return n;
  };

  const txParams = (t: Transaction) => ({
    amount_paise: t.amount_paise,
    direction: t.direction,
    person_name: t.person_name,
    counterparty: t.counterparty_raw,
    transaction_id: t.id,
  });

  const seed = () => {
    if (seeded) {
      return;
    }
    seeded = true;
    const txs = [...db.transactions]
      .filter(t => !t.merged_into_id && t.status === 'success')
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
    const unknown = txs.find(t => !t.person_id);
    if (unknown) {
      const q: Question = {
        id: uuid(),
        kind: 'who',
        state: 'pending',
        transaction_id: unknown.id,
        source_event_id: null,
        created_at: iso(),
        reminders_sent: 0,
        transaction: unknown,
        event: null,
        suggestions: [],
        purposes: PURPOSES,
      };
      questions.push(q);
      addNote('unknown_counterparty', txParams(unknown), 'question', q.id, true);
    }
    // sample "possible repayment": a payment from someone who owes the user money
    const ob = db.obligations.find(
      o => o.direction === 'receivable' && o.state === 'open' && o.outstanding_paise > 0,
    );
    if (ob) {
      let incoming = txs.find(
        t =>
          t.direction === 'in' &&
          t.person_id === ob.person_id &&
          t.kind === 'unclassified',
      );
      if (!incoming) {
        incoming = {
          ...(txs[0] ?? ({} as Transaction)),
          id: uuid(),
          person_id: ob.person_id,
          person_name: ob.person_name,
          amount_paise: Math.max(100, Math.floor(ob.outstanding_paise / 2 / 100) * 100),
          direction: 'in',
          kind: 'unclassified',
          status: 'success',
          occurred_at: iso(),
          counterparty_raw: ob.person_name,
          note: null,
          category_id: null,
          category_name: null,
          splits: [],
          merged_into_id: null,
          needs_review: false,
        } as Transaction;
        db.transactions.unshift(incoming);
      }
      addNote('incoming_transaction', txParams(incoming), 'transaction', incoming.id, false);
      const m: RepaymentSuggestion = {
        id: uuid(),
        state: 'suggested',
        amount_paise: Math.min(incoming.amount_paise, ob.outstanding_paise),
        created_at: iso(),
        resolved_at: null,
        transaction: incoming,
        obligation: publicObligation(ob),
        person_name: ob.person_name,
      };
      matches.push(m);
      addNote(
        'possible_repayment',
        {
          ...txParams(incoming),
          match_amount_paise: m.amount_paise,
          owed_paise: ob.outstanding_paise,
        },
        'repayment_match',
        m.id,
        true,
      );
    }
  };

  const find = <T extends { id: UUID }>(list: T[], id: UUID, what: string) => {
    const x = list.find(i => i.id === id);
    if (!x) {
      throw nf(what);
    }
    return x;
  };
  const resolveNotes = (entity_type: string, entity_id: UUID, state: 'done' | 'rejected') => {
    notes
      .filter(n => n.entity_type === entity_type && n.entity_id === entity_id)
      .forEach(n => {
        n.action_state = state;
        n.resolved_at = iso();
        n.read_at = n.read_at ?? iso();
      });
  };

  const overdue = (o: Obligation) =>
    !!o.due_date &&
    (o.state === 'open' || o.state === 'disputed') &&
    o.outstanding_paise > 0 &&
    o.due_date < iso().slice(0, 10);
  const moneyItem = (o: Obligation): MoneyListItem => ({
    ...o,
    category: (o.category as MoneyListItem['category']) ?? null,
    is_overdue: overdue(o),
    reason: o.note,
    expected_date: o.due_date,
    received_paise: o.allocated_paise,
    remaining_paise: o.outstanding_paise,
    status:
      o.state === 'settled'
        ? 'completed'
        : overdue(o)
        ? 'overdue'
        : (o.state as MoneyListItem['status']),
    repayment_count: db.allocations.filter(a => a.obligation_id === o.id).length,
  });
  const moneyList = (
    direction: 'receivable' | 'payable',
    opts?: { category?: string; status?: 'active' | 'completed' | 'all' },
  ) => {
    const status = opts?.status ?? 'active';
    const items = db.obligations
      .filter(o => o.direction === direction)
      .map(publicObligation)
      .filter(o => !opts?.category || o.category === opts.category)
      .filter(o =>
        status === 'all'
          ? true
          : status === 'completed'
          ? o.state === 'settled'
          : o.state === 'open' || o.state === 'disputed',
      )
      .map(moneyItem);
    const active = items.filter(i => i.state === 'open' || i.state === 'disputed');
    return {
      items,
      total_outstanding_paise: active.reduce((s, i) => s + i.remaining_paise, 0),
      overdue_paise: active
        .filter(i => i.is_overdue)
        .reduce((s, i) => s + i.remaining_paise, 0),
      count: items.length,
    };
  };

  const settle = (m: RepaymentSuggestion, amount: number) => {
    const ob = find(db.obligations, m.obligation!.id, 'Obligation');
    const tx = find(db.transactions, m.transaction!.id, 'Transaction');
    if (amount > ob.outstanding_paise) {
      throw new ApiError('validation_error', 'amount exceeds what is still owed', 422);
    }
    db.allocations.push({
      obligation_id: ob.id,
      transaction_id: tx.id,
      amount_paise: amount,
      manual: true,
    });
    prevKind[m.id] = tx.kind;
    tx.kind = tx.direction === 'in' ? 'repayment_received' : 'repayment_made';
    rebuildDerived(db);
    m.amount_paise = amount;
    m.state = 'confirmed';
    m.resolved_at = iso();
    m.obligation = publicObligation(find(db.obligations, ob.id, 'Obligation'));
    resolveNotes('repayment_match', m.id, 'done');
  };

  const api: PeopleApi = {
    listIdentities: pid => respond(() => identities[pid] ?? []),
    addIdentity: (pid, body) =>
      respond(() => {
        const value = body.value.trim().toLowerCase();
        for (const [owner, list] of Object.entries(identities)) {
          if (owner !== pid && list.some(i => i.kind === body.kind && i.value === value)) {
            throw new ApiError('identity_in_use', 'this is already confirmed for another person', 409);
          }
        }
        const list = (identities[pid] = identities[pid] ?? []);
        let i = list.find(x => x.kind === body.kind && x.value === value);
        if (!i) {
          i = {
            id: uuid(),
            kind: body.kind,
            value,
            bank_code: body.bank_code ?? null,
            confirmed_at: iso(),
            source: 'manual',
          };
          list.push(i);
        }
        return i;
      }),
    removeIdentity: (pid, iid) =>
      respond(() => {
        identities[pid] = (identities[pid] ?? []).filter(i => i.id !== iid);
      }),
    similarPersons: pid =>
      respond(() => {
        const me = db.persons.find(p => p.id === pid);
        const first = me?.display_name.split(' ')[0]?.toLowerCase();
        return db.persons
          .filter(
            p =>
              p.id !== pid &&
              !!first &&
              p.display_name.toLowerCase().startsWith(first),
          )
          .map(p => ({ person_id: p.id, display_name: p.display_name, score: 0.8 }));
      }),
    getPersonProfile: (pid, range) =>
      respond(() => {
        seed();
        const p = find(db.persons, pid, 'Person');
        const txs = db.transactions.filter(
          t =>
            t.person_id === pid &&
            !t.merged_into_id &&
            t.status === 'success' &&
            (!range?.from || t.occurred_at.slice(0, 10) >= range.from) &&
            (!range?.to || t.occurred_at.slice(0, 10) <= range.to),
        );
        const sum = (d: string) =>
          txs.filter(t => t.direction === d).reduce((s, t) => s + t.amount_paise, 0);
        const obs = db.obligations.filter(o => o.person_id === pid).map(publicObligation);
        const active = (d: string) =>
          obs
            .filter(o => o.direction === d && (o.state === 'open' || o.state === 'disputed'))
            .reduce((s, o) => s + o.outstanding_paise, 0);
        const apps = new Map<string, { count: number; last: string }>();
        txs.forEach(t => {
          if (t.app_source) {
            const a = apps.get(t.app_source) ?? { count: 0, last: t.occurred_at };
            a.count += 1;
            a.last = a.last > t.occurred_at ? a.last : t.occurred_at;
            apps.set(t.app_source, a);
          }
        });
        const purposes = new Map<string, { count: number; total: number }>();
        txs.forEach(t => {
          if (t.purpose) {
            const a = purposes.get(t.purpose) ?? { count: 0, total: 0 };
            a.count += 1;
            a.total += t.amount_paise;
            purposes.set(t.purpose, a);
          }
        });
        const ids = identities[pid] ?? [];
        return {
          summary: {
            person: p,
            total_sent_paise: sum('out'),
            total_received_paise: sum('in'),
            net_outgoing_paise: sum('out') - sum('in'),
            transaction_count: txs.length,
            receivable_outstanding_paise: active('receivable'),
            payable_outstanding_paise: active('payable'),
            unclassified_count: txs.filter(t => t.kind === 'unclassified').length,
            unclassified_paise: 0,
            by_kind: [],
            obligations: obs,
          },
          identities: ids,
          payment_apps: [...apps.entries()].map(([app_source, v]) => ({
            app_source,
            count: v.count,
            last_at: v.last,
          })),
          bank_accounts: ids.filter(i => i.kind === 'bank_account'),
          group_expenses: [],
          repayment_history: db.allocations
            .filter(a => obs.some(o => o.id === a.obligation_id))
            .map(a => {
              const t = db.transactions.find(x => x.id === a.transaction_id);
              return {
                allocation_id: uuid(),
                transaction_id: a.transaction_id,
                amount_paise: a.amount_paise,
                occurred_at: t?.occurred_at ?? iso(),
                direction: (t?.direction ?? 'in') as 'in' | 'out',
                match_id: null,
                manual: a.manual,
                obligation_id: a.obligation_id,
              };
            }),
          purposes: [...purposes.entries()].map(([purpose, v]) => ({
            purpose,
            count: v.count,
            total_paise: v.total,
          })),
        };
      }),

    listQuestions: kind =>
      respond(() => {
        seed();
        return questions.filter(q => q.state === 'pending' && (!kind || q.kind === kind));
      }),
    getQuestionQueue: () =>
      respond(() => {
        seed();
        return questions
          .filter(q => q.state === 'pending')
          .map((q, i) => ({ ...q, position: i + 1 }));
      }),
    answerQuestion: (id, body) =>
      respond(() => {
        seed();
        const q = find(questions, id, 'Question');
        if (body.transaction_id && body.transaction_id !== q.transaction_id) {
          throw new ApiError('conflict', 'this question belongs to a different payment', 409);
        }
        const tx = q.transaction_id
          ? find(db.transactions, q.transaction_id, 'Transaction')
          : null;
        const result: Record<string, unknown> = {};
        if (q.kind === 'who' && tx) {
          let person = body.person_id
            ? find(db.persons, body.person_id, 'Person')
            : undefined;
          if (!person) {
            const name = (body.new_person_name ?? '').trim();
            if (!name) {
              throw new ApiError('validation_error', 'choose a person or type a name', 422);
            }
            person = db.persons.find(
              p => p.display_name.toLowerCase() === name.toLowerCase(),
            );
            if (!person) {
              person = {
                id: uuid(),
                display_name: name,
                contact_ref: null,
                note: null,
                aliases: [],
                created_at: iso(),
              };
              db.persons.push(person);
            }
          }
          tx.person_id = person.id;
          tx.person_name = person.display_name;
          tx.needs_review = false;
          if (tx.upi_id) {
            const list = (identities[person.id] = identities[person.id] ?? []);
            if (!list.some(i => i.kind === 'upi_id' && i.value === tx.upi_id!.toLowerCase())) {
              list.push({
                id: uuid(),
                kind: 'upi_id',
                value: tx.upi_id.toLowerCase(),
                bank_code: null,
                confirmed_at: iso(),
                source: 'answer',
              });
            }
          }
          result.person_id = person.id;
          result.person_name = person.display_name;
          if (tx.direction === 'out' && !tx.purpose) {
            const pq: Question = {
              ...q,
              id: uuid(),
              kind: 'purpose',
              state: 'pending',
              transaction: tx,
              suggestions: [],
            };
            questions.push(pq);
          }
        } else if (q.kind === 'purpose' && tx) {
          const purpose = (body.purpose ?? '').trim();
          if (!purpose) {
            throw new ApiError('validation_error', 'say what the payment was for, or skip', 422);
          }
          tx.purpose = purpose;
          result.purpose = purpose;
        }
        q.state = 'answered';
        resolveNotes('question', q.id, 'done');
        return { question: q, result, already_answered: false };
      }),
    skipQuestion: id =>
      respond(() => {
        const q = find(questions, id, 'Question');
        q.state = 'skipped';
        resolveNotes('question', q.id, 'rejected');
      }),

    getMoneyToReceive: opts =>
      respond(() => {
        seed();
        return {
          ...moneyList('receivable', opts),
          refunds: db.refunds
            .filter(r => r.state === 'expected' || r.state === 'partial')
            .map(r => ({
              id: r.id,
              expected_paise: r.expected_paise,
              state: r.state,
              note: r.note ?? null,
              merchant:
                db.transactions.find(t => t.id === r.original_transaction_id)
                  ?.counterparty_raw ?? null,
              original_transaction_id: r.original_transaction_id,
            })),
        };
      }),
    getMoneyToPay: opts =>
      respond(() => {
        seed();
        const soon = new Date(now().getTime() + 30 * 86400000).toISOString().slice(0, 10);
        const regular = db.recurring
          .filter(r => r.active && r.next_due <= soon)
          .map(r => ({
            id: r.id,
            name: r.name,
            type: 'bill',
            amount_paise: r.amount_paise,
            next_due: r.next_due,
            overdue: r.next_due < iso().slice(0, 10),
          }));
        return {
          ...moneyList('payable', opts),
          regular_due_soon: regular,
          regular_due_soon_paise: regular.reduce((s, r) => s + r.amount_paise, 0),
        };
      }),
    createMoneyItem: body =>
      respond(() => {
        const p = find(db.persons, body.person_id, 'Person');
        if (!Number.isInteger(body.principal_paise) || body.principal_paise <= 0) {
          throw new ApiError('validation_error', 'Amount must be positive', 422);
        }
        const o = {
          id: uuid(),
          person_id: p.id,
          person_name: p.display_name,
          direction: body.direction,
          principal_paise: body.principal_paise,
          allocated_paise: 0,
          outstanding_paise: body.principal_paise,
          due_date: body.due_date ?? null,
          state: 'open' as const,
          note: body.note ?? null,
          origin_transaction_id: null,
          created_at: iso(),
          category: body.category ?? null,
          auto: false,
        };
        db.obligations.push(o);
        return publicObligation(o);
      }),
    getObligationRepayments: id =>
      respond(() => {
        const ob = find(db.obligations, id, 'Obligation');
        return {
          obligation: publicObligation(ob),
          remaining_paise: ob.outstanding_paise,
          items: db.allocations
            .filter(a => a.obligation_id === id)
            .map(a => {
              const t = db.transactions.find(x => x.id === a.transaction_id);
              const m = matches.find(
                x =>
                  x.state === 'confirmed' &&
                  x.transaction?.id === a.transaction_id &&
                  x.obligation?.id === id,
              );
              return {
                allocation_id: uuid(),
                transaction_id: a.transaction_id,
                amount_paise: a.amount_paise,
                occurred_at: t?.occurred_at ?? iso(),
                direction: (t?.direction ?? 'in') as 'in' | 'out',
                match_id: m?.id ?? null,
                manual: a.manual,
              };
            }),
        };
      }),

    listRepaymentSuggestions: () =>
      respond(() => {
        seed();
        return matches.filter(m => m.state === 'suggested');
      }),
    confirmRepayment: (id, amount) =>
      respond(() => {
        const m = find(matches, id, 'Suggestion');
        if (m.state === 'confirmed') {
          return m;
        }
        if (m.state !== 'suggested') {
          throw new ApiError('conflict', `this suggestion was ${m.state}`, 409);
        }
        settle(m, amount ?? m.amount_paise);
        return m;
      }),
    rejectRepayment: id =>
      respond(() => {
        const m = find(matches, id, 'Suggestion');
        m.state = 'rejected';
        m.resolved_at = iso();
        resolveNotes('repayment_match', m.id, 'rejected');
        return m;
      }),
    undoRepayment: id =>
      respond(() => {
        const m = find(matches, id, 'Suggestion');
        if (m.state !== 'confirmed') {
          throw new ApiError('conflict', 'only a confirmed match can be undone', 409);
        }
        const idx = db.allocations.findIndex(
          a =>
            a.obligation_id === m.obligation!.id &&
            a.transaction_id === m.transaction!.id &&
            a.amount_paise === m.amount_paise,
        );
        if (idx >= 0) {
          db.allocations.splice(idx, 1);
        }
        const tx = db.transactions.find(t => t.id === m.transaction!.id);
        if (tx && prevKind[m.id]) {
          tx.kind = prevKind[m.id];
        }
        rebuildDerived(db);
        m.state = 'undone';
        m.resolved_at = iso();
        return m;
      }),

    listNotifications: opts =>
      respond(() => {
        seed();
        const items = notes.filter(n => !opts?.unread || !n.read_at);
        return { items, unread_count: notes.filter(n => !n.read_at).length };
      }),
    getUnreadCount: () =>
      respond(() => {
        seed();
        return notes.filter(n => !n.read_at).length;
      }),
    checkNotifications: () =>
      respond(() => {
        seed();
        return { created: 0, unread_count: notes.filter(n => !n.read_at).length };
      }),
    markNotificationRead: id =>
      respond(() => {
        const n = find(notes, id, 'Notification');
        n.read_at = n.read_at ?? iso();
        return n;
      }),
    markAllNotificationsRead: () =>
      respond(() => {
        notes.forEach(n => {
          n.read_at = n.read_at ?? iso();
        });
      }),
    notificationAction: async (id, body) => {
      const n0 = find(notes, id, 'Notification');
      if (body.action === 'answer' && n0.entity_type === 'question' && n0.entity_id) {
        const q = find(questions, n0.entity_id, 'Question');
        const { action: _action, ...answer } = body;
        void _action;
        await api.answerQuestion(q.id, { ...answer, transaction_id: q.transaction_id });
      }
      return respond(() => {
        const n = find(notes, id, 'Notification');
        if (body.action === 'dismiss') {
          n.read_at = n.read_at ?? iso();
        } else if (n.entity_type === 'repayment_match' && n.entity_id) {
          const m = find(matches, n.entity_id, 'Suggestion');
          if (body.action === 'confirm' && m.state === 'suggested') {
            settle(m, m.amount_paise);
          } else if (body.action === 'reject') {
            m.state = 'rejected';
            resolveNotes('repayment_match', m.id, 'rejected');
          }
        } else if (n.entity_type === 'question' && n.entity_id && body.action === 'skip') {
          const q = find(questions, n.entity_id, 'Question');
          q.state = 'skipped';
          resolveNotes('question', q.id, 'rejected');
        }
        n.read_at = n.read_at ?? iso();
        return { notification: n };
      });
    },
    getNotificationPrefs: () => respond(() => prefs),
    setNotificationPrefs: body =>
      respond(() => {
        Object.entries(body.types ?? {}).forEach(([k, v]) => {
          prefs.types[k as NotificationType] = !!v;
        });
        if (body.purpose_reminder_limit !== undefined) {
          prefs.purpose_reminder_limit = body.purpose_reminder_limit;
        }
        return prefs;
      }),
  };

  return api;
}
