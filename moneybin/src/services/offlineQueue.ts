/**
 * Offline manual entries (A13).
 *
 * Creates / edits / deletes of transactions made while the phone is offline are queued,
 * persisted with `secureStore` (per signed-in user) and replayed in order when the app
 * reconnects or comes to the foreground. Every create carries an idempotency key
 * (`client_id`), so a create that reached the server before the connection dropped is
 * never duplicated. Queued creates show up in lists immediately with a "Pending sync" badge.
 */
import type { Api } from '../api/Api';
import { ApiError } from '../api/client';
import type {
  Page,
  Transaction,
  TransactionCreate,
  TransactionFilters,
  TransactionPatch,
  UUID,
} from '../api/types';
import { secureStore } from '../native/secureStore';
import { uuid } from '../utils/id';

export const LOCAL_PREFIX = 'local-';
const STORE_PREFIX = 'moneytrack.offlineQueue.v1.';

export type QueueOp =
  | {
      op: 'create';
      client_id: string;
      body: TransactionCreate;
      queued_at: string;
    }
  | { op: 'update'; id: UUID; patch: TransactionPatch; queued_at: string }
  | { op: 'delete'; id: UUID; queued_at: string };

export interface FlushResult {
  synced: number;
  failed: { op: QueueOp; message: string }[];
  remaining: number;
}

export interface QueueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const isLocalId = (id: string) => id.startsWith(LOCAL_PREFIX);
export const localIdFor = (clientId: string) => `${LOCAL_PREFIX}${clientId}`;

const isOffline = (e: unknown) => e instanceof ApiError && e.isOffline;

/** Persistent, ordered queue of pending transaction writes for one user. */
export class OfflineQueue {
  private ops: QueueOp[] = [];
  private scope: string | null = null;
  private loading: Promise<void> | null = null;
  private listeners = new Set<(n: number) => void>();
  private flushing: Promise<FlushResult> | null = null;
  /** local id -> server id of creates replayed in this session (pending attachments re-link with it). */
  private resolved = new Map<string, UUID>();

  constructor(
    private storage: QueueStorage = secureStore,
    private now: () => Date = () => new Date(),
  ) {}

  /** Switch to (and load) the queue of a user; null = nobody signed in. */
  async use(scope: string | null): Promise<void> {
    if (scope === this.scope && this.loading) {
      return this.loading;
    }
    this.scope = scope;
    this.ops = [];
    this.loading = (async () => {
      if (!scope) {
        return;
      }
      try {
        const raw = await this.storage.getItem(STORE_PREFIX + scope);
        const parsed = raw ? (JSON.parse(raw) as QueueOp[]) : [];
        if (this.scope === scope && Array.isArray(parsed)) {
          this.ops = parsed;
        }
      } catch {
        this.ops = [];
      }
      this.emit();
    })();
    return this.loading;
  }

  /** Signed-in user the queue belongs to (null = nobody). */
  get currentScope(): string | null {
    return this.scope;
  }

  /** Server id of a replayed offline create, if it synced in this session. */
  resolvedId(localId: string): UUID | null {
    return this.resolved.get(localId) ?? null;
  }

  get pending(): number {
    return this.ops.length;
  }

  list(): QueueOp[] {
    return [...this.ops];
  }

  subscribe(fn: (n: number) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    this.listeners.forEach(l => l(this.ops.length));
  }

  private async save() {
    this.emit();
    if (!this.scope) {
      return;
    }
    const key = STORE_PREFIX + this.scope;
    try {
      if (this.ops.length) {
        await this.storage.setItem(key, JSON.stringify(this.ops));
      } else {
        await this.storage.removeItem(key);
      }
    } catch {
      // keep the in-memory queue; the next save retries
    }
  }

  async addCreate(body: TransactionCreate): Promise<Transaction> {
    const client_id = body.client_id ?? uuid();
    const op: QueueOp = {
      op: 'create',
      client_id,
      body: { ...body, client_id },
      queued_at: this.now().toISOString(),
    };
    this.ops.push(op);
    await this.save();
    return toLocalTransaction(op);
  }

  /** Edit: a still-queued create absorbs the patch; otherwise queue an update. */
  async addUpdate(
    id: UUID,
    patch: TransactionPatch,
  ): Promise<Transaction | null> {
    if (isLocalId(id)) {
      const op = this.findCreate(id);
      if (!op) {
        return null;
      }
      const body = { ...op.body } as Record<string, unknown>;
      Object.entries(patch).forEach(([k, v]) => {
        if (v !== undefined) {
          body[k] = v;
        }
      });
      op.body = body as unknown as TransactionCreate;
      await this.save();
      return toLocalTransaction(op);
    }
    const existing = this.ops.find(
      (o): o is Extract<QueueOp, { op: 'update' }> =>
        o.op === 'update' && o.id === id,
    );
    if (existing) {
      existing.patch = { ...existing.patch, ...patch };
    } else {
      this.ops.push({
        op: 'update',
        id,
        patch,
        queued_at: this.now().toISOString(),
      });
    }
    await this.save();
    return null;
  }

  /** Delete: a still-queued create simply disappears (with its edits). */
  async addDelete(id: UUID): Promise<void> {
    if (isLocalId(id)) {
      this.ops = this.ops.filter(
        o => !(o.op === 'create' && localIdFor(o.client_id) === id),
      );
    } else {
      this.ops = this.ops.filter(o => !(o.op === 'update' && o.id === id));
      this.ops.push({ op: 'delete', id, queued_at: this.now().toISOString() });
    }
    await this.save();
  }

  findCreate(localId: string) {
    return this.ops.find(
      (o): o is Extract<QueueOp, { op: 'create' }> =>
        o.op === 'create' && localIdFor(o.client_id) === localId,
    );
  }

  localTransactions(): Transaction[] {
    return this.ops
      .filter((o): o is Extract<QueueOp, { op: 'create' }> => o.op === 'create')
      .map(toLocalTransaction);
  }

  pendingPatch(id: UUID): TransactionPatch | null {
    const op = this.ops.find(o => o.op === 'update' && o.id === id);
    return op && op.op === 'update' ? op.patch : null;
  }

  isPendingDelete(id: UUID): boolean {
    return this.ops.some(o => o.op === 'delete' && o.id === id);
  }

  /**
   * Replay queued writes in order against the server. Stops at the first connectivity
   * failure (kept for later). Server rejections (4xx) drop the op and are reported.
   */
  flush(api: Api): Promise<FlushResult> {
    if (this.flushing) {
      return this.flushing;
    }
    this.flushing = (async () => {
      await this.loading;
      let synced = 0;
      const failed: FlushResult['failed'] = [];
      try {
        while (this.ops.length) {
          const op = this.ops[0];
          try {
            if (op.op === 'create') {
              const created = await api.createTransaction({
                ...op.body,
                client_id: op.client_id,
              });
              if (created?.id) {
                this.resolved.set(localIdFor(op.client_id), created.id);
              }
            } else if (op.op === 'update') {
              await api.updateTransaction(op.id, op.patch);
            } else {
              await api.deleteTransaction(op.id);
            }
            synced += 1;
          } catch (e) {
            if (isOffline(e)) {
              break;
            }
            const err = e instanceof ApiError ? e : null;
            if (err && err.status >= 500) {
              break; // server trouble: retry later
            }
            // already gone (404 on edit/delete) counts as done; other rejections are reported
            if (!(err && err.status === 404 && op.op !== 'create')) {
              failed.push({
                op,
                message: err?.message ?? String((e as Error)?.message ?? e),
              });
            }
          }
          this.ops.shift();
          await this.save();
        }
      } finally {
        this.flushing = null;
      }
      return { synced, failed, remaining: this.ops.length };
    })();
    return this.flushing;
  }
}

export function toLocalTransaction(
  op: Extract<QueueOp, { op: 'create' }>,
): Transaction {
  const b = op.body;
  return {
    id: localIdFor(op.client_id),
    account_id: b.account_id ?? null,
    person_id: b.person_id ?? null,
    person_name: b.person_name ?? null,
    amount_paise: b.amount_paise,
    currency: 'INR',
    direction: b.direction,
    kind: b.kind ?? 'unclassified',
    status: b.status ?? 'success',
    occurred_at: b.occurred_at,
    reference: b.reference ?? null,
    counterparty_raw: null,
    note: b.note ?? null,
    source_memo: null,
    category_id: b.category_id ?? null,
    category_name: null,
    tags: b.tags ?? [],
    source: 'manual',
    app_source: b.app_source ?? null,
    needs_review: false,
    merged_into_id: null,
    splits: [],
    created_at: op.queued_at,
    updated_at: op.queued_at,
    client_id: op.client_id,
    pending_sync: true,
  };
}

function matches(t: Transaction, f?: TransactionFilters): boolean {
  if (!f) {
    return true;
  }
  const checks: [unknown, unknown][] = [
    [f.direction, t.direction],
    [f.kind, t.kind],
    [f.status, t.status],
    [f.person_id, t.person_id],
    [f.category_id, t.category_id],
  ];
  if (checks.some(([want, have]) => want !== undefined && want !== have)) {
    return false;
  }
  if (f.needs_review !== undefined && f.needs_review !== t.needs_review) {
    return false;
  }
  if (f.q) {
    const q = f.q.toLowerCase();
    return [t.note, t.person_name, t.counterparty_raw].some(v =>
      (v ?? '').toLowerCase().includes(q),
    );
  }
  return true;
}

/** Shared queue instance used by the app. */
export const offlineQueue = new OfflineQueue();

const wrapped = new WeakMap<Api, { raw: Api; queue: OfflineQueue }>();

/** Replay the offline queue of a wrapped Api against its underlying (raw) Api. */
export function flushOffline(api: Api): Promise<FlushResult> | null {
  const w = wrapped.get(api);
  return w ? w.queue.flush(w.raw) : null;
}

/** The queue behind a wrapped Api (null for demo / unwrapped). */
export function queueOf(api: Api | null): OfflineQueue | null {
  return api ? wrapped.get(api)?.queue ?? null : null;
}

/**
 * Wrap an Api so transaction writes survive being offline.
 * `scope` returns the signed-in user id (queues are per user).
 */
export function withOfflineQueue(
  api: Api,
  scope: () => string | null,
  queue: OfflineQueue = offlineQueue,
): Api {
  const cache = new Map<UUID, Transaction>();
  const ready = () => queue.use(scope());
  const remember = (t: Transaction) => {
    cache.set(t.id, t);
    return t;
  };
  const overlay = (t: Transaction): Transaction => {
    const p = queue.pendingPatch(t.id);
    return p ? { ...t, ...(p as Partial<Transaction>), pending_sync: true } : t;
  };

  const out: Api = {
    ...api,
    listTransactions: async (filters?: TransactionFilters) => {
      await ready();
      const page: Page<Transaction> = await api.listTransactions(filters);
      page.items.forEach(remember);
      const items = page.items
        .filter(t => !queue.isPendingDelete(t.id))
        .map(overlay);
      const local =
        (filters?.offset ?? 0) === 0
          ? queue.localTransactions().filter(t => matches(t, filters))
          : [];
      return {
        ...page,
        items: [...local, ...items].sort((a, b) =>
          b.occurred_at.localeCompare(a.occurred_at),
        ),
        total: page.total + local.length,
      };
    },
    getTransaction: async id => {
      await ready();
      if (isLocalId(id)) {
        const op = queue.findCreate(id);
        if (!op) {
          throw new ApiError('not_found', 'Transaction not found', 404);
        }
        return toLocalTransaction(op);
      }
      try {
        return overlay(remember(await api.getTransaction(id)));
      } catch (e) {
        const cached = cache.get(id);
        if (isOffline(e) && cached) {
          return overlay(cached);
        }
        throw e;
      }
    },
    createTransaction: async body => {
      await ready();
      const withKey: TransactionCreate = {
        ...body,
        client_id: body.client_id ?? uuid(),
      };
      try {
        return remember(await api.createTransaction(withKey));
      } catch (e) {
        if (isOffline(e) && scope()) {
          return queue.addCreate(withKey);
        }
        throw e;
      }
    },
    updateTransaction: async (id, patch) => {
      await ready();
      if (isLocalId(id)) {
        const t = await queue.addUpdate(id, patch);
        if (!t) {
          throw new ApiError('not_found', 'Transaction not found', 404);
        }
        return t;
      }
      try {
        return remember(await api.updateTransaction(id, patch));
      } catch (e) {
        const cached = cache.get(id);
        if (isOffline(e) && cached && scope()) {
          await queue.addUpdate(id, patch);
          return overlay(cached);
        }
        throw e;
      }
    },
    deleteTransaction: async id => {
      await ready();
      if (isLocalId(id)) {
        await queue.addDelete(id);
        return;
      }
      try {
        await api.deleteTransaction(id);
        cache.delete(id);
      } catch (e) {
        if (isOffline(e) && scope()) {
          await queue.addDelete(id);
          return;
        }
        throw e;
      }
    },
  };
  wrapped.set(out, { raw: api, queue });
  queue.use(scope()).catch(() => undefined);
  return out;
}
