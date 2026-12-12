/**
 * Demo-mode (in-memory) implementation of the accuracy & privacy methods.
 * Mirrors the backend rules closely enough for the screens to behave the same.
 */
import type { Api } from '../Api';
import type {
  AccuracyApi,
  BalanceHistory,
  DeletionStatus,
  HealthItem,
  PersonMerge,
  ShareLink,
  StatementReconciliation,
  TransactionHealth,
  TransferSuggestion,
} from '../accuracyTypes';
import { ApiError } from '../client';
import type { ImportJob, Person, Transaction, UUID } from '../types';
import { addDaysToKey, istDayKey } from '../../utils/date';
import { uuid } from '../../utils/id';
import type { MockDb } from './db';
import { computeReconciliation, rebuildDerived } from './rules';

export type BaseApi = Omit<Api, keyof AccuracyApi>;

interface MergeRecord extends PersonMerge {
  snapshot: Person;
  movedTx: UUID[];
  movedOb: UUID[];
  addedAliasIds: UUID[];
}

interface AccState {
  merges: MergeRecord[];
  transferReview: Record<UUID, 'confirmed' | 'dismissed'>;
  clientIds: Record<string, UUID>;
  importAccounts: Record<UUID, UUID | null>;
  deletion: DeletionStatus;
  shareLinks: ShareLink[];
}

const states = new WeakMap<MockDb, AccState>();

export function accuracyState(db: MockDb): AccState {
  let s = states.get(db);
  if (!s) {
    s = {
      merges: [],
      transferReview: {},
      clientIds: {},
      importAccounts: {},
      deletion: { status: 'none', scheduled_for: null },
      shareLinks: [],
    };
    states.set(db, s);
  }
  return s;
}

const clone = <T>(v: T): T =>
  v === undefined ? v : JSON.parse(JSON.stringify(v));

const DAY = 86400000;
const WALLET_RE =
  /(paytm|phonepe|amazon ?pay|mobikwik|freecharge)\W*.*?(wallet|add ?money|top ?-?up|load)|wallet ?(top ?-?up|load|recharge)/i;
const CARD_RE =
  /(\bcc\b|credit ?card|billdesk|bill ?desk|\bcred\b|card ?bill|card ?payment)/i;

const live = (db: MockDb) =>
  db.transactions.filter(t => !t.merged_into_id && t.status === 'success');

/** Self-transfer / wallet / card-bill suggestions (pure; exported for tests). */
export function detectTransfers(
  db: MockDb,
  reviewed: Record<UUID, string> = {},
): TransferSuggestion[] {
  const txs = live(db).filter(
    t =>
      t.kind !== 'self_transfer' &&
      t.kind !== 'card_payment' &&
      !reviewed[t.id],
  );
  const used = new Set<UUID>();
  const out: TransferSuggestion[] = [];
  const hasCard = db.accounts.some(a => a.type === 'credit_card');
  const label = (id: UUID | null) =>
    db.accounts.find(a => a.id === id)?.label ?? null;
  const add = (
    rule: TransferSuggestion['rule'],
    kind: TransferSuggestion['suggested_kind'],
    reason: string,
    items: Transaction[],
    confidence: TransferSuggestion['confidence'],
  ) => {
    items.forEach(t => used.add(t.id));
    out.push({
      id: `${rule}:${items.map(t => t.id).join(':')}`,
      rule,
      suggested_kind: kind,
      reason,
      confidence,
      transactions: items,
    });
  };
  for (const o of txs.filter(t => t.direction === 'out')) {
    if (used.has(o.id)) {
      continue;
    }
    const oMs = new Date(o.occurred_at).getTime();
    const match = txs
      .filter(
        i =>
          i.direction === 'in' &&
          !used.has(i.id) &&
          i.amount_paise === o.amount_paise &&
          Math.abs(new Date(i.occurred_at).getTime() - oMs) <= 2 * DAY &&
          (o.account_id && i.account_id
            ? o.account_id !== i.account_id
            : !o.person_id &&
              !i.person_id &&
              !!o.app_source &&
              !!i.app_source &&
              o.app_source !== i.app_source &&
              o.app_source !== 'cash' &&
              i.app_source !== 'cash'),
      )
      .sort(
        (a, b) =>
          Math.abs(new Date(a.occurred_at).getTime() - oMs) -
          Math.abs(new Date(b.occurred_at).getTime() - oMs),
      )[0];
    if (match) {
      const from = label(o.account_id);
      const to = label(match.account_id);
      add(
        'pair',
        'self_transfer',
        `Same amount left and arrived within 2 days${
          from && to ? ` from ${from} to ${to}` : ''
        }`,
        [o, match],
        'high',
      );
    }
  }
  for (const t of txs) {
    if (used.has(t.id)) {
      continue;
    }
    const text = [t.counterparty_raw, t.note, t.source_memo]
      .filter(Boolean)
      .join(' ');
    if (!text) {
      continue;
    }
    const own = db.accounts.find(a => {
      if (a.id === t.account_id) {
        return false;
      }
      const digits = (a.masked_number ?? '').replace(/\D/g, '');
      return (
        (a.label.length >= 4 &&
          text.toLowerCase().includes(a.label.toLowerCase())) ||
        (digits.length >= 4 && text.includes(digits.slice(-4)))
      );
    });
    if (own) {
      add(
        'own_account',
        'self_transfer',
        `Counterparty matches your account “${own.label}”`,
        [t],
        'medium',
      );
    } else if (t.direction === 'out' && WALLET_RE.test(text)) {
      add(
        'wallet_topup',
        'self_transfer',
        'Looks like a wallet top-up (money stays yours)',
        [t],
        'medium',
      );
    } else if (
      t.direction === 'out' &&
      CARD_RE.test(text) &&
      (hasCard || /credit ?card/i.test(text))
    ) {
      add(
        'card_bill',
        'card_payment',
        'Looks like a credit card bill payment',
        [t],
        'medium',
      );
    }
  }
  return out;
}

/** Statement vs ledger comparison for a mock import (pure; exported for tests). */
export function reconcileImport(
  db: MockDb,
  job: ImportJob,
  accountId: UUID | null,
): StatementReconciliation {
  const rows = job.rows.filter(
    r =>
      !r.error && r.data.occurred_at && r.data.amount_paise && r.data.direction,
  );
  const base = {
    import_id: job.id,
    filename: job.filename,
    status: job.status,
    account_id: accountId,
    created_at: job.created_at,
  };
  const empty = {
    statement_rows: 0,
    matched: 0,
    missing_in_app: 0,
    missing_in_statement: 0,
    amount_mismatches: 0,
    statement_in_paise: 0,
    statement_out_paise: 0,
    app_in_paise: 0,
    app_out_paise: 0,
  };
  if (!rows.length) {
    return {
      ...base,
      period: null,
      summary: empty,
      matched: [],
      missing_in_app: [],
      missing_in_statement: [],
      amount_mismatches: [],
    };
  }
  const days = rows.map(r => istDayKey(r.data.occurred_at!)).sort();
  const from = days[0];
  const to = days[days.length - 1];
  const cashLike = new Set(
    db.accounts
      .filter(a => a.type === 'cash' || a.type === 'wallet')
      .map(a => a.id),
  );
  const ledger = live(db).filter(t => {
    const d = istDayKey(t.occurred_at);
    if (d < from || d > to) {
      return false;
    }
    if (accountId) {
      return t.account_id === accountId;
    }
    return (
      t.app_source !== 'cash' && !(t.account_id && cashLike.has(t.account_id))
    );
  });
  const used = new Set<UUID>();
  const out: StatementReconciliation = {
    ...base,
    period: { from, to },
    summary: { ...empty },
    matched: [],
    missing_in_app: [],
    missing_in_statement: [],
    amount_mismatches: [],
  };
  const near = (a: string, b: string) =>
    a === b || addDaysToKey(a, 1) === b || addDaysToKey(b, 1) === a;
  for (const r of rows) {
    const d = r.data;
    const day = istDayKey(d.occurred_at!);
    let tx =
      (d.reference &&
        ledger.find(t => !used.has(t.id) && t.reference === d.reference)) ||
      ledger.find(
        t =>
          !used.has(t.id) &&
          t.direction === d.direction &&
          t.amount_paise === d.amount_paise &&
          near(istDayKey(t.occurred_at), day),
      );
    const words = (s: string | null) =>
      new Set((s ?? '').toLowerCase().match(/[a-z]{3,}/g) ?? []);
    if (!tx) {
      const w = words(d.counterparty_raw);
      tx = ledger.find(
        t =>
          !used.has(t.id) &&
          t.direction === d.direction &&
          near(istDayKey(t.occurred_at), day) &&
          [...words(t.counterparty_raw ?? t.note ?? t.person_name)].some(x =>
            w.has(x),
          ),
      );
    }
    if (!tx) {
      out.missing_in_app.push({ row_number: r.row_number, data: d });
      continue;
    }
    used.add(tx.id);
    if (tx.amount_paise === d.amount_paise && tx.direction === d.direction) {
      out.matched.push({ row_number: r.row_number, transaction_id: tx.id });
    } else {
      out.amount_mismatches.push({
        row_number: r.row_number,
        data: d,
        transaction: tx,
        difference_paise: (d.amount_paise ?? 0) - tx.amount_paise,
      });
    }
  }
  out.missing_in_statement = ledger.filter(t => !used.has(t.id));
  const sum = (list: { amount_paise: number | null }[]) =>
    list.reduce((acc, x) => acc + (x.amount_paise ?? 0), 0);
  const stIn = rows.filter(r => r.data.direction === 'in').map(r => r.data);
  const stOut = rows.filter(r => r.data.direction === 'out').map(r => r.data);
  out.summary = {
    statement_rows: rows.length,
    matched: out.matched.length,
    missing_in_app: out.missing_in_app.length,
    missing_in_statement: out.missing_in_statement.length,
    amount_mismatches: out.amount_mismatches.length,
    statement_in_paise: sum(stIn),
    statement_out_paise: sum(stOut),
    app_in_paise: sum(ledger.filter(t => t.direction === 'in')),
    app_out_paise: sum(ledger.filter(t => t.direction === 'out')),
  };
  return out;
}

export const gapCount = (r: StatementReconciliation) =>
  r.summary.missing_in_app +
  r.summary.missing_in_statement +
  r.summary.amount_mismatches;

const EXPENSE_KINDS = new Set([
  'expense',
  'purchase',
  'shared_expense',
  'gift_given',
  'fee',
  'unclassified',
]);
const PERSON_KINDS = new Set([
  'loan_given',
  'loan_taken',
  'repayment_received',
  'repayment_made',
  'gift_given',
  'gift_received',
  'shared_expense',
]);

export function computeHealth(
  db: MockDb,
  transferCount: number,
  gaps: number,
): TransactionHealth {
  const txs = live(db);
  const total = txs.length;
  const inbox = computeReconciliation(db);
  const ratio = (n: number) => n / Math.max(total, 1);
  const uncategorized = txs.filter(
    t =>
      t.direction === 'out' &&
      !t.category_id &&
      !t.splits.length &&
      EXPENSE_KINDS.has(t.kind),
  ).length;
  const missingNotes = txs.filter(
    t =>
      !(t.note ?? '').trim() &&
      !t.category_id &&
      t.kind !== 'self_transfer' &&
      t.kind !== 'card_payment',
  ).length;
  const unknownPerson = txs.filter(
    t => !t.person_id && (PERSON_KINDS.has(t.kind) || t.needs_review),
  ).length;
  const nowMs = db.now().getTime();
  const pending = db.transactions.filter(
    t =>
      !t.merged_into_id &&
      t.status === 'pending' &&
      nowMs - new Date(t.occurred_at).getTime() > 48 * 3600000,
  ).length;
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const items: HealthItem[] = [
    {
      key: 'duplicates',
      label: 'Possible duplicates',
      count: inbox.duplicate_candidates.length,
      penalty: Math.min(20, inbox.duplicate_candidates.length * 4),
      description: 'The same payment may be counted twice, inflating totals.',
      link: { screen: 'Review', tab: 'duplicates' },
    },
    {
      key: 'reconciliation_gaps',
      label: 'Statement gaps',
      count: gaps,
      penalty: Math.min(20, gaps * 2),
      description:
        'Rows in your bank statements that don’t line up with the app.',
      link: { screen: 'Review', tab: 'statements' },
    },
    {
      key: 'unknown_person',
      label: 'Unknown person',
      count: unknownPerson,
      penalty: Math.min(15, unknownPerson * 2),
      description:
        'Loans, repayments and gifts without a person can’t be settled.',
      link: { screen: 'Review', tab: 'person' },
    },
    {
      key: 'uncategorized',
      label: 'Uncategorised spending',
      count: uncategorized,
      penalty: round1(20 * ratio(uncategorized)),
      description:
        'Spending without a category is missing from budgets and reports.',
      link: { screen: 'Review', tab: 'missing' },
    },
    {
      key: 'missing_notes',
      label: 'No note or category',
      count: missingNotes,
      penalty: round1(10 * ratio(missingNotes)),
      description:
        'Payments with no note or category are hard to recognise later.',
      link: { screen: 'Review', tab: 'missing' },
    },
    {
      key: 'unmatched_refunds',
      label: 'Unmatched refunds',
      count: inbox.unmatched_refunds.length,
      penalty: Math.min(10, inbox.unmatched_refunds.length * 3),
      description:
        'Refunds you’re expecting haven’t been matched to money in yet.',
      link: { screen: 'Review', tab: 'refunds' },
    },
    {
      key: 'transfer_suggestions',
      label: 'Possible self-transfers',
      count: transferCount,
      penalty: Math.min(10, transferCount * 2),
      description:
        'Moving money between your own accounts isn’t spending or income.',
      link: { screen: 'Review', tab: 'transfers' },
    },
    {
      key: 'pending_too_long',
      label: 'Pending over 48 h',
      count: pending,
      penalty: Math.min(10, pending * 2),
      description: 'Pending payments should be marked successful or failed.',
      link: { screen: 'Review', tab: 'pending' },
    },
  ];
  const score = Math.max(
    0,
    Math.min(100, Math.round(100 - items.reduce((s, i) => s + i.penalty, 0))),
  );
  const explanation = [
    `Starts at 100 for ${total} counted payment${total === 1 ? '' : 's'}.`,
    ...[...items]
      .filter(i => i.penalty > 0)
      .sort((a, b) => b.penalty - a.penalty)
      .map(i => `−${i.penalty}: ${i.count} × ${i.label.toLowerCase()}.`),
  ];
  if (explanation.length === 1) {
    explanation.push('Nothing to fix — your records look complete.');
  }
  return {
    score,
    grade:
      score >= 90
        ? 'excellent'
        : score >= 75
        ? 'good'
        : score >= 50
        ? 'fair'
        : 'needs_attention',
    total_transactions: total,
    items,
    explanation,
    generated_at: db.now().toISOString(),
  };
}

export function computeBalanceHistory(
  db: MockDb,
  accountId: UUID,
  range?: { from?: string; to?: string },
): BalanceHistory {
  const acc = db.accounts.find(a => a.id === accountId);
  if (!acc) {
    throw new ApiError('not_found', 'Account not found', 404);
  }
  const to = range?.to ?? istDayKey(db.now());
  const from = range?.from ?? addDaysToKey(to, -89);
  const sign = acc.type === 'credit_card' ? -1 : 1;
  let balance = acc.opening_balance_paise;
  const perDay: Record<string, [number, number]> = {};
  for (const t of live(db).filter(x => x.account_id === accountId)) {
    const d = istDayKey(t.occurred_at);
    if (d > to) {
      continue;
    }
    if (d < from) {
      balance +=
        (t.direction === 'in' ? t.amount_paise : -t.amount_paise) * sign;
      continue;
    }
    const row = (perDay[d] = perDay[d] ?? [0, 0]);
    row[t.direction === 'in' ? 0 : 1] += t.amount_paise;
  }
  const start = balance;
  const points = [];
  for (let d = from; d <= to; d = addDaysToKey(d, 1)) {
    const [inP, outP] = perDay[d] ?? [0, 0];
    balance += (inP - outP) * sign;
    points.push({
      date: d,
      balance_paise: balance,
      in_paise: inP,
      out_paise: outP,
    });
  }
  return {
    account_id: acc.id,
    label: acc.label,
    type: acc.type,
    opening_balance_paise: acc.opening_balance_paise,
    start_balance_paise: start,
    current_balance_paise: balance,
    from,
    to,
    points,
    note: 'Opening balance plus successful payments linked to this account. Payments without an account are not included.',
  };
}

/** Adds the accuracy methods (and client_id / merge recording) to the demo Api. */
export function withAccuracyMock<B extends BaseApi & { db: MockDb }>(
  base: B,
  db: MockDb,
  opts: { now: () => Date; latency: number },
): Api & { db: MockDb } {
  const st = accuracyState(db);
  const respond = <T>(fn: () => T): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const run = () => {
        try {
          resolve(clone(fn()));
        } catch (e) {
          reject(e);
        }
      };
      if (opts.latency > 0) {
        setTimeout(run, opts.latency);
      } else {
        Promise.resolve().then(run);
      }
    });
  const findJob = (id: UUID) => {
    const j = db.imports.find(x => x.id === id);
    if (!j) {
      throw new ApiError('not_found', 'Import not found', 404);
    }
    return j;
  };
  const recon = (id: UUID) =>
    reconcileImport(db, findJob(id), st.importAccounts[id] ?? null);
  const allGaps = () =>
    db.imports
      .filter(j => j.status === 'confirmed')
      .slice(-5)
      .reduce((s, j) => s + gapCount(recon(j.id)), 0);
  const demoLink = (filename: string, includes: string[]) => ({
    token: '',
    path: '',
    expires_at: new Date(opts.now().getTime() + 10 * 60000).toISOString(),
    filename,
    content_type: filename.endsWith('.pdf')
      ? 'application/pdf'
      : 'application/json',
    includes,
  });

  const api: Api & { db: MockDb } = {
    ...base,
    createTransaction: async body => {
      const known = body.client_id ? st.clientIds[body.client_id] : undefined;
      if (known && db.transactions.some(t => t.id === known)) {
        return base.getTransaction(known);
      }
      const t = await base.createTransaction(body);
      if (body.client_id) {
        st.clientIds[body.client_id] = t.id;
        const stored = db.transactions.find(x => x.id === t.id);
        if (stored) {
          stored.client_id = body.client_id;
        }
        t.client_id = body.client_id;
      }
      return t;
    },
    createImport: async (csv, mapping, o) => {
      const job = await base.createImport(csv, mapping, o);
      st.importAccounts[job.id] = o?.account_id ?? null;
      return { ...job, account_id: o?.account_id ?? null, source_type: 'csv' };
    },
    mergePersons: async (personId, otherId) => {
      const other = db.persons.find(p => p.id === otherId);
      const keep = db.persons.find(p => p.id === personId);
      const snapshot = other ? clone(other) : null;
      const movedTx = db.transactions
        .filter(t => t.person_id === otherId)
        .map(t => t.id);
      const movedOb = db.obligations
        .filter(o => o.person_id === otherId)
        .map(o => o.id);
      const before = new Set(keep?.aliases.map(a => a.id) ?? []);
      const result = await base.mergePersons(personId, otherId);
      if (snapshot && keep) {
        st.merges.unshift({
          id: uuid(),
          kept_person_id: personId,
          merged_person_id: otherId,
          merged_name: snapshot.display_name,
          moved_transaction_count: movedTx.length,
          moved_obligation_count: movedOb.length,
          alias_count: snapshot.aliases.length,
          created_at: opts.now().toISOString(),
          undone_at: null,
          can_undo: true,
          snapshot,
          movedTx,
          movedOb,
          addedAliasIds: keep.aliases
            .filter(a => !before.has(a.id))
            .map(a => a.id),
        });
      }
      return result;
    },

    getStatementReconciliation: id => respond(() => recon(id)),
    addMissingStatementRows: (id, rowNumbers) =>
      respond(() => {
        const job = findJob(id);
        const rep = recon(id);
        const missing = new Set(rep.missing_in_app.map(m => m.row_number));
        const wanted = rowNumbers.length ? rowNumbers : [...missing];
        if (wanted.some(n => !missing.has(n))) {
          throw new ApiError(
            'validation_error',
            'Some rows are not missing in the app',
            422,
          );
        }
        const ts = opts.now().toISOString();
        for (const r of job.rows.filter(x => wanted.includes(x.row_number))) {
          db.transactions.push({
            id: uuid(),
            account_id: st.importAccounts[id] ?? null,
            person_id: null,
            person_name: null,
            amount_paise: r.data.amount_paise!,
            currency: 'INR',
            direction: r.data.direction!,
            kind: 'unclassified',
            status: 'success',
            occurred_at: r.data.occurred_at!,
            reference: r.data.reference,
            counterparty_raw: r.data.counterparty_raw,
            note: r.data.note,
            source_memo: `Added from ${job.filename} row ${r.row_number}`,
            category_id: null,
            category_name: null,
            tags: [],
            source: 'csv_import',
            app_source: 'bank',
            needs_review: false,
            merged_into_id: null,
            splits: [],
            created_at: ts,
            updated_at: ts,
          });
        }
        rebuildDerived(db);
        return { ...recon(id), created_count: wanted.length };
      }),
    listStatementReconciliations: () =>
      respond(() =>
        db.imports
          .filter(j => j.status === 'confirmed')
          .slice()
          .reverse()
          .slice(0, 10)
          .map(j => {
            const r = recon(j.id);
            return {
              import_id: r.import_id,
              filename: r.filename,
              status: r.status,
              account_id: r.account_id,
              created_at: r.created_at,
              period: r.period,
              summary: r.summary,
              gap_count: gapCount(r),
            };
          }),
      ),
    flagTransactions: ids =>
      respond(() => {
        let flagged = 0;
        db.transactions.forEach(t => {
          if (ids.includes(t.id) && !t.needs_review) {
            t.needs_review = true;
            flagged += 1;
          }
        });
        return { flagged };
      }),

    listTransferSuggestions: () =>
      respond(() => detectTransfers(db, st.transferReview)),
    confirmTransfer: (ids, kind) =>
      respond(() => {
        const out = db.transactions.filter(t => ids.includes(t.id));
        out.forEach(t => {
          t.kind = kind;
          st.transferReview[t.id] = 'confirmed';
        });
        rebuildDerived(db);
        return out;
      }),
    dismissTransfer: ids =>
      respond(() => {
        ids.forEach(id => {
          st.transferReview[id] = 'dismissed';
        });
      }),

    getTransactionHealth: () =>
      respond(() =>
        computeHealth(
          db,
          detectTransfers(db, st.transferReview).length,
          allGaps(),
        ),
      ),
    getBalanceHistory: (id, range) =>
      respond(() => computeBalanceHistory(db, id, range)),

    listPersonMerges: personId =>
      respond(() =>
        st.merges
          .filter(m => m.kept_person_id === personId && !m.undone_at)
          .map(m => {
            const out: Partial<MergeRecord> = { ...m };
            delete out.snapshot;
            delete out.movedTx;
            delete out.movedOb;
            delete out.addedAliasIds;
            return out as PersonMerge;
          }),
      ),
    unmergePerson: (personId, mergeId) =>
      respond(() => {
        const m = st.merges.find(
          x => x.id === mergeId && x.kept_person_id === personId,
        );
        if (!m) {
          throw new ApiError('bad_request', 'Merge not found', 400);
        }
        if (m.undone_at) {
          throw new ApiError('conflict', 'Merge already undone', 409);
        }
        const keep = db.persons.find(p => p.id === personId);
        const restored: Person = { ...clone(m.snapshot) };
        db.persons.push(restored);
        let moved = 0;
        db.transactions.forEach(t => {
          if (m.movedTx.includes(t.id) && t.person_id === personId) {
            t.person_id = restored.id;
            t.person_name = restored.display_name;
            moved += 1;
          }
        });
        db.obligations.forEach(o => {
          if (m.movedOb.includes(o.id) && o.person_id === personId) {
            o.person_id = restored.id;
            o.person_name = restored.display_name;
          }
        });
        if (keep) {
          keep.aliases = keep.aliases.filter(
            a => !m.addedAliasIds.includes(a.id),
          );
        }
        m.undone_at = opts.now().toISOString();
        m.can_undo = false;
        rebuildDerived(db);
        return {
          kept_person_id: personId,
          restored_person_id: restored.id,
          moved_back_transactions: moved,
        };
      }),

    createPersonReport: (personId, o) =>
      respond(() => {
        const p = db.persons.find(x => x.id === personId);
        if (!p) {
          throw new ApiError('not_found', 'Person not found', 404);
        }
        const includes = [
          'Header with person name and period',
          'Totals: sent, received, net, outstanding balances',
          'Loans and dues with settled and outstanding amounts',
          'Payment history (date, type, amount)',
          'Masked UPI IDs (e.g. sa****@okaxis); references are never printed',
          o.hide_notes ? 'Notes hidden' : 'Notes (UPI IDs masked)',
          ...(o.hide_gift_amounts
            ? ['Gift amounts hidden and left out of totals']
            : []),
        ];
        const safe =
          p.display_name
            .replace(/[^A-Za-z0-9_-]+/g, '-')
            .replace(/^-|-$/g, '') || 'person';
        return demoLink(`moneytrack-${safe}.pdf`, includes);
      }),
    createFullExportLink: () =>
      respond(() =>
        demoLink('moneytrack-export.json', [
          'Everything you own in MoneyTrack: accounts, categories, people, payments, loans, budgets, goals, recurring items, refunds, imports and history',
        ]),
      ),
    restoreAccount: json =>
      respond(() => {
        let doc: { format?: string } | null = null;
        try {
          doc = JSON.parse(json);
        } catch {
          doc = null;
        }
        if (!doc || doc.format !== 'moneytrack-export') {
          throw new ApiError(
            'validation_error',
            'Not a MoneyTrack export file',
            422,
          );
        }
        if (db.transactions.length || db.persons.length) {
          throw new ApiError(
            'conflict',
            'Restore only works into an empty account',
            409,
            { reason: 'account_not_empty' },
          );
        }
        return { status: 'restored' as const, counts: {} };
      }),
    absoluteUrl: () => null,

    getDeletionStatus: () => respond(() => st.deletion),
    cancelDeletion: () =>
      respond(() => {
        const was = st.deletion.status === 'scheduled';
        st.deletion = { status: 'none', scheduled_for: null };
        return {
          status: was ? ('cancelled' as const) : ('none' as const),
          scheduled_for: null,
        };
      }),
    deleteAccountNow: () => respond(() => ({ status: 'deleted' as const })),
    deleteMyAccount: () =>
      respond(() => {
        if (st.deletion.status !== 'scheduled') {
          st.deletion = {
            status: 'scheduled',
            scheduled_for: new Date(
              opts.now().getTime() + 7 * DAY,
            ).toISOString(),
          };
        }
        return { status: 'scheduled' };
      }),

    createShareLink: personId =>
      respond(() => {
        if (!db.persons.some(p => p.id === personId)) {
          throw new ApiError('not_found', 'Person not found', 404);
        }
        const token = `demo-${uuid().slice(0, 8)}`;
        const link: ShareLink = {
          id: uuid(),
          person_id: personId,
          state: 'active',
          expires_at: new Date(opts.now().getTime() + 7 * DAY).toISOString(),
          created_at: opts.now().toISOString(),
          response: null,
          response_note: null,
          responded_at: null,
        };
        st.shareLinks.unshift(link);
        return {
          ...link,
          token,
          path: `/s/${token}`,
          url: `https://moneybin.onrender.com/s/${token}`,
        };
      }),
    listShareLinks: personId =>
      respond(() => st.shareLinks.filter(l => l.person_id === personId)),
    revokeShareLink: id =>
      respond(() => {
        const l = st.shareLinks.find(x => x.id === id);
        if (l) {
          l.state = 'revoked';
        }
      }),

    createStatementImport: file =>
      respond(() => {
        const job: ImportJob & { csv: string } = {
          id: uuid(),
          filename: file.name,
          status: 'failed',
          row_count: 0,
          error_count: 0,
          duplicate_count: 0,
          created_at: opts.now().toISOString(),
          rows: [],
          csv: '',
          error_message:
            'Demo mode can’t read statement files. Paste CSV text instead, or sign in.',
          source_type: file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'csv',
        };
        db.imports.push(job);
        const out: Partial<typeof job> = { ...job };
        delete out.csv;
        return out as ImportJob;
      }),
  };
  return api;
}
