import { AppState, type AppStateStatus } from 'react-native';
import type { Api } from '../api/Api';
import { ApiError } from '../api/client';
import type { EventIn, EventBatchResult } from '../api/types';
import {
  notificationCapture,
  type CapturedEvent,
} from '../native/notificationCapture';
import { smsInbox } from '../native/smsInbox';
import { getCaptureSession } from './captureBinding';
import { ensureRecordingStarted } from './captureStart';
import {
  backoffMs,
  classifyUploadError,
  retryable,
  type WaitReason,
} from './captureHealth';
import { quickPay } from '../native/quickPay';
import { sendPendingNames, sendPendingNotes } from '../quickpay/noteSender';
import { syncPeopleNames } from '../quickpay/peopleSync';
import { readPrefsLite } from '../quickpay/prefsLite';

/** Max events per POST /v1/events/batch (server allows 500; keep requests small). */
export const CHUNK_SIZE = 100;

const opt = <T>(v: T | undefined): T | null => (v === undefined ? null : v);

export function toEventIn(e: CapturedEvent): EventIn {
  return {
    event_key: e.event_key,
    source: e.source ?? 'notification',
    app_source: e.app_source,
    package_name: e.package_name,
    sender_header: opt(e.sender_header),
    amount_paise: e.amount_paise,
    direction: e.direction,
    counterparty_raw: e.counterparty_raw,
    upi_id: opt(e.upi_id),
    reference: e.reference,
    bank_code: opt(e.bank_code),
    bank_name: opt(e.bank_name),
    account_suffix: opt(e.account_suffix),
    balance_paise: opt(e.balance_paise),
    txn_at: opt(e.txn_at),
    occurred_at: e.occurred_at,
    status: e.status,
    channel: opt(e.channel),
    kind_hint: opt(e.kind_hint),
    device: opt(e.device),
    parser_version: e.parser_version,
    ...(e.review_only ? { review_only: true } : {}),
    ...(e.purpose ? { purpose: e.purpose } : {}),
    ...(e.person_name ? { person_name: e.person_name } : {}),
    ...(e.person_phone ? { person_phone: e.person_phone } : {}),
  };
}

/** The server refused the data itself (not the network): retrying the same data won't help. */
export function isRejection(e: unknown): boolean {
  return (
    e instanceof ApiError &&
    (e.code === 'validation_error' ||
      e.code === 'bad_request' ||
      e.status === 400 ||
      e.status === 422)
  );
}

const emptyResult = (): EventBatchResult => ({
  accepted: 0,
  duplicates: 0,
  transactions: [],
  needs_review: 0,
  skipped: 0,
  new_accounts: 0,
});

function addResult(into: EventBatchResult, r: EventBatchResult): void {
  into.accepted += r.accepted ?? 0;
  into.duplicates += r.duplicates ?? 0;
  into.transactions.push(...(r.transactions ?? []));
  into.needs_review = (into.needs_review ?? 0) + (r.needs_review ?? 0);
  into.skipped = (into.skipped ?? 0) + (r.skipped ?? 0);
  into.new_accounts = (into.new_accounts ?? 0) + (r.new_accounts ?? 0);
}

/** Result of one upload run; `kept` = events left on the phone (refused or not sent). */
export type CaptureUploadResult = EventBatchResult & {
  sent: number;
  kept: number;
  /** Why something stayed on the phone ('none' = everything was saved). */
  reason: WaitReason;
};

/**
 * Upload events in chunks of CHUNK_SIZE and ack each chunk as soon as the server has it.
 * - A chunk the server refuses (400/422) is retried one event at a time: good events are
 *   saved and acked, refused ones stay queued (they never block the rest of the queue).
 * - A network / server error stops the run; everything not yet acked stays queued.
 */
export async function uploadEvents(
  api: Pick<Api, 'postEvents'>,
  events: CapturedEvent[],
  ack: (keys: string[]) => Promise<void>,
  meta?: Parameters<Api['postEvents']>[1],
): Promise<CaptureUploadResult> {
  const total = emptyResult();
  let sent = 0;
  let kept = 0;
  let reason: WaitReason = 'none';
  for (let i = 0; i < events.length; i += CHUNK_SIZE) {
    const chunk = events.slice(i, i + CHUNK_SIZE);
    try {
      addResult(total, await api.postEvents(chunk.map(toEventIn), meta));
      await ack(chunk.map(e => e.event_key));
      sent += chunk.length;
      continue;
    } catch (e) {
      if (!isRejection(e)) {
        kept += events.length - i;
        return { ...total, sent, kept, reason: classifyUploadError(e) };
      }
    }
    // The chunk was refused: find the bad event(s) one by one.
    for (let j = 0; j < chunk.length; j += 1) {
      const ev = chunk[j];
      try {
        addResult(total, await api.postEvents([toEventIn(ev)], meta));
        await ack([ev.event_key]);
        sent += 1;
      } catch (e) {
        if (!isRejection(e)) {
          kept += events.length - (i + j);
          return { ...total, sent, kept, reason: classifyUploadError(e) };
        }
        kept += 1; // refused: keep it on the phone, move on
        reason = 'refused';
      }
    }
  }
  return { ...total, sent, kept, reason };
}

/** The latest upload outcome, for "N payments waiting" and the retry timer. */
export interface SyncHealth {
  reason: WaitReason;
  /** Failed runs in a row (drives the backoff). */
  failures: number;
  /** When the next automatic retry runs (ms epoch), or null. */
  nextRetryAt: number | null;
}
let health: SyncHealth = { reason: 'none', failures: 0, nextRetryAt: null };
const healthListeners = new Set<(h: SyncHealth) => void>();
export const getSyncHealth = (): SyncHealth => health;
export function subscribeSyncHealth(fn: (h: SyncHealth) => void): () => void {
  healthListeners.add(fn);
  return () => {
    healthListeners.delete(fn);
  };
}
function setHealth(h: SyncHealth): void {
  health = h;
  healthListeners.forEach(l => l(h));
}
/** Test hook. */
export function resetSyncHealth(): void {
  setHealth({ reason: 'none', failures: 0, nextRetryAt: null });
}

let inFlight: Promise<CaptureUploadResult | null> | null = null;

/**
 * Drain the native capture queue, POST to /v1/events/batch (real mode only),
 * and ack what the server saved. Unacked events stay queued and are retried next time.
 *
 * Phase 1B: only the profile that owns payment reading on this phone uploads, and only events tagged
 * for it. Signed out or another profile → nothing is uploaded (events stay queued for their owner).
 */
export function syncCapturedEvents(
  api: Api,
): Promise<CaptureUploadResult | null> {
  if (api.mode !== 'real' || !notificationCapture.isSupported()) {
    return Promise.resolve(null);
  }
  if (inFlight) {
    return inFlight;
  }
  // Checked before starting: an async body that returns before its first await would clear
  // `inFlight` in `finally` before it is assigned, leaving a stale promise that blocks every later sync.
  const session = getCaptureSession();
  if (!session) {
    return Promise.resolve(null);
  }
  // Not only the phone's tracking owner: the signed-in profile always uploads the events tagged for IT
  // (read while it owned tracking). Events of another profile are never visible here (drainQueue filters).
  inFlight = (async () => {
    try {
      // Defence in depth: a profile that does not own tracking here uploads only events explicitly tagged for IT.
      const events = (await notificationCapture.drainQueue(session.userId)).filter(
        e => session.owner || e.owner_id === session.userId,
      );
      if (!events.length) {
        setHealth({ reason: 'none', failures: 0, nextRetryAt: null });
        return null;
      }
      const res = await uploadEvents(
        api,
        events,
        keys => notificationCapture.ack(keys),
        {
          capture_owner_id: session.userId,
          ...(session.installId
            ? { device_install_id: session.installId }
            : {}),
        },
      );
      const failures = res.reason === 'none' ? 0 : health.failures + 1;
      setHealth({
        reason: res.reason,
        failures,
        nextRetryAt:
          retryable(res.reason) && res.kept > 0
            ? Date.now() + backoffMs(failures - 1)
            : null,
      });
      return res;
    } catch {
      return null; // will retry on next foreground
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Inbox catch-up first (new bank SMS become queued events), then the normal upload. */
export async function catchUpThenSync(
  api: Api,
): Promise<CaptureUploadResult | null> {
  if (api.mode === 'real') {
    // Recording needs a starting point first (new profile: now; returning profile: where the server ends).
    // Only the profile that owns tracking on this phone sets it. Nothing is back-filled.
    if (getCaptureSession()?.owner) {
      await ensureRecordingStarted(api).catch(() => null);
    }
    await smsInbox.catchUp().catch(() => null);
  }
  return syncCapturedEvents(api);
}

let kick: (() => void) | null = null;

/** Upload right now (e.g. after "Set up tracking" finished). No-op when sync is not running. */
export function kickCaptureSync(): void {
  kick?.();
}

/** Sync now and every time the app returns to the foreground. Returns an unsubscribe fn. */
export function startCaptureSync(
  api: Api,
  onSynced?: (r: CaptureUploadResult) => void,
): () => void {
  // Read bank SMS the live receiver may have missed (app closed, permission just granted), then upload.
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const run = (): Promise<void> =>
    catchUpThenSync(api).then(async r => {
      // Automatic retry with backoff while payments are stuck for a reason that can pass (offline / server).
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      const h = getSyncHealth();
      if (h.nextRetryAt != null) {
        retryTimer = setTimeout(() => {
          run().catch(() => undefined);
        }, Math.max(1000, h.nextRetryAt - Date.now()));
      }
      // names / notes given on a payment notification that the server has not confirmed yet
      await sendPendingNames(api, quickPay).catch(() => null);
      // the user's people (names only) for "Is it Gangadhar?" on the next payment alert
      await syncPeopleNames(api, quickPay).catch(() => null);
      // notes typed on a payment notification that the server has not confirmed yet
      await readPrefsLite()
        .then(p => sendPendingNotes(api, quickPay, p.language, true))
        .catch(() => null);
      if (
        r &&
        (r.accepted > 0 ||
          r.duplicates > 0 ||
          (r.needs_review ?? 0) > 0 ||
          (r.new_accounts ?? 0) > 0)
      ) {
        onSynced?.(r);
      }
    });
  run();
  kick = () => {
    run().catch(() => undefined);
  };
  let last: AppStateStatus | string | null | undefined = AppState.currentState;
  const sub = AppState.addEventListener('change', next => {
    if (next === 'active' && last !== 'active') {
      run();
    }
    last = next;
  });
  return () => {
    kick = null;
    if (retryTimer) {
      clearTimeout(retryTimer);
    }
    sub.remove();
  };
}
