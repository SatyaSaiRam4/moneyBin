import { NativeModules, Platform } from 'react-native';
import { externalActivity } from './externalActivity';

export type CapturedEvent = {
  event_key: string;
  source: 'notification';
  app_source: 'phonepe' | 'gpay' | 'paytm' | 'bank' | 'other';
  package_name: string;
  amount_paise: number;
  direction: 'in' | 'out';
  counterparty_raw: string | null;
  reference: string | null;
  occurred_at: string;
  status: 'success' | 'pending' | 'failed';
  parser_version: string;
  /** Phase 1B: the profile this event was read for (missing on events read before any owner). */
  owner_id?: string;
};

type NativeNotificationCapture = {
  isEnabled(): Promise<boolean>;
  openSettings(): Promise<void> | void;
  drainQueue(): Promise<string>;
  drainQueueFor?(ownerId: string | null): Promise<string>;
  setCaptureOwner?(ownerId: string | null): Promise<void>;
  getCaptureOwner?(): Promise<string | null>;
  ack(keys: string[]): Promise<void> | void;
  lastCaptureAt(): Promise<string | null>;
};

const native: NativeNotificationCapture | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.NotificationCaptureModule as
        | NativeNotificationCapture
        | undefined)
    : undefined;

/**
 * Events the signed-in profile may upload: tagged with it, or untagged while it is the phone's bound
 * owner. Signed out (null) → nothing. Mirrors CaptureOwnership.kt; applied again in JS for safety.
 */
export function eventsForOwner(
  events: CapturedEvent[],
  requester: string | null,
  bound: string | null,
): CapturedEvent[] {
  if (!requester) {
    return [];
  }
  return events.filter(e => (e.owner_id || bound || null) === requester);
}

function parseEvents(json: string): CapturedEvent[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as CapturedEvent[]) : [];
  } catch {
    return [];
  }
}

export const notificationCapture = {
  isSupported(): boolean {
    return native != null;
  },
  async hasPermission(): Promise<boolean> {
    if (!native) return false;
    try {
      return Boolean(await native.isEnabled());
    } catch {
      return false;
    }
  },
  async openPermissionSettings(): Promise<void> {
    if (!native) return;
    externalActivity.mark();
    await native.openSettings();
  },
  /** Queued events the given signed-in profile may upload (never another profile's). */
  async drainQueue(ownerId: string | null): Promise<CapturedEvent[]> {
    if (!native || !ownerId) return [];
    const bound = await notificationCapture.getOwner();
    const raw = native.drainQueueFor
      ? await native.drainQueueFor(ownerId)
      : await native.drainQueue();
    return eventsForOwner(parseEvents(raw), ownerId, bound);
  },
  /** Bind payment reading on this phone to a profile (kept after logout). */
  async setOwner(ownerId: string | null): Promise<void> {
    if (!native?.setCaptureOwner) return;
    await native.setCaptureOwner(ownerId);
  },
  async getOwner(): Promise<string | null> {
    if (!native?.getCaptureOwner) return null;
    try {
      return (await native.getCaptureOwner()) ?? null;
    } catch {
      return null;
    }
  },
  async ack(eventKeys: string[]): Promise<void> {
    if (!native || eventKeys.length === 0) return;
    await native.ack(eventKeys);
  },
  async lastCaptureAt(): Promise<string | null> {
    if (!native) return null;
    return (await native.lastCaptureAt()) ?? null;
  },
};
