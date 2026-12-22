import type { Api } from '../Api';
import { unwrapList, type HttpClient } from '../client';
import type { Account, Category, Page } from '../types';

export const accountsResource = (
  http: HttpClient,
): Pick<
  Api,
  'listAccounts' | 'createAccount' | 'updateAccount' | 'deleteAccount'
> => ({
  listAccounts: async opts =>
    unwrapList(
      await http.request<Page<Account> | Account[]>('/v1/accounts', {
        query: opts?.include_all
          ? { limit: 200, include_all: true }
          : { limit: 200 },
        cacheMs: 15000,
      }),
    ),
  createAccount: body =>
    http.request<Account>('/v1/accounts', { method: 'POST', body }),
  updateAccount: (id, patch) =>
    http.request<Account>(`/v1/accounts/${id}`, {
      method: 'PATCH',
      body: patch,
    }),
  deleteAccount: async id => {
    await http.request<void>(`/v1/accounts/${id}`, { method: 'DELETE' });
  },
});

export const categoriesResource = (
  http: HttpClient,
): Pick<Api, 'listCategories' | 'createCategory'> => ({
  listCategories: async () =>
    unwrapList(
      await http.request<Page<Category> | Category[]>('/v1/categories', {
        query: { limit: 200 },
        cacheMs: 30000,
      }),
    ),
  createCategory: body =>
    http.request<Category>('/v1/categories', { method: 'POST', body }),
});
