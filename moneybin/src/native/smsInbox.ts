import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

/** What one catch-up read of the phone's SMS inbox found (counts only, never message text). */
export type SmsCatchUp = {
  /** READ_SMS was granted, so the inbox could be read. */
  permission: boolean;
  /** True the first time: the last 90 days were read. */
  firstRun: boolean;
  /** Messages from banks / commercial senders. */
  bank: number;
  /** Of those, payments we understood. */
  found: number;
  /** Of those, new ones put on the queue (the rest were already known). */
  queued: number;
  scanned: number;
};

type Native = { catchUpSms?(): Promise<string> };

const native: Native | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.NotificationCaptureModule as Native | undefined)
    : undefined;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function parseCatchUp(json: string | null | undefined): SmsCatchUp | null {
  try {
    const v: unknown = json ? JSON.parse(json) : null;
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return null;
    }
    const r = v as Record<string, unknown>;
    return {
      permission: r.permission === true,
      firstRun: r.firstRun === true,
      bank: num(r.bank),
      found: num(r.found),
      queued: num(r.queued),
      scanned: num(r.scanned),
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
      const r = await Promise.all(SMS_PERMISSIONS.map(p => PermissionsAndroid.check(p)));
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
  /**
   * Reads bank SMS from the inbox into the phone's upload queue (90 days the first time, then only
   * newer ones). Null when unsupported, not allowed, or it failed: callers just carry on.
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
};
