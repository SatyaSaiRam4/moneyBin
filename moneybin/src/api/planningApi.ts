import type { Account, Recurring, UUID } from './types';
import type {
  AnnualSummary,
  BudgetAlert,
  CategoryRule,
  CategorySuggestion,
  CompareParams,
  Comparison,
  EmergencyFund,
  Forecast,
  IncomeBaseline,
  LeaksReport,
  LeakVerdict,
  NetWorth,
  PeriodType,
  PlanningSettings,
  PlanningSettingsPatch,
  RecurringSuggestion,
  SuggestedTransaction,
  SuggestionConfirm,
  UpcomingDues,
} from './planningTypes';

/** Insights & planning part of the Api interface (C05, D04–D18). */
export interface PlanningApi {
  // C05 category learning
  getCategorySuggestion(txId: UUID): Promise<CategorySuggestion>;
  listCategorySuggestions(): Promise<SuggestedTransaction[]>;
  listCategoryRules(): Promise<CategoryRule[]>;
  deleteCategoryRule(id: UUID): Promise<void>;
  // D05
  getPlanningSettings(): Promise<PlanningSettings>;
  updatePlanningSettings(
    patch: PlanningSettingsPatch,
  ): Promise<PlanningSettings>;
  // D07
  getForecast(params?: {
    available_paise?: number;
    period?: PeriodType;
  }): Promise<Forecast>;
  // D09
  getLeaks(): Promise<LeaksReport>;
  markLeak(key: string, verdict: LeakVerdict | null): Promise<void>;
  // D10
  listRecurringSuggestions(): Promise<RecurringSuggestion[]>;
  confirmRecurringSuggestion(body: SuggestionConfirm): Promise<Recurring>;
  dismissRecurringSuggestion(key: string): Promise<void>;
  // D12
  getUpcomingDues(days?: number): Promise<UpcomingDues>;
  // D14
  comparePeriods(params?: CompareParams): Promise<Comparison>;
  // D15
  getEmergencyFund(): Promise<EmergencyFund>;
  setEmergencyFund(body: {
    months?: number;
    saved_paise?: number;
  }): Promise<EmergencyFund>;
  getIncomeBaseline(): Promise<IncomeBaseline>;
  // D17
  getNetWorth(): Promise<NetWorth>;
  setAccountBalance(
    id: UUID,
    body: { current_balance_paise: number | null; balance_as_of?: string },
  ): Promise<Account>;
  // D18
  getAnnualSummary(year: number): Promise<AnnualSummary>;
  // D04
  getBudgetAlerts(): Promise<BudgetAlert[]>;
}
