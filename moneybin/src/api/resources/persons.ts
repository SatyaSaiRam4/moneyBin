import type { Api } from '../Api';
import { unwrapList, type HttpClient } from '../client';
import type {
  Alias,
  Page,
  Person,
  PersonSummary,
  PersonTimeline,
  Transaction,
} from '../types';

export const personsResource = (
  http: HttpClient,
): Pick<
  Api,
  | 'listPersons'
  | 'getPerson'
  | 'createPerson'
  | 'updatePerson'
  | 'deletePerson'
  | 'addAlias'
  | 'mergePersons'
  | 'getPersonSummary'
  | 'listPersonTransactions'
  | 'getPersonTimeline'
> => ({
  listPersons: async q =>
    unwrapList(
      await http.request<Page<Person> | Person[]>('/v1/persons', {
        query: { q, limit: 200 },
      }),
    ),
  getPerson: id => http.request<Person>(`/v1/persons/${id}`),
  createPerson: body =>
    http.request<Person>('/v1/persons', { method: 'POST', body }),
  updatePerson: (id, patch) =>
    http.request<Person>(`/v1/persons/${id}`, { method: 'PATCH', body: patch }),
  deletePerson: async id => {
    await http.request<void>(`/v1/persons/${id}`, { method: 'DELETE' });
  },
  addAlias: (personId, body) =>
    http.request<Alias>(`/v1/persons/${personId}/aliases`, {
      method: 'POST',
      body,
    }),
  mergePersons: (personId, otherId) =>
    http.request<Person>(`/v1/persons/${personId}/merge`, {
      method: 'POST',
      body: { other_id: otherId },
    }),
  getPersonSummary: (id, range) =>
    http.request<PersonSummary>(`/v1/persons/${id}/summary`, {
      query: { from: range?.from, to: range?.to },
    }),
  listPersonTransactions: (id, params) =>
    http.request<Page<Transaction>>(`/v1/persons/${id}/transactions`, {
      query: { limit: 100, offset: 0, ...params },
    }),
  getPersonTimeline: (id, params) =>
    http.request<PersonTimeline>(`/v1/persons/${id}/transactions`, {
      query: {
        limit: 40,
        ...params,
        cursor: params?.cursor ?? undefined,
        q: params?.q?.trim() || undefined,
      },
    }),
});
