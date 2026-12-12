/**
 * Groups & shared expenses (E01-E07, B12). Mirrors the "Groups" section of
 * Backend/API_CONTRACT.md: snake_case, money in integer paise.
 */
import type { Direction, ISODateTime, Page, UUID } from '../types';

export type GroupType = 'roommates' | 'trip' | 'event' | 'family' | 'other';
export type GroupRole = 'owner' | 'admin' | 'member';
export type SplitMethod = 'equal' | 'exact' | 'percent' | 'shares';
export type Confirmation = 'pending' | 'confirmed' | 'disputed';

export interface GroupMember {
  id: UUID;
  display_name: string;
  role: GroupRole;
  status: 'active' | 'removed';
  is_registered: boolean;
  is_me: boolean;
  /** The group creator's Person this member stands for (only visible to the creator). */
  person_id: UUID | null;
  joined_at: ISODateTime | null;
  /** > 0: is owed money; < 0: owes money. */
  balance_paise: number;
}

export interface Group {
  id: UUID;
  name: string;
  type: GroupType;
  icon_letter: string;
  currency: string;
  simplify_debts: boolean;
  monthly_budget_paise: number | null;
  person_id: UUID | null;
  archived: boolean;
  archived_at: ISODateTime | null;
  my_member_id: UUID;
  my_role: GroupRole;
  my_balance_paise: number;
  member_count: number;
  expense_count: number;
  total_spend_paise: number;
  pending_confirmation_count: number;
  members: GroupMember[];
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GroupCreate {
  name: string;
  type: GroupType;
  icon_letter?: string | null;
  simplify_debts?: boolean;
  monthly_budget_paise?: number | null;
  members?: { display_name: string; person_id?: UUID | null }[];
}

export interface GroupPatch {
  name?: string;
  type?: GroupType;
  icon_letter?: string;
  simplify_debts?: boolean;
  monthly_budget_paise?: number | null;
  archived?: boolean;
}

export interface SplitIn {
  member_id: UUID;
  /** exact: paise; percent: basis points (100% = 10000); shares: count; equal: omitted. */
  value?: number | null;
}

export interface PayerIn {
  member_id: UUID;
  amount_paise: number;
}

export interface GroupExpenseCreate {
  description: string;
  amount_paise?: number;
  occurred_at?: ISODateTime;
  category_name?: string | null;
  note?: string | null;
  split_method?: SplitMethod;
  splits?: SplitIn[];
  payers?: PayerIn[];
  /** E03: link one of your ledger transactions (you paid it). */
  transaction_id?: UUID;
}

export type GroupExpensePatch = Omit<GroupExpenseCreate, 'transaction_id'>;

export interface GroupExpensePart {
  member_id: UUID;
  member_name: string;
  paid_paise: number;
  owed_paise: number;
  split_value: number | null;
  confirmation: Confirmation | null;
  dispute_reason: string | null;
}

export interface GroupExpense {
  id: UUID;
  group_id: UUID;
  description: string;
  category_name: string | null;
  amount_paise: number;
  currency: string;
  occurred_at: ISODateTime;
  split_method: SplitMethod;
  note: string | null;
  transaction_id: UUID | null;
  created_by_member_id: UUID;
  created_by_name: string;
  status: Confirmation;
  my_confirmation: Confirmation | null;
  my_owed_paise: number;
  my_paid_paise: number;
  can_edit: boolean;
  deleted: boolean;
  parts: GroupExpensePart[];
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GroupSettlement {
  id: UUID;
  group_id: UUID;
  from_member_id: UUID;
  from_name: string;
  to_member_id: UUID;
  to_name: string;
  amount_paise: number;
  occurred_at: ISODateTime;
  note: string | null;
  created_by_member_id: UUID;
  created_at: ISODateTime;
}

export interface GroupSettlementCreate {
  from_member_id: UUID;
  to_member_id: UUID;
  amount_paise: number;
  occurred_at?: ISODateTime;
  note?: string | null;
}

export interface MemberBalance {
  member_id: UUID;
  display_name: string;
  is_me: boolean;
  paid_paise: number;
  owed_paise: number;
  settled_paid_paise: number;
  settled_received_paise: number;
  net_paise: number;
}

export interface Transfer {
  from_member_id: UUID;
  from_name: string;
  to_member_id: UUID;
  to_name: string;
  amount_paise: number;
}

export interface GroupBalances {
  group_id: UUID;
  simplified: boolean;
  my_net_paise: number;
  members: MemberBalance[];
  transfers: Transfer[];
}

export interface GroupInvite {
  id: UUID;
  group_id: UUID;
  token: string;
  /** moneytrack://join/{token} */
  url: string;
  /** HTTPS fallback page for people without the app. */
  web_url: string;
  member_id: UUID | null;
  member_name: string | null;
  role: 'admin' | 'member';
  expires_at: ISODateTime;
}

export interface InvitePreview {
  group_id: UUID;
  group_name: string;
  group_type: GroupType;
  icon_letter: string;
  invited_by: string;
  member_name: string | null;
  member_count: number;
  expires_at: ISODateTime;
  already_member: boolean;
}

export interface GroupActivity {
  id: UUID;
  action: string;
  entity_type: string;
  entity_id: UUID | null;
  summary: string;
  actor_member_id: UUID | null;
  actor_name: string | null;
  details: Record<string, unknown> | null;
  created_at: ISODateTime;
}

export interface GroupReport {
  group_id: UUID;
  from: ISODateTime | null;
  to: ISODateTime | null;
  total_spend_paise: number;
  expense_count: number;
  settlement_paise: number;
  disputed_count: number;
  by_member: {
    member_id: UUID;
    display_name: string;
    paid_paise: number;
    owed_paise: number;
  }[];
  by_category: { label: string; total_paise: number; count: number }[];
}

export interface HouseholdItem {
  id: UUID;
  transaction_id: UUID | null;
  member_id: UUID;
  member_name: string;
  is_mine: boolean;
  amount_paise: number;
  direction: Direction;
  category_name: string | null;
  occurred_at: ISODateTime;
  note: string | null;
}

export interface Household {
  group_id: UUID;
  month: string;
  period_from: ISODateTime;
  period_to: ISODateTime;
  budget_paise: number | null;
  spent_paise: number;
  remaining_paise: number | null;
  group_expense_paise: number;
  shared_paise: number;
  by_member: { member_id: UUID; display_name: string; total_paise: number }[];
  items: HouseholdItem[];
}

export interface SharedLedgerResult {
  group: Group;
  invite: GroupInvite;
  created: boolean;
}

export type { Page };
