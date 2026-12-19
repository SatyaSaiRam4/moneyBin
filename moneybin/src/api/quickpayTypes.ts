import type { MayaAction } from './mayaTypes';

/** "What was it for?" on one captured payment (Backend/API_CONTRACT.md → Payment notes). */
export interface PaymentNoteTarget {
  /** The captured event's key (what the phone knows). */
  event_key?: string;
  /** Or the transaction id when the app already has it. */
  transaction_id?: string;
}

export interface PaymentNoteResult {
  transaction_id: string;
  /** A quick-pick key ("food") or the user's own words. */
  purpose: string;
  quick_pick: boolean;
  category_id: string | null;
  category_name: string | null;
}

export interface QuickPayApi {
  /** Save the note on the payment. 404 (`not_found`) while the payment has not been uploaded yet. */
  postPaymentNote(
    body: PaymentNoteTarget & { text: string; lang?: 'en' | 'te' | 'hi' },
  ): Promise<PaymentNoteResult>;
  /** Maya heard it: a card to confirm (nothing is saved until Yes). */
  mayaPaymentNote(
    body: PaymentNoteTarget & { text: string; lang?: 'en' | 'te' | 'hi' },
  ): Promise<MayaAction>;
}
