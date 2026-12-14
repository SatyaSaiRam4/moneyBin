import { AppState, type AppStateStatus } from 'react-native';
import type { Api } from '../api/Api';
import type { EventIn, EventBatchResult } from '../api/types';
import {
  notificationCapture,
  type CapturedEvent,
} from '../native/notificationCapture';
import { getCaptureSession } from './captureBinding';

export function toEventIn(e: CapturedEvent): EventIn {
  return {
    event_key: e.event_key,
    source: 'notification',
    app_source: e.app_source,
    package_name: e.package_name,
    amount_paise: e.amount_paise,
    direction: e.direction,
    counterparty_raw: e.counterparty_raw,
    reference: e.reference,
    occurred_at: e.occurred_at,
    status: e.status,
    parser_version: e.parser_version,
  };
}

let inFlight: Promise<EventBatchResult | null> | null = null;

/**
 * Drain the native capture queue, POST to /v1/events/batch (real mode only),
 * and ack on success. Unacked events stay queued and are retried next time.
 *
 * Phase 1B: only the profile that owns payment reading on this phone uploads, and only events tagged
 * for it. Signed out or another profile → nothing is uploaded (events stay queued for their owner).
 */
export function syncCapturedEvents(api: Api): Promise<EventBatchResult | null> {
  if (api.mode !== 'real' || !notificationCapture.isSupported()) {
    return Promise.resolve(null);
  }
  if (inFlight) {
    return inFlight;
  }
  // Checked before starting: an async body that returns before its first await would clear
  // `inFlight` in `finally` before it is assigned, leaving a stale promise that blocks every later sync.
  const session = getCaptureSession();
  if (!session || !session.owner) {
    return Promise.resolve(null);
  }
  inFlight = (async () => {
    try {
      const events = await notificationCapture.drainQueue(session.userId);
      if (!events.length) {
        return null;
      }
      const result = await api.postEvents(events.map(toEventIn), {
        capture_owner_id: session.userId,
        ...(session.installId ? { device_install_id: session.installId } : {}),
      });
      await notificationCapture.ack(events.map(e => e.event_key));
      return result;
    } catch {
      return null; // will retry on next foreground
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Sync now and every time the app returns to the foreground. Returns an unsubscribe fn. */
export function startCaptureSync(
  api: Api,
  onSynced?: (r: EventBatchResult) => void,
): () => void {
  const run = () =>
    syncCapturedEvents(api).then(r => {
      if (r && (r.accepted > 0 || r.duplicates > 0)) {
        onSynced?.(r);
      }
    });
  run();
  let last: AppStateStatus | string | null | undefined = AppState.currentState;
  const sub = AppState.addEventListener('change', next => {
    if (next === 'active' && last !== 'active') {
      run();
    }
    last = next;
  });
  return () => sub.remove();
}
