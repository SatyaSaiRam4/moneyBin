/**
 * Phase 2 — people, "needs your answer", Money to receive / pay, repayment matching and the
 * Notification Centre. See the "Phase 2" section of Backend/API_CONTRACT.md. Money is integer paise.
 */
import type {
  Obligation,
  ObligationDirection,
  Person,
  PersonSummary,
  Transaction,
  UUID,
} from './types';

export type IdentityKind = 'upi_id' | 'bank_account' | 'phone' | 'name_alias';

export interface PersonIdentity {
  id: UUID;
  kind: IdentityKind;
  value: string;
  bank_code: string | null;
  confirmed_at: string;
  source: string;
}

export const IDENTITY_KINDS: IdentityKind[] = [
  'upi_id',
  'bank_account',
  'phone',
  'name_alias',
];

export type ObligationCategory =
  | 'friend'
  | 'family'
  | 'business'
  | 'refund'
  | 'personal_loan'
  | 'shared_expense'
  | 'rent'
  | 'emi'
  | 'subscription'
  | 'card_bill'
  | 'electricity'
  | 'internet'
  | 'group_expense'
  | 'other';

export const RECEIVE_CATEGORIES: ObligationCategory[] = [
  'friend',
  'family',
  'business',
  'refund',
  'personal_loan',
  'shared_expense',
  'other',
];
export const PAY_CATEGORIES: ObligationCategory[] = [
  'personal_loan',
  'rent',
  'emi',
  'subscription',
  'card_bill',
  'electricity',
  'internet',
  'group_expense',
  'other',
];

export type QuestionKind = 'who' | 'purpose' | 'direction';

export interface SimilarPerson {
  person_id: UUID;
  display_name: string;
  score: number;
}

export interface Question {
  id: UUID;
  kind: QuestionKind;
  state: 'pending' | 'answered' | 'skipped';
  transaction_id: UUID | null;
  source_event_id: UUID | null;
  created_at: string;
  reminders_sent: number;
  transaction: Transaction | null;
  event: {
    amount_paise: number | null;
    counterparty_raw: string | null;
    occurred_at: string | null;
    reference: string | null;
  } | null;
  suggestions: SimilarPerson[];
  purposes: string[];
  /** 1-based place in the review queue (queue endpoint only). */
  position?: number;
}

export interface QuestionAnswer {
  person_id?: UUID;
  new_person_name?: string;
  purpose?: string;
  direction?: 'in' | 'out';
  bank_account?: { bank_code?: string; suffix: string };
  /** Always send it: the answer is refused if the question belongs to another payment. */
  transaction_id?: UUID | null;
}

export interface QuestionResult {
  question: Question;
  result: Record<string, unknown>;
  already_answered: boolean;
}

export type NotificationType =
  | 'incoming_transaction'
  | 'outgoing_transaction'
  | 'unknown_counterparty'
  | 'missing_purpose'
  | 'new_bank_account'
  | 'possible_repayment'
  | 'collection_reminder'
  | 'upcoming_payment'
  | 'overdue_payment'
  | 'emi_reminder'
  | 'subscription_reminder'
  | 'bill_reminder'
  | 'group_suggestion'
  | 'group_repayment'
  | 'budget_alert'
  | 'goal_update'
  | 'tracking_problem'
  | 'sync_problem'
  | 'security_alert';

export const NOTIFICATION_TYPES: NotificationType[] = [
  'incoming_transaction',
  'outgoing_transaction',
  'unknown_counterparty',
  'missing_purpose',
  'new_bank_account',
  'possible_repayment',
  'collection_reminder',
  'upcoming_payment',
  'overdue_payment',
  'emi_reminder',
  'subscription_reminder',
  'bill_reminder',
  'group_suggestion',
  'group_repayment',
  'budget_alert',
  'goal_update',
  'tracking_problem',
  'sync_problem',
  'security_alert',
];

export interface AppNotification {
  id: UUID;
  type: NotificationType;
  title_key: string;
  body_key: string;
  params: Record<string, unknown>;
  entity_type: string | null;
  entity_id: UUID | null;
  action_state: 'none' | 'needed' | 'done' | 'rejected';
  created_at: string;
  read_at: string | null;
  resolved_at: string | null;
  /** moneytrack://maya?context=<id> */
  maya_link: string;
}

export interface NotificationList {
  items: AppNotification[];
  unread_count: number;
}

export interface NotificationPrefs {
  types: Record<NotificationType, boolean>;
  purpose_reminder_limit: number;
}

export interface MoneyListItem extends Obligation {
  category: ObligationCategory | null;
  is_overdue: boolean;
  reason: string | null;
  expected_date: string | null;
  received_paise: number;
  remaining_paise: number;
  status: 'open' | 'overdue' | 'completed' | 'disputed' | 'written_off';
  repayment_count: number;
}

export interface MoneyList {
  items: MoneyListItem[];
  total_outstanding_paise: number;
  overdue_paise: number;
  count: number;
}

export interface MoneyReceive extends MoneyList {
  refunds: {
    id: UUID;
    expected_paise: number;
    state: string;
    note: string | null;
    merchant: string | null;
    original_transaction_id: UUID;
  }[];
}

export interface MoneyPay extends MoneyList {
  regular_due_soon: {
    id: UUID;
    name: string;
    type: string;
    amount_paise: number;
    next_due: string;
    overdue: boolean;
  }[];
  regular_due_soon_paise: number;
}

export interface RepaymentSuggestion {
  id: UUID;
  state: 'suggested' | 'confirmed' | 'rejected' | 'undone';
  amount_paise: number;
  created_at: string;
  resolved_at: string | null;
  transaction: Transaction | null;
  obligation: Obligation | null;
  person_name: string | null;
}

export interface RepaymentRow {
  allocation_id: UUID;
  transaction_id: UUID;
  amount_paise: number;
  occurred_at: string;
  direction: 'in' | 'out';
  match_id: UUID | null;
  manual: boolean;
  obligation_id?: UUID;
}

export interface ObligationRepayments {
  obligation: Obligation;
  items: RepaymentRow[];
  remaining_paise: number;
}

export interface PersonProfile {
  summary: PersonSummary;
  identities: PersonIdentity[];
  payment_apps: { app_source: string; count: number; last_at: string | null }[];
  bank_accounts: PersonIdentity[];
  group_expenses: {
    group_id: UUID;
    group_name: string;
    expense_count: number;
    paid_paise: number;
    owed_paise: number;
  }[];
  repayment_history: RepaymentRow[];
  purposes: { purpose: string; count: number; total_paise: number }[];
}

export type NotificationActionBody =
  | { action: 'confirm' | 'reject' | 'skip' | 'dismiss' }
  | ({ action: 'answer' } & QuestionAnswer);

export interface PeopleApi {
  // identities & profile
  listIdentities(personId: UUID): Promise<PersonIdentity[]>;
  addIdentity(
    personId: UUID,
    body: { kind: IdentityKind; value: string; bank_code?: string },
  ): Promise<PersonIdentity>;
  removeIdentity(personId: UUID, identityId: UUID): Promise<void>;
  similarPersons(personId: UUID): Promise<SimilarPerson[]>;
  getPersonProfile(
    personId: UUID,
    range?: { from?: string; to?: string },
  ): Promise<PersonProfile>;
  // questions ("Needs your answer")
  listQuestions(kind?: QuestionKind): Promise<Question[]>;
  getQuestionQueue(): Promise<Question[]>;
  answerQuestion(id: UUID, body: QuestionAnswer): Promise<QuestionResult>;
  skipQuestion(id: UUID): Promise<void>;
  // Money to receive / pay
  getMoneyToReceive(opts?: {
    category?: ObligationCategory;
    status?: 'active' | 'completed' | 'all';
  }): Promise<MoneyReceive>;
  getMoneyToPay(opts?: {
    category?: ObligationCategory;
    status?: 'active' | 'completed' | 'all';
  }): Promise<MoneyPay>;
  createMoneyItem(body: {
    person_id: UUID;
    direction: ObligationDirection;
    principal_paise: number;
    category?: ObligationCategory | null;
    note?: string | null;
    due_date?: string | null;
  }): Promise<Obligation>;
  getObligationRepayments(id: UUID): Promise<ObligationRepayments>;
  // repayment matching
  listRepaymentSuggestions(): Promise<RepaymentSuggestion[]>;
  confirmRepayment(
    id: UUID,
    amount_paise?: number,
  ): Promise<RepaymentSuggestion>;
  rejectRepayment(id: UUID): Promise<RepaymentSuggestion>;
  undoRepayment(id: UUID): Promise<RepaymentSuggestion>;
  // Notification Centre
  listNotifications(opts?: { unread?: boolean }): Promise<NotificationList>;
  getUnreadCount(): Promise<number>;
  checkNotifications(): Promise<{ created: number; unread_count: number }>;
  markNotificationRead(id: UUID): Promise<AppNotification>;
  markAllNotificationsRead(): Promise<void>;
  notificationAction(
    id: UUID,
    body: NotificationActionBody,
  ): Promise<{ notification: AppNotification }>;
  getNotificationPrefs(): Promise<NotificationPrefs>;
  setNotificationPrefs(body: {
    types?: Partial<Record<NotificationType, boolean>>;
    purpose_reminder_limit?: number;
  }): Promise<NotificationPrefs>;
}

export type { Person };
