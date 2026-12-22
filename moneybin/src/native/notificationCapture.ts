import { NativeModules, Platform } from 'react-native';
import { externalActivity } from './externalActivity';
import { askDisclosure } from '../services/disclosure';

/** Parsed payment event from the native capture queue (never raw message text). */
export type CapturedEvent = {
  event_key: string;
  /**
   * 'sms' = a bank SMS; 'notification' = a payment/bank app alert; 'email' = a bank e-mail shown as a notification;
   * 'receipt' = text the user shared to the app.
   */
  source: 'notification' | 'sms' | 'email' | 'receipt';
  /** Payment platform (not the app that showed the alert). */
  app_source: 'phonepe' | 'gpay' | 'paytm' | 'bank' | 'other';
  /** Package that posted the notification (e.g. the SMS app). */
  package_name: string;
  sender_header?: string | null;
  /** null only for a review item (`review_only`). */
  amount_paise: number | null;
  review_only?: boolean;
  /** 'unknown' = a bank SMS with an amount but no clear in/out words (needs a look). */
  direction: 'in' | 'out' | 'unknown';
  counterparty_raw: string | null;
  upi_id?: string | null;
  reference: string | null;
  bank_code?: string | null;
  bank_name?: string | null;
  account_suffix?: string | null;
  /** Available balance as reported in the SMS (paise). */
  balance_paise?: number | null;
  txn_at?: string | null;
  occurred_at: string;
  status: 'success' | 'pending' | 'failed';
  channel?:
    | 'upi'
    | 'imps'
    | 'neft'
    | 'rtgs'
    | 'card'
    | 'atm'
    | 'netbanking'
    | 'cheque'
    | null;
  kind_hint?:
    | 'salary'
    | 'refund'
    | 'reversal'
    | 'atm_withdrawal'
    | 'card_purchase'
    | 'interest'
    | null;
  device?: string | null;
  parser_version: string;
  /** "What was it for?" typed on the payment notification before this event was uploaded. */
  purpose?: string;
  /** "Who was it?" given on the payment notification (Name / Contact / Maya) before this event was uploaded. */
  person_name?: string;
  person_phone?: string;
  /** Phase 1B: the profile this event was read for (missing on events read before any owner). */
  owner_id?: string;
};

/** "Is tracking working?" facts from the phone. Every field may be missing. */
export type TrackingDiagnostics = {
  notificationAccess: boolean | null;
  listenerConnected: boolean | null;
  listenerConnectedAt: string | null;
  listenerDisconnectedAt: string | null;
  lastSeen: {
    sms: string | null;
    upi_app: string | null;
    bank_app: string | null;
    other: string | null;
  };
  lastCaptureAt: string | null;
  counts: {
    captured: number;
    ignored_personal: number;
    ignored_otp: number;
    not_understood: number;
  };
  queued: number | null;
  batteryOptimizationExempt: boolean | null;
  defaultSmsPackage: string | null;
  defaultSmsAppSupported: boolean | null;
  /** RECEIVE_SMS / READ_SMS granted (null = unknown, older native build). */
  smsReceivePermission: boolean | null;
  smsReadPermission: boolean | null;
  lastInboxReadAt: string | null;
  lastInboxFound: number | null;
  /** Recording has a starting point (false = nothing is read from the inbox yet). */
  inboxStarted: boolean | null;
  /** When the user last chose "Add my last 3 months of bank messages". */
  historyImportedAt: string | null;
  manufacturer: string | null;
  model: string | null;
  sdkInt: number | null;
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
  getDiagnostics?(): Promise<string>;
  requestRebind?(): Promise<boolean | void>;
  openBatterySettings?(): Promise<void> | void;
  openAppDetails?(): Promise<void> | void;
  queueSummary?(): Promise<string>;
  retagQueue?(from: string, to: string): Promise<number>;
};

/** Waiting-payment counts (counts only): how many belong to which profile. */
export type QueueSummary = {
  total: number;
  /** profile id -> waiting count ("" = not yet claimed by anyone). */
  byOwner: Record<string, number>;
  /** The profile that owns payment reading on this phone. */
  bound: string | null;
  /** Payments pushed out of a full queue (never silently: shown to the user). */
  overflowDropped: number;
};

export function parseQueueSummary(
  json: string | null | undefined,
): QueueSummary {
  const empty: QueueSummary = {
    total: 0,
    byOwner: {},
    bound: null,
    overflowDropped: 0,
  };
  try {
    const v: unknown = json ? JSON.parse(json) : null;
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return empty;
    }
    const r = v as Record<string, unknown>;
    const by: Record<string, number> = {};
    if (r.byOwner && typeof r.byOwner === 'object') {
      for (const [k, n] of Object.entries(
        r.byOwner as Record<string, unknown>,
      )) {
        if (typeof n === 'number' && Number.isFinite(n)) {
          by[k] = n;
        }
      }
    }
    return {
      total: num(r.total) ?? 0,
      byOwner: by,
      bound: str(r.bound),
      overflowDropped: num(r.overflowDropped) ?? 0,
    };
  } catch {
    return empty;
  }
}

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

const str = (v: unknown): string | null =>
  typeof v === 'string' && v.length > 0 ? v : null;
const bool = (v: unknown): boolean | null =>
  typeof v === 'boolean' ? v : null;
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const count = (v: unknown): number => num(v) ?? 0;

export const EMPTY_DIAGNOSTICS: TrackingDiagnostics = {
  notificationAccess: null,
  listenerConnected: null,
  listenerConnectedAt: null,
  listenerDisconnectedAt: null,
  lastSeen: { sms: null, upi_app: null, bank_app: null, other: null },
  lastCaptureAt: null,
  counts: {
    captured: 0,
    ignored_personal: 0,
    ignored_otp: 0,
    not_understood: 0,
  },
  queued: null,
  batteryOptimizationExempt: null,
  defaultSmsPackage: null,
  defaultSmsAppSupported: null,
  smsReceivePermission: null,
  smsReadPermission: null,
  lastInboxReadAt: null,
  lastInboxFound: null,
  inboxStarted: null,
  historyImportedAt: null,
  manufacturer: null,
  model: null,
  sdkInt: null,
};

/** Parses the native diagnostics JSON; tolerates missing or wrong-typed fields. */
export function parseDiagnostics(
  json: string | null | undefined,
): TrackingDiagnostics {
  let raw: Record<string, unknown> = {};
  try {
    const v: unknown = json ? JSON.parse(json) : {};
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      raw = v as Record<string, unknown>;
    }
  } catch {
    raw = {};
  }
  const seen = (
    raw.lastSeen && typeof raw.lastSeen === 'object' ? raw.lastSeen : {}
  ) as Record<string, unknown>;
  const counts = (
    raw.counts && typeof raw.counts === 'object' ? raw.counts : {}
  ) as Record<string, unknown>;
  return {
    notificationAccess: bool(raw.notificationAccess),
    listenerConnected: bool(raw.listenerConnected),
    listenerConnectedAt: str(raw.listenerConnectedAt),
    listenerDisconnectedAt: str(raw.listenerDisconnectedAt),
    lastSeen: {
      sms: str(seen.sms),
      upi_app: str(seen.upi_app),
      bank_app: str(seen.bank_app),
      other: str(seen.other),
    },
    lastCaptureAt: str(raw.lastCaptureAt),
    counts: {
      captured: count(counts.captured),
      ignored_personal: count(counts.ignored_personal),
      ignored_otp: count(counts.ignored_otp),
      not_understood: count(counts.not_understood),
    },
    queued: num(raw.queued),
    batteryOptimizationExempt: bool(raw.batteryOptimizationExempt),
    defaultSmsPackage: str(raw.defaultSmsPackage),
    defaultSmsAppSupported: bool(raw.defaultSmsAppSupported),
    smsReceivePermission: bool(raw.smsReceivePermission),
    smsReadPermission: bool(raw.smsReadPermission),
    lastInboxReadAt: str(raw.lastInboxReadAt),
    lastInboxFound: num(raw.lastInboxFound),
    inboxStarted: bool(raw.inboxStarted),
    historyImportedAt: str(raw.historyImportedAt),
    manufacturer: str(raw.manufacturer),
    model: str(raw.model),
    sdkInt: num(raw.sdkInt),
  };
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
    // Play prominent disclosure before the Notification-access page (only when it is being turned ON)
    if (
      !(await notificationCapture.hasPermission()) &&
      !(await askDisclosure('access'))
    )
      return;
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
  /** Waiting payments per profile. Empty when unsupported. */
  async queueSummary(): Promise<QueueSummary> {
    if (!native?.queueSummary) {
      return parseQueueSummary(null);
    }
    try {
      return parseQueueSummary(await native.queueSummary());
    } catch {
      return parseQueueSummary(null);
    }
  },
  /** Move waiting payments between profiles. ONLY after the person's explicit choice. Returns how many moved. */
  async retagQueue(from: string, to: string): Promise<number> {
    if (!native?.retagQueue) {
      return 0;
    }
    try {
      return Number(await native.retagQueue(from, to)) || 0;
    } catch {
      return 0;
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
  /** Facts for the "Is tracking working?" screen. Null off Android. */
  async getDiagnostics(): Promise<TrackingDiagnostics | null> {
    if (!native) return null;
    if (!native.getDiagnostics) {
      // Older native build: fall back to what we can still ask.
      const [ok, last] = await Promise.all([
        native.isEnabled().catch(() => null),
        native.lastCaptureAt().catch(() => null),
      ]);
      return {
        ...EMPTY_DIAGNOSTICS,
        notificationAccess: typeof ok === 'boolean' ? ok : null,
        lastCaptureAt: last ?? null,
      };
    }
    try {
      return parseDiagnostics(await native.getDiagnostics());
    } catch {
      return { ...EMPTY_DIAGNOSTICS };
    }
  },
  /** Ask Android to reconnect the message reader. Resolves false if not possible. */
  async requestRebind(): Promise<boolean> {
    if (!native?.requestRebind) return false;
    try {
      const r = await native.requestRebind();
      return r !== false;
    } catch {
      return false;
    }
  },
  async openBatterySettings(): Promise<void> {
    if (!native?.openBatterySettings) return;
    externalActivity.mark();
    await native.openBatterySettings();
  },
  async openAppDetails(): Promise<void> {
    if (!native?.openAppDetails) return;
    externalActivity.mark();
    await native.openAppDetails();
  },
};
