import type { Page, UUID } from '../types';
import type {
  Group,
  GroupActivity,
  GroupBalances,
  GroupCreate,
  GroupExpense,
  GroupExpenseCreate,
  GroupExpensePatch,
  GroupInvite,
  GroupMember,
  GroupPatch,
  GroupReport,
  GroupSettlement,
  GroupSettlementCreate,
  Household,
  HouseholdItem,
  InvitePreview,
  SharedLedgerResult,
} from './types';

/**
 * Groups, shared expenses and household mode. Exposed as `api.groups` on the
 * main Api (implemented by realGroups.ts over HTTP and mockGroups.ts in demo mode).
 */
export interface GroupsApi {
  list(opts?: { include_archived?: boolean }): Promise<Group[]>;
  get(id: UUID): Promise<Group>;
  create(body: GroupCreate): Promise<Group>;
  update(id: UUID, patch: GroupPatch): Promise<Group>;

  addMember(
    groupId: UUID,
    body: { display_name: string; person_id?: UUID | null },
  ): Promise<GroupMember>;
  updateMember(
    groupId: UUID,
    memberId: UUID,
    patch: { display_name?: string; role?: 'admin' | 'member' },
  ): Promise<Group>;
  /** Remove a member (owner/admin), or leave when memberId is your own (resolves null). */
  removeMember(groupId: UUID, memberId: UUID): Promise<Group | null>;

  listExpenses(
    groupId: UUID,
    params?: { limit?: number; offset?: number; include_deleted?: boolean },
  ): Promise<Page<GroupExpense>>;
  getExpense(groupId: UUID, expenseId: UUID): Promise<GroupExpense>;
  addExpense(groupId: UUID, body: GroupExpenseCreate): Promise<GroupExpense>;
  updateExpense(
    groupId: UUID,
    expenseId: UUID,
    patch: GroupExpensePatch,
  ): Promise<GroupExpense>;
  deleteExpense(groupId: UUID, expenseId: UUID): Promise<void>;
  confirmExpense(groupId: UUID, expenseId: UUID): Promise<GroupExpense>;
  disputeExpense(
    groupId: UUID,
    expenseId: UUID,
    reason: string,
  ): Promise<GroupExpense>;

  getBalances(groupId: UUID, simplify?: boolean): Promise<GroupBalances>;
  listSettlements(groupId: UUID): Promise<GroupSettlement[]>;
  addSettlement(
    groupId: UUID,
    body: GroupSettlementCreate,
  ): Promise<GroupSettlement>;
  deleteSettlement(groupId: UUID, settlementId: UUID): Promise<void>;

  createInvite(
    groupId: UUID,
    body?: { member_id?: UUID | null; role?: 'admin' | 'member' },
  ): Promise<GroupInvite>;
  previewInvite(token: string): Promise<InvitePreview>;
  join(token: string): Promise<Group>;
  shareLedgerWithPerson(personId: UUID): Promise<SharedLedgerResult>;

  listActivity(
    groupId: UUID,
    params?: { limit?: number; offset?: number },
  ): Promise<Page<GroupActivity>>;
  getReport(
    groupId: UUID,
    range?: { from?: string; to?: string },
  ): Promise<GroupReport>;
  exportCsv(
    groupId: UUID,
    range?: { from?: string; to?: string },
  ): Promise<string>;

  getHousehold(groupId: UUID, month?: string): Promise<Household>;
  shareTransaction(
    groupId: UUID,
    body: { transaction_id: UUID; include_note?: boolean },
  ): Promise<HouseholdItem>;
  unshareTransaction(groupId: UUID, transactionId: UUID): Promise<void>;
}
