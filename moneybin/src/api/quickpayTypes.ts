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

/** Result of giving a payment a name ("Who was it?"). */
export interface PaymentNameResult {
  person_id: string;
  person_name: string;
  /** true = the payment already had a person; nothing was changed */
  kept: boolean;
}

export interface QuickPayApi {
  /** Link the payment to a person by name (creating them when new). 404 while the payment is not uploaded yet. */
  postPaymentName(
    body: PaymentNoteTarget & { name: string; phone?: string | null },
  ): Promise<PaymentNameResult>;
  /** Save the note on the payment. 404 (`not_found`) while the payment has not been uploaded yet. */
  postPaymentNote(
    body: PaymentNoteTarget & { text: string; lang?: 'en' | 'te' | 'hi' },
  ): Promise<PaymentNoteResult>;
  /** Maya heard it: a card to confirm (nothing is saved until Yes). */
  mayaPaymentNote(
    body: PaymentNoteTarget & {
      text: string;
      lang?: 'en' | 'te' | 'hi';
      /** "name" = "Munawar" / "Munawar for food" (who it was, optional purpose) */
      kind?: 'purpose' | 'name';
    },
  ): Promise<MayaAction>;
}
