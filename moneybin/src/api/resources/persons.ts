import type { Api } from '../Api';
import { istDayKey } from '../../utils/date';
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
        cacheMs: 5000,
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
  getPersonTimeline: async (id, params) =>
    normaliseTimeline(
      await http.request<PersonTimeline>(`/v1/persons/${id}/transactions`, {
        query: {
          limit: 40,
          ...params,
          cursor: params?.cursor ?? undefined,
          q: params?.q?.trim() || undefined,
        },
      }),
    ),
});

/**
 * An older server answers this URL with a plain page of payments (no months, totals or source labels).
 * Fill the missing parts in so the person page still opens instead of failing.
 */
function normaliseTimeline(r: PersonTimeline): PersonTimeline {
  const items = (r.items ?? []).map(x => ({
    ...x,
    source_labels: x.source_labels ?? [],
    account_label: x.account_label ?? null,
  }));
  if (r.months && r.totals) {
    return { ...r, items };
  }
  const byMonth = new Map<
    string,
    { month: string; got_paise: number; paid_paise: number; count: number }
  >();
  let got = 0;
  let paid = 0;
  for (const x of items) {
    const month = istDayKey(x.occurred_at).slice(0, 7);
    const m = byMonth.get(month) ?? { month, got_paise: 0, paid_paise: 0, count: 0 };
    if (x.direction === 'in') {
      m.got_paise += x.amount_paise;
      got += x.amount_paise;
    } else if (x.direction === 'out') {
      m.paid_paise += x.amount_paise;
      paid += x.amount_paise;
    }
    m.count += 1;
    byMonth.set(month, m);
  }
  return {
    ...r,
    items,
    next_cursor: r.next_cursor ?? null,
    totals: { got_paise: got, paid_paise: paid, net_paise: got - paid, count: items.length },
    months: [...byMonth.values()].sort((a, b) => (a.month < b.month ? 1 : -1)),
  };
}
