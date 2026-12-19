import { NativeModules, Platform } from 'react-native';
import { externalActivity } from './externalActivity';

export type NotifyChannel = 'payments' | 'reminders' | 'budgets';

export interface LocalNote {
  /** Stable key, e.g. "due:<obligationId>". Re-using an id replaces the old notification. */
  id: string;
  channel: NotifyChannel;
  title: string;
  body: string;
  /** Deep link opened on tap, e.g. moneytrack://person/<id>. */
  link?: string | null;
  /** Cancel-together group (defaults to the channel). */
  group?: string;
  /** Show "Snooze 1 day" / "Don't remind" actions. */
  snoozable?: boolean;
}

/** Preferences + localized templates mirrored to native for the payment prompt and workers. */
export interface NotifyNativeConfig {
  paymentPrompts: boolean;
  reminders: boolean;
  budgets: boolean;
  quietEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  paymentTitle: string;
  paymentTitleNoName: string;
  paymentBody: string;
  publicText: string;
  snoozeLabel: string;
  disableLabel: string;
  /** App's "Hide amounts": no amounts in any notification. */
  hideAmounts?: boolean;
  /** Localised words of the payment question notification (see src/quickpay/words.ts). */
  qp?: Record<string, string>;
}

type NativeLocalNotify = {
  hasPermission(): Promise<boolean>;
  requestPermission(): Promise<boolean>;
  openSettings(): Promise<void>;
  configure(config: NotifyNativeConfig): Promise<void>;
  show(note: LocalNote): Promise<boolean>;
  schedule(note: LocalNote, at: number): Promise<void>;
  cancel(id: string): Promise<void>;
  cancelGroup(group: string): Promise<void>;
  getDisabled(): Promise<string[]>;
  setDisabled(id: string, disabled: boolean): Promise<void>;
};

const native: NativeLocalNotify | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.LocalNotifyModule as NativeLocalNotify | undefined)
    : undefined;

const swallow = () => undefined;

export const localNotify = {
  isSupported(): boolean {
    return !!native;
  },
  async hasPermission(): Promise<boolean> {
    return native ? native.hasPermission().catch(() => false) : false;
  },
  /** Android 13+ runtime prompt; resolves the resulting state. */
  async requestPermission(): Promise<boolean> {
    if (!native) {
      return false;
    }
    return externalActivity
      .run(() => native.requestPermission())
      .catch(() => false);
  },
  async openSettings(): Promise<void> {
    if (!native) {
      return;
    }
    externalActivity.mark();
    await native.openSettings().catch(swallow);
  },
  async configure(config: NotifyNativeConfig): Promise<void> {
    await native?.configure(config).catch(swallow);
  },
  async show(note: LocalNote): Promise<boolean> {
    return native ? native.show(note).catch(() => false) : false;
  },
  async schedule(note: LocalNote, at: Date | number): Promise<void> {
    const ms = typeof at === 'number' ? at : at.getTime();
    await native?.schedule(note, ms).catch(swallow);
  },
  async cancel(id: string): Promise<void> {
    await native?.cancel(id).catch(swallow);
  },
  async cancelGroup(group: string): Promise<void> {
    await native?.cancelGroup(group).catch(swallow);
  },
  async getDisabled(): Promise<string[]> {
    return native ? native.getDisabled().catch(() => []) : [];
  },
  async setDisabled(id: string, disabled: boolean): Promise<void> {
    await native?.setDisabled(id, disabled).catch(swallow);
  },
};
