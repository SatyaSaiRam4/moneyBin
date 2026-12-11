import type { Api } from '../Api';
import { unwrapList, type HttpClient } from '../client';
import type { Obligation, Page } from '../types';

export const obligationsResource = (
  http: HttpClient,
): Pick<
  Api,
  'listObligations' | 'createObligation' | 'updateObligation' | 'addSettlement'
> => ({
  listObligations: async filter =>
    unwrapList(
      await http.request<Page<Obligation> | Obligation[]>('/v1/obligations', {
        query: { ...filter, limit: 200 },
      }),
    ),
  createObligation: body =>
    http.request<Obligation>('/v1/obligations', { method: 'POST', body }),
  updateObligation: (id, patch) =>
    http.request<Obligation>(`/v1/obligations/${id}`, {
      method: 'PATCH',
      body: patch,
    }),
  addSettlement: (id, body) =>
    http.request<Obligation>(`/v1/obligations/${id}/settlements`, {
      method: 'POST',
      body,
    }),
});
