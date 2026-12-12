/**
 * Types for insights & planning (C05, D04–D18). Mirrors the
 * "Insights & planning" section of Backend/API_CONTRACT.md.
 */
import type { Transaction, UUID, ISODateTime } from './types';

export type RecurringType = 'bill' | 'emi' | 'card_bill' | 'subscription';
export type GoalType = 'savings' | 'emergency' | 'sinking_fund';
export type IncomeMode = 'regular' | 'irregular';
export type PeriodType = 'month' | 'salary_cycle';

export interface DateRange {
  from: string;
  /** exclusive */
  to: string;
}

// C05
export interface CategoryRule {
  id: UUID;
  counterparty_key: string;
  label: string;
  category_id: UUID;
  category_name: string | null;
  confirmations: number;
  last_confirmed_at: ISODateTime;
}

export interface CategorySuggestion {
  transaction_id: UUID;
  category_id: UUID | null;
  category_name: string | null;
  /** 0–1 */
  confidence: number;
  confirmations: number;
  total_confirmations: number;
  counterparty_key: string | null;
  basis: string | null;
}

export interface SuggestedTransaction {
  transaction: Transaction;
  suggestion: CategorySuggestion;
}

// D05
export interface DetectedSalary {
  counterparty_key: string;
  label: string;
  typical_amount_paise: number;
  typical_day: number;
  months_seen: number;
  last_credit_on: string;
  confidence: number;
  note: string;
}

export interface PlanningSettings {
  salary_day: number | null;
  use_salary_cycle: boolean;
  income_mode: IncomeMode;
  emergency_months: number;
  current_period: DateRange;
  period_type: PeriodType;
  detected_salary: DetectedSalary | null;
}

export interface PlanningSettingsPatch {
  salary_day?: number | null;
  use_salary_cycle?: boolean;
  income_mode?: IncomeMode;
  emergency_months?: number;
}

// D07
export interface ForecastDay {
  date: string;
  balance_paise: number;
  spend_paise: number;
  scheduled_paise: number;
  labels: string[];
}

export interface Forecast {
  is_estimate: true;
  period: DateRange;
  period_type: PeriodType;
  starting_balance_paise: number;
  balance_source: 'user_entered' | 'accounts' | 'none';
  needs_balance: boolean;
  avg_daily_spend_paise: number;
  scheduled_out_paise: number;
  scheduled: {
    date: string;
    name: string;
    amount_paise: number;
    source: string;
  }[];
  ending_balance_paise: number;
  lowest_balance_paise: number;
  runout_date: string | null;
  lasts_period: boolean;
  days: ForecastDay[];
  assumptions: string[];
}

// D09
export type LeakVerdict = 'avoidable' | 'fine';

export interface Leak {
  key: string;
  merchant: string;
  reason: 'frequent_small' | 'subscription' | 'marked_avoidable';
  count: number;
  per_month_count: number;
  avg_amount_paise: number;
  monthly_cost_paise: number;
  yearly_cost_paise: number;
  last_at: ISODateTime | null;
  verdict: LeakVerdict | null;
  note: string;
}

export interface LeaksReport {
  window_days: number;
  items: Leak[];
  avoidable_monthly_paise: number;
  avoidable_yearly_paise: number;
  potential_monthly_paise: number;
  potential_yearly_paise: number;
  assumptions: string[];
}

// D10
export interface RecurringSuggestion {
  key: string;
  name: string;
  amount_paise: number;
  cadence: 'monthly' | 'weekly' | 'yearly';
  type: RecurringType;
  occurrences: number;
  last_paid_on: string;
  next_due: string;
  confidence: number;
  category_id: UUID | null;
  basis: string;
  cancellation_tip: string;
}

export interface SuggestionConfirm {
  key: string;
  name?: string;
  amount_paise?: number;
  cadence?: 'monthly' | 'weekly' | 'yearly';
  type?: RecurringType;
  next_due?: string;
  category_id?: UUID | null;
}

// D12
export interface Due {
  source: 'recurring' | 'obligation';
  id: UUID;
  name: string;
  type: RecurringType | 'payable';
  amount_paise: number;
  due_date: string;
  days_left: number;
  overdue: boolean;
  cadence: string | null;
  remaining_installments: number | null;
  outstanding_estimate_paise: number | null;
}

export interface UpcomingDues {
  days: number;
  items: Due[];
  total_paise: number;
  overdue_count: number;
}

// D14
export interface CompareRow {
  category_id: UUID | null;
  name: string;
  current_paise: number;
  previous_paise: number;
  change_paise: number;
  change_percent: number | null;
  top_merchant: string | null;
  sentence: string;
}

export interface PeriodTotals extends DateRange {
  income_paise: number;
  expense_paise: number;
}

export interface Comparison {
  period_type: 'month' | 'salary_cycle' | 'custom';
  current: PeriodTotals;
  previous: PeriodTotals;
  expense_change_paise: number;
  expense_change_percent: number | null;
  in_progress: boolean;
  rows: CompareRow[];
  increases: CompareRow[];
  decreases: CompareRow[];
  sentences: string[];
}

export interface CompareParams {
  period?: 'month' | 'salary_cycle' | 'custom';
  month?: string;
  from?: string;
  to?: string;
}

// D15
export interface MonthAmount {
  month: string;
  amount_paise: number;
}

export interface EmergencyFund {
  is_estimate: true;
  months: number;
  suggested_months: number;
  essential_monthly_paise: number;
  essential_basis: 'essential_categories' | 'all_spending' | 'none';
  essential_categories: string[];
  history: MonthAmount[];
  target_paise: number;
  saved_paise: number;
  goal_id: UUID | null;
  progress: number;
  months_covered: number | null;
  assumptions: string[];
}

export interface IncomeBaseline {
  is_estimate: true;
  income_mode: IncomeMode;
  months: MonthAmount[];
  lowest_income_paise: number;
  average_income_paise: number;
  commitments_monthly_paise: number;
  commitments: { name: string; monthly_paise: number }[];
  suggested_spending_budget_paise: number;
  assumptions: string[];
}

// D17
export interface NetWorthLine {
  label: string;
  kind: 'account' | 'goal' | 'receivable' | 'credit_card' | 'payable' | 'emi';
  amount_paise: number;
  basis: 'manual' | 'calculated';
  as_of: string | null;
  note: string | null;
  ref_id: UUID | null;
}

export interface NetWorth {
  assets: NetWorthLine[];
  liabilities: NetWorthLine[];
  total_assets_paise: number;
  total_liabilities_paise: number;
  net_worth_paise: number;
  assumptions: string[];
}

// D18
export interface NamedTotal {
  id: UUID | null;
  name: string;
  total_paise: number;
  share: number;
  count: number;
}

export interface MonthFlow {
  month: string;
  income_paise: number;
  expense_paise: number;
}

export interface AnnualSummary {
  year: number;
  income_paise: number;
  expense_paise: number;
  savings_paise: number;
  savings_rate: number | null;
  transaction_count: number;
  top_categories: NamedTotal[];
  top_merchants: NamedTotal[];
  top_people: {
    person_id: UUID;
    name: string;
    sent_paise: number;
    received_paise: number;
    count: number;
  }[];
  months: MonthFlow[];
  biggest_month: MonthFlow | null;
  lowest_month: MonthFlow | null;
  biggest_expense: {
    transaction_id: UUID;
    label: string;
    amount_paise: number;
    occurred_at: ISODateTime;
  } | null;
  highlights: string[];
}

// D04
export interface BudgetAlert {
  budget_id: UUID;
  name: string;
  period: 'monthly' | 'weekly';
  level: 'near' | 'exceeded';
  spent_paise: number;
  limit_paise: number;
  percent: number;
  alert_percent: number;
  message: string;
}
