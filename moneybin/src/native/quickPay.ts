import { NativeModules, Platform } from 'react-native';

export interface QuickRequest {
  eventKey: string;
  /** "Paid ₹1 · BOSET" (amount hidden when "Hide amounts" is on) */
  line: string;
  hidden: boolean;
  locked: boolean;
}

export interface PendingNote {
  key: string;
  text: string;
}

type Native = {
  getRequest(): Promise<string | null>;
  pendingNotes(): Promise<string>;
  queueNote(key: string, text: string): Promise<boolean>;
  noteResult(
    key: string,
    status: 'sent' | 'saved',
    label: string | null,
  ): Promise<void>;
  answered(key: string): Promise<void>;
  closeCard(): Promise<void>;
};

const native: Native | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.QuickPayModule as Native | undefined)
    : undefined;

const swallow = () => undefined;

/** Native side of the payment-question notification and the small Maya card (no-ops without it). */
export const quickPay = {
  isSupported: () => !!native,
  async getRequest(): Promise<QuickRequest | null> {
    try {
      const raw = await native?.getRequest();
      return raw ? (JSON.parse(raw) as QuickRequest) : null;
    } catch {
      return null;
    }
  },
  async pendingNotes(): Promise<PendingNote[]> {
    try {
      return JSON.parse((await native?.pendingNotes()) ?? '[]') as PendingNote[];
    } catch {
      return [];
    }
  },
  async queueNote(key: string, text: string): Promise<boolean> {
    return native ? native.queueNote(key, text).catch(() => false) : false;
  },
  async noteResult(
    key: string,
    status: 'sent' | 'saved',
    label?: string | null,
  ): Promise<void> {
    await native?.noteResult(key, status, label ?? null).catch(swallow);
  },
  async answered(key: string): Promise<void> {
    await native?.answered(key).catch(swallow);
  },
  async closeCard(): Promise<void> {
    await native?.closeCard().catch(swallow);
  },
};
