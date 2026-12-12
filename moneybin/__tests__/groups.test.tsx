/**
 * Groups & shared expenses (E01-E07, B12): split maths, demo-mode API, deep links, screens.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type { Api } from '../src/api/Api';
import { DEMO_JOIN_TOKEN } from '../src/api/groups/mockGroups';
import {
  allocate,
  computeSplit,
  pairwiseTransfers,
  previewSplit,
  simplifyDebts,
} from '../src/api/groups/splitMath';
import { createMockApi } from '../src/api/mock/mockApi';
import { MainApp } from '../src/navigation/AppNavigator';
import { useNav } from '../src/navigation/NavContext';
import { toSplitValue } from '../src/screens/groups/ExpenseEditorSheet';
import { parseJoinToken } from '../src/screens/groups/deepLinks';
import { DataProvider } from '../src/state/DataContext';
import { PrefsProvider } from '../src/state/PrefsContext';
import { SessionProvider, useSession } from '../src/state/SessionContext';
import { ToastProvider } from '../src/state/ToastContext';
import { ThemeProvider } from '../src/theme';

const NOW = new Date('2026-12-11T06:30:00.000Z');
const setup = () => createMockApi({ latencyMs: 0, now: () => NOW });

describe('split maths (mirrors backend)', () => {
  test('equal split distributes the remainder deterministically', () => {
    expect(computeSplit(10000, 'equal', [null, null, null])).toEqual([
      3334, 3333, 3333,
    ]);
    expect(allocate(10001, [1, 1, 1])).toEqual([3334, 3334, 3333]);
    expect(allocate(99999, [1, 1, 1, 1, 1, 1, 1]).reduce((a, b) => a + b)).toBe(
      99999,
    );
  });

  test('percent and shares always sum exactly', () => {
    expect(computeSplit(100, 'shares', [1, 1, 1])).toEqual([34, 33, 33]);
    expect(computeSplit(10000, 'percent', [3333, 3333, 3334])).toEqual([
      3333, 3333, 3334,
    ]);
    expect(() => computeSplit(1000, 'percent', [5000, 4000])).toThrow();
    expect(() => computeSplit(1000, 'exact', [600, 399])).toThrow();
  });

  test('live remainder indicator', () => {
    expect(previewSplit(100000, 'exact', [40000, 50000])).toMatchObject({
      remainder: 10000,
      valid: false,
    });
    expect(previewSplit(100000, 'percent', [6000, 5000])).toMatchObject({
      remainder: -1000,
      valid: false,
    });
    expect(previewSplit(100000, 'percent', [5000, 5000]).valid).toBe(true);
    expect(toSplitValue('percent', '33.33')).toBe(3333);
    expect(toSplitValue('exact', '1,250.50')).toBe(125050);
    expect(toSplitValue('shares', '2')).toBe(2);
  });

  test('simplify debts: A→B→C becomes A→C', () => {
    const net = new Map([
      ['A', -10],
      ['B', 0],
      ['C', 10],
    ]);
    expect(simplifyDebts(net, ['A', 'B', 'C'])).toEqual([['A', 'C', 10]]);
    expect(
      pairwiseTransfers([
        ['A', 'B', 10],
        ['B', 'A', 4],
      ]),
    ).toEqual([['A', 'B', 6]]);
  });
});

describe('deep links', () => {
  const tok = 'abcDEF123_-xyz.0123456789abcdefGHIJ';
  test('parses app links, https fallback and bare tokens', () => {
    expect(parseJoinToken(`moneytrack://join/${tok}`)).toBe(tok);
    expect(parseJoinToken(`https://moneybin.onrender.com/j/${tok}`)).toBe(tok);
    expect(parseJoinToken(tok)).toBe(tok);
    expect(parseJoinToken('moneytrack://somewhere/else')).toBeNull();
    expect(parseJoinToken('hello')).toBeNull();
    expect(parseJoinToken(null)).toBeNull();
  });
});

describe('mock groups API', () => {
  test('seeded groups have balances that sum to zero', async () => {
    const api = setup();
    const groups = await api.groups.list();
    expect(groups.map(g => g.name)).toEqual(
      expect.arrayContaining(['Goa trip', 'Flat 402', 'Home']),
    );
    expect(groups.map(g => g.name)).not.toContain('Weekend trek'); // not a member yet
    for (const g of groups) {
      const b = await api.groups.getBalances(g.id);
      expect(b.members.reduce((a, m) => a + m.net_paise, 0)).toBe(0);
      expect(b.my_net_paise).toBe(g.my_balance_paise);
    }
    const goa = groups.find(g => g.name === 'Goa trip')!;
    expect(goa.pending_confirmation_count).toBe(1);
  });

  test('create, add expense with exact split, settle, activity', async () => {
    const api = setup();
    const g = await api.groups.create({
      name: 'Dinner club',
      type: 'event',
      members: [{ display_name: 'Ravi' }, { display_name: 'Meena' }],
    });
    expect(g.icon_letter).toBe('D');
    const [me, ravi, meena] = g.members;
    await expect(
      api.groups.addExpense(g.id, {
        description: 'Bad',
        amount_paise: 1000,
        split_method: 'exact',
        splits: [
          { member_id: me.id, value: 500 },
          { member_id: ravi.id, value: 499 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'validation_error' });
    const e = await api.groups.addExpense(g.id, {
      description: 'Dinner',
      amount_paise: 10000,
    });
    expect(e.parts.map(p => p.owed_paise)).toEqual([3334, 3333, 3333]);
    const b = await api.groups.getBalances(g.id);
    expect(b.my_net_paise).toBe(6666);
    await api.groups.addSettlement(g.id, {
      from_member_id: ravi.id,
      to_member_id: me.id,
      amount_paise: 3333,
    });
    expect((await api.groups.getBalances(g.id)).my_net_paise).toBe(3333);
    await expect(api.groups.removeMember(g.id, meena.id)).rejects.toMatchObject(
      { code: 'conflict' },
    );
    const acts = await api.groups.listActivity(g.id);
    expect(acts.items[0].action).toBe('settlement_added');
    const csv = await api.groups.exportCsv(g.id);
    expect(csv.split('\n')[0]).toContain('Ravi paid');
  });

  test('confirm / dispute an expense added by someone else', async () => {
    const api = setup();
    const goa = (await api.groups.list()).find(g => g.name === 'Goa trip')!;
    const page = await api.groups.listExpenses(goa.id);
    const pending = page.items.find(e => e.my_confirmation === 'pending')!;
    expect(pending.can_edit).toBe(true); // I'm the owner
    const disputed = await api.groups.disputeExpense(
      goa.id,
      pending.id,
      'Wrong amount',
    );
    expect(disputed.status).toBe('disputed');
    const ok = await api.groups.confirmExpense(goa.id, pending.id);
    expect(ok.my_confirmation).toBe('confirmed');
  });

  test('linking a ledger transaction makes you the payer', async () => {
    const api = setup();
    const g = await api.groups.create({
      name: 'Trip',
      type: 'trip',
      members: [{ display_name: 'Ravi' }],
    });
    const tx = (await api.listTransactions({ direction: 'out', limit: 5 }))
      .items[0];
    const e = await api.groups.addExpense(g.id, {
      description: 'From ledger',
      transaction_id: tx.id,
    });
    expect(e.amount_paise).toBe(tx.amount_paise);
    expect(e.my_paid_paise).toBe(tx.amount_paise);
    await expect(
      api.groups.addExpense(g.id, { description: 'x', transaction_id: tx.id }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });

  test('household: shared items hide notes, budget math', async () => {
    const api = setup();
    const home = (await api.groups.list()).find(g => g.type === 'family')!;
    const h = await api.groups.getHousehold(home.id, '2026-12');
    expect(h.budget_paise).toBe(6000000);
    expect(h.spent_paise).toBe(h.group_expense_paise + h.shared_paise);
    const pharmacy = h.items.find(i => i.category_name === 'Health');
    expect(pharmacy?.note).toBeNull(); // not shared by Amma
    const gas = h.items.find(i => i.note === 'Gas cylinder');
    expect(gas?.is_mine).toBe(false);
    expect(gas?.transaction_id).toBeNull();
    const trip = await api.groups.create({ name: 'Trip', type: 'trip' });
    await expect(api.groups.getHousehold(trip.id)).rejects.toMatchObject({
      code: 'bad_request',
    });
  });

  test('join via invite and share a ledger with a person', async () => {
    const api = setup();
    const preview = await api.groups.previewInvite(DEMO_JOIN_TOKEN);
    expect(preview).toMatchObject({
      group_name: 'Weekend trek',
      already_member: false,
    });
    const joined = await api.groups.join(DEMO_JOIN_TOKEN);
    expect(joined.my_role).toBe('member');
    expect((await api.groups.list()).map(g => g.name)).toContain(
      'Weekend trek',
    );
    await expect(api.groups.createInvite(joined.id, {})).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(api.groups.get('nope')).rejects.toMatchObject({
      code: 'not_found',
    });

    const sagar = (await api.listPersons('Sagar M'))[0];
    const r = await api.groups.shareLedgerWithPerson(sagar.id);
    expect(r.created).toBe(true);
    expect(r.group.member_count).toBe(2);
    expect(r.invite.url).toMatch(/^moneytrack:\/\/join\//);
    expect(r.invite.member_name).toBe('Sagar M');
  });
});

// ---------------- screens ----------------
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

let navRef: ReturnType<typeof useNav> | null = null;
let apiRef: Api | null = null;
function Probe() {
  navRef = useNav();
  apiRef = useSession().api;
  return null;
}

function allText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
    .join(' ');
}

describe('groups screens', () => {
  beforeAll(() => jest.useFakeTimers());
  afterAll(() => jest.useRealTimers());

  async function flush() {
    for (let i = 0; i < 4; i++) {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(600);
      });
    }
  }

  test('groups list, group detail tabs and add-expense sheet render', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <PrefsProvider initial={{ onboarded: true, theme: 'dark' }}>
          <SessionProvider initialSession={{ mode: 'demo' }}>
            <ThemeProvider name="dark">
              <DataProvider>
                <ToastProvider>
                  <MainApp>
                    <Probe />
                  </MainApp>
                </ToastProvider>
              </DataProvider>
            </ThemeProvider>
          </SessionProvider>
        </PrefsProvider>,
      );
    });
    await flush();
    await ReactTestRenderer.act(async () => {
      navRef!.pushInTab('people', 'People', undefined);
    });
    await flush();
    const groupsTab = tree!.root.find(
      n =>
        n.props.accessibilityRole === 'tab' &&
        n.props.accessibilityLabel === 'Groups',
    );
    await ReactTestRenderer.act(async () => {
      groupsTab.props.onPress();
    });
    await flush();
    let text = allText(tree!);
    expect(text).toContain('Goa trip');
    expect(text).toContain('Flat 402');
    expect(text).toContain('1 to check');

    let groups: Awaited<ReturnType<Api['groups']['list']>> = [];
    apiRef!.groups.list().then(g => {
      groups = g;
    });
    await flush();
    const goa = groups.find(g => g.name === 'Goa trip')!;
    await ReactTestRenderer.act(async () => {
      navRef!.push('GroupDetail', { id: goa.id });
    });
    await flush();
    text = allText(tree!);
    expect(text).toContain('Villa booking');
    expect(text).toContain('Someone paid back');
    expect(text).not.toContain("Couldn't load this");

    const expectAfterTab = async (label: string, needle: string) => {
      const tab = tree!.root.find(
        n => n.props.accessibilityLabel === label && !!n.props.onPress,
      );
      await ReactTestRenderer.act(async () => {
        tab.props.onPress();
      });
      await flush();
      expect(allText(tree!)).toContain(needle);
    };
    await expectAfterTab('⚖️ Who pays whom', 'Who should pay whom');
    await expectAfterTab('🕘 History', 'created Goa trip');

    const add = tree!.root.find(
      n => n.props.testID === 'group-add-expense' && !!n.props.onPress,
    );
    await ReactTestRenderer.act(async () => {
      add.props.onPress();
    });
    await flush();
    text = allText(tree!);
    expect(text).toContain('Step 1 of 5');
    expect(text).toContain('What was it for?');

    const home = groups.find(g => g.type === 'family')!;
    await ReactTestRenderer.act(async () => {
      navRef!.push('GroupDetail', { id: home.id });
    });
    await flush();
    expect(allText(tree!)).toContain('Home spending this month');

    await ReactTestRenderer.act(async () => {
      tree!.unmount();
    });
  }, 60000);
});

test('demo invite link passes the join-link check', () => {
  expect(parseJoinToken(DEMO_JOIN_TOKEN)).toBe(DEMO_JOIN_TOKEN);
  expect(parseJoinToken(`https://moneybin.onrender.com/j/${DEMO_JOIN_TOKEN}`)).toBe(DEMO_JOIN_TOKEN);
});
