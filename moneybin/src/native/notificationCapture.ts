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
};

type NativeNotificationCapture = {
  isEnabled(): Promise<boolean>;
  openSettings(): Promise<void> | void;
  drainQueue(): Promise<string>;
  ack(keys: string[]): Promise<void> | void;
  lastCaptureAt(): Promise<string | null>;
};

const native: NativeNotificationCapture | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.NotificationCaptureModule as
        | NativeNotificationCapture
        | undefined)
    : undefined;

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
  async drainQueue(): Promise<CapturedEvent[]> {
    if (!native) return [];
    return parseEvents(await native.drainQueue());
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
