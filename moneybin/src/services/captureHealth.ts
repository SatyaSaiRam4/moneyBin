/**
 * Why payments are waiting on the phone, in one plain reason, plus the retry schedule.
 * Pure helpers (no React, no native): unit-tested.
 */
import { ApiError } from '../api/client';
import type { QueueSummary } from '../native/notificationCapture';

export type WaitReason =
  | 'none'
  | 'signed_out' // nobody is signed in: kept safely, added when they sign in
  | 'other_account' // waiting for another account's sign-in on this phone
  | 'offline' // no connection / server did not answer
  | 'server' // the server had a problem
  | 'sign_in_again' // the session ended: sign in again
  | 'phone_not_allowed' // this phone was removed from the account
  | 'refused'; // the server refused a message (kept for a look, others go through)

/** One failed upload → the reason shown to the person. */
export function classifyUploadError(e: unknown): WaitReason {
  if (e instanceof ApiError) {
    if (e.isOffline) {
      return 'offline';
    }
    if (e.status === 401 || e.code === 'unauthorized') {
      return 'sign_in_again';
    }
    if (
      e.code === 'device_revoked' ||
      e.code === 'device_not_authorized' ||
      e.code === 'capture_owner_mismatch'
    ) {
      return 'phone_not_allowed';
    }
    if (e.status >= 500 || e.code === 'server' || e.code === 'rate_limited') {
      return 'server';
    }
    return 'server';
  }
  return 'offline';
}

/** Whether a timer retry can help (a person must act for the others). */
export function retryable(r: WaitReason): boolean {
  return r === 'offline' || r === 'server';
}

const STEPS_MS = [30_000, 60_000, 120_000, 300_000, 600_000, 900_000];

/** 30 s, 1 min, 2 min, 5 min, 10 min, then every 15 min. `attempt` starts at 0. */
export function backoffMs(attempt: number): number {
  return STEPS_MS[Math.min(Math.max(attempt, 0), STEPS_MS.length - 1)];
}

export interface Waiting {
  /** Payments that belong to the signed-in profile. */
  mine: number;
  /** Payments that wait for another profile's sign-in. */
  others: number;
  total: number;
  reason: WaitReason;
  overflowDropped: number;
}

/**
 * How many payments are waiting and why. `lastReason` = the most recent upload failure (if any).
 * Nothing waiting → reason `none`.
 */
export function describeWaiting(
  q: QueueSummary,
  userId: string | null,
  lastReason: WaitReason,
): Waiting {
  const mine = userId ? q.byOwner[userId] ?? 0 : 0;
  const others = Math.max(0, q.total - mine);
  let reason: WaitReason = 'none';
  if (q.total > 0) {
    if (!userId) {
      reason = 'signed_out';
    } else if (mine > 0) {
      reason = lastReason; // 'none' = about to be uploaded: nothing is wrong
    } else {
      reason = 'other_account';
    }
  }
  return {
    mine,
    others,
    total: q.total,
    reason,
    overflowDropped: q.overflowDropped,
  };
}
