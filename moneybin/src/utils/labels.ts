import type { AppSource, TxnKind, TxnSource, TxnStatus } from '../api/types';

export const KIND_LABELS: Record<TxnKind, string> = {
  expense: 'Expense',
  income: 'Income',
  self_transfer: 'Self transfer',
  loan_given: 'Loan given',
  loan_taken: 'Loan taken',
  repayment_received: 'Repayment received',
  repayment_made: 'Repayment made',
  gift_given: 'Gift given',
  gift_received: 'Gift received',
  shared_expense: 'Shared expense',
  purchase: 'Purchase',
  refund: 'Refund',
  investment: 'Investment',
  card_payment: 'Card payment',
  fee: 'Fee',
  unclassified: 'Unclassified',
};

export const ALL_KINDS = Object.keys(KIND_LABELS) as TxnKind[];

export const STATUS_LABELS: Record<TxnStatus, string> = {
  pending: 'Pending',
  success: 'Confirmed',
  failed: 'Failed',
  reversed: 'Reversed',
  refunded: 'Refunded',
};

export const APP_LABELS: Record<AppSource, string> = {
  phonepe: 'PhonePe',
  gpay: 'GPay',
  paytm: 'Paytm',
  bank: 'Bank',
  cash: 'Cash',
  other: 'Other',
};

export const SOURCE_LABELS: Record<TxnSource, string> = {
  manual: 'Added manually',
  notification: 'Payment notification',
  csv_import: 'CSV import',
  pdf_import: 'PDF statement',
  sms: 'SMS',
  email: 'Bank email',
  receipt: 'Shared receipt',
};

/** Kinds allowed for a direction (used by the kind picker). */
export const KINDS_BY_DIRECTION: Record<'in' | 'out', TxnKind[]> = {
  out: [
    'expense',
    'purchase',
    'loan_given',
    'repayment_made',
    'gift_given',
    'shared_expense',
    'self_transfer',
    'investment',
    'card_payment',
    'fee',
    'unclassified',
  ],
  in: [
    'income',
    'repayment_received',
    'loan_taken',
    'gift_received',
    'refund',
    'self_transfer',
    'unclassified',
  ],
};

export function initials(name: string | null | undefined): string {
  if (!name) {
    return '?';
  }
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) {
    return '?';
  }
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + last).toUpperCase();
}

export function txnTitle(t: {
  person_name: string | null;
  counterparty_raw: string | null;
  category_name: string | null;
  kind: TxnKind;
}): string {
  return (
    t.person_name ||
    t.counterparty_raw ||
    t.category_name ||
    KIND_LABELS[t.kind]
  );
}
