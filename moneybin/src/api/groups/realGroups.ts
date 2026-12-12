import type { HttpClient } from '../client';
import type { Page } from '../types';
import type { GroupsApi } from './GroupsApi';
import type {
  Group,
  GroupActivity,
  GroupBalances,
  GroupExpense,
  GroupInvite,
  GroupMember,
  GroupReport,
  GroupSettlement,
  Household,
  HouseholdItem,
  InvitePreview,
  SharedLedgerResult,
} from './types';

const g = (id: string) => `/v1/groups/${id}`;

/** HTTP implementation of GroupsApi (Backend/API_CONTRACT.md → Groups). */
export function groupsResource(http: HttpClient): GroupsApi {
  return {
    list: opts =>
      http.request<Group[]>('/v1/groups', {
        query: { include_archived: opts?.include_archived },
      }),
    get: id => http.request<Group>(g(id)),
    create: body => http.request<Group>('/v1/groups', { method: 'POST', body }),
    update: (id, patch) =>
      http.request<Group>(g(id), { method: 'PATCH', body: patch }),

    addMember: (id, body) =>
      http.request<GroupMember>(`${g(id)}/members`, { method: 'POST', body }),
    updateMember: (id, mid, patch) =>
      http.request<Group>(`${g(id)}/members/${mid}`, {
        method: 'PATCH',
        body: patch,
      }),
    removeMember: async (id, mid) =>
      (await http.request<Group | undefined>(`${g(id)}/members/${mid}`, {
        method: 'DELETE',
      })) ?? null,

    listExpenses: (id, params) =>
      http.request<Page<GroupExpense>>(`${g(id)}/expenses`, {
        query: { limit: 100, offset: 0, ...params },
      }),
    getExpense: (id, eid) =>
      http.request<GroupExpense>(`${g(id)}/expenses/${eid}`),
    addExpense: (id, body) =>
      http.request<GroupExpense>(`${g(id)}/expenses`, {
        method: 'POST',
        body,
      }),
    updateExpense: (id, eid, patch) =>
      http.request<GroupExpense>(`${g(id)}/expenses/${eid}`, {
        method: 'PATCH',
        body: patch,
      }),
    deleteExpense: async (id, eid) => {
      await http.request<void>(`${g(id)}/expenses/${eid}`, {
        method: 'DELETE',
      });
    },
    confirmExpense: (id, eid) =>
      http.request<GroupExpense>(`${g(id)}/expenses/${eid}/confirm`, {
        method: 'POST',
      }),
    disputeExpense: (id, eid, reason) =>
      http.request<GroupExpense>(`${g(id)}/expenses/${eid}/dispute`, {
        method: 'POST',
        body: { reason },
      }),

    getBalances: (id, simplify) =>
      http.request<GroupBalances>(`${g(id)}/balances`, {
        query: { simplify },
      }),
    listSettlements: id =>
      http.request<GroupSettlement[]>(`${g(id)}/settlements`),
    addSettlement: (id, body) =>
      http.request<GroupSettlement>(`${g(id)}/settlements`, {
        method: 'POST',
        body,
      }),
    deleteSettlement: async (id, sid) => {
      await http.request<void>(`${g(id)}/settlements/${sid}`, {
        method: 'DELETE',
      });
    },

    createInvite: (id, body) =>
      http.request<GroupInvite>(`${g(id)}/invites`, {
        method: 'POST',
        body: body ?? {},
      }),
    previewInvite: token =>
      http.request<InvitePreview>(
        `/v1/groups/invites/${encodeURIComponent(token)}`,
      ),
    join: token =>
      http.request<Group>('/v1/groups/join', {
        method: 'POST',
        body: { token },
      }),
    shareLedgerWithPerson: person_id =>
      http.request<SharedLedgerResult>('/v1/groups/shared-ledger', {
        method: 'POST',
        body: { person_id },
      }),

    listActivity: (id, params) =>
      http.request<Page<GroupActivity>>(`${g(id)}/activity`, {
        query: { limit: 100, offset: 0, ...params },
      }),
    getReport: (id, range) =>
      http.request<GroupReport>(`${g(id)}/report`, {
        query: { from: range?.from, to: range?.to },
      }),
    exportCsv: (id, range) =>
      http.request<string>(`${g(id)}/export`, {
        query: { from: range?.from, to: range?.to },
        rawText: true,
      }),

    getHousehold: (id, month) =>
      http.request<Household>(`${g(id)}/household`, { query: { month } }),
    shareTransaction: (id, body) =>
      http.request<HouseholdItem>(`${g(id)}/shared-transactions`, {
        method: 'POST',
        body,
      }),
    unshareTransaction: async (id, tid) => {
      await http.request<void>(`${g(id)}/shared-transactions/${tid}`, {
        method: 'DELETE',
      });
    },
  };
}
