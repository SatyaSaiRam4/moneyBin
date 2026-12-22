/**
 * Types mirroring Backend/API_CONTRACT.md exactly (snake_case, money in paise).
 */

import type { GoalType, RecurringType } from './planningTypes';

export type UUID = string;
export type ISODateTime = string;

export type Direction = 'out' | 'in';
export type TxnStatus =
  | 'pending'
  | 'success'
  | 'failed'
  | 'reversed'
  | 'refunded';
export type TxnKind =
  | 'expense'
  | 'income'
  | 'self_transfer'
  | 'loan_given'
  | 'loan_taken'
  | 'repayment_received'
  | 'repayment_made'
  | 'gift_given'
  | 'gift_received'
  | 'shared_expense'
  | 'purchase'
  | 'refund'
  | 'investment'
  | 'card_payment'
  | 'fee'
  | 'unclassified';
export type TxnSource =
  | 'manual'
  | 'notification'
  | 'csv_import'
  | 'pdf_import'
  | 'sms'
  | 'email'
  | 'receipt';
export type AppSource =
  | 'phonepe'
  | 'gpay'
  | 'paytm'
  | 'bank'
  | 'cash'
  | 'other';
export type AccountType = 'bank' | 'wallet' | 'cash' | 'credit_card';
export type ObligationDirection = 'receivable' | 'payable';
export type ObligationState = 'open' | 'settled' | 'written_off' | 'disputed';
export type BudgetPeriod = 'monthly' | 'weekly';
export type AliasType = 'upi_id' | 'name' | 'phone' | 'account';
export type ErrorCode =
  | 'not_found'
  | 'validation_error'
  | 'unauthorized'
  | 'forbidden'
  | 'conflict'
  | 'bad_request'
  // auth
  | 'email_taken'
  | 'email_not_verified'
  | 'invalid_credentials'
  | 'invalid_code'
  | 'rate_limited'
  | 'email_send_failed'
  // Phase 1B: sign-in ways, phone codes, recent auth, phones
  | 'reauth_required'
  | 'identity_in_use'
  | 'last_identity'
  | 'not_verified'
  | 'invalid_phone'
  | 'phone_not_configured'
  | 'sms_send_failed'
  | 'second_factor_required'
  | 'challenge_expired'
  | 'no_email'
  | 'no_code_target'
  | 'device_revoked'
  | 'device_not_authorized'
  | 'capture_bound_elsewhere'
  | 'capture_owner_mismatch'
  // accuracy & privacy
  | 'payload_too_large'
  | 'gone'
  | 'pdf_password_required'
  // receipts & voice notes
  | 'quota_exceeded'
  | 'needs_tap'
  | 'file_too_large'
  | 'unsupported_media_type';

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; details?: unknown };
}

export interface Profile {
  locale: string;
  timezone: string;
  display_name: string | null;
  preferences: Record<string, unknown>;
}

export interface Me {
  user_id: UUID;
  email: string | null;
  profile: Profile;
}

export interface Account {
  id: UUID;
  type: AccountType;
  label: string;
  masked_number: string | null;
  currency: string;
  opening_balance_paise: number;
  /** User-entered balance (credit card: amount owed). D17 */
  current_balance_paise?: number | null;
  balance_as_of?: string | null;
  created_at: ISODateTime;
  // Phase 1A: bank accounts found from bank SMS / alerts
  bank_code?: string | null;
  /** Display name of the bank, e.g. "Union Bank of India". */
  bank_name?: string | null;
  /** Last digits only, e.g. "8266". */
  masked_suffix?: string | null;
  nickname?: string | null;
  tracking_enabled?: boolean;
  last_txn_at?: ISODateTime | null;
  /** Balance as reported in the last bank SMS (not a live balance). */
  reported_balance_paise?: number | null;
  reported_balance_at?: ISODateTime | null;
  /** Missing = confirmed (older servers / manual accounts). */
  confirmation_state?: AccountConfirmationState;
  /** 'new' = ask the user once; 'later' = they chose "Decide later". */
  prompt_state?: 'new' | 'later' | null;
  source_device?: string | null;
  detected_at?: ISODateTime | null;
}

export type AccountConfirmationState = 'confirmed' | 'pending' | 'rejected';
export type AccountDecision = 'confirm' | 'reject' | 'later';

/** Where one payment record came from (bank SMS, PhonePe alert, statement line...). */
export interface TxnSourceInfo {
  id: UUID;
  source: TxnSource;
  app_source: AppSource | null;
  reference: string | null;
  package_name?: string | null;
  sender_header?: string | null;
  created_at: ISODateTime;
}

/** A captured bank message whose direction (in / out) we could not read. */
export interface UnsureEvent {
  id: UUID;
  occurred_at: ISODateTime;
  amount_paise: number;
  bank_name: string | null;
  account_suffix: string | null;
  counterparty_raw: string | null;
  reference: string | null;
  sender_header: string | null;
  created_at: ISODateTime;
}

export interface Category {
  id: UUID;
  name: string;
  icon: string | null;
  color: string | null;
  is_system: boolean;
}

export interface Alias {
  id: UUID;
  alias_type: AliasType;
  value: string;
  confirmed: boolean;
}

export interface Person {
  id: UUID;
  display_name: string;
  contact_ref: string | null;
  note: string | null;
  aliases: Alias[];
  created_at: ISODateTime;
}

export interface Split {
  id: UUID;
  category_id: UUID;
  amount_paise: number;
  note: string | null;
}

export interface Transaction {
  id: UUID;
  account_id: UUID | null;
  person_id: UUID | null;
  person_name: string | null;
  amount_paise: number;
  currency: string;
  direction: Direction;
  kind: TxnKind;
  status: TxnStatus;
  occurred_at: ISODateTime;
  reference: string | null;
  counterparty_raw: string | null;
  note: string | null;
  source_memo: string | null;
  category_id: UUID | null;
  category_name: string | null;
  tags: string[];
  source: TxnSource;
  app_source: AppSource | null;
  needs_review: boolean;
  merged_into_id: UUID | null;
  splits: Split[];
  created_at: ISODateTime;
  updated_at: ISODateTime;
  /** Offline idempotency key (set when created from the offline queue). */
  client_id?: string | null;
  /** Non-fatal notes from the last edit (e.g. a manual settlement that was removed). */
  warnings?: string[];
  /** Client-only: queued offline and not yet on the server. */
  pending_sync?: boolean;
  upi_id?: string | null;
  channel?: string | null;
  /** Phase 2: what the payment was for. */
  purpose?: string | null;
  /** Every record this payment was joined from (bank SMS + app alert + statement). */
  sources?: TxnSourceInfo[];
}

/** One payment with a person, from the person timeline (every app and bank merged into one row). */
export interface PersonTimelineRow extends Transaction {
  /** Every app / bank that reported it: ["PhonePe", "Union ••8266"]. */
  source_labels: string[];
  account_label: string | null;
}

export interface PersonMonthTotal {
  /** IST 'YYYY-MM'. */
  month: string;
  got_paise: number;
  paid_paise: number;
  count: number;
}

export interface PersonTimeline {
  items: PersonTimelineRow[];
  total: number;
  limit: number;
  offset: number;
  next_cursor: string | null;
  totals: {
    got_paise: number;
    paid_paise: number;
    net_paise: number;
    count: number;
  };
  months: PersonMonthTotal[];
}

export interface PersonTimelineParams {
  from?: string;
  to?: string;
  direction?: 'in' | 'out';
  q?: string;
  cursor?: string | null;
  limit?: number;
}

export interface Obligation {
  id: UUID;
  person_id: UUID;
  person_name: string;
  direction: ObligationDirection;
  principal_paise: number;
  allocated_paise: number;
  outstanding_paise: number;
  due_date: string | null;
  state: ObligationState;
  note: string | null;
  origin_transaction_id: UUID | null;
  created_at: ISODateTime;
  /** The other person's answer via a settlement share link. */
  counterparty_status?: 'confirmed' | 'disputed' | null;
  counterparty_note?: string | null;
  /** Phase 2: plain-word group on Money to receive / pay. */
  category?: string | null;
  is_overdue?: boolean;
}

export interface KindTotal {
  kind: TxnKind;
  direction: Direction;
  total_paise: number;
  count: number;
}

export interface PersonSummary {
  person: Person;
  total_sent_paise: number;
  total_received_paise: number;
  net_outgoing_paise: number;
  transaction_count: number;
  receivable_outstanding_paise: number;
  payable_outstanding_paise: number;
  unclassified_count: number;
  unclassified_paise: number;
  by_kind: KindTotal[];
  obligations: Obligation[];
}

export interface Dashboard {
  period: { from: string; to: string };
  income_paise: number;
  expense_paise: number;
  cash_flow_paise: number;
  budget_total_paise: number | null;
  budget_spent_paise: number;
  budget_remaining_paise: number | null;
  receivable_paise: number;
  payable_paise: number;
  top_categories: {
    category_id: UUID | null;
    name: string;
    total_paise: number;
  }[];
  recent: Transaction[];
  review_count: number;
  last_sync_at: ISODateTime | null;
  daily_spend: { date: string; total_paise: number }[];
}

export type ReportGroupBy = 'category' | 'merchant' | 'day' | 'week' | 'month';

export interface Report {
  from: string;
  to: string;
  income_paise: number;
  expense_paise: number;
  rows: { key: string; label: string; total_paise: number; count: number }[];
}

export interface Budget {
  id: UUID;
  name: string;
  period: BudgetPeriod;
  category_id: UUID | null;
  category_name: string | null;
  limit_paise: number;
  spent_paise: number;
  alert_percent: number;
  /** D16 rollover: unused amount of the previous period carries over. */
  rollover?: boolean;
  carried_over_paise?: number;
  effective_limit_paise?: number;
  created_at: ISODateTime;
}

export interface Goal {
  id: UUID;
  name: string;
  target_paise: number;
  saved_paise: number;
  target_date: string | null;
  goal_type?: GoalType;
  monthly_contribution_paise?: number | null;
  created_at: ISODateTime;
}

export interface SafeToSpend {
  available_paise: number;
  essentials_paise: number;
  obligations_paise: number;
  savings_paise: number;
  buffer_paise: number;
  remaining_days: number;
  safe_daily_paise: number;
  assumptions: string[];
}

export type Cadence = 'monthly' | 'weekly' | 'yearly';

export interface Recurring {
  id: UUID;
  name: string;
  amount_paise: number;
  cadence: Cadence;
  next_due: string;
  category_id: UUID | null;
  active: boolean;
  type?: RecurringType;
  principal_paise?: number | null;
  tenure_months?: number | null;
  start_date?: string | null;
  counterparty_key?: string | null;
}

export type RefundState = 'expected' | 'received' | 'partial' | 'lost';

export interface Refund {
  id: UUID;
  original_transaction_id: UUID;
  expected_paise: number;
  matched_transaction_id: UUID | null;
  state: RefundState;
  note: string;
}

export interface DuplicateCandidate {
  a: Transaction;
  b: Transaction;
  reason: string;
}

export interface ReviewInbox {
  missing_purpose: Transaction[];
  uncertain_person: Transaction[];
  duplicate_candidates: DuplicateCandidate[];
  unmatched_refunds: Refund[];
  pending_too_long: Transaction[];
}

export interface ImportRowData {
  occurred_at: string | null;
  amount_paise: number | null;
  direction: Direction | null;
  counterparty_raw: string | null;
  reference: string | null;
  note: string | null;
}

export interface ImportRow {
  row_number: number;
  data: ImportRowData;
  error: string | null;
  duplicate_of_id: UUID | null;
}

export interface ImportJob {
  id: UUID;
  filename: string;
  status: 'preview' | 'confirmed' | 'failed';
  row_count: number;
  error_count: number;
  duplicate_count: number;
  created_at: ISODateTime;
  rows: ImportRow[];
  error_message?: string | null;
  source_type?: 'csv' | 'pdf';
  account_id?: UUID | null;
}

export interface ImportMapping {
  date?: string;
  amount?: string;
  debit?: string;
  credit?: string;
  description?: string;
  reference?: string;
}

export interface EventIn {
  event_key: string;
  source: 'notification' | 'sms' | 'email' | 'receipt';
  app_source: AppSource;
  package_name?: string;
  sender_header?: string | null;
  /** null only for a review item (an alert about a payment with no amount). */
  amount_paise: number | null;
  /** Too thin to read: kept for a look, never a transaction on its own. */
  review_only?: boolean;
  /** 'unknown' only for bank SMS without clear in/out words (kept for a look). */
  direction: Direction | 'unknown';
  counterparty_raw?: string | null;
  upi_id?: string | null;
  reference?: string | null;
  bank_code?: string | null;
  bank_name?: string | null;
  account_suffix?: string | null;
  balance_paise?: number | null;
  txn_at?: ISODateTime | null;
  occurred_at: ISODateTime;
  status?: TxnStatus;
  channel?: string | null;
  kind_hint?: string | null;
  device?: string | null;
  parser_version: string;
  /** typed/spoken on the notification before upload (max 100 chars) */
  purpose?: string;
  /** "Who was it?" given on the notification before upload (name; phone from the contact picker) */
  person_name?: string;
  person_phone?: string;
}

export interface EventBatchResult {
  accepted: number;
  duplicates: number;
  transactions: Transaction[];
  needs_review?: number;
  skipped?: number;
  new_accounts?: number;
}

export type ConsentScope = 'notification_capture' | 'analytics' | 'ai';

export interface Consent {
  scope: ConsentScope;
  granted: boolean;
  version: string;
  created_at?: ISODateTime;
}

export type SupportType = 'missing_payment' | 'bug' | 'feedback' | 'other';

// ---------- Request bodies ----------

export interface TransactionCreate {
  amount_paise: number;
  direction: Direction;
  kind?: TxnKind;
  status?: TxnStatus;
  occurred_at: ISODateTime;
  account_id?: UUID | null;
  person_id?: UUID | null;
  person_name?: string | null;
  note?: string | null;
  category_id?: UUID | null;
  tags?: string[];
  reference?: string | null;
  app_source?: AppSource | null;
  /** Idempotency key: a retried create with the same client_id returns the original. */
  client_id?: string;
}

export type TransactionPatch = Partial<
  Pick<
    Transaction,
    | 'amount_paise'
    | 'direction'
    | 'kind'
    | 'status'
    | 'occurred_at'
    | 'account_id'
    | 'person_id'
    | 'person_name'
    | 'note'
    | 'category_id'
    | 'tags'
    | 'reference'
    | 'app_source'
    | 'needs_review'
  >
>;

export interface TransactionFilters {
  q?: string;
  person_id?: UUID;
  category_id?: UUID;
  kind?: TxnKind;
  direction?: Direction;
  status?: TxnStatus;
  source?: TxnSource;
  app_source?: AppSource;
  from?: string;
  to?: string;
  min_paise?: number;
  max_paise?: number;
  needs_review?: boolean;
  limit?: number;
  offset?: number;
}

export interface AccountCreate {
  type: AccountType;
  label: string;
  masked_number?: string | null;
  opening_balance_paise?: number;
}

/** PATCH /accounts/{id}: any create field plus the Phase 1A bank-account fields. */
export interface AccountPatch extends Partial<AccountCreate> {
  current_balance_paise?: number | null;
  balance_as_of?: string | null;
  nickname?: string | null;
  tracking_enabled?: boolean;
  bank_code?: string | null;
  masked_suffix?: string | null;
}

export interface PersonCreate {
  display_name: string;
  contact_ref?: string | null;
  note?: string | null;
}

export interface ObligationCreate {
  person_id: UUID;
  direction: ObligationDirection;
  principal_paise: number;
  due_date?: string | null;
  note?: string | null;
  origin_transaction_id?: UUID | null;
  category?: string | null;
}

export interface ObligationPatch {
  state?: ObligationState;
  due_date?: string | null;
  note?: string | null;
}

export interface BudgetCreate {
  name: string;
  period: BudgetPeriod;
  category_id?: UUID | null;
  limit_paise: number;
  alert_percent?: number;
  rollover?: boolean;
}

export interface GoalCreate {
  name: string;
  target_paise: number;
  target_date?: string | null;
  goal_type?: GoalType;
  monthly_contribution_paise?: number | null;
}

export interface RecurringCreate {
  name: string;
  amount_paise: number;
  cadence: Cadence;
  next_due: string;
  category_id?: UUID | null;
  active?: boolean;
  type?: RecurringType;
  principal_paise?: number | null;
  tenure_months?: number | null;
  start_date?: string | null;
}

export interface RefundCreate {
  original_transaction_id: UUID;
  expected_paise: number;
  note?: string;
}

export interface ExportRequest {
  type: 'person' | 'transactions';
  person_id?: UUID;
  from?: string;
  to?: string;
  format: 'csv';
}

export interface SafeToSpendParams {
  available_paise: number;
  essentials_paise: number;
  savings_paise: number;
  buffer_paise: number;
}

// ---------- AI assistant ("Ask Money Bin", Google Gemini) ----------
export type AiCitationType = 'transaction' | 'person' | 'summary';

export interface AiCitation {
  type: AiCitationType;
  id?: UUID;
  label: string;
  amount_paise?: number;
}

export interface AiAnswer {
  conversation_id: UUID;
  message_id: UUID;
  answer: string;
  citations: AiCitation[];
  tools_used: string[];
  disclaimer: string;
  created_at: ISODateTime;
}

export interface AiMessage {
  id: UUID;
  conversation_id: UUID;
  role: 'user' | 'assistant';
  content: string;
  citations: AiCitation[];
  tools_used: string[];
  created_at: ISODateTime;
}

export interface AiSuggestions {
  items: string[];
  consent_granted: boolean;
  /** false when the server has no AI key configured */
  available: boolean;
}

export type AiInsightKind =
  | 'spend_change'
  | 'top_category'
  | 'upcoming_dues'
  | 'owed_to_you'
  | 'missing_purpose';

export interface AiInsight {
  id: string;
  kind: AiInsightKind;
  title: string;
  body: string;
  amount_paise?: number | null;
  tone: 'positive' | 'neutral' | 'warning';
  action?: {
    type: 'reports' | 'category' | 'plan' | 'person' | 'review';
    id?: string | null;
  } | null;
}
export * from './planningTypes';
