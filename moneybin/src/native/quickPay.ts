import { NativeModules, Platform } from 'react-native';

export interface QuickRequest {
  eventKey: string;
  /** "Paid ₹1 · BOSET" (amount hidden when "Hide amounts" is on) */
  line: string;
  hidden: boolean;
  locked: boolean;
  /** the payment already has a name (printed on the alert, or given earlier): the card asks what it was for */
  named?: boolean;
  /** that name, for display (null when nameless) */
  who?: string | null;
  /** the name exactly as the alert printed it ("BOSETTI GANGADHAR") */
  printed?: string | null;
  /** one of the user's people has a SIMILAR name: the card asks "Is it Gangadhar?" first */
  candidate?: { id: string; name: string } | null;
}

/** One of the user's people, names only, for the phone's "Is it Gangadhar?" matcher. */
export interface PersonNames {
  id: string;
  name: string;
  aliases: string[];
}

export interface PendingNote {
  key: string;
  text: string;
}

export interface PendingName {
  key: string;
  name: string;
  phone: string | null;
}

type Native = {
  pendingNames(): Promise<string>;
  queueName(key: string, name: string, phone: string | null): Promise<boolean>;
  nameResult(
    key: string,
    status: 'sent' | 'saved',
    label: string | null,
    next: string | null,
  ): Promise<void>;
  openApp(): Promise<void>;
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
  setPeople?(json: string): Promise<void>;
  addPersonAlias?(id: string, alias: string): Promise<void>;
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
  async pendingNames(): Promise<PendingName[]> {
    try {
      return JSON.parse((await native?.pendingNames()) ?? '[]') as PendingName[];
    } catch {
      return [];
    }
  },
  async queueName(
    key: string,
    name: string,
    phone?: string | null,
  ): Promise<boolean> {
    return native ? native.queueName(key, name, phone ?? null).catch(() => false) : false;
  },
  async nameResult(
    key: string,
    status: 'sent' | 'saved',
    label?: string | null,
    /** 'purpose' = a "what for?" question follows (the notification asks it too, no ✓ yet); 'none' = all done */
    next?: 'purpose' | 'none',
  ): Promise<void> {
    await native?.nameResult(key, status, label ?? null, next ?? null).catch(swallow);
  },
  async openApp(): Promise<void> {
    await native?.openApp().catch(swallow);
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
  /** Replace the phone's encrypted list of the user's people (names only, no amounts). */
  async setPeople(people: PersonNames[]): Promise<void> {
    await native?.setPeople?.(JSON.stringify(people)).catch(swallow);
  },
  /** "Yes, it is Gangadhar": the printed name belongs to that person on the phone too. */
  async addPersonAlias(id: string, alias: string): Promise<void> {
    await native?.addPersonAlias?.(id, alias).catch(swallow);
  },
};
