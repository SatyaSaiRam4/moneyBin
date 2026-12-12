/**
 * Receipts / voice notes waiting to be uploaded (A16 / C06).
 *
 * Files picked while adding a payment are queued here and uploaded once the payment exists on the
 * server. If the payment itself was saved offline (local id), the upload waits until the offline
 * queue has replayed it, then links to the server id. Offline → kept and retried on reconnect
 * ("Pending upload"). The list is persisted per user with secureStore; the files stay in the app
 * cache until they upload (then deleted).
 */
import { useEffect, useState } from 'react';
import type { Api } from '../api/Api';
import type { AttachmentKind, ParsedReceipt } from '../api/attachmentTypes';
import { ApiError } from '../api/client';
import { mediaCapture } from '../native/mediaCapture';
import { secureStore } from '../native/secureStore';
import { uuid } from '../utils/id';
import { isLocalId, queueOf, type QueueStorage } from './offlineQueue';

const STORE_PREFIX = 'moneytrack.pendingAttachments.v1.';
const MAX_ATTEMPTS = 5;

export interface PendingAttachment {
  id: string;
  kind: AttachmentKind;
  uri: string;
  mime_type: string;
  size_bytes?: number;
  duration_ms?: number | null;
  transcript?: string | null;
  ocr_json?: ParsedReceipt | null;
  /** server transaction id, or a local offline id (local-…) */
  transaction_ref: string | null;
  queued_at: string;
  attempts: number;
}

export interface UploadResult {
  uploaded: number;
  failed: { item: PendingAttachment; message: string }[];
  remaining: number;
}

const isOffline = (e: unknown) => e instanceof ApiError && e.isOffline;

export class PendingAttachments {
  private items: PendingAttachment[] = [];
  private scope: string | null = null;
  private loading: Promise<void> = Promise.resolve();
  private listeners = new Set<() => void>();
  private flushing: Promise<UploadResult> | null = null;

  constructor(private storage: QueueStorage | null = secureStore) {}

  use(scope: string | null): Promise<void> {
    if (scope === this.scope) {
      return this.loading;
    }
    this.scope = scope;
    this.items = [];
    this.loading = (async () => {
      if (!scope || !this.storage) {
        return;
      }
      try {
        const raw = await this.storage.getItem(STORE_PREFIX + scope);
        const parsed = raw ? JSON.parse(raw) : [];
        if (this.scope === scope && Array.isArray(parsed)) {
          this.items = parsed;
        }
      } catch {
        this.items = [];
      }
      this.emit();
    })();
    return this.loading;
  }

  list(transactionRef?: string | null): PendingAttachment[] {
    return this.items.filter(
      i => transactionRef === undefined || i.transaction_ref === transactionRef,
    );
  }

  get count(): number {
    return this.items.length;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    this.listeners.forEach(l => l());
  }

  private async save() {
    this.emit();
    if (!this.scope || !this.storage) {
      return;
    }
    const key = STORE_PREFIX + this.scope;
    try {
      if (this.items.length) {
        await this.storage.setItem(key, JSON.stringify(this.items));
      } else {
        await this.storage.removeItem(key);
      }
    } catch {
      // in-memory list still works; next save retries
    }
  }

  async add(
    item: Omit<PendingAttachment, 'id' | 'queued_at' | 'attempts'>,
  ): Promise<PendingAttachment> {
    await this.loading;
    const full: PendingAttachment = {
      ...item,
      id: uuid(),
      queued_at: new Date().toISOString(),
      attempts: 0,
    };
    this.items.push(full);
    await this.save();
    return full;
  }

  /** Discard a pending file (and its temp copy). */
  async remove(id: string): Promise<void> {
    const it = this.items.find(i => i.id === id);
    this.items = this.items.filter(i => i.id !== id);
    await this.save();
    if (it) {
      await mediaCapture.deleteTemp(it.uri);
    }
  }

  /** Upload everything that can be uploaded now. Stops at the first connectivity failure. */
  flush(api: Api): Promise<UploadResult> {
    if (this.flushing) {
      return this.flushing;
    }
    this.flushing = (async () => {
      await this.loading;
      const queue = queueOf(api);
      let uploaded = 0;
      const failed: UploadResult['failed'] = [];
      try {
        for (const item of [...this.items]) {
          let txId = item.transaction_ref;
          if (txId && isLocalId(txId)) {
            if (queue?.findCreate(txId)) {
              continue; // the payment itself hasn't synced yet
            }
            // synced this session → its server id; otherwise keep the file, unlinked, in the vault
            txId = queue?.resolvedId(txId) ?? null;
          }
          try {
            await api.uploadAttachment({
              kind: item.kind,
              uri: item.uri,
              mime_type: item.mime_type,
              transaction_id: txId,
              transcript: item.transcript,
              duration_ms: item.duration_ms,
              ocr_json: item.ocr_json,
              size_bytes: item.size_bytes,
            });
            uploaded += 1;
            this.items = this.items.filter(i => i.id !== item.id);
            await this.save();
            if (api.mode === 'real') {
              await mediaCapture.deleteTemp(item.uri);
            }
          } catch (e) {
            if (isOffline(e)) {
              break;
            }
            const err = e instanceof ApiError ? e : null;
            item.attempts += 1;
            const permanent = !!err && err.status >= 400 && err.status < 500;
            if (permanent || item.attempts >= MAX_ATTEMPTS) {
              failed.push({
                item,
                message: err?.message ?? String((e as Error)?.message ?? e),
              });
              this.items = this.items.filter(i => i.id !== item.id);
              await mediaCapture.deleteTemp(item.uri);
            }
            await this.save();
            if (err && err.status >= 500) {
              break;
            }
          }
        }
      } finally {
        this.flushing = null;
      }
      return { uploaded, failed, remaining: this.items.length };
    })();
    return this.flushing;
  }
}

/** Shared instance used by the app. */
export const pendingAttachments = new PendingAttachments();

/** Pending uploads, optionally only those for one transaction (re-renders on change). */
export function usePendingAttachments(
  transactionRef?: string | null,
): PendingAttachment[] {
  const [items, setItems] = useState(() =>
    pendingAttachments.list(transactionRef),
  );
  useEffect(() => {
    const update = () => setItems(pendingAttachments.list(transactionRef));
    update();
    return pendingAttachments.subscribe(update);
  }, [transactionRef]);
  return items;
}

export type SubmitOutcome =
  | { state: 'uploaded' }
  | { state: 'pending' }
  | { state: 'failed'; message: string };

/**
 * Queue a file for a payment and try to upload it right away.
 * 'pending' = offline or the payment hasn't synced yet (it uploads later automatically).
 */
export async function submitAttachment(
  api: Api,
  item: Omit<PendingAttachment, 'id' | 'queued_at' | 'attempts'>,
  queue: PendingAttachments = pendingAttachments,
): Promise<SubmitOutcome> {
  await queue.use(queueOf(api)?.currentScope ?? null);
  const added = await queue.add(item);
  const r = await queue.flush(api);
  const failed = r.failed.find(f => f.item.id === added.id);
  if (failed) {
    return { state: 'failed', message: failed.message };
  }
  return queue.list().some(i => i.id === added.id)
    ? { state: 'pending' }
    : { state: 'uploaded' };
}
