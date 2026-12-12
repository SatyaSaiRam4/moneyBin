/**
 * In-memory GroupsApi for demo mode. Simulates a multi-user world from "your" side:
 * other registered members' actions are pre-seeded. State hangs off the MockDb
 * (WeakMap) so it lives exactly as long as the demo database.
 */
import { ApiError } from '../client';
import type { MockDb } from '../mock/db';
import type { Page, Transaction, UUID } from '../types';
import { uuid } from '../../utils/id';
import { formatPaise } from '../../utils/money';
import type { GroupsApi } from './GroupsApi';
import {
  computeSplit,
  expenseEdges,
  pairwiseTransfers,
  simplifyDebts,
} from './splitMath';
import type {
  Confirmation,
  Group,
  GroupActivity,
  GroupBalances,
  GroupExpense,
  GroupExpenseCreate,
  GroupMember,
  GroupRole,
  GroupSettlement,
  GroupType,
  Household,
  HouseholdItem,
  PayerIn,
  SplitIn,
  SplitMethod,
} from './types';

interface MGroup {
  id: UUID;
  name: string;
  type: GroupType;
  icon_letter: string;
  simplify_debts: boolean;
  monthly_budget_paise: number | null;
  person_id: UUID | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}
interface MMember {
  id: UUID;
  group_id: UUID;
  /** 'me', another simulated user id, or null for a placeholder. */
  user: string | null;
  display_name: string;
  person_id: UUID | null;
  role: GroupRole;
  status: 'active' | 'removed';
  joined_at: string | null;
}
interface MPart {
  member_id: UUID;
  paid_paise: number;
  owed_paise: number;
  split_value: number | null;
  confirmation: Confirmation | null;
  dispute_reason: string | null;
}
interface MExpense {
  id: UUID;
  group_id: UUID;
  created_by_member_id: UUID;
  description: string;
  category_name: string | null;
  amount_paise: number;
  occurred_at: string;
  split_method: SplitMethod;
  note: string | null;
  transaction_id: UUID | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  parts: MPart[];
}
interface MSettlement extends GroupSettlement {
  deleted: boolean;
}
interface MInvite {
  id: UUID;
  token: string;
  group_id: UUID;
  member_id: UUID | null;
  role: 'admin' | 'member';
  created_by_member_id: UUID;
  expires_at: string;
  accepted: boolean;
}
interface MShared {
  id: UUID;
  group_id: UUID;
  member_id: UUID;
  /** Set for your own transactions (looked up live); others' are snapshots. */
  transaction_id: UUID | null;
  include_note: boolean;
  snapshot?: Omit<
    HouseholdItem,
    'id' | 'member_id' | 'member_name' | 'is_mine' | 'transaction_id'
  >;
}
interface State {
  groups: MGroup[];
  members: MMember[];
  expenses: MExpense[];
  settlements: MSettlement[];
  invites: MInvite[];
  activity: (Omit<GroupActivity, 'actor_name'> & { group_id: UUID })[];
  shared: MShared[];
}

const states = new WeakMap<MockDb, State>();
export const DEMO_JOIN_TOKEN = 'demo-weekend-trek.invite2026';

const err = (
  code:
    | 'not_found'
    | 'forbidden'
    | 'conflict'
    | 'validation_error'
    | 'bad_request',
  msg: string,
) =>
  new ApiError(
    code,
    msg,
    {
      not_found: 404,
      forbidden: 403,
      conflict: 409,
      validation_error: 422,
      bad_request: 400,
    }[code],
  );
const clone = <T>(v: T): T =>
  v === undefined ? v : JSON.parse(JSON.stringify(v));
const rupees = (p: number) => formatPaise(p);

export function createMockGroupsApi(
  db: MockDb,
  now: () => Date,
  latency: number,
): GroupsApi {
  const st = () => {
    let s = states.get(db);
    if (!s) {
      s = seedGroups(db, now);
      states.set(db, s);
    }
    return s;
  };
  const respond = <T>(fn: () => T): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const run = () => {
        try {
          resolve(clone(fn()));
        } catch (e) {
          reject(
            e instanceof ApiError
              ? e
              : err('bad_request', String((e as Error).message ?? e)),
          );
        }
      };
      if (latency > 0) {
        setTimeout(run, latency);
      } else {
        Promise.resolve().then(run);
      }
    });
  const iso = () => now().toISOString();

  // ---------- authorization ----------
  const membership = (gid: UUID) => {
    const s = st();
    const me = s.members.find(
      m => m.group_id === gid && m.user === 'me' && m.status === 'active',
    );
    const g = s.groups.find(x => x.id === gid);
    if (!me || !g) {
      throw err('not_found', 'group not found');
    }
    return { g, me };
  };
  const isAdmin = (m: MMember) => m.role === 'owner' || m.role === 'admin';
  const requireAdmin = (m: MMember, what: string) => {
    if (!isAdmin(m)) {
      throw err('forbidden', `only the group owner or an admin can ${what}`);
    }
  };
  const requireOpen = (g: MGroup) => {
    if (g.archived_at) {
      throw err('conflict', 'group is archived; unarchive it first');
    }
  };
  const membersOf = (gid: UUID) => st().members.filter(m => m.group_id === gid);
  const memberIn = (gid: UUID, mid: UUID, activeOnly = true) => {
    const m = membersOf(gid).find(
      x => x.id === mid && (!activeOnly || x.status === 'active'),
    );
    if (!m) {
      throw err('not_found', 'member not found');
    }
    return m;
  };
  const nameOf = (mid: UUID) =>
    st().members.find(m => m.id === mid)?.display_name ?? 'Member';
  const log = (
    g: MGroup,
    actor: MMember | null,
    action: string,
    entity_type: string,
    entity_id: UUID | null,
    summary: string,
    details: Record<string, unknown> | null = null,
  ) => {
    st().activity.unshift({
      id: uuid(),
      group_id: g.id,
      action,
      entity_type,
      entity_id,
      summary,
      actor_member_id: actor?.id ?? null,
      details,
      created_at: iso(),
    });
  };

  // ---------- balances ----------
  const activeExpenses = (gid: UUID) =>
    st()
      .expenses.filter(e => e.group_id === gid && !e.deleted_at)
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  const activeSettlements = (gid: UUID) =>
    st()
      .settlements.filter(s => s.group_id === gid && !s.deleted)
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  const balances = (gid: UUID) => {
    const paid = new Map<string, number>();
    const owed = new Map<string, number>();
    const sPaid = new Map<string, number>();
    const sRecv = new Map<string, number>();
    const add = (m: Map<string, number>, k: string, v: number) =>
      m.set(k, (m.get(k) ?? 0) + v);
    const edges: [string, string, number][] = [];
    activeExpenses(gid).forEach(e => {
      e.parts.forEach(p => {
        add(paid, p.member_id, p.paid_paise);
        add(owed, p.member_id, p.owed_paise);
      });
      edges.push(
        ...expenseEdges(
          e.parts.map(p => [p.member_id, p.paid_paise, p.owed_paise]),
        ),
      );
    });
    activeSettlements(gid).forEach(s => {
      add(sPaid, s.from_member_id, s.amount_paise);
      add(sRecv, s.to_member_id, s.amount_paise);
      edges.push([s.to_member_id, s.from_member_id, s.amount_paise]);
    });
    const net = (m: string) =>
      (paid.get(m) ?? 0) -
      (owed.get(m) ?? 0) +
      (sPaid.get(m) ?? 0) -
      (sRecv.get(m) ?? 0);
    return { paid, owed, sPaid, sRecv, edges, net };
  };
  const status = (e: MExpense): Confirmation => {
    const c = e.parts.map(p => p.confirmation);
    return c.includes('disputed')
      ? 'disputed'
      : c.includes('pending')
      ? 'pending'
      : 'confirmed';
  };

  // ---------- serialization ----------
  const groupOut = (g: MGroup, me: MMember): Group => {
    const b = balances(g.id);
    const exps = activeExpenses(g.id);
    const members: GroupMember[] = membersOf(g.id)
      .filter(m => m.status === 'active' || b.net(m.id) !== 0)
      .map(m => ({
        id: m.id,
        display_name: m.display_name,
        role: m.role,
        status: m.status,
        is_registered: m.user !== null,
        is_me: m.id === me.id,
        person_id: m.person_id,
        joined_at: m.joined_at,
        balance_paise: b.net(m.id),
      }));
    return {
      id: g.id,
      name: g.name,
      type: g.type,
      icon_letter: g.icon_letter,
      currency: 'INR',
      simplify_debts: g.simplify_debts,
      monthly_budget_paise: g.monthly_budget_paise,
      person_id: g.person_id,
      archived: !!g.archived_at,
      archived_at: g.archived_at,
      my_member_id: me.id,
      my_role: me.role,
      my_balance_paise: b.net(me.id),
      member_count: membersOf(g.id).filter(m => m.status === 'active').length,
      expense_count: exps.length,
      total_spend_paise: exps.reduce((a, e) => a + e.amount_paise, 0),
      pending_confirmation_count: exps.filter(e =>
        e.parts.some(
          p => p.member_id === me.id && p.confirmation === 'pending',
        ),
      ).length,
      members,
      created_at: g.created_at,
      updated_at: g.updated_at,
    };
  };
  const expenseOut = (e: MExpense, me: MMember): GroupExpense => {
    const mine = e.parts.find(p => p.member_id === me.id);
    return {
      id: e.id,
      group_id: e.group_id,
      description: e.description,
      category_name: e.category_name,
      amount_paise: e.amount_paise,
      currency: 'INR',
      occurred_at: e.occurred_at,
      split_method: e.split_method,
      note: e.note,
      transaction_id:
        e.created_by_member_id === me.id ? e.transaction_id : null,
      created_by_member_id: e.created_by_member_id,
      created_by_name: nameOf(e.created_by_member_id),
      status: status(e),
      my_confirmation: mine?.confirmation ?? null,
      my_owed_paise: mine?.owed_paise ?? 0,
      my_paid_paise: mine?.paid_paise ?? 0,
      can_edit:
        !e.deleted_at && (e.created_by_member_id === me.id || isAdmin(me)),
      deleted: !!e.deleted_at,
      parts: e.parts.map(p => ({ ...p, member_name: nameOf(p.member_id) })),
      created_at: e.created_at,
      updated_at: e.updated_at,
    };
  };

  const buildParts = (
    gid: UUID,
    actor: MMember,
    amount: number,
    method: SplitMethod,
    splitsIn: SplitIn[] | undefined,
    payersIn: PayerIn[] | undefined,
  ): MPart[] => {
    const all = membersOf(gid);
    const order = new Map(all.map((m, i) => [m.id, i]));
    let splits = splitsIn;
    if (!splits) {
      if (method !== 'equal') {
        throw err(
          'validation_error',
          `splits are required for a '${method}' split`,
        );
      }
      splits = all
        .filter(m => m.status === 'active')
        .map(m => ({ member_id: m.id }));
    }
    if (!splits.length) {
      throw err(
        'validation_error',
        'at least one member must share the expense',
      );
    }
    if (new Set(splits.map(s => s.member_id)).size !== splits.length) {
      throw err('validation_error', 'a member appears twice in splits');
    }
    splits.forEach(s => memberIn(gid, s.member_id));
    const sorted = [...splits].sort(
      (a, b) => order.get(a.member_id)! - order.get(b.member_id)!,
    );
    let owed: number[];
    try {
      owed = computeSplit(
        amount,
        method,
        sorted.map(s => s.value),
      );
    } catch (e) {
      throw err('validation_error', (e as Error).message);
    }
    const payers = payersIn ?? [{ member_id: actor.id, amount_paise: amount }];
    const paidSum = payers.reduce((a, p) => a + p.amount_paise, 0);
    if (!payers.length || paidSum !== amount) {
      throw err(
        'validation_error',
        `payers add up to ${paidSum} paise, expected ${amount}`,
      );
    }
    const parts = new Map<string, MPart>();
    sorted.forEach((s, i) =>
      parts.set(s.member_id, {
        member_id: s.member_id,
        paid_paise: 0,
        owed_paise: owed[i],
        split_value: method === 'equal' ? null : s.value ?? null,
        confirmation: null,
        dispute_reason: null,
      }),
    );
    payers.forEach(p => {
      memberIn(gid, p.member_id);
      const part = parts.get(p.member_id) ?? {
        member_id: p.member_id,
        paid_paise: 0,
        owed_paise: 0,
        split_value: null,
        confirmation: null,
        dispute_reason: null,
      };
      part.paid_paise += p.amount_paise;
      parts.set(p.member_id, part);
    });
    return [...parts.values()]
      .sort((a, b) => order.get(a.member_id)! - order.get(b.member_id)!)
      .map(p => {
        const m = all.find(x => x.id === p.member_id)!;
        return {
          ...p,
          confirmation:
            m.user !== null && m.id !== actor.id && p.owed_paise > 0
              ? 'pending'
              : null,
        };
      });
  };

  const findExpense = (gid: UUID, eid: UUID) => {
    const e = st().expenses.find(x => x.id === eid && x.group_id === gid);
    if (!e) {
      throw err('not_found', 'expense not found');
    }
    return e;
  };
  const myTx = (id: UUID): Transaction => {
    const t = db.transactions.find(x => x.id === id);
    if (!t) {
      throw err('not_found', 'transaction not found');
    }
    return t;
  };
  const newGroup = (
    name: string,
    type: GroupType,
    letter: string | null | undefined,
    simplify: boolean,
    budget: number | null,
    extra: { display_name: string; person_id?: UUID | null }[],
    personId: UUID | null = null,
  ) => {
    const s = st();
    const g: MGroup = {
      id: uuid(),
      name,
      type,
      icon_letter: (
        letter ||
        name.match(/[A-Za-z0-9]/)?.[0] ||
        'G'
      ).toUpperCase(),
      simplify_debts: simplify,
      monthly_budget_paise: budget,
      person_id: personId,
      archived_at: null,
      created_at: iso(),
      updated_at: iso(),
    };
    s.groups.push(g);
    const me: MMember = {
      id: uuid(),
      group_id: g.id,
      user: 'me',
      display_name: db.me.profile.display_name ?? 'You',
      person_id: null,
      role: 'owner',
      status: 'active',
      joined_at: iso(),
    };
    s.members.push(me);
    extra.forEach(x =>
      s.members.push({
        id: uuid(),
        group_id: g.id,
        user: null,
        display_name: x.display_name.trim(),
        person_id: x.person_id ?? null,
        role: 'member',
        status: 'active',
        joined_at: null,
      }),
    );
    log(
      g,
      me,
      'group_created',
      'group',
      g.id,
      `${me.display_name} created ${g.name}`,
    );
    return { g, me };
  };
  const makeInvite = (
    g: MGroup,
    me: MMember,
    memberId: UUID | null,
    role: 'admin' | 'member',
  ) => {
    const inv: MInvite = {
      id: uuid(),
      token: `${uuid().replace(/-/g, '').slice(0, 22)}.${uuid()
        .replace(/-/g, '')
        .slice(0, 24)}`,
      group_id: g.id,
      member_id: memberId,
      role,
      created_by_member_id: me.id,
      expires_at: new Date(now().getTime() + 14 * 86400000).toISOString(),
      accepted: false,
    };
    st().invites.push(inv);
    log(
      g,
      me,
      'invite_created',
      'invite',
      inv.id,
      `${me.display_name} created an invite for ${
        memberId ? nameOf(memberId) : 'anyone with the link'
      }`,
    );
    return {
      id: inv.id,
      group_id: g.id,
      token: inv.token,
      url: `moneytrack://join/${inv.token}`,
      web_url: `https://moneybin.onrender.com/j/${inv.token}`,
      member_id: memberId,
      member_name: memberId ? nameOf(memberId) : null,
      role,
      expires_at: inv.expires_at,
    };
  };
  const findInvite = (token: string) => {
    const inv = st().invites.find(i => i.token === token.trim());
    if (!inv) {
      throw err('not_found', 'invite not found');
    }
    if (inv.member_id && inv.accepted) {
      throw err('conflict', 'this invite has already been used');
    }
    return inv;
  };
  const householdItem = (row: MShared, me: MMember): HouseholdItem | null => {
    const mine = row.member_id === me.id;
    let core: Omit<
      HouseholdItem,
      'id' | 'member_id' | 'member_name' | 'is_mine' | 'transaction_id'
    >;
    if (row.transaction_id) {
      const t = db.transactions.find(x => x.id === row.transaction_id);
      if (!t) {
        return null;
      }
      core = {
        amount_paise: t.amount_paise,
        direction: t.direction,
        category_name: t.category_name,
        occurred_at: t.occurred_at,
        note: row.include_note ? t.note : null,
      };
    } else if (row.snapshot) {
      core = {
        ...row.snapshot,
        note: row.include_note ? row.snapshot.note : null,
      };
    } else {
      return null;
    }
    return {
      id: row.id,
      transaction_id: mine ? row.transaction_id : null,
      member_id: row.member_id,
      member_name: nameOf(row.member_id),
      is_mine: mine,
      ...core,
    };
  };

  return {
    list: opts =>
      respond(() =>
        st()
          .members.filter(m => m.user === 'me' && m.status === 'active')
          .map(m => st().groups.find(g => g.id === m.group_id)!)
          .filter(g => g && (opts?.include_archived || !g.archived_at))
          .map(g => groupOut(g, membership(g.id).me))
          .sort(
            (a, b) =>
              Number(a.archived) - Number(b.archived) ||
              b.updated_at.localeCompare(a.updated_at),
          ),
      ),
    get: id =>
      respond(() => {
        const { g, me } = membership(id);
        return groupOut(g, me);
      }),
    create: body =>
      respond(() => {
        if (!body.name.trim()) {
          throw err('validation_error', 'name is required');
        }
        const { g, me } = newGroup(
          body.name.trim(),
          body.type,
          body.icon_letter,
          body.simplify_debts ?? true,
          body.monthly_budget_paise ?? null,
          body.members ?? [],
        );
        return groupOut(g, me);
      }),
    update: (id, patch) =>
      respond(() => {
        const { g, me } = membership(id);
        requireAdmin(me, 'edit the group');
        if (
          patch.archived !== undefined &&
          patch.archived !== !!g.archived_at
        ) {
          g.archived_at = patch.archived ? iso() : null;
          log(
            g,
            me,
            patch.archived ? 'group_archived' : 'group_unarchived',
            'group',
            g.id,
            `${me.display_name} ${
              patch.archived ? 'archived' : 'unarchived'
            } the group`,
          );
        }
        const changed: string[] = [];
        (
          [
            'name',
            'type',
            'icon_letter',
            'simplify_debts',
            'monthly_budget_paise',
          ] as const
        ).forEach(k => {
          if (patch[k] !== undefined && patch[k] !== g[k]) {
            changed.push(k.replace(/_/g, ' '));
            (g as unknown as Record<string, unknown>)[k] =
              k === 'icon_letter' ? String(patch[k]).toUpperCase() : patch[k];
          }
        });
        if (changed.length) {
          log(
            g,
            me,
            'group_updated',
            'group',
            g.id,
            `${me.display_name} changed ${changed.join(', ')}`,
          );
        }
        g.updated_at = iso();
        return groupOut(g, me);
      }),

    addMember: (id, body) =>
      respond(() => {
        const { g, me } = membership(id);
        requireAdmin(me, 'add members');
        requireOpen(g);
        const m: MMember = {
          id: uuid(),
          group_id: id,
          user: null,
          display_name: body.display_name.trim(),
          person_id: body.person_id ?? null,
          role: 'member',
          status: 'active',
          joined_at: null,
        };
        st().members.push(m);
        log(
          g,
          me,
          'member_added',
          'member',
          m.id,
          `${me.display_name} added ${m.display_name}`,
        );
        return {
          id: m.id,
          display_name: m.display_name,
          role: m.role,
          status: m.status,
          is_registered: false,
          is_me: false,
          person_id: m.person_id,
          joined_at: null,
          balance_paise: 0,
        };
      }),
    updateMember: (id, mid, patch) =>
      respond(() => {
        const { g, me } = membership(id);
        const m = memberIn(id, mid);
        if (patch.display_name && patch.display_name !== m.display_name) {
          if (m.id !== me.id) {
            requireAdmin(me, 'rename other members');
          }
          log(
            g,
            me,
            'member_renamed',
            'member',
            m.id,
            `${me.display_name} renamed ${m.display_name} to ${patch.display_name}`,
          );
          m.display_name = patch.display_name.trim();
        }
        if (patch.role && patch.role !== m.role) {
          if (me.role !== 'owner') {
            throw err('forbidden', 'only the group owner can change roles');
          }
          if (m.role === 'owner' || m.user === null) {
            throw err('bad_request', 'this member cannot be an admin');
          }
          log(
            g,
            me,
            'role_changed',
            'member',
            m.id,
            `${me.display_name} made ${m.display_name} ${patch.role}`,
          );
          m.role = patch.role;
        }
        return groupOut(g, me);
      }),
    removeMember: (id, mid) =>
      respond(() => {
        const { g, me } = membership(id);
        const m = memberIn(id, mid);
        if (m.id !== me.id) {
          requireAdmin(me, 'remove members');
        }
        if (m.role === 'owner') {
          throw err(
            'bad_request',
            'the group owner cannot be removed or leave',
          );
        }
        const net = balances(id).net(m.id);
        if (net !== 0) {
          throw new ApiError(
            'conflict',
            `${m.display_name} has an unsettled balance; settle up first`,
            409,
            { balance_paise: net },
          );
        }
        m.status = 'removed';
        const left = m.id === me.id;
        log(
          g,
          me,
          left ? 'member_left' : 'member_removed',
          'member',
          m.id,
          left
            ? `${m.display_name} left the group`
            : `${me.display_name} removed ${m.display_name}`,
        );
        return left ? null : groupOut(g, me);
      }),

    listExpenses: (id, params) =>
      respond((): Page<GroupExpense> => {
        const { me } = membership(id);
        const all = st()
          .expenses.filter(
            e =>
              e.group_id === id && (params?.include_deleted || !e.deleted_at),
          )
          .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
        const limit = params?.limit ?? 100;
        const offset = params?.offset ?? 0;
        return {
          items: all.slice(offset, offset + limit).map(e => expenseOut(e, me)),
          total: all.length,
          limit,
          offset,
        };
      }),
    getExpense: (id, eid) =>
      respond(() => {
        const { me } = membership(id);
        return expenseOut(findExpense(id, eid), me);
      }),
    addExpense: (id, body: GroupExpenseCreate) =>
      respond(() => {
        const { g, me } = membership(id);
        requireOpen(g);
        let amount = body.amount_paise;
        let occurred = body.occurred_at;
        let category = body.category_name ?? null;
        let payers = body.payers;
        if (body.transaction_id) {
          const t = myTx(body.transaction_id);
          if (t.direction !== 'out' || t.merged_into_id) {
            throw err(
              'bad_request',
              'only an outgoing, unmerged transaction can be added to a group',
            );
          }
          if (
            st().expenses.some(e => e.transaction_id === t.id && !e.deleted_at)
          ) {
            throw err('conflict', 'this transaction is already in a group');
          }
          amount = amount ?? t.amount_paise;
          if (amount > t.amount_paise) {
            throw err(
              'validation_error',
              'the group expense cannot exceed the transaction amount',
            );
          }
          occurred = occurred ?? t.occurred_at;
          category = category ?? t.category_name;
          payers = undefined;
        }
        if (!amount || amount <= 0) {
          throw err('validation_error', 'amount_paise is required');
        }
        const method = body.split_method ?? 'equal';
        const e: MExpense = {
          id: uuid(),
          group_id: id,
          created_by_member_id: me.id,
          description: body.description.trim(),
          category_name: category,
          amount_paise: amount,
          occurred_at: occurred ?? iso(),
          split_method: method,
          note: body.note ?? null,
          transaction_id: body.transaction_id ?? null,
          deleted_at: null,
          created_at: iso(),
          updated_at: iso(),
          parts: buildParts(id, me, amount, method, body.splits, payers),
        };
        st().expenses.push(e);
        g.updated_at = iso();
        log(
          g,
          me,
          'expense_added',
          'expense',
          e.id,
          `${me.display_name} added ${e.description} (${rupees(amount)})`,
        );
        return expenseOut(e, me);
      }),
    updateExpense: (id, eid, patch) =>
      respond(() => {
        const { g, me } = membership(id);
        requireOpen(g);
        const e = findExpense(id, eid);
        if (e.deleted_at) {
          throw err('not_found', 'expense not found');
        }
        if (e.created_by_member_id !== me.id) {
          requireAdmin(me, "edit other members' expenses");
        }
        const before = {
          amount_paise: e.amount_paise,
          description: e.description,
        };
        const amount = patch.amount_paise ?? e.amount_paise;
        if (
          patch.amount_paise !== undefined ||
          patch.split_method ||
          patch.splits ||
          patch.payers
        ) {
          const method = patch.split_method ?? e.split_method;
          const keep = method === e.split_method && method !== 'exact';
          const splits =
            patch.splits ??
            e.parts
              .filter(p => p.owed_paise > 0 || p.split_value)
              .map(p => ({
                member_id: p.member_id,
                value: keep ? p.split_value : null,
              }));
          let payers =
            patch.payers ??
            e.parts
              .filter(p => p.paid_paise > 0)
              .map(p => ({
                member_id: p.member_id,
                amount_paise: p.paid_paise,
              }));
          if (!patch.payers && amount !== e.amount_paise) {
            if (payers.length !== 1) {
              throw err(
                'validation_error',
                'payers are required when changing the amount of a multi-payer expense',
              );
            }
            payers = [{ member_id: payers[0].member_id, amount_paise: amount }];
          }
          e.parts = buildParts(id, me, amount, method, splits, payers);
          e.amount_paise = amount;
          e.split_method = method;
        }
        if (patch.description !== undefined) {
          e.description = patch.description.trim();
        }
        if (patch.category_name !== undefined) {
          e.category_name = patch.category_name;
        }
        if (patch.note !== undefined) {
          e.note = patch.note;
        }
        if (patch.occurred_at) {
          e.occurred_at = patch.occurred_at;
        }
        const registered = new Set(
          membersOf(id)
            .filter(m => m.user !== null)
            .map(m => m.id),
        );
        e.parts.forEach(p => {
          p.confirmation =
            registered.has(p.member_id) &&
            p.member_id !== me.id &&
            p.owed_paise > 0
              ? 'pending'
              : null;
          p.dispute_reason = null;
        });
        e.updated_at = iso();
        log(
          g,
          me,
          'expense_updated',
          'expense',
          e.id,
          `${me.display_name} edited ${e.description}`,
          {
            before,
            after: { amount_paise: e.amount_paise, description: e.description },
          },
        );
        return expenseOut(e, me);
      }),
    deleteExpense: (id, eid) =>
      respond(() => {
        const { g, me } = membership(id);
        const e = findExpense(id, eid);
        if (e.created_by_member_id !== me.id) {
          requireAdmin(me, "delete other members' expenses");
        }
        e.deleted_at = iso();
        e.transaction_id = null;
        log(
          g,
          me,
          'expense_deleted',
          'expense',
          e.id,
          `${me.display_name} deleted ${e.description} (${rupees(
            e.amount_paise,
          )})`,
        );
      }),
    confirmExpense: (id, eid) =>
      respond(() => {
        const { g, me } = membership(id);
        const e = findExpense(id, eid);
        const p = e.parts.find(x => x.member_id === me.id);
        if (!p || p.confirmation === null) {
          throw err(
            'bad_request',
            'this expense does not need your confirmation',
          );
        }
        p.confirmation = 'confirmed';
        p.dispute_reason = null;
        log(
          g,
          me,
          'expense_confirmed',
          'expense',
          e.id,
          `${me.display_name} confirmed ${e.description}`,
        );
        return expenseOut(e, me);
      }),
    disputeExpense: (id, eid, reason) =>
      respond(() => {
        const { g, me } = membership(id);
        const e = findExpense(id, eid);
        const p = e.parts.find(x => x.member_id === me.id);
        if (!p || p.confirmation === null) {
          throw err(
            'bad_request',
            'this expense does not need your confirmation',
          );
        }
        if (!reason.trim()) {
          throw err('validation_error', 'reason is required');
        }
        p.confirmation = 'disputed';
        p.dispute_reason = reason.trim();
        log(
          g,
          me,
          'expense_disputed',
          'expense',
          e.id,
          `${me.display_name} disputed ${e.description}: ${reason.trim()}`,
          { reason: reason.trim() },
        );
        return expenseOut(e, me);
      }),

    getBalances: (id, simplify) =>
      respond((): GroupBalances => {
        const { g, me } = membership(id);
        const b = balances(id);
        const simplified = simplify ?? g.simplify_debts;
        const all = membersOf(id);
        const nets = new Map(
          all
            .map(m => [m.id, b.net(m.id)] as [string, number])
            .filter(([, v]) => v !== 0),
        );
        const edges = simplified
          ? simplifyDebts(
              nets,
              all.map(m => m.id),
            )
          : pairwiseTransfers(b.edges);
        return {
          group_id: id,
          simplified,
          my_net_paise: b.net(me.id),
          members: all
            .filter(m => m.status === 'active' || b.net(m.id) !== 0)
            .map(m => ({
              member_id: m.id,
              display_name: m.display_name,
              is_me: m.id === me.id,
              paid_paise: b.paid.get(m.id) ?? 0,
              owed_paise: b.owed.get(m.id) ?? 0,
              settled_paid_paise: b.sPaid.get(m.id) ?? 0,
              settled_received_paise: b.sRecv.get(m.id) ?? 0,
              net_paise: b.net(m.id),
            })),
          transfers: edges.map(([f, t, a]) => ({
            from_member_id: f,
            from_name: nameOf(f),
            to_member_id: t,
            to_name: nameOf(t),
            amount_paise: a,
          })),
        };
      }),
    listSettlements: id =>
      respond(() => {
        membership(id);
        return activeSettlements(id);
      }),
    addSettlement: (id, body) =>
      respond(() => {
        const { g, me } = membership(id);
        requireOpen(g);
        if (body.from_member_id === body.to_member_id) {
          throw err(
            'validation_error',
            'payer and receiver must be different members',
          );
        }
        const f = memberIn(id, body.from_member_id, false);
        const t = memberIn(id, body.to_member_id, false);
        if (me.id !== f.id && me.id !== t.id) {
          requireAdmin(me, 'record payments between other members');
        }
        if (!(body.amount_paise > 0)) {
          throw err('validation_error', 'amount must be positive');
        }
        const s: MSettlement = {
          id: uuid(),
          group_id: id,
          from_member_id: f.id,
          from_name: f.display_name,
          to_member_id: t.id,
          to_name: t.display_name,
          amount_paise: body.amount_paise,
          occurred_at: body.occurred_at ?? iso(),
          note: body.note ?? null,
          created_by_member_id: me.id,
          created_at: iso(),
          deleted: false,
        };
        st().settlements.push(s);
        g.updated_at = iso();
        log(
          g,
          me,
          'settlement_added',
          'settlement',
          s.id,
          `${f.display_name} paid ${t.display_name} ${rupees(s.amount_paise)}`,
        );
        return s;
      }),
    deleteSettlement: (id, sid) =>
      respond(() => {
        const { g, me } = membership(id);
        const s = st().settlements.find(
          x => x.id === sid && x.group_id === id && !x.deleted,
        );
        if (!s) {
          throw err('not_found', 'settlement not found');
        }
        if (s.created_by_member_id !== me.id) {
          requireAdmin(me, "delete other members' payments");
        }
        s.deleted = true;
        log(
          g,
          me,
          'settlement_deleted',
          'settlement',
          s.id,
          `${me.display_name} removed the payment ${s.from_name} → ${
            s.to_name
          } (${rupees(s.amount_paise)})`,
        );
      }),

    createInvite: (id, body) =>
      respond(() => {
        const { g, me } = membership(id);
        requireAdmin(me, 'invite people');
        requireOpen(g);
        const role = body?.role ?? 'member';
        if (role === 'admin' && me.role !== 'owner') {
          throw err('forbidden', 'only the owner can invite admins');
        }
        if (body?.member_id) {
          const t = memberIn(id, body.member_id);
          if (t.user !== null) {
            throw err('conflict', `${t.display_name} has already joined`);
          }
        }
        return makeInvite(g, me, body?.member_id ?? null, role);
      }),
    previewInvite: token =>
      respond(() => {
        const inv = findInvite(token);
        const g = st().groups.find(x => x.id === inv.group_id)!;
        return {
          group_id: g.id,
          group_name: g.name,
          group_type: g.type,
          icon_letter: g.icon_letter,
          invited_by: nameOf(inv.created_by_member_id),
          member_name: inv.member_id ? nameOf(inv.member_id) : null,
          member_count: membersOf(g.id).filter(m => m.status === 'active')
            .length,
          expires_at: inv.expires_at,
          already_member: membersOf(g.id).some(
            m => m.user === 'me' && m.status === 'active',
          ),
        };
      }),
    join: token =>
      respond(() => {
        const inv = findInvite(token);
        const g = st().groups.find(x => x.id === inv.group_id)!;
        const existing = membersOf(g.id).find(
          m => m.user === 'me' && m.status === 'active',
        );
        if (existing) {
          return groupOut(g, existing);
        }
        let me: MMember;
        if (inv.member_id) {
          me = memberIn(g.id, inv.member_id);
          if (me.user !== null) {
            throw err(
              'conflict',
              'the member this invite was for is no longer available',
            );
          }
          me.user = 'me';
        } else {
          me = {
            id: uuid(),
            group_id: g.id,
            user: 'me',
            display_name: db.me.profile.display_name ?? 'You',
            person_id: null,
            role: inv.role,
            status: 'active',
            joined_at: iso(),
          };
          st().members.push(me);
        }
        me.role = inv.role;
        me.joined_at = iso();
        inv.accepted = true;
        log(
          g,
          me,
          'member_joined',
          'member',
          me.id,
          `${me.display_name} joined`,
        );
        return groupOut(g, me);
      }),
    shareLedgerWithPerson: personId =>
      respond(() => {
        const p = db.persons.find(x => x.id === personId);
        if (!p) {
          throw err('not_found', 'person not found');
        }
        const s = st();
        let g = s.groups.find(x => x.person_id === personId && !x.archived_at);
        let me: MMember;
        const created = !g;
        if (!g) {
          ({ g, me } = newGroup(
            `Ledger with ${p.display_name}`,
            'other',
            null,
            true,
            null,
            [{ display_name: p.display_name, person_id: p.id }],
            p.id,
          ));
        } else {
          me = membership(g.id).me;
        }
        const other = membersOf(g.id).find(m => m.id !== me.id)!;
        if (other.user !== null) {
          throw err(
            'conflict',
            `${p.display_name} has already joined this shared ledger`,
          );
        }
        const invite = makeInvite(g, me, other.id, 'member');
        return { group: groupOut(g, me), invite, created };
      }),

    listActivity: (id, params) =>
      respond(() => {
        membership(id);
        const all = st().activity.filter(a => a.group_id === id);
        const limit = params?.limit ?? 100;
        const offset = params?.offset ?? 0;
        return {
          items: all
            .slice(offset, offset + limit)
            .map(({ group_id: _gid, ...a }) => ({
              ...a,
              actor_name: a.actor_member_id ? nameOf(a.actor_member_id) : null,
            })),
          total: all.length,
          limit,
          offset,
        };
      }),
    getReport: (id, range) =>
      respond(() => {
        const { g } = membership(id);
        const inRange = (d: string) =>
          (!range?.from || d >= range.from) &&
          (!range?.to || d.slice(0, 10) <= range.to);
        const exps = activeExpenses(id).filter(e => inRange(e.occurred_at));
        const paid = new Map<string, number>();
        const owed = new Map<string, number>();
        const cats = new Map<string, [number, number]>();
        exps.forEach(e => {
          e.parts.forEach(p => {
            paid.set(p.member_id, (paid.get(p.member_id) ?? 0) + p.paid_paise);
            owed.set(p.member_id, (owed.get(p.member_id) ?? 0) + p.owed_paise);
          });
          const k = e.category_name ?? 'Uncategorized';
          const c = cats.get(k) ?? [0, 0];
          cats.set(k, [c[0] + e.amount_paise, c[1] + 1]);
        });
        return {
          group_id: g.id,
          from: range?.from ?? null,
          to: range?.to ?? null,
          total_spend_paise: exps.reduce((a, e) => a + e.amount_paise, 0),
          expense_count: exps.length,
          settlement_paise: activeSettlements(id)
            .filter(s => inRange(s.occurred_at))
            .reduce((a, s) => a + s.amount_paise, 0),
          disputed_count: exps.filter(e => status(e) === 'disputed').length,
          by_member: membersOf(id)
            .filter(
              m => m.status === 'active' || paid.get(m.id) || owed.get(m.id),
            )
            .map(m => ({
              member_id: m.id,
              display_name: m.display_name,
              paid_paise: paid.get(m.id) ?? 0,
              owed_paise: owed.get(m.id) ?? 0,
            })),
          by_category: [...cats.entries()]
            .sort((a, b) => b[1][0] - a[1][0])
            .map(([label, [total_paise, count]]) => ({
              label,
              total_paise,
              count,
            })),
        };
      }),
    exportCsv: id =>
      respond(() => {
        membership(id);
        const ms = membersOf(id);
        const r = (p: number) => (p / 100).toFixed(2);
        const cell = (v: string) =>
          /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
        const lines = [
          [
            'date',
            'type',
            'description',
            'category',
            'amount_inr',
            'amount_paise',
            'status',
            ...ms.map(m => `${m.display_name} paid`),
            ...ms.map(m => `${m.display_name} share`),
          ]
            .map(cell)
            .join(','),
        ];
        const rows: [string, string[]][] = [
          ...activeExpenses(id).map((e): [string, string[]] => [
            e.occurred_at,
            [
              e.occurred_at.slice(0, 10),
              'expense',
              e.description,
              e.category_name ?? '',
              r(e.amount_paise),
              String(e.amount_paise),
              status(e),
              ...ms.map(m =>
                r(e.parts.find(p => p.member_id === m.id)?.paid_paise ?? 0),
              ),
              ...ms.map(m =>
                r(e.parts.find(p => p.member_id === m.id)?.owed_paise ?? 0),
              ),
            ],
          ]),
          ...activeSettlements(id).map((s): [string, string[]] => [
            s.occurred_at,
            [
              s.occurred_at.slice(0, 10),
              'payment',
              `${s.from_name} paid ${s.to_name}`,
              '',
              r(s.amount_paise),
              String(s.amount_paise),
              'recorded',
              ...ms.map(() => ''),
              ...ms.map(() => ''),
            ],
          ]),
        ];
        rows
          .sort((a, b) => a[0].localeCompare(b[0]))
          .forEach(([, row]) => lines.push(row.map(cell).join(',')));
        const b = balances(id);
        lines.push(
          '',
          `summary,total_spend_inr,${r(
            activeExpenses(id).reduce((a, e) => a + e.amount_paise, 0),
          )}`,
        );
        ms.forEach(m =>
          lines.push(
            ['balance', m.display_name, r(b.net(m.id))].map(cell).join(','),
          ),
        );
        return `${lines.join('\n')}\n`;
      }),

    getHousehold: (id, month) =>
      respond((): Household => {
        const { g, me } = membership(id);
        if (g.type !== 'family') {
          throw err(
            'bad_request',
            'household sharing is only available for family groups',
          );
        }
        const m = month ?? now().toISOString().slice(0, 7);
        const inMonth = (d: string) => d.slice(0, 7) === m;
        const exps = activeExpenses(id).filter(e => inMonth(e.occurred_at));
        const linked = new Set(exps.map(e => e.transaction_id).filter(Boolean));
        const byMember = new Map<string, number>();
        exps.forEach(e =>
          e.parts.forEach(p =>
            byMember.set(
              p.member_id,
              (byMember.get(p.member_id) ?? 0) + p.paid_paise,
            ),
          ),
        );
        let shared = 0;
        const items: HouseholdItem[] = [];
        st()
          .shared.filter(s => s.group_id === id)
          .forEach(s => {
            const it = householdItem(s, me);
            if (!it || !inMonth(it.occurred_at)) {
              return;
            }
            items.push(it);
            if (s.transaction_id && linked.has(s.transaction_id)) {
              return;
            }
            const c = it.direction === 'out' ? it.amount_paise : 0;
            shared += c;
            byMember.set(s.member_id, (byMember.get(s.member_id) ?? 0) + c);
          });
        items.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
        const groupTotal = exps.reduce((a, e) => a + e.amount_paise, 0);
        const spent = groupTotal + shared;
        const [y, mo] = m.split('-').map(Number);
        return {
          group_id: id,
          month: m,
          period_from: new Date(
            Date.UTC(y, mo - 1, 1) - 330 * 60000,
          ).toISOString(),
          period_to: new Date(Date.UTC(y, mo, 1) - 330 * 60000).toISOString(),
          budget_paise: g.monthly_budget_paise,
          spent_paise: spent,
          remaining_paise:
            g.monthly_budget_paise !== null
              ? g.monthly_budget_paise - spent
              : null,
          group_expense_paise: groupTotal,
          shared_paise: shared,
          by_member: membersOf(id)
            .filter(x => x.status === 'active' || byMember.get(x.id))
            .map(x => ({
              member_id: x.id,
              display_name: x.display_name,
              total_paise: byMember.get(x.id) ?? 0,
            })),
          items,
        };
      }),
    shareTransaction: (id, body) =>
      respond(() => {
        const { g, me } = membership(id);
        if (g.type !== 'family') {
          throw err(
            'bad_request',
            'household sharing is only available for family groups',
          );
        }
        requireOpen(g);
        const t = myTx(body.transaction_id);
        let row = st().shared.find(
          s => s.group_id === id && s.transaction_id === t.id,
        );
        if (!row) {
          row = {
            id: uuid(),
            group_id: id,
            member_id: me.id,
            transaction_id: t.id,
            include_note: !!body.include_note,
          };
          st().shared.push(row);
          log(
            g,
            me,
            'transaction_shared',
            'shared_transaction',
            row.id,
            `${me.display_name} shared ${rupees(t.amount_paise)}${
              t.category_name ? ` · ${t.category_name}` : ''
            }`,
          );
        } else {
          row.include_note = !!body.include_note;
        }
        return householdItem(row, me)!;
      }),
    unshareTransaction: (id, tid) =>
      respond(() => {
        const { g, me } = membership(id);
        const s = st();
        const row = s.shared.find(
          x =>
            x.group_id === id &&
            x.transaction_id === tid &&
            x.member_id === me.id,
        );
        if (!row) {
          throw err('not_found', 'shared transaction not found');
        }
        s.shared = s.shared.filter(x => x !== row);
        log(
          g,
          me,
          'transaction_unshared',
          'shared_transaction',
          row.id,
          `${me.display_name} made a transaction private again`,
        );
      }),
  };
}

// ---------------- demo seed ----------------
function seedGroups(db: MockDb, now: () => Date): State {
  const s: State = {
    groups: [],
    members: [],
    expenses: [],
    settlements: [],
    invites: [],
    activity: [],
    shared: [],
  };
  const t0 = now().getTime();
  const daysAgo = (d: number, h = 14) =>
    new Date(t0 - d * 86400000 + (h - 12) * 3600000).toISOString();
  const myName = db.me.profile.display_name ?? 'You';
  const person = (name: string) =>
    db.persons.find(p => p.display_name === name)?.id ?? null;

  const group = (
    name: string,
    type: GroupType,
    ago: number,
    extra: Partial<MGroup> = {},
  ): MGroup => {
    const g: MGroup = {
      id: uuid(),
      name,
      type,
      icon_letter: name[0].toUpperCase(),
      simplify_debts: true,
      monthly_budget_paise: null,
      person_id: null,
      archived_at: null,
      created_at: daysAgo(ago),
      updated_at: daysAgo(ago),
      ...extra,
    };
    s.groups.push(g);
    return g;
  };
  const member = (
    g: MGroup,
    name: string,
    user: string | null,
    role: GroupRole = 'member',
    personName?: string,
  ): MMember => {
    const m: MMember = {
      id: uuid(),
      group_id: g.id,
      user,
      display_name: name,
      person_id: personName ? person(personName) : null,
      role,
      status: 'active',
      joined_at: user ? g.created_at : null,
    };
    s.members.push(m);
    return m;
  };
  const act = (
    g: MGroup,
    actor: MMember | null,
    action: string,
    summary: string,
    at: string,
    entity_type = 'expense',
    entity_id: UUID | null = null,
  ) =>
    s.activity.push({
      id: uuid(),
      group_id: g.id,
      action,
      entity_type,
      entity_id,
      summary,
      actor_member_id: actor?.id ?? null,
      details: null,
      created_at: at,
    });
  const expense = (
    g: MGroup,
    by: MMember,
    description: string,
    category: string | null,
    amount: number,
    ago: number,
    method: SplitMethod,
    split: [MMember, number | null][],
    payers: [MMember, number][],
    confirm: Record<string, Confirmation | null> = {},
    dispute?: string,
  ) => {
    const owed = computeSplit(
      amount,
      method,
      split.map(([, v]) => v),
    );
    const parts = new Map<string, MPart>();
    split.forEach(([m, v], i) =>
      parts.set(m.id, {
        member_id: m.id,
        paid_paise: 0,
        owed_paise: owed[i],
        split_value: method === 'equal' ? null : v,
        confirmation: null,
        dispute_reason: null,
      }),
    );
    payers.forEach(([m, a]) => {
      const p = parts.get(m.id) ?? {
        member_id: m.id,
        paid_paise: 0,
        owed_paise: 0,
        split_value: null,
        confirmation: null,
        dispute_reason: null,
      };
      p.paid_paise += a;
      parts.set(m.id, p);
    });
    parts.forEach(p => {
      const m = s.members.find(x => x.id === p.member_id)!;
      if (m.user !== null && m.id !== by.id && p.owed_paise > 0) {
        p.confirmation = confirm[m.display_name] ?? 'confirmed';
        if (p.confirmation === 'disputed') {
          p.dispute_reason = dispute ?? null;
        }
      }
    });
    const e: MExpense = {
      id: uuid(),
      group_id: g.id,
      created_by_member_id: by.id,
      description,
      category_name: category,
      amount_paise: amount,
      occurred_at: daysAgo(ago, 20),
      split_method: method,
      note: null,
      transaction_id: null,
      deleted_at: null,
      created_at: daysAgo(ago, 20),
      updated_at: daysAgo(ago, 20),
      parts: [...parts.values()],
    };
    s.expenses.push(e);
    act(
      g,
      by,
      'expense_added',
      `${by.display_name} added ${description} (${formatPaise(amount)})`,
      e.created_at,
      'expense',
      e.id,
    );
    if (e.created_at > g.updated_at) {
      g.updated_at = e.created_at;
    }
    return e;
  };

  // Goa trip: you + Sagar K (joined the app) + Priya, Ravi (placeholders)
  const goa = group('Goa trip', 'trip', 24);
  const gMe = member(goa, myName, 'me', 'owner');
  const gSagar = member(goa, 'Sagar K', 'u-sagar', 'admin', 'Sagar K');
  const gPriya = member(goa, 'Priya', null, 'member', 'Priya');
  const gRavi = member(goa, 'Ravi', null, 'member', 'Ravi');
  act(
    goa,
    gMe,
    'group_created',
    `${myName} created Goa trip`,
    goa.created_at,
    'group',
    goa.id,
  );
  act(
    goa,
    gSagar,
    'member_joined',
    'Sagar K joined',
    daysAgo(23),
    'member',
    gSagar.id,
  );
  const all4 = [gMe, gSagar, gPriya, gRavi];
  expense(
    goa,
    gMe,
    'Villa booking',
    'Travel',
    2400000,
    20,
    'equal',
    all4.map(m => [m, null]),
    [[gMe, 2400000]],
  );
  expense(
    goa,
    gSagar,
    'Scooter rentals',
    'Travel',
    360000,
    19,
    'shares',
    [
      [gMe, 1],
      [gSagar, 1],
      [gPriya, 1],
      [gRavi, 0],
    ],
    [[gSagar, 360000]],
  );
  expense(
    goa,
    gPriya,
    'Seafood dinner at Britto’s',
    'Food',
    645000,
    18,
    'equal',
    all4.map(m => [m, null]),
    [
      [gPriya, 400000],
      [gMe, 245000],
    ],
  );
  expense(
    goa,
    gSagar,
    'Parasailing',
    'Entertainment',
    480000,
    17,
    'exact',
    [
      [gMe, 160000],
      [gSagar, 160000],
      [gRavi, 160000],
    ],
    [[gSagar, 480000]],
    { [myName]: 'pending' },
  );
  expense(
    goa,
    gSagar,
    'Petrol',
    'Petrol',
    150050,
    16,
    'equal',
    all4.map(m => [m, null]),
    [[gSagar, 150050]],
    { [myName]: 'disputed' },
    'I wasn’t on the second scooter ride',
  );
  const st1: MSettlement = {
    id: uuid(),
    group_id: goa.id,
    from_member_id: gRavi.id,
    from_name: 'Ravi',
    to_member_id: gMe.id,
    to_name: myName,
    amount_paise: 300000,
    occurred_at: daysAgo(10),
    note: 'UPI',
    created_by_member_id: gMe.id,
    created_at: daysAgo(10),
    deleted: false,
  };
  s.settlements.push(st1);
  act(
    goa,
    gMe,
    'settlement_added',
    `Ravi paid ${myName} ${formatPaise(300000)}`,
    st1.created_at,
    'settlement',
    st1.id,
  );

  // Flat 402: roommates
  const flat = group('Flat 402', 'roommates', 60, { simplify_debts: false });
  const fMe = member(flat, myName, 'me', 'owner');
  const fKiran = member(flat, 'Kiran', 'u-kiran', 'member', 'Kiran');
  const fSagarM = member(flat, 'Sagar M', null, 'member', 'Sagar M');
  act(
    flat,
    fMe,
    'group_created',
    `${myName} created Flat 402`,
    flat.created_at,
    'group',
    flat.id,
  );
  const trio = [fMe, fKiran, fSagarM];
  expense(
    flat,
    fMe,
    'December rent',
    'Rent',
    4500000,
    9,
    'percent',
    [
      [fMe, 4000],
      [fKiran, 3000],
      [fSagarM, 3000],
    ],
    [[fMe, 4500000]],
  );
  expense(
    flat,
    fKiran,
    'Electricity bill',
    'Bills',
    284700,
    6,
    'equal',
    trio.map(m => [m, null]),
    [[fKiran, 284700]],
    { [myName]: 'pending' },
  );
  expense(
    flat,
    fMe,
    'Wi-Fi (3 months)',
    'Bills',
    177000,
    4,
    'equal',
    trio.map(m => [m, null]),
    [[fMe, 177000]],
  );
  expense(
    flat,
    fKiran,
    'Groceries – DMart',
    'Groceries',
    312500,
    2,
    'equal',
    trio.map(m => [m, null]),
    [[fKiran, 312500]],
  );

  // Home: family with a shared monthly budget
  const home = group('Home', 'family', 120, { monthly_budget_paise: 6000000 });
  const hMe = member(home, myName, 'me', 'owner');
  const hAmma = member(home, 'Amma', 'u-amma', 'admin', 'Amma');
  act(
    home,
    hMe,
    'group_created',
    `${myName} created Home`,
    home.created_at,
    'group',
    home.id,
  );
  expense(
    home,
    hAmma,
    'Monthly groceries',
    'Groceries',
    1240000,
    5,
    'equal',
    [
      [hMe, null],
      [hAmma, null],
    ],
    [[hAmma, 1240000]],
  );
  expense(
    home,
    hMe,
    'Maid salary',
    'Bills',
    600000,
    3,
    'equal',
    [
      [hMe, null],
      [hAmma, null],
    ],
    [[hMe, 600000]],
  );
  const snap = (
    amount: number,
    category: string,
    ago: number,
    note: string | null = null,
  ) => ({
    amount_paise: amount,
    direction: 'out' as const,
    category_name: category,
    occurred_at: daysAgo(ago),
    note,
  });
  s.shared.push({
    id: uuid(),
    group_id: home.id,
    member_id: hAmma.id,
    transaction_id: null,
    include_note: false,
    snapshot: snap(185000, 'Health', 4, 'Pharmacy'),
  });
  s.shared.push({
    id: uuid(),
    group_id: home.id,
    member_id: hAmma.id,
    transaction_id: null,
    include_note: true,
    snapshot: snap(92000, 'Bills', 2, 'Gas cylinder'),
  });
  const myRecent = db.transactions
    .filter(
      t =>
        t.direction === 'out' &&
        t.status === 'success' &&
        t.kind === 'expense' &&
        t.occurred_at.slice(0, 7) === now().toISOString().slice(0, 7),
    )
    .slice(0, 2);
  myRecent.forEach(t =>
    s.shared.push({
      id: uuid(),
      group_id: home.id,
      member_id: hMe.id,
      transaction_id: t.id,
      include_note: false,
    }),
  );

  // An invite waiting for you (used by the demo deep link)
  const trek = group('Weekend trek', 'event', 3);
  const tPriya = member(trek, 'Priya', 'u-priya', 'owner');
  member(trek, 'Kiran', 'u-kiran');
  s.invites.push({
    id: uuid(),
    token: DEMO_JOIN_TOKEN,
    group_id: trek.id,
    member_id: null,
    role: 'member',
    created_by_member_id: tPriya.id,
    expires_at: new Date(t0 + 10 * 86400000).toISOString(),
    accepted: false,
  });
  act(
    trek,
    tPriya,
    'group_created',
    'Priya created Weekend trek',
    trek.created_at,
    'group',
    trek.id,
  );

  s.activity.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return s;
}
