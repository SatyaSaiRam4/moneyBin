/**
 * Where recording starts. The phone never back-fills history on its own:
 * - a brand-new profile (nothing captured on the server) records from the moment of first sign-in;
 * - a returning profile (reinstall, new phone) catches up from where the SERVER's data ends, minus a
 *   2-day overlap (safe: every captured event has a key the server de-duplicates);
 * - reading the last 3 months is an explicit choice (Tracking → More).
 */
import type { Api } from '../api/Api';
import type { EventsWatermark } from '../api/deviceTypes';
import { smsInbox } from '../native/smsInbox';

/** Re-read this much before the server's newest event (duplicates are dropped by event key). */
export const OVERLAP_MS = 2 * 24 * 60 * 60 * 1000;
/** A bank SMS can be stamped a little earlier than the phone's clock at sign-in; keep a small grace. */
export const FRESH_GRACE_MS = 5 * 60 * 1000;

/** The time to start reading from, given what the server already has. Pure. */
export function startPointFor(
  w: Pick<EventsWatermark, 'last_event_at'> | null,
  now: number,
): number {
  const fresh = now - FRESH_GRACE_MS;
  if (!w || !w.last_event_at) {
    return fresh; // new profile: from now (no history)
  }
  const last = Date.parse(w.last_event_at);
  if (!Number.isFinite(last)) {
    return fresh;
  }
  // never later than "now" (a skewed clock must not hide messages), never before the overlap
  return Math.min(last - OVERLAP_MS, fresh);
}

export type StartResult =
  | 'already' // recording already has a starting point
  | 'fresh' // new profile: started now
  | 'server' // returning profile: started from the server's newest event
  | 'unknown'; // could not ask the server: nothing is read yet, retried next time

/**
 * Give recording its starting point once. Needs the signed-in profile that owns capture on this phone.
 * If the server cannot be asked (offline) nothing is guessed: live capture keeps working and this is
 * retried on the next foreground, so a returning profile is never handed an empty start by mistake.
 */
export async function ensureRecordingStarted(
  api: Pick<Api, 'getEventsWatermark'>,
  now: number = Date.now(),
): Promise<StartResult> {
  if (!smsInbox.isSupported()) {
    return 'already';
  }
  if (await smsInbox.isStarted()) {
    return 'already';
  }
  let w: EventsWatermark;
  try {
    w = await api.getEventsWatermark();
  } catch {
    return 'unknown';
  }
  await smsInbox.start(startPointFor(w, now));
  return w.last_event_at ? 'server' : 'fresh';
}
