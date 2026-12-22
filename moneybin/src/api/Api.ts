import type { BanksApi } from './bankTypes';
import type { ReportsApi } from './reportsApi';
import type { MayaApi } from './mayaTypes';
import type { QuickPayApi } from './quickpayTypes';
import type {
  Account,
  AiAnswer,
  AiInsight,
  AiMessage,
  AiSuggestions,
  AccountCreate,
  AccountPatch,
  Alias,
  AliasType,
  Budget,
  BudgetCreate,
  Category,
  Consent,
  Dashboard,
  EventBatchResult,
  EventIn,
  ExportRequest,
  Goal,
  GoalCreate,
  ImportJob,
  ImportMapping,
  Me,
  Obligation,
  ObligationCreate,
  ObligationPatch,
  ObligationState,
  Page,
  PersonTimeline,
  PersonTimelineParams,
  Person,
  PersonCreate,
  PersonSummary,
  Profile,
  Recurring,
  RecurringCreate,
  Refund,
  RefundCreate,
  Report,
  ReportGroupBy,
  ReviewInbox,
  SafeToSpend,
  SafeToSpendParams,
  SupportType,
  Transaction,
  TransactionCreate,
  TransactionFilters,
  TransactionPatch,
  UUID,
} from './types';
import type { GroupsApi } from './groups/GroupsApi';
import type { PlanningApi } from './planningApi';
import type { AccuracyApi } from './accuracyTypes';
import type { AttachmentsApi } from './attachmentTypes';
import type { CaptureApi } from './captureTypes';
import type { PeopleApi } from './peopleTypes';
import type {
  Device,
  DeviceRegister,
  DevicesApi,
  EventsMeta,
} from './deviceTypes';

/** A file chosen with the system picker (see src/native/documentPicker.ts). */
export interface ImportFileInput {
  uri: string;
  name: string;
  mimeType: string;
}

/**
 * The single data interface used by every screen. Implemented by
 * `realApi` (HTTP, src/api/realApi.ts) and `mockApi` (in-memory demo mode,
 * src/api/mock/mockApi.ts).
 */
export interface Api extends PlanningApi {
  readonly mode: 'real' | 'demo';

  // me
  getMe(): Promise<Me>;
  updateMe(patch: Partial<Profile>): Promise<Me>;

  // accounts
  /** Default: confirmed accounts only. include_all adds found (pending) and "not mine" ones. */
  listAccounts(opts?: { include_all?: boolean }): Promise<Account[]>;
  createAccount(body: AccountCreate): Promise<Account>;
  updateAccount(id: UUID, patch: AccountPatch): Promise<Account>;
  deleteAccount(id: UUID): Promise<void>;

  // categories
  listCategories(): Promise<Category[]>;
  createCategory(body: {
    name: string;
    icon?: string | null;
    color?: string | null;
  }): Promise<Category>;

  // transactions
  listTransactions(filters?: TransactionFilters): Promise<Page<Transaction>>;
  getTransaction(id: UUID): Promise<Transaction>;
  createTransaction(body: TransactionCreate): Promise<Transaction>;
  updateTransaction(id: UUID, patch: TransactionPatch): Promise<Transaction>;
  deleteTransaction(id: UUID): Promise<void>;
  setSplits(
    id: UUID,
    splits: { category_id: UUID; amount_paise: number; note?: string | null }[],
  ): Promise<Transaction>;
  mergeTransactions(keep_id: UUID, merge_id: UUID): Promise<Transaction>;
  unmergeTransaction(id: UUID): Promise<Transaction>;

  // capture events
  postEvents(events: EventIn[], meta?: EventsMeta): Promise<EventBatchResult>;

  // persons
  listPersons(q?: string): Promise<Person[]>;
  getPerson(id: UUID): Promise<Person>;
  createPerson(body: PersonCreate): Promise<Person>;
  updatePerson(id: UUID, patch: Partial<PersonCreate>): Promise<Person>;
  deletePerson(id: UUID): Promise<void>;
  addAlias(
    personId: UUID,
    body: { alias_type: AliasType; value: string; confirmed: boolean },
  ): Promise<Alias>;
  mergePersons(personId: UUID, otherId: UUID): Promise<Person>;
  getPersonSummary(
    id: UUID,
    range?: { from?: string; to?: string },
  ): Promise<PersonSummary>;
  listPersonTransactions(
    id: UUID,
    params?: { limit?: number; offset?: number; from?: string; to?: string },
  ): Promise<Page<Transaction>>;
  /** The full history with one person across every app and bank, with month totals. */
  getPersonTimeline(
    id: UUID,
    params?: PersonTimelineParams,
  ): Promise<PersonTimeline>;

  // obligations
  listObligations(filter?: {
    person_id?: UUID;
    state?: ObligationState;
  }): Promise<Obligation[]>;
  createObligation(body: ObligationCreate): Promise<Obligation>;
  updateObligation(id: UUID, patch: ObligationPatch): Promise<Obligation>;
  addSettlement(
    id: UUID,
    body: { transaction_id: UUID; amount_paise: number },
  ): Promise<Obligation>;

  // imports
  createImport(
    csvText: string,
    mapping?: ImportMapping,
    opts?: { account_id?: UUID },
  ): Promise<ImportJob>;
  getImport(id: UUID): Promise<ImportJob>;
  confirmImport(id: UUID, skip_rows: number[]): Promise<ImportJob>;
  /** Upload a picked statement file (PDF/CSV). Optional: demo mode doesn't implement it. */
  createImportFile?(
    file: ImportFileInput,
    opts?: { password?: string; mapping?: ImportMapping },
  ): Promise<ImportJob>;

  // insights
  getReconciliation(): Promise<ReviewInbox>;
  getDashboard(month: string): Promise<Dashboard>;
  getReport(params: {
    from: string;
    to: string;
    group_by: ReportGroupBy;
  }): Promise<Report>;

  // planning
  listBudgets(): Promise<Budget[]>;
  createBudget(body: BudgetCreate): Promise<Budget>;
  updateBudget(id: UUID, patch: Partial<BudgetCreate>): Promise<Budget>;
  deleteBudget(id: UUID): Promise<void>;
  listGoals(): Promise<Goal[]>;
  createGoal(body: GoalCreate): Promise<Goal>;
  updateGoal(id: UUID, patch: Partial<GoalCreate>): Promise<Goal>;
  deleteGoal(id: UUID): Promise<void>;
  contributeGoal(id: UUID, amount_paise: number): Promise<Goal>;
  getSafeToSpend(params: SafeToSpendParams): Promise<SafeToSpend>;
  listRefunds(): Promise<Refund[]>;
  createRefund(body: RefundCreate): Promise<Refund>;
  updateRefund(id: UUID, patch: Partial<Refund>): Promise<Refund>;
  listRecurring(): Promise<Recurring[]>;
  createRecurring(body: RecurringCreate): Promise<Recurring>;
  updateRecurring(
    id: UUID,
    patch: Partial<RecurringCreate>,
  ): Promise<Recurring>;
  deleteRecurring(id: UUID): Promise<void>;

  // misc
  exportData(body: ExportRequest): Promise<string>;
  listConsents(): Promise<Consent[]>;
  setConsent(body: Consent): Promise<Consent>;
  /** Register this phone ("Your phones"); returns the device (undefined from very old servers). */
  registerDevice(body: DeviceRegister): Promise<Device | undefined>;
  postSupport(body: {
    type: SupportType;
    message: string;
    transaction_id?: UUID;
  }): Promise<void>;
  deleteMyAccount(): Promise<{ status: string }>;

  // AI assistant (Google Gemini; needs consent scope 'ai' for askAi)
  askAi(question: string, conversationId?: UUID): Promise<AiAnswer>;
  getAiHistory(conversationId?: UUID): Promise<AiMessage[]>;
  clearAiHistory(): Promise<{ deleted: number }>;
  getAiSuggestions(): Promise<AiSuggestions>;
  getAiInsights(): Promise<AiInsight[]>;
  // groups, shared expenses, household (E01-E07, B12)
  readonly groups: GroupsApi;
}

/** Accuracy, data-integrity & privacy methods (src/api/accuracyTypes.ts) are part of Api. */
 
export interface Api extends AccuracyApi {}
/** Financial Reports: savings, where my money went, download (src/api/reportsApi.ts). */
// eslint-disable-next-line @typescript-eslint/no-empty-interface
export interface Api extends ReportsApi {}

/** Receipts & voice notes (src/api/attachmentTypes.ts) are part of Api. */
 
export interface Api extends AttachmentsApi {}

/** Bank SMS capture: detected accounts, unsure messages, source split (src/api/captureTypes.ts). */
 
export interface Api extends CaptureApi {}
/** Your phones (src/api/deviceTypes.ts) are part of Api. */
 
export interface Api extends DevicesApi {}

/** Bank SMS-alert policies, selected banks, tracking coverage (src/api/bankTypes.ts). */

export interface Api extends BanksApi {}

/** "What was it for?" notes from the phone's notification / Maya card (src/api/quickpayTypes.ts). */
 
export interface Api extends QuickPayApi {}
/** Maya, the voice assistant (src/api/mayaTypes.ts), is part of Api. */
 
export interface Api extends MayaApi {}
/** People, questions, Money to receive / pay, repayment matching, Notification Centre (src/api/peopleTypes.ts). */
 
export interface Api extends PeopleApi {}
