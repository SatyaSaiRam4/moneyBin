/**
 * Accuracy, data integrity & privacy: mock API rules, offline queue, and new screens.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type { Api } from '../src/api/Api';
import { ApiError } from '../src/api/client';
import { createMockApi } from '../src/api/mock/mockApi';
import type { Transaction } from '../src/api/types';
import { MainApp } from '../src/navigation/AppNavigator';
import { useNav } from '../src/navigation/NavContext';
import type { RouteName, TabKey } from '../src/navigation/routes';
import {
  OfflineQueue,
  flushOffline,
  isLocalId,
  queueOf,
  withOfflineQueue,
} from '../src/services/offlineQueue';
import { DataProvider } from '../src/state/DataContext';
import { PrefsProvider } from '../src/state/PrefsContext';
import { SessionProvider, useSession } from '../src/state/SessionContext';
import { ToastProvider } from '../src/state/ToastContext';
import { ThemeProvider } from '../src/theme';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

const NOW = new Date('2026-12-11T06:30:00.000Z');
const mock = () => createMockApi({ latencyMs: 0, now: () => NOW });

const memoryStore = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: async (k: string) => m.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: async (k: string) => {
      m.delete(k);
    },
  };
};

describe('mock accuracy rules', () => {
  test('client_id makes create idempotent', async () => {
    const api = mock();
    const body = {
      amount_paise: 1234,
      direction: 'out' as const,
      occurred_at: NOW.toISOString(),
      client_id: 'offline-key-1',
    };
    const a = await api.createTransaction(body);
    const b = await api.createTransaction(body);
    expect(b.id).toBe(a.id);
    expect(
      api.db.transactions.filter(t => t.amount_paise === 1234),
    ).toHaveLength(1);
  });

  test('transfer suggestions: pair is suggested, confirm relabels, dismiss hides', async () => {
    const api = mock();
    const [a, b] = api.db.accounts.filter(x => x.type === 'bank');
    const day = '2026-12-05T05:00:00.000Z';
    const o = await api.createTransaction({
      amount_paise: 777700,
      direction: 'out',
      occurred_at: day,
      account_id: a.id,
    });
    const i = await api.createTransaction({
      amount_paise: 777700,
      direction: 'in',
      occurred_at: '2026-12-06T05:00:00.000Z',
      account_id: b.id,
    });
    const list = await api.listTransferSuggestions();
    const pair = list.find(
      s => s.rule === 'pair' && s.transactions.some(t => t.id === o.id),
    );
    expect(pair?.transactions.map(t => t.id).sort()).toEqual(
      [o.id, i.id].sort(),
    );
    expect((await api.getTransaction(o.id)).kind).toBe('unclassified');
    await api.confirmTransfer([o.id, i.id], 'self_transfer');
    expect((await api.getTransaction(o.id)).kind).toBe('self_transfer');
    const after = await api.listTransferSuggestions();
    expect(after.some(s => s.transactions.some(t => t.id === o.id))).toBe(
      false,
    );
  });

  test('statement reconciliation finds missing rows and adds them', async () => {
    const api = mock();
    const csv =
      'Date,Narration,Ref No,Debit,Credit\n01/11/2026,ODD SHOP,ZZ1,123.45,\n02/11/2026,OTHER SHOP,ZZ2,67.00,\n';
    const job = await api.createImport(csv, {
      date: 'Date',
      description: 'Narration',
      reference: 'Ref No',
      debit: 'Debit',
      credit: 'Credit',
    });
    const second = job.rows[1].row_number; // mock numbers rows like a spreadsheet
    await api.confirmImport(job.id, [second]);
    const r = await api.getStatementReconciliation(job.id);
    expect(r.summary.statement_rows).toBe(2);
    expect(r.missing_in_app.map(m => m.row_number)).toEqual([second]);
    const after = await api.addMissingStatementRows(job.id, [second]);
    expect(after.missing_in_app).toHaveLength(0);
    const items = await api.listStatementReconciliations();
    expect(items[0].import_id).toBe(job.id);
  });

  test('health score, balance history, merge/unmerge, deletion', async () => {
    const api = mock();
    const h = await api.getTransactionHealth();
    expect(h.score).toBeGreaterThanOrEqual(0);
    expect(h.score).toBeLessThanOrEqual(100);
    expect(h.items).toHaveLength(8);

    const acc = api.db.accounts[0];
    const bh = await api.getBalanceHistory(acc.id, {
      from: '2026-12-01',
      to: '2026-12-10',
    });
    expect(bh.points).toHaveLength(10);
    expect(bh.current_balance_paise).toBe(
      bh.points[bh.points.length - 1].balance_paise,
    );

    const keep = await api.createPerson({ display_name: 'Keep Me' });
    const other = await api.createPerson({ display_name: 'Other One' });
    const t = await api.createTransaction({
      amount_paise: 500,
      direction: 'out',
      occurred_at: NOW.toISOString(),
      person_id: other.id,
    });
    await api.mergePersons(keep.id, other.id);
    const merges = await api.listPersonMerges(keep.id);
    expect(merges[0].merged_name).toBe('Other One');
    const res = await api.unmergePerson(keep.id, merges[0].id);
    expect(res.restored_person_id).toBe(other.id);
    expect((await api.getTransaction(t.id)).person_id).toBe(other.id);
    await expect(api.unmergePerson(keep.id, merges[0].id)).rejects.toThrow();

    expect((await api.getDeletionStatus()).status).toBe('none');
    await api.deleteMyAccount();
    expect((await api.getDeletionStatus()).status).toBe('scheduled');
    expect((await api.cancelDeletion()).status).toBe('cancelled');

    const link = await api.createShareLink(keep.id);
    expect(link.url).toContain('/s/');
    await api.revokeShareLink(link.id);
    expect((await api.listShareLinks(keep.id))[0].state).toBe('revoked');
    await expect(
      api.restoreAccount('{"format":"moneytrack-export"}'),
    ).rejects.toBeInstanceOf(ApiError);
  });
});

describe('offline queue (A13)', () => {
  const offline = () => new ApiError('network', 'offline');

  function fakeApi(state: { online: boolean }) {
    const base = mock();
    const calls: string[] = [];
    const guard =
      <A extends unknown[], R>(name: string, fn: (...a: A) => Promise<R>) =>
      async (...a: A) => {
        if (!state.online) {
          throw offline();
        }
        calls.push(name);
        return fn(...a);
      };
    const api: Api = {
      ...base,
      createTransaction: guard('create', base.createTransaction),
      updateTransaction: guard('update', base.updateTransaction),
      deleteTransaction: guard('delete', base.deleteTransaction),
      listTransactions: guard('list', base.listTransactions),
      getTransaction: guard('get', base.getTransaction),
    };
    return { base, api, calls };
  }

  test('queues offline creates/edits/deletes and syncs once with client_id', async () => {
    const state = { online: false };
    const { base, api } = fakeApi(state);
    const store = memoryStore();
    const queue = new OfflineQueue(store, () => NOW);
    const wrapped = withOfflineQueue(api, () => 'user-1', queue);

    const local = await wrapped.createTransaction({
      amount_paise: 4321,
      direction: 'out',
      occurred_at: NOW.toISOString(),
      note: 'tea',
    });
    expect(isLocalId(local.id)).toBe(true);
    expect(local.pending_sync).toBe(true);
    await wrapped.updateTransaction(local.id, { note: 'masala tea' });
    expect(queue.pending).toBe(1); // the edit folds into the queued create
    expect(
      JSON.parse(store.m.get('moneytrack.offlineQueue.v1.user-1')!),
    ).toHaveLength(1);

    const second = await wrapped.createTransaction({
      amount_paise: 99,
      direction: 'out',
      occurred_at: NOW.toISOString(),
    });
    await wrapped.deleteTransaction(second.id); // never reaches the server
    expect(queue.pending).toBe(1);

    // a persisted queue is reloaded by a fresh instance
    const reloaded = new OfflineQueue(store, () => NOW);
    await reloaded.use('user-1');
    expect(reloaded.pending).toBe(1);

    state.online = true;
    const page = await wrapped.listTransactions({ limit: 50, offset: 0 });
    expect(page.items.some(t => t.id === local.id)).toBe(true);

    const r = await flushOffline(wrapped)!;
    expect(r).toEqual({ synced: 1, failed: [], remaining: 0 });
    const synced = base.db.transactions.filter(
      (t: Transaction) => t.amount_paise === 4321,
    );
    expect(synced).toHaveLength(1);
    expect(synced[0].note).toBe('masala tea');
    expect(synced[0].client_id).toBe(local.client_id);
    // replaying the same create (e.g. ack lost) does not duplicate
    await api.createTransaction({
      amount_paise: 4321,
      direction: 'out',
      occurred_at: NOW.toISOString(),
      client_id: local.client_id!,
    });
    expect(
      base.db.transactions.filter(t => t.amount_paise === 4321),
    ).toHaveLength(1);
    expect(queueOf(wrapped)).toBe(queue);
  });

  test('offline edit of a server transaction is replayed; rejected ops are reported', async () => {
    const state = { online: true };
    const { api } = fakeApi(state);
    const queue = new OfflineQueue(memoryStore(), () => NOW);
    const wrapped = withOfflineQueue(api, () => 'u2', queue);
    const t = await wrapped.createTransaction({
      amount_paise: 1000,
      direction: 'out',
      occurred_at: NOW.toISOString(),
    });
    const bad = await api.createTransaction({
      amount_paise: 5,
      direction: 'out',
      occurred_at: NOW.toISOString(),
    });
    state.online = false;
    const edited = await wrapped.updateTransaction(t.id, { note: 'lunch' });
    expect(edited.pending_sync).toBe(true);
    await queue.addUpdate(bad.id, { amount_paise: -5 }); // server rejects this one
    state.online = true;
    const r = await flushOffline(wrapped)!;
    expect(r.remaining).toBe(0);
    expect(r.failed).toHaveLength(1);
    expect((await api.getTransaction(t.id)).note).toBe('lunch');
  });

  test('stops at the first connectivity failure and keeps the rest', async () => {
    const state = { online: false };
    const { api } = fakeApi(state);
    const queue = new OfflineQueue(memoryStore(), () => NOW);
    const wrapped = withOfflineQueue(api, () => 'u3', queue);
    await wrapped.createTransaction({
      amount_paise: 1,
      direction: 'out',
      occurred_at: NOW.toISOString(),
    });
    const r = await flushOffline(wrapped)!;
    expect(r).toEqual({ synced: 0, failed: [], remaining: 1 });
  });
});

describe('accuracy screens render in demo mode', () => {
  let navRef: ReturnType<typeof useNav> | null = null;
  let apiRef: Api | null = null;
  function Probe() {
    navRef = useNav();
    apiRef = useSession().api;
    return null;
  }
  const allText = (tree: ReactTestRenderer.ReactTestRenderer) =>
    tree.root
      .findAll(n => (n.type as unknown) === 'Text')
      .map(n => n.props.children)
      .flat(Infinity)
      .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
      .join(' ');

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function flush() {
    for (let i = 0; i < 4; i++) {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(600);
      });
    }
  }

  test('health, account detail, data, review tabs, reconciliation, person', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <PrefsProvider initial={{ onboarded: true }}>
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
    // charts, dues and record checks sit behind "See more" on Home
    await ReactTestRenderer.act(async () => {
      tree!.root
        .findAllByProps({ testID: 'home-see-more' })
        .find(n => typeof n.props.onPress === 'function')!
        .props.onPress();
    });
    expect(allText(tree!)).toMatch(/Records \d+\/100 complete/);

    let accountId = '';
    let personId = '';
    let importId = '';
    const settle = async <T,>(pr: Promise<T>): Promise<T> => {
      let out: T | undefined;
      pr.then(v => {
        out = v;
      });
      for (let i = 0; i < 3; i++) {
        await ReactTestRenderer.act(async () => {
          jest.advanceTimersByTime(500);
        });
      }
      return out as T;
    };
    accountId = (await settle(apiRef!.listAccounts()))[0].id;
    personId = (await settle(apiRef!.listPersons('Sagar K')))[0].id;
    const job = await settle(
      apiRef!.createImport(
        'Date,Narration,Debit,Credit\n01/12/2026,X SHOP,10.00,\n',
        {
          date: 'Date',
          description: 'Narration',
          debit: 'Debit',
          credit: 'Credit',
        },
      ),
    );
    importId = job.id;
    await settle(apiRef!.confirmImport(job.id, []));

    const visits: [TabKey, RouteName, unknown, string][] = [
      ['home', 'Health', undefined, '/100 complete'],
      ['settings', 'AccountDetail', { id: accountId }, 'Money in the account, day by day'],
      ['settings', 'DataPrivacy', undefined, 'Save a copy of all my data'],
      ['home', 'Review', { tab: 'transfers' }, 'Between my accounts?'],
      ['home', 'Review', { tab: 'statements' }, 'Bank statement check'],
      ['home', 'StatementRecon', { importId }, 'On the statement, not in the app'],
      ['people', 'PersonDetail', { id: personId }, 'Money lent or borrowed'],
    ];
    for (const [tab, name, params, expected] of visits) {
      await ReactTestRenderer.act(async () => {
        navRef!.pushInTab(tab, name, params as never);
      });
      await flush();
      expect(allText(tree!)).toContain(expected);
    }
    expect(allText(tree!)).not.toContain("Couldn't load this");
    await ReactTestRenderer.act(async () => {
      tree!.unmount();
    });
  }, 60000);
});
