import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { askDisclosure } from '../services/disclosure';

/** What one catch-up read of the phone's SMS inbox found (counts only, never message text). */
export type SmsCatchUp = {
  /** READ_SMS was granted, so the inbox could be read. */
  permission: boolean;
  /** Recording has a starting point (the inbox is only ever read from there on). */
  started: boolean;
  /** First read since recording started. */
  firstRun: boolean;
  /** Messages from banks / commercial senders. */
  bank: number;
  /** Of those, payments we understood. */
  found: number;
  /** Of those, new ones put on the queue (the rest were already known). */
  queued: number;
  scanned: number;
  /** Bank messages that are deliberately not payments (balance, promo, request, OTP). */
  skipped: number;
  /** More messages are waiting for the next run. */
  more: boolean;
};

type Native = {
  catchUpSms?(): Promise<string>;
  startSmsInbox?(sinceMillis: number): Promise<boolean>;
  smsInboxStarted?(): Promise<boolean>;
  importSmsHistory?(): Promise<string>;
};

const native: Native | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.NotificationCaptureModule as Native | undefined)
    : undefined;

const num = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : 0;

export function parseCatchUp(
  json: string | null | undefined,
): SmsCatchUp | null {
  try {
    const v: unknown = json ? JSON.parse(json) : null;
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return null;
    }
    const r = v as Record<string, unknown>;
    return {
      permission: r.permission === true,
      started: r.started === true,
      firstRun: r.firstRun === true,
      bank: num(r.bank),
      found: num(r.found),
      queued: num(r.queued),
      scanned: num(r.scanned),
      skipped: num(r.skipped),
      more: r.more === true,
    };
  } catch {
    return null;
  }
}

/** The two SMS permissions, asked together in one system dialog. */
export const SMS_PERMISSIONS = [
  'android.permission.RECEIVE_SMS',
  'android.permission.READ_SMS',
] as const;

export const smsInbox = {
  isSupported(): boolean {
    return Boolean(native?.catchUpSms);
  },
  /** Both permissions granted? */
  async hasPermissions(): Promise<boolean> {
    if (Platform.OS !== 'android') {
      return true;
    }
    try {
      const r = await Promise.all(
        SMS_PERMISSIONS.map(p => PermissionsAndroid.check(p)),
      );
      return r.every(Boolean);
    } catch {
      return false;
    }
  },
  /** One system dialog for both. 'ok' | 'denied' | 'never' (don't ask again: open app settings). */
  async requestPermissions(): Promise<'ok' | 'denied' | 'never'> {
    if (Platform.OS !== 'android') {
      return 'ok';
    }
    try {
      const granted = await Promise.all(
        SMS_PERMISSIONS.map(x => PermissionsAndroid.check(x)),
      );
      if (granted.every(Boolean)) {
        return 'ok';
      }
      // Play prominent disclosure: say what is read and saved, BEFORE the system dialog
      if (!(await askDisclosure('sms'))) {
        return 'denied';
      }
      const r = await PermissionsAndroid.requestMultiple([...SMS_PERMISSIONS]);
      const vals = Object.values(r);
      if (vals.every(v => v === PermissionsAndroid.RESULTS.GRANTED)) {
        return 'ok';
      }
      return vals.some(v => v === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)
        ? 'never'
        : 'denied';
    } catch {
      return 'denied';
    }
  },
  /** Does recording have a starting point yet? Unsupported = true (nothing to start). */
  async isStarted(): Promise<boolean> {
    if (!native?.smsInboxStarted) {
      return true;
    }
    try {
      return Boolean(await native.smsInboxStarted());
    } catch {
      return true;
    }
  },
  /** Fix where recording starts: bank messages older than `sinceMillis` are never read. No-op once started. */
  async start(sinceMillis: number): Promise<boolean> {
    if (!native?.startSmsInbox) {
      return false;
    }
    try {
      return Boolean(await native.startSmsInbox(sinceMillis));
    } catch {
      return false;
    }
  },
  /**
   * Reads NEW bank SMS (since recording started) into the phone's upload queue. It never back-fills history on
   * its own. Null when unsupported, not allowed, or it failed: callers just carry on.
   */
  async catchUp(): Promise<SmsCatchUp | null> {
    if (!native?.catchUpSms) {
      return null;
    }
    try {
      return parseCatchUp(await native.catchUpSms());
    } catch {
      return null;
    }
  },
  /** Explicit opt-in: read the last 3 months of bank messages. */
  async importHistory(): Promise<SmsCatchUp | null> {
    if (!native?.importSmsHistory) {
      return null;
    }
    try {
      return parseCatchUp(await native.importSmsHistory());
    } catch {
      return null;
    }
  },
};
