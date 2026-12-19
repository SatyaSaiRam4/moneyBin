import type { Api } from '../Api';
import type { HttpClient, QueryValue } from '../client';
import type { EventBatchResult, Page, Transaction } from '../types';

export const transactionsResource = (
  http: HttpClient,
): Pick<
  Api,
  | 'listTransactions'
  | 'getTransaction'
  | 'createTransaction'
  | 'updateTransaction'
  | 'deleteTransaction'
  | 'setSplits'
  | 'mergeTransactions'
  | 'unmergeTransaction'
  | 'postEvents'
> => ({
  listTransactions: filters =>
    http.request<Page<Transaction>>('/v1/transactions', {
      query: {
        limit: 50,
        offset: 0,
        ...(filters as Record<string, QueryValue>),
      },
    }),
  getTransaction: id => http.request<Transaction>(`/v1/transactions/${id}`),
  createTransaction: body =>
    http.request<Transaction>('/v1/transactions', { method: 'POST', body }),
  updateTransaction: (id, patch) =>
    http.request<Transaction>(`/v1/transactions/${id}`, {
      method: 'PATCH',
      body: patch,
    }),
  deleteTransaction: async id => {
    await http.request<void>(`/v1/transactions/${id}`, { method: 'DELETE' });
  },
  setSplits: (id, splits) =>
    http.request<Transaction>(`/v1/transactions/${id}/splits`, {
      method: 'PUT',
      body: splits,
    }),
  mergeTransactions: (keep_id, merge_id) =>
    http.request<Transaction>('/v1/transactions/merge', {
      method: 'POST',
      body: { keep_id, merge_id },
    }),
  unmergeTransaction: id =>
    http.request<Transaction>(`/v1/transactions/${id}/unmerge`, {
      method: 'POST',
    }),
  postEvents: (events, meta) =>
    http.request<EventBatchResult>('/v1/events/batch', {
      method: 'POST',
      body: { events, ...(meta ?? {}) },
    }),
});
