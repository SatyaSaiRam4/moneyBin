import type { Api } from '../Api';
import { unwrapList, type HttpClient } from '../client';
import type {
  Budget,
  Goal,
  Page,
  Recurring,
  Refund,
  SafeToSpend,
} from '../types';

type PlanningKeys =
  | 'listBudgets'
  | 'createBudget'
  | 'updateBudget'
  | 'deleteBudget'
  | 'listGoals'
  | 'createGoal'
  | 'updateGoal'
  | 'deleteGoal'
  | 'contributeGoal'
  | 'getSafeToSpend'
  | 'listRefunds'
  | 'createRefund'
  | 'updateRefund'
  | 'listRecurring'
  | 'createRecurring'
  | 'updateRecurring'
  | 'deleteRecurring';

export const planningResource = (
  http: HttpClient,
): Pick<Api, PlanningKeys> => ({
  listBudgets: async () =>
    unwrapList(
      await http.request<Page<Budget> | Budget[]>('/v1/budgets', {
        query: { limit: 200 },
      }),
    ),
  createBudget: body =>
    http.request<Budget>('/v1/budgets', { method: 'POST', body }),
  updateBudget: (id, patch) =>
    http.request<Budget>(`/v1/budgets/${id}`, { method: 'PATCH', body: patch }),
  deleteBudget: async id => {
    await http.request<void>(`/v1/budgets/${id}`, { method: 'DELETE' });
  },
  listGoals: async () =>
    unwrapList(
      await http.request<Page<Goal> | Goal[]>('/v1/goals', {
        query: { limit: 200 },
      }),
    ),
  createGoal: body => http.request<Goal>('/v1/goals', { method: 'POST', body }),
  updateGoal: (id, patch) =>
    http.request<Goal>(`/v1/goals/${id}`, { method: 'PATCH', body: patch }),
  deleteGoal: async id => {
    await http.request<void>(`/v1/goals/${id}`, { method: 'DELETE' });
  },
  contributeGoal: (id, amount_paise) =>
    http.request<Goal>(`/v1/goals/${id}/contribute`, {
      method: 'POST',
      body: { amount_paise },
    }),
  getSafeToSpend: params =>
    http.request<SafeToSpend>('/v1/safe-to-spend', { query: { ...params } }),
  listRefunds: async () =>
    unwrapList(
      await http.request<Page<Refund> | Refund[]>('/v1/refunds', {
        query: { limit: 200 },
      }),
    ),
  createRefund: body =>
    http.request<Refund>('/v1/refunds', { method: 'POST', body }),
  updateRefund: (id, patch) =>
    http.request<Refund>(`/v1/refunds/${id}`, { method: 'PATCH', body: patch }),
  listRecurring: async () =>
    unwrapList(
      await http.request<Page<Recurring> | Recurring[]>('/v1/recurring', {
        query: { limit: 200 },
      }),
    ),
  createRecurring: body =>
    http.request<Recurring>('/v1/recurring', { method: 'POST', body }),
  updateRecurring: (id, patch) =>
    http.request<Recurring>(`/v1/recurring/${id}`, {
      method: 'PATCH',
      body: patch,
    }),
  deleteRecurring: async id => {
    await http.request<void>(`/v1/recurring/${id}`, { method: 'DELETE' });
  },
});
