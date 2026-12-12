import type { PlanningApi } from '../planningApi';
import { unwrapList, type HttpClient } from '../client';
import type { Account, Page, Recurring } from '../types';
import type {
  AnnualSummary,
  BudgetAlert,
  CategoryRule,
  CategorySuggestion,
  Comparison,
  EmergencyFund,
  Forecast,
  IncomeBaseline,
  LeaksReport,
  NetWorth,
  PlanningSettings,
  RecurringSuggestion,
  SuggestedTransaction,
  UpcomingDues,
} from '../planningTypes';

/** HTTP implementation of the insights & planning endpoints. */
export const planningPlusResource = (http: HttpClient): PlanningApi => ({
  getCategorySuggestion: id =>
    http.request<CategorySuggestion>(
      `/v1/transactions/${id}/category-suggestion`,
    ),
  listCategorySuggestions: async () =>
    (
      await http.request<{ items: SuggestedTransaction[] }>(
        '/v1/category-suggestions',
      )
    ).items,
  listCategoryRules: async () =>
    unwrapList(
      await http.request<Page<CategoryRule> | CategoryRule[]>(
        '/v1/category-rules',
        { query: { limit: 500 } },
      ),
    ),
  deleteCategoryRule: async id => {
    await http.request<void>(`/v1/category-rules/${id}`, { method: 'DELETE' });
  },
  getPlanningSettings: () =>
    http.request<PlanningSettings>('/v1/planning/settings'),
  updatePlanningSettings: patch =>
    http.request<PlanningSettings>('/v1/planning/settings', {
      method: 'PATCH',
      body: patch,
    }),
  getForecast: (params = {}) =>
    http.request<Forecast>('/v1/forecast', { query: { ...params } }),
  getLeaks: () => http.request<LeaksReport>('/v1/leaks'),
  markLeak: async (key, verdict) => {
    await http.request<void>('/v1/leaks/mark', {
      method: 'POST',
      body: { key, verdict },
    });
  },
  listRecurringSuggestions: async () =>
    (
      await http.request<{ items: RecurringSuggestion[] }>(
        '/v1/recurring-suggestions',
      )
    ).items,
  confirmRecurringSuggestion: body =>
    http.request<Recurring>('/v1/recurring-suggestions/confirm', {
      method: 'POST',
      body,
    }),
  dismissRecurringSuggestion: async key => {
    await http.request<void>('/v1/recurring-suggestions/dismiss', {
      method: 'POST',
      body: { key },
    });
  },
  getUpcomingDues: (days = 30) =>
    http.request<UpcomingDues>('/v1/upcoming-dues', { query: { days } }),
  comparePeriods: (params = {}) =>
    http.request<Comparison>('/v1/compare', { query: { ...params } }),
  getEmergencyFund: () => http.request<EmergencyFund>('/v1/emergency-fund'),
  setEmergencyFund: body =>
    http.request<EmergencyFund>('/v1/emergency-fund', {
      method: 'POST',
      body,
    }),
  getIncomeBaseline: () => http.request<IncomeBaseline>('/v1/income-baseline'),
  getNetWorth: () => http.request<NetWorth>('/v1/net-worth'),
  setAccountBalance: (id, body) =>
    http.request<Account>(`/v1/accounts/${id}/balance`, {
      method: 'PUT',
      body,
    }),
  getAnnualSummary: year =>
    http.request<AnnualSummary>('/v1/annual-summary', { query: { year } }),
  getBudgetAlerts: async () =>
    (await http.request<{ items: BudgetAlert[] }>('/v1/budgets/alerts')).items,
});
