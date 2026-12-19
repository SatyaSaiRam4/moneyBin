import type { AppSource, UUID } from './types';

/** Financial Reports (Savings / Where my money went / download). See Backend/API_CONTRACT.md. */

/** 'all' = every account, 'cash' = cash, otherwise one account id. */
export type AccountFilter = 'all' | 'cash' | UUID;
export type SpendGroup = 'category' | 'person' | 'bank' | 'app';

export interface ReportQuery {
  from: string;
  to: string;
  account_id?: AccountFilter;
}

export interface SavingsMonth {
  month: string; // YYYY-MM
  income_paise: number;
  expense_paise: number;
}

export interface SavingsReport {
  from: string;
  to: string;
  income_paise: number;
  expense_paise: number;
  left_over_paise: number;
  /** null when no money came in. */
  savings_percent: number | null;
  months: SavingsMonth[];
  /** Money still to be received (open loans you gave). */
  expected_paise: number;
  /** As reported in a bank message, never live. */
  bank_balances: {
    account_id: UUID;
    label: string;
    balance_paise: number | null;
    as_of: string | null;
  }[];
}

export interface SpendRow {
  key: string;
  label: string;
  total_paise: number;
  count: number;
  percent: number;
}

export interface SpendingReport {
  from: string;
  to: string;
  group_by: SpendGroup;
  income_paise: number;
  expense_paise: number;
  rows: SpendRow[];
  previous: { from: string; to: string; expense_paise: number };
  biggest: { id: UUID; label: string; amount_paise: number; date: string }[];
}

export type ReportScope = 'all' | 'person' | 'account' | 'app';

export interface ReportExportRequest {
  from?: string;
  to?: string;
  scope: ReportScope;
  scope_id?: string;
  format: 'csv' | 'pdf';
}

export interface ReportExportLink {
  token: string;
  /** Empty in demo mode (nothing to download). */
  path: string;
  expires_at: string;
  filename: string;
  content_type: string;
  note: string;
  count: number;
  includes: string[];
}

export type { AppSource };

export interface ReportsApi {
  getSavingsReport(q: ReportQuery): Promise<SavingsReport>;
  getSpendingReport(q: ReportQuery & { group_by: SpendGroup }): Promise<SpendingReport>;
  createReportExport(body: ReportExportRequest): Promise<ReportExportLink>;
}
