import type { Api } from '../Api';
import { ApiError } from '../client';
import type {
  Alias,
  ImportJob,
  Obligation,
  Page,
  Person,
  Transaction,
  TransactionFilters,
  UUID,
} from '../types';
import { istDayKey, formatDateTime } from '../../utils/date';
import { uuid } from '../../utils/id';
import { parseImport } from '../../utils/importParse';
import { formatPaise } from '../../utils/money';
import { KIND_LABELS } from '../../utils/labels';
import type { MockDb } from './db';
import { buildPersonTimeline } from './personTimeline';
import {
  budgetWithSpent,
  computeDashboard,
  computePersonSummary,
  computeReconciliation,
  computeReport,
  computeSafeToSpend,
  publicObligation,
  rebuildDerived,
} from './rules';
import { createSeedDb } from './seed';
import { createMockAi } from './mockAi';
import { createMockMaya } from './mockMaya';
import { createMockQuickPay } from './mockQuickPay';
import { createMockReports } from './mockReports';
import { createMockGroupsApi } from '../groups/mockGroups';
import { withMockPlanning, type BaseMockApi } from './planning';
import { withAccuracyMock } from './mockAccuracy';
import { createMockAttachments } from './mockAttachments';
import {
  allAccounts,
  createMockCapture,
  isConfirmed,
  routeEvent,
} from './mockCapture';
import { createMockBanks } from './mockBanks';
import { createMockDevices } from './mockDevices';
import { createMockPeople } from './mockPeople';

export interface MockOptions {
  latencyMs?: number;
  now?: () => Date;
  db?: MockDb;
}

const stripCsv = (j: ImportJob & { csv: string }): ImportJob => {
  const out: Partial<ImportJob & { csv: string }> = { ...j };
  delete out.csv;
  return out as ImportJob;
};

const clone = <T>(v: T): T =>
  v === undefined ? v : JSON.parse(JSON.stringify(v));

const notFound = (what: string) =>
  new ApiError('not_found', `${what} not found`, 404);
const invalid = (msg: string) => new ApiError('validation_error', msg, 422);

export function maskUpi(v: string | null): string {
  if (!v) {
    return '';
  }
  const at = v.indexOf('@');
  if (at < 0) {
    return v;
  }
  return `${v.slice(0, Math.min(2, at))}****${v.slice(at)}`;
}

const csvCell = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** In-memory implementation of the same Api interface, used for demo mode and tests. */
export function createMockApi(opts: MockOptions = {}): Api & { db: MockDb } {
  const now = opts.now ?? (() => new Date());
  const db = opts.db ?? createSeedDb(now);
  const latency = opts.latencyMs ?? 180;

  const respond = <T>(fn: () => T): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const run = () => {
        try {
          resolve(clone(fn()));
        } catch (e) {
          reject(
            e instanceof ApiError
              ? e
              : new ApiError(
                  'bad_request',
                  String((e as Error).message ?? e),
                  400,
                ),
          );
        }
      };
      if (latency > 0) {
        setTimeout(run, latency);
      } else {
        Promise.resolve().then(run);
      }
    });

  const findTx = (id: UUID) => {
    const t = db.transactions.find(x => x.id === id);
    if (!t) {
      throw notFound('Transaction');
    }
    return t;
  };
  const findPerson = (id: UUID) => {
    const p = db.persons.find(x => x.id === id);
    if (!p) {
      throw notFound('Person');
    }
    return p;
  };
  const findOb = (id: UUID) => {
    const o = db.obligations.find(x => x.id === id);
    if (!o) {
      throw notFound('Obligation');
    }
    return o;
  };
  const categoryName = (id: UUID | null | undefined) =>
    id ? db.categories.find(c => c.id === id)?.name ?? null : null;

  const findOrCreatePerson = (name: string): Person => {
    const existing = db.persons.find(
      p => p.display_name.trim().toLowerCase() === name.trim().toLowerCase(),
    );
    if (existing) {
      return existing;
    }
    const p: Person = {
      id: uuid(),
      display_name: name.trim(),
      contact_ref: null,
      note: null,
      aliases: [],
      created_at: now().toISOString(),
    };
    db.persons.push(p);
    return p;
  };

  const filterTx = (f: TransactionFilters = {}): Page<Transaction> => {
    const q = f.q?.trim().toLowerCase();
    let list = db.transactions.filter(t => !t.merged_into_id);
    list = list.filter(t => {
      if (f.person_id && t.person_id !== f.person_id) {
        return false;
      }
      if (f.category_id && t.category_id !== f.category_id) {
        return false;
      }
      if (f.kind && t.kind !== f.kind) {
        return false;
      }
      if (f.direction && t.direction !== f.direction) {
        return false;
      }
      if (f.status && t.status !== f.status) {
        return false;
      }
      if (f.source && t.source !== f.source) {
        return false;
      }
      if (f.app_source && t.app_source !== f.app_source) {
        return false;
      }
      if (f.needs_review !== undefined && t.needs_review !== f.needs_review) {
        return false;
      }
      if (f.min_paise !== undefined && t.amount_paise < f.min_paise) {
        return false;
      }
      if (f.max_paise !== undefined && t.amount_paise > f.max_paise) {
        return false;
      }
      const day = istDayKey(t.occurred_at);
      if (f.from && day < f.from.slice(0, 10)) {
        return false;
      }
      if (f.to && day > f.to.slice(0, 10)) {
        return false;
      }
      if (q) {
        const hay = [
          t.person_name,
          t.counterparty_raw,
          t.note,
          t.category_name,
          t.reference,
          KIND_LABELS[t.kind],
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        const amt = String(t.amount_paise / 100);
        if (!hay.includes(q) && !amt.startsWith(q)) {
          return false;
        }
      }
      return true;
    });
    list.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
    const limit = f.limit ?? 50;
    const offset = f.offset ?? 0;
    return {
      items: list.slice(offset, offset + limit),
      total: list.length,
      limit,
      offset,
    };
  };

  const touch = (t: Transaction) => {
    t.updated_at = now().toISOString();
  };

  const api: BaseMockApi = {
    mode: 'demo',
    db,

    getMe: () => respond(() => db.me),
    updateMe: patch =>
      respond(() => {
        db.me.profile = { ...db.me.profile, ...patch };
        return db.me;
      }),
    deleteMyAccount: () => respond(() => ({ status: 'scheduled' })),

    listAccounts: opts =>
      respond(() =>
        opts?.include_all ? allAccounts(db) : db.accounts.filter(isConfirmed),
      ),
    createAccount: body =>
      respond(() => {
        if (!body.label.trim()) {
          throw invalid('Label is required');
        }
        const a = {
          id: uuid(),
          type: body.type,
          label: body.label.trim(),
          masked_number: body.masked_number ?? null,
          currency: 'INR',
          opening_balance_paise: body.opening_balance_paise ?? 0,
          created_at: now().toISOString(),
          confirmation_state: 'confirmed' as const,
          tracking_enabled: true,
        };
        db.accounts.push(a);
        return a;
      }),
    updateAccount: (id, patch) =>
      respond(() => {
        const a = allAccounts(db).find(x => x.id === id);
        if (!a) {
          throw notFound('Account');
        }
        Object.assign(a, patch);
        return a;
      }),
    deleteAccount: id =>
      respond(() => {
        db.accounts = db.accounts.filter(a => a.id !== id);
        db.transactions.forEach(t => {
          if (t.account_id === id) {
            t.account_id = null;
          }
        });
      }),

    listCategories: () => respond(() => db.categories),
    createCategory: body =>
      respond(() => {
        const c = {
          id: uuid(),
          name: body.name,
          icon: body.icon ?? null,
          color: body.color ?? null,
          is_system: false,
        };
        db.categories.push(c);
        return c;
      }),

    listTransactions: filters => respond(() => filterTx(filters)),
    getTransaction: id => respond(() => findTx(id)),
    createTransaction: body =>
      respond(() => {
        if (!Number.isInteger(body.amount_paise) || body.amount_paise <= 0) {
          throw invalid('Amount must be a positive whole number of paise');
        }
        let personId = body.person_id ?? null;
        let personName: string | null = null;
        if (personId) {
          personName = findPerson(personId).display_name;
        } else if (body.person_name?.trim()) {
          const p = findOrCreatePerson(body.person_name);
          personId = p.id;
          personName = p.display_name;
        }
        const ts = now().toISOString();
        const t: Transaction = {
          id: uuid(),
          account_id: body.account_id ?? null,
          person_id: personId,
          person_name: personName,
          amount_paise: body.amount_paise,
          currency: 'INR',
          direction: body.direction,
          kind: body.kind ?? 'unclassified',
          status: body.status ?? 'success',
          occurred_at: body.occurred_at,
          reference: body.reference ?? null,
          counterparty_raw: null,
          note: body.note ?? null,
          source_memo: null,
          category_id: body.category_id ?? null,
          category_name: categoryName(body.category_id),
          tags: body.tags ?? [],
          source: 'manual',
          app_source: body.app_source ?? null,
          needs_review: false,
          merged_into_id: null,
          splits: [],
          created_at: ts,
          updated_at: ts,
        };
        db.transactions.push(t);
        rebuildDerived(db);
        return t;
      }),
    updateTransaction: (id, patch) =>
      respond(() => {
        const t = findTx(id);
        if (
          patch.amount_paise !== undefined &&
          (!Number.isInteger(patch.amount_paise) || patch.amount_paise <= 0)
        ) {
          throw invalid('Amount must be positive');
        }
        Object.assign(t, patch);
        if (patch.person_id !== undefined) {
          t.person_name = patch.person_id
            ? findPerson(patch.person_id).display_name
            : null;
        } else if (patch.person_name) {
          const p = findOrCreatePerson(patch.person_name);
          t.person_id = p.id;
          t.person_name = p.display_name;
        }
        if (patch.category_id !== undefined) {
          t.category_name = categoryName(patch.category_id);
        }
        if (
          patch.needs_review === undefined &&
          (patch.person_id || patch.category_id || patch.kind)
        ) {
          t.needs_review = false;
        }
        touch(t);
        rebuildDerived(db);
        return t;
      }),
    deleteTransaction: id =>
      respond(() => {
        findTx(id);
        db.transactions = db.transactions.filter(t => t.id !== id);
        db.transactions.forEach(t => {
          if (t.merged_into_id === id) {
            t.merged_into_id = null;
          }
        });
        rebuildDerived(db);
      }),
    setSplits: (id, splits) =>
      respond(() => {
        const t = findTx(id);
        const sum = splits.reduce((s, x) => s + x.amount_paise, 0);
        if (splits.length && sum !== t.amount_paise) {
          throw invalid(`Splits must add up to ${formatPaise(t.amount_paise)}`);
        }
        t.splits = splits.map(s => ({
          id: uuid(),
          category_id: s.category_id,
          amount_paise: s.amount_paise,
          note: s.note ?? null,
        }));
        touch(t);
        return t;
      }),
    mergeTransactions: (keep_id, merge_id) =>
      respond(() => {
        if (keep_id === merge_id) {
          throw invalid('Cannot merge a transaction with itself');
        }
        const keep = findTx(keep_id);
        const other = findTx(merge_id);
        other.merged_into_id = keep.id;
        other.needs_review = false;
        keep.needs_review = false;
        keep.source_memo = [
          keep.source_memo,
          `Merged ${other.source} record (${formatDateTime(
            other.occurred_at,
          )})`,
        ]
          .filter(Boolean)
          .join('\n');
        keep.reference = keep.reference ?? other.reference;
        touch(keep);
        rebuildDerived(db);
        return keep;
      }),
    unmergeTransaction: id =>
      respond(() => {
        const t = findTx(id);
        if (t.merged_into_id) {
          t.merged_into_id = null;
        } else {
          db.transactions.forEach(x => {
            if (x.merged_into_id === id) {
              x.merged_into_id = null;
            }
          });
        }
        touch(t);
        rebuildDerived(db);
        return t;
      }),

    postEvents: events =>
      respond(() => {
        let accepted = 0;
        let duplicates = 0;
        let needsReview = 0;
        let skipped = 0;
        let newAccounts = 0;
        const created: Transaction[] = [];
        for (const e of events) {
          if (db.eventKeys[e.event_key]) {
            duplicates += 1;
            continue;
          }
          const route = routeEvent(db, e, now().toISOString());
          if (route.newAccount) {
            newAccounts += 1;
          }
          if (route.unsure || route.skip) {
            db.eventKeys[e.event_key] = 'none';
            if (route.unsure) {
              needsReview += 1;
            } else {
              skipped += 1;
            }
            continue;
          }
          const direction = e.direction === 'unknown' ? 'out' : e.direction;
          const byRef = e.reference
            ? db.transactions.find(t => t.reference === e.reference)
            : undefined;
          if (byRef) {
            db.eventKeys[e.event_key] = byRef.id;
            duplicates += 1;
            continue;
          }
          const ts = now().toISOString();
          const near = db.transactions.find(
            t =>
              t.amount_paise === e.amount_paise &&
              t.direction === direction &&
              (t.counterparty_raw ?? '') === (e.counterparty_raw ?? '') &&
              Math.abs(
                new Date(t.occurred_at).getTime() -
                  new Date(e.occurred_at).getTime(),
              ) <= 600000,
          );
          const alias = db.persons.find(p =>
            p.aliases.some(a => a.confirmed && a.value === e.counterparty_raw),
          );
          const t: Transaction = {
            id: uuid(),
            account_id: route.accountId,
            person_id: alias?.id ?? null,
            person_name: alias?.display_name ?? null,
            amount_paise: e.amount_paise,
            currency: 'INR',
            direction,
            kind: 'unclassified',
            status: e.status ?? 'success',
            occurred_at: e.occurred_at,
            reference: e.reference ?? null,
            counterparty_raw: e.counterparty_raw ?? null,
            note: null,
            source_memo:
              e.source === 'sms' && e.account_suffix
                ? `${e.bank_name ?? e.bank_code ?? ''} ••${e.account_suffix}`
                : e.package_name ?? null,
            category_id: null,
            category_name: null,
            tags: [],
            source: e.source === 'sms' ? 'sms' : 'notification',
            app_source: e.app_source,
            upi_id: e.upi_id ?? null,
            channel: e.channel ?? null,
            sources: [
              {
                id: uuid(),
                source: e.source === 'sms' ? 'sms' : 'notification',
                app_source: e.app_source,
                reference: e.reference ?? null,
                package_name: e.package_name ?? null,
                sender_header: e.sender_header ?? null,
                created_at: ts,
              },
            ],
            needs_review: true,
            merged_into_id: null,
            splits: [],
            created_at: ts,
            updated_at: ts,
          };
          if (near) {
            near.needs_review = true;
          }
          db.transactions.push(t);
          db.eventKeys[e.event_key] = t.id;
          created.push(t);
          accepted += 1;
        }
        db.lastSyncAt = now().toISOString();
        rebuildDerived(db);
        return {
          accepted,
          duplicates,
          transactions: created,
          needs_review: needsReview,
          skipped,
          new_accounts: newAccounts,
        };
      }),

    listPersons: q =>
      respond(() => {
        const s = q?.trim().toLowerCase();
        return db.persons
          .filter(
            p =>
              !s ||
              p.display_name.toLowerCase().includes(s) ||
              p.aliases.some(a => a.value.toLowerCase().includes(s)),
          )
          .sort((a, b) => a.display_name.localeCompare(b.display_name));
      }),
    getPerson: id => respond(() => findPerson(id)),
    createPerson: body =>
      respond(() => {
        if (!body.display_name.trim()) {
          throw invalid('Name is required');
        }
        const p: Person = {
          id: uuid(),
          display_name: body.display_name.trim(),
          contact_ref: body.contact_ref ?? null,
          note: body.note ?? null,
          aliases: [],
          created_at: now().toISOString(),
        };
        db.persons.push(p);
        return p;
      }),
    updatePerson: (id, patch) =>
      respond(() => {
        const p = findPerson(id);
        Object.assign(p, patch);
        db.transactions.forEach(t => {
          if (t.person_id === id) {
            t.person_name = p.display_name;
          }
        });
        rebuildDerived(db);
        return p;
      }),
    deletePerson: id =>
      respond(() => {
        findPerson(id);
        db.persons = db.persons.filter(p => p.id !== id);
        db.transactions.forEach(t => {
          if (t.person_id === id) {
            t.person_id = null;
            t.person_name = null;
          }
        });
        rebuildDerived(db);
      }),
    addAlias: (personId, body) =>
      respond(() => {
        const p = findPerson(personId);
        const existing = p.aliases.find(
          a =>
            a.alias_type === body.alias_type &&
            a.value.toLowerCase() === body.value.toLowerCase(),
        );
        if (existing) {
          existing.confirmed = body.confirmed;
          return existing;
        }
        const a: Alias = { id: uuid(), ...body };
        p.aliases.push(a);
        return a;
      }),
    mergePersons: (personId, otherId) =>
      respond(() => {
        if (personId === otherId) {
          throw invalid('Choose a different person to merge');
        }
        const p = findPerson(personId);
        const other = findPerson(otherId);
        db.transactions.forEach(t => {
          if (t.person_id === otherId) {
            t.person_id = p.id;
            t.person_name = p.display_name;
          }
        });
        db.obligations.forEach(o => {
          if (o.person_id === otherId) {
            o.person_id = p.id;
          }
        });
        other.aliases.forEach(a => {
          if (!p.aliases.some(x => x.value === a.value)) {
            p.aliases.push(a);
          }
        });
        db.persons = db.persons.filter(x => x.id !== otherId);
        rebuildDerived(db);
        return p;
      }),
    getPersonSummary: (id, range) =>
      respond(() => computePersonSummary(db, id, range)),
    listPersonTransactions: (id, params) =>
      respond(() => filterTx({ person_id: id, limit: 100, ...params })),

    getPersonTimeline: (id, params) =>
      respond(() =>
        buildPersonTimeline(db.transactions, id, params, accId => {
          const a = db.accounts.find(x => x.id === accId);
          return a ? a.nickname || a.bank_name || a.label : null;
        }),
      ),

    listObligations: filter =>
      respond(() =>
        db.obligations
          .filter(
            o =>
              (!filter?.person_id || o.person_id === filter.person_id) &&
              (!filter?.state || o.state === filter.state),
          )
          .map(publicObligation),
      ),
    createObligation: body =>
      respond(() => {
        const p = findPerson(body.person_id);
        if (
          !Number.isInteger(body.principal_paise) ||
          body.principal_paise <= 0
        ) {
          throw invalid('Principal must be positive');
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
          origin_transaction_id: body.origin_transaction_id ?? null,
          created_at: now().toISOString(),
          auto: false,
        };
        db.obligations.push(o);
        rebuildDerived(db);
        return publicObligation(o);
      }),
    updateObligation: (id, patch) =>
      respond(() => {
        const o = findOb(id);
        Object.assign(o, patch);
        rebuildDerived(db);
        return publicObligation(o);
      }),
    addSettlement: (id, body) =>
      respond((): Obligation => {
        const o = findOb(id);
        const t = findTx(body.transaction_id);
        const used = db.allocations
          .filter(a => a.transaction_id === t.id)
          .reduce((s, a) => s + a.amount_paise, 0);
        if (body.amount_paise <= 0) {
          throw invalid('Amount must be positive');
        }
        if (body.amount_paise > o.outstanding_paise) {
          throw invalid('Settlement exceeds outstanding amount');
        }
        if (body.amount_paise > t.amount_paise - used) {
          throw invalid('Settlement exceeds the remaining transaction amount');
        }
        db.allocations.push({
          obligation_id: o.id,
          transaction_id: t.id,
          amount_paise: body.amount_paise,
          manual: true,
        });
        rebuildDerived(db);
        return publicObligation(o);
      }),

    createImport: (csvText, mapping) =>
      respond(() => {
        const parsed = parseImport(csvText, mapping);
        if (!parsed.headers.length) {
          throw invalid('The CSV appears to be empty');
        }
        const rows = parsed.rows.map(r => {
          let duplicate_of_id: string | null = null;
          if (!r.error && r.data.occurred_at) {
            const day = istDayKey(r.data.occurred_at);
            const dup = db.transactions.find(
              t =>
                (r.data.reference && t.reference === r.data.reference) ||
                (t.amount_paise === r.data.amount_paise &&
                  t.direction === r.data.direction &&
                  istDayKey(t.occurred_at) === day),
            );
            duplicate_of_id = dup?.id ?? null;
          }
          return { ...r, duplicate_of_id };
        });
        const job: ImportJob & { csv: string } = {
          id: uuid(),
          filename: 'import.csv',
          status: 'preview',
          row_count: rows.length,
          error_count: rows.filter(r => r.error).length,
          duplicate_count: rows.filter(r => r.duplicate_of_id).length,
          created_at: now().toISOString(),
          rows,
          csv: csvText,
        };
        db.imports.push(job);
        return stripCsv(job);
      }),
    getImport: id =>
      respond(() => {
        const j = db.imports.find(x => x.id === id);
        if (!j) {
          throw notFound('Import');
        }
        return stripCsv(j);
      }),
    confirmImport: (id, skip_rows) =>
      respond(() => {
        const j = db.imports.find(x => x.id === id);
        if (!j) {
          throw notFound('Import');
        }
        if (j.status !== 'preview') {
          throw new ApiError(
            'conflict',
            'This import was already confirmed',
            409,
          );
        }
        const ts = now().toISOString();
        for (const r of j.rows) {
          if (
            r.error ||
            skip_rows.includes(r.row_number) ||
            !r.data.occurred_at ||
            !r.data.amount_paise ||
            !r.data.direction
          ) {
            continue;
          }
          db.transactions.push({
            id: uuid(),
            account_id: null,
            person_id: null,
            person_name: null,
            amount_paise: r.data.amount_paise,
            currency: 'INR',
            direction: r.data.direction,
            kind: 'unclassified',
            status: 'success',
            occurred_at: r.data.occurred_at,
            reference: r.data.reference,
            counterparty_raw: r.data.counterparty_raw,
            note: r.data.note,
            source_memo: `Imported from ${j.filename} row ${r.row_number}`,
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
        j.status = 'confirmed';
        rebuildDerived(db);
        return stripCsv(j);
      }),

    getReconciliation: () => respond(() => computeReconciliation(db)),
    getDashboard: month => respond(() => computeDashboard(db, month)),
    getReport: params => respond(() => computeReport(db, params)),

    listBudgets: () =>
      respond(() => db.budgets.map(b => budgetWithSpent(db, b))),
    createBudget: body =>
      respond(() => {
        if (body.limit_paise <= 0) {
          throw invalid('Limit must be positive');
        }
        const b = {
          id: uuid(),
          name: body.name,
          period: body.period,
          category_id: body.category_id ?? null,
          limit_paise: body.limit_paise,
          alert_percent: body.alert_percent ?? 80,
          created_at: now().toISOString(),
        };
        db.budgets.push(b);
        return budgetWithSpent(db, b);
      }),
    updateBudget: (id, patch) =>
      respond(() => {
        const b = db.budgets.find(x => x.id === id);
        if (!b) {
          throw notFound('Budget');
        }
        Object.assign(b, patch);
        return budgetWithSpent(db, b);
      }),
    deleteBudget: id =>
      respond(() => {
        db.budgets = db.budgets.filter(b => b.id !== id);
      }),
    listGoals: () => respond(() => db.goals),
    createGoal: body =>
      respond(() => {
        const g = {
          id: uuid(),
          name: body.name,
          target_paise: body.target_paise,
          saved_paise: 0,
          target_date: body.target_date ?? null,
          created_at: now().toISOString(),
        };
        db.goals.push(g);
        return g;
      }),
    updateGoal: (id, patch) =>
      respond(() => {
        const g = db.goals.find(x => x.id === id);
        if (!g) {
          throw notFound('Goal');
        }
        Object.assign(g, patch);
        return g;
      }),
    deleteGoal: id =>
      respond(() => {
        db.goals = db.goals.filter(g => g.id !== id);
      }),
    contributeGoal: (id, amount_paise) =>
      respond(() => {
        const g = db.goals.find(x => x.id === id);
        if (!g) {
          throw notFound('Goal');
        }
        if (amount_paise <= 0) {
          throw invalid('Amount must be positive');
        }
        g.saved_paise += amount_paise;
        return g;
      }),
    getSafeToSpend: params => respond(() => computeSafeToSpend(db, params)),
    listRefunds: () => respond(() => db.refunds),
    createRefund: body =>
      respond(() => {
        findTx(body.original_transaction_id);
        const r = {
          id: uuid(),
          original_transaction_id: body.original_transaction_id,
          expected_paise: body.expected_paise,
          matched_transaction_id: null,
          state: 'expected' as const,
          note: body.note ?? '',
        };
        db.refunds.push(r);
        return r;
      }),
    updateRefund: (id, patch) =>
      respond(() => {
        const r = db.refunds.find(x => x.id === id);
        if (!r) {
          throw notFound('Refund');
        }
        Object.assign(r, patch);
        return r;
      }),
    listRecurring: () =>
      respond(() =>
        [...db.recurring].sort((a, b) => a.next_due.localeCompare(b.next_due)),
      ),
    createRecurring: body =>
      respond(() => {
        const r = {
          id: uuid(),
          name: body.name,
          amount_paise: body.amount_paise,
          cadence: body.cadence,
          next_due: body.next_due,
          category_id: body.category_id ?? null,
          active: body.active ?? true,
        };
        db.recurring.push(r);
        return r;
      }),
    updateRecurring: (id, patch) =>
      respond(() => {
        const r = db.recurring.find(x => x.id === id);
        if (!r) {
          throw notFound('Recurring item');
        }
        Object.assign(r, patch);
        return r;
      }),
    deleteRecurring: id =>
      respond(() => {
        db.recurring = db.recurring.filter(r => r.id !== id);
      }),

    exportData: body =>
      respond(() => {
        const page = filterTx({
          person_id: body.type === 'person' ? body.person_id : undefined,
          from: body.from,
          to: body.to,
          limit: 100000,
        });
        const header =
          'date_ist,amount_inr,direction,kind,status,person,counterparty,category,note,source,app';
        const lines = page.items.map(t =>
          [
            formatDateTime(t.occurred_at),
            (t.amount_paise / 100).toFixed(2),
            t.direction,
            t.kind,
            t.status,
            t.person_name,
            maskUpi(t.counterparty_raw),
            t.category_name,
            t.note,
            t.source,
            t.app_source,
          ]
            .map(csvCell)
            .join(','),
        );
        return [header, ...lines].join('\n');
      }),
    listConsents: () => respond(() => db.consents),
    setConsent: body =>
      respond(() => {
        const c = { ...body, created_at: now().toISOString() };
        db.consents = [...db.consents.filter(x => x.scope !== body.scope), c];
        return c;
      }),
    postSupport: () => respond(() => undefined),
    ...createMockAi(db, respond),
    ...createMockAttachments(db, now, respond),
    ...createMockCapture(db, now, respond),
    ...createMockDevices(now, respond),
    ...createMockBanks(db, respond),
    ...createMockMaya(db, respond, () => full),
    ...createMockQuickPay(db, respond),
    ...createMockPeople(db, now, respond),
    ...createMockReports(db, respond),
    groups: createMockGroupsApi(db, now, latency),
  };
  const full = withAccuracyMock(withMockPlanning(api, latency), db, {
    now,
    latency,
  });
  return full;
}
