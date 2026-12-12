/**
 * Accuracy, data-integrity and privacy shapes ("Accuracy, data integrity & privacy"
 * section of Backend/API_CONTRACT.md). Money in integer paise, snake_case.
 */
import type {
  AccountType,
  ImportJob,
  ImportRowData,
  ISODateTime,
  Transaction,
  TxnKind,
  UUID,
} from './types';

// ---------------- A09 statement reconciliation ----------------
export interface StatementSummary {
  statement_rows: number;
  matched: number;
  missing_in_app: number;
  missing_in_statement: number;
  amount_mismatches: number;
  statement_in_paise: number;
  statement_out_paise: number;
  app_in_paise: number;
  app_out_paise: number;
}

export interface StatementReconciliation {
  import_id: UUID;
  filename: string;
  status: 'preview' | 'confirmed' | 'failed';
  account_id: UUID | null;
  created_at: ISODateTime;
  period: { from: string; to: string } | null;
  summary: StatementSummary;
  matched: { row_number: number; transaction_id: UUID }[];
  missing_in_app: { row_number: number; data: ImportRowData }[];
  missing_in_statement: Transaction[];
  amount_mismatches: {
    row_number: number;
    data: ImportRowData;
    transaction: Transaction;
    difference_paise: number;
  }[];
  created_count?: number;
}

export interface StatementReconciliationItem {
  import_id: UUID;
  filename: string;
  status: string;
  account_id: UUID | null;
  created_at: ISODateTime;
  period: { from: string; to: string } | null;
  summary: StatementSummary;
  gap_count: number;
}

// ---------------- A17 transfers ----------------
export type TransferRule =
  | 'pair'
  | 'own_account'
  | 'wallet_topup'
  | 'card_bill';
export type TransferKind = Extract<TxnKind, 'self_transfer' | 'card_payment'>;

export interface TransferSuggestion {
  id: string;
  rule: TransferRule;
  suggested_kind: TransferKind;
  reason: string;
  confidence: 'high' | 'medium';
  transactions: Transaction[];
}

// ---------------- A18 health ----------------
export type HealthKey =
  | 'duplicates'
  | 'reconciliation_gaps'
  | 'unknown_person'
  | 'uncategorized'
  | 'missing_notes'
  | 'unmatched_refunds'
  | 'transfer_suggestions'
  | 'pending_too_long';

export type HealthTab =
  | 'duplicates'
  | 'statements'
  | 'person'
  | 'missing'
  | 'refunds'
  | 'transfers'
  | 'pending';

export interface HealthItem {
  key: HealthKey;
  label: string;
  count: number;
  penalty: number;
  description: string;
  link: { screen: 'Review'; tab: HealthTab };
}

export interface TransactionHealth {
  score: number;
  grade: 'excellent' | 'good' | 'fair' | 'needs_attention';
  total_transactions: number;
  items: HealthItem[];
  explanation: string[];
  generated_at: ISODateTime;
}

// ---------------- A15 balances ----------------
export interface BalancePoint {
  date: string;
  balance_paise: number;
  in_paise: number;
  out_paise: number;
}

export interface BalanceHistory {
  account_id: UUID;
  label: string;
  type: AccountType;
  opening_balance_paise: number;
  start_balance_paise: number;
  current_balance_paise: number;
  from: string;
  to: string;
  points: BalancePoint[];
  note: string;
}

// ---------------- B05 person merges ----------------
export interface PersonMerge {
  id: UUID;
  kept_person_id: UUID;
  merged_person_id: UUID;
  merged_name: string | null;
  moved_transaction_count: number;
  moved_obligation_count: number;
  alias_count: number;
  created_at: ISODateTime;
  undone_at: ISODateTime | null;
  can_undo: boolean;
}

export interface UnmergeResult {
  kept_person_id: UUID;
  restored_person_id: UUID;
  moved_back_transactions: number;
}

// ---------------- B10 / F06 exports ----------------
export interface ReportOptions {
  hide_notes?: boolean;
  hide_gift_amounts?: boolean;
  from?: string;
  to?: string;
}

export interface ExportLink {
  token: string;
  /** Path on the API host, e.g. /v1/exports/<token> (valid 10 minutes, no sign-in needed). */
  path: string;
  expires_at: ISODateTime;
  filename: string;
  content_type: string;
  includes: string[];
}

export interface RestoreResult {
  status: 'restored';
  counts: Record<string, number>;
}

// ---------------- deletion ----------------
export interface DeletionStatus {
  status: 'none' | 'scheduled' | 'cancelled' | 'deleted';
  scheduled_for: ISODateTime | null;
}

// ---------------- B11 share links ----------------
export interface ShareLink {
  id: UUID;
  person_id: UUID;
  state: 'active' | 'expired' | 'revoked';
  expires_at: ISODateTime;
  created_at: ISODateTime;
  response: 'confirmed' | 'disputed' | null;
  response_note: string | null;
  responded_at: ISODateTime | null;
  /** Only present right after creation. */
  token?: string;
  path?: string;
  url?: string;
}

/** Methods added for accuracy & privacy; merged into the main Api interface. */
export interface AccuracyApi {
  // A09
  getStatementReconciliation(importId: UUID): Promise<StatementReconciliation>;
  addMissingStatementRows(
    importId: UUID,
    rowNumbers: number[],
  ): Promise<StatementReconciliation>;
  listStatementReconciliations(): Promise<StatementReconciliationItem[]>;
  flagTransactions(ids: UUID[]): Promise<{ flagged: number }>;
  // A17
  listTransferSuggestions(): Promise<TransferSuggestion[]>;
  confirmTransfer(ids: UUID[], kind: TransferKind): Promise<Transaction[]>;
  dismissTransfer(ids: UUID[]): Promise<void>;
  // A18
  getTransactionHealth(): Promise<TransactionHealth>;
  // A15
  getBalanceHistory(
    accountId: UUID,
    range?: { from?: string; to?: string },
  ): Promise<BalanceHistory>;
  // B05
  listPersonMerges(personId: UUID): Promise<PersonMerge[]>;
  unmergePerson(personId: UUID, mergeId: UUID): Promise<UnmergeResult>;
  // B10 / F06 / F07
  createPersonReport(personId: UUID, opts: ReportOptions): Promise<ExportLink>;
  createFullExportLink(): Promise<ExportLink>;
  restoreAccount(exportJson: string): Promise<RestoreResult>;
  /** Absolute URL for an export/share path (null in demo mode). */
  absoluteUrl(path: string): string | null;
  // deletion
  getDeletionStatus(): Promise<DeletionStatus>;
  cancelDeletion(): Promise<DeletionStatus>;
  deleteAccountNow(): Promise<{ status: 'deleted' }>;
  // B11
  createShareLink(personId: UUID): Promise<ShareLink>;
  listShareLinks(personId: UUID): Promise<ShareLink[]>;
  revokeShareLink(id: UUID): Promise<void>;
  // A04 PDF statements (file from a document picker: uri + name)
  createStatementImport(
    file: { uri: string; name: string; type?: string },
    opts?: { password?: string; account_id?: UUID },
  ): Promise<ImportJob>;
}
