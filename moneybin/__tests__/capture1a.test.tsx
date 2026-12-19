/**
 * Phase 1A — bank SMS capture on the app side: upload in chunks without letting one bad
 * event block the queue, diagnostics parsing, demo API for found accounts / unsure
 * messages / "these are different", and the "My bank accounts" + Home screens.
 */
import { ApiError } from '../src/api/client';
import { createMockApi } from '../src/api/mock/mockApi';
import type { EventBatchResult, EventIn } from '../src/api/types';
import {
  parseDiagnostics,
  type CapturedEvent,
} from '../src/native/notificationCapture';
import {
  CHUNK_SIZE,
  toEventIn,
  uploadEvents,
} from '../src/services/captureSync';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

const ev = (i: number, over: Partial<CapturedEvent> = {}): CapturedEvent => ({
  event_key: `k${i}`,
  source: 'sms',
  app_source: 'bank',
  package_name: 'com.google.android.apps.messaging',
  sender_header: 'AD-UNIONB',
  amount_paise: 100,
  direction: 'in',
  counterparty_raw: null,
  reference: null,
  bank_code: 'UNION',
  bank_name: 'Union Bank of India',
  account_suffix: '8266',
  balance_paise: 123456,
  occurred_at: '2026-12-14T04:51:33.000Z',
  status: 'success',
  parser_version: '2.0.0',
  ...over,
});

const ok = (n: number): EventBatchResult => ({
  accepted: n,
  duplicates: 0,
  transactions: [],
});

describe('uploadEvents', () => {
  test('sends in chunks of at most 100 and acks each chunk', async () => {
    const events = Array.from({ length: 250 }, (_, i) => ev(i));
    const sizes: number[] = [];
    const api = {
      postEvents: jest.fn(async (b: EventIn[]) => {
        sizes.push(b.length);
        return ok(b.length);
      }),
    };
    const acked: string[] = [];
    const r = await uploadEvents(api, events, async k => {
      acked.push(...k);
    });
    expect(CHUNK_SIZE).toBe(100);
    expect(sizes).toEqual([100, 100, 50]);
    expect(acked).toHaveLength(250);
    expect(r.accepted).toBe(250);
    expect(r.sent).toBe(250);
    expect(r.kept).toBe(0);
  });

  test('one refused event does not block the others; it stays queued', async () => {
    const events = [ev(1), ev(2, { amount_paise: 0 }), ev(3), ev(4)];
    const api = {
      postEvents: jest.fn(async (b: EventIn[]) => {
        if (b.some(x => x.amount_paise <= 0)) {
          throw new ApiError('validation_error', 'bad amount', 422);
        }
        return ok(b.length);
      }),
    };
    const acked: string[] = [];
    const r = await uploadEvents(api, events, async k => {
      acked.push(...k);
    });
    expect(acked.sort()).toEqual(['k1', 'k3', 'k4']);
    expect(r.accepted).toBe(3);
    expect(r.kept).toBe(1);
  });

  test('a network error stops and keeps everything not yet saved', async () => {
    const events = Array.from({ length: 150 }, (_, i) => ev(i));
    let calls = 0;
    const api = {
      postEvents: jest.fn(async (b: EventIn[]) => {
        calls += 1;
        if (calls === 2) {
          throw new ApiError('network', 'offline', 0);
        }
        return ok(b.length);
      }),
    };
    const acked: string[] = [];
    const r = await uploadEvents(api, events, async k => {
      acked.push(...k);
    });
    expect(acked).toHaveLength(100);
    expect(r.sent).toBe(100);
    expect(r.kept).toBe(50);
  });

  test('toEventIn passes the bank SMS fields and keeps unknown direction', () => {
    const e = toEventIn(
      ev(9, {
        direction: 'unknown',
        upi_id: 'ravi@okaxis',
        reference: '434512889012',
        channel: 'upi',
        kind_hint: 'refund',
        txn_at: '2026-12-14T04:51:33.000Z',
        device: 'motorola edge 60 fusion',
      }),
    );
    expect(e.source).toBe('sms');
    expect(e.direction).toBe('unknown');
    expect(e.sender_header).toBe('AD-UNIONB');
    expect(e.account_suffix).toBe('8266');
    expect(e.bank_code).toBe('UNION');
    expect(e.balance_paise).toBe(123456);
    expect(e.upi_id).toBe('ravi@okaxis');
    expect(e.channel).toBe('upi');
    expect(e.kind_hint).toBe('refund');
    expect(e.device).toBe('motorola edge 60 fusion');
    // old app-notification events (no new fields) still convert, with nulls
    const old = toEventIn({
      event_key: 'x',
      source: 'notification',
      app_source: 'phonepe',
      package_name: 'com.phonepe.app',
      amount_paise: 25000,
      direction: 'out',
      counterparty_raw: 'Ramesh',
      reference: null,
      occurred_at: '2026-12-14T04:51:33.000Z',
      status: 'success',
      parser_version: '1.0.0',
    });
    expect(old.source).toBe('notification');
    expect(old.account_suffix).toBeNull();
  });
});

describe('parseDiagnostics', () => {
  test('reads every field', () => {
    const d = parseDiagnostics(
      JSON.stringify({
        notificationAccess: true,
        listenerConnected: false,
        listenerConnectedAt: '2026-12-14T04:00:00.000Z',
        lastSeen: { sms: '2026-12-14T04:50:00.000Z', upi_app: null },
        lastCaptureAt: '2026-12-14T04:51:00.000Z',
        counts: { captured: 3, ignored_personal: 7, ignored_otp: 2 },
        queued: 4,
        batteryOptimizationExempt: false,
        defaultSmsPackage: 'com.google.android.apps.messaging',
        defaultSmsAppSupported: true,
        manufacturer: 'motorola',
        model: 'edge 60 fusion',
        sdkInt: 37,
      }),
    );
    expect(d.notificationAccess).toBe(true);
    expect(d.listenerConnected).toBe(false);
    expect(d.lastSeen.sms).toBe('2026-12-14T04:50:00.000Z');
    expect(d.lastSeen.bank_app).toBeNull();
    expect(d.counts).toEqual({
      captured: 3,
      ignored_personal: 7,
      ignored_otp: 2,
      not_understood: 0,
    });
    expect(d.queued).toBe(4);
    expect(d.batteryOptimizationExempt).toBe(false);
    expect(d.defaultSmsAppSupported).toBe(true);
    expect(d.sdkInt).toBe(37);
  });

  test('tolerates missing, wrong-typed and broken JSON', () => {
    for (const raw of [null, '', 'not json', '[]', '{"notificationAccess":"yes"}']) {
      const d = parseDiagnostics(raw);
      expect(d.notificationAccess).toBeNull();
      expect(d.lastSeen.sms).toBeNull();
      expect(d.counts.captured).toBe(0);
    }
  });
});

describe('demo API: found accounts, unsure messages, these are different', () => {
  const at = '2026-12-14T04:51:33.000Z';
  const sms = (over: Partial<EventIn>): EventIn => ({
    ...toEventIn(ev(0)),
    ...over,
  });

  test('a new bank + last digits becomes a found account, asked once', async () => {
    const api = createMockApi({ latencyMs: 0 });
    const r = await api.postEvents([
      sms({ event_key: 'a', bank_code: 'AXIS', bank_name: 'Axis Bank', account_suffix: '5512', occurred_at: at }),
    ]);
    expect(r.new_accounts).toBe(1);
    const found = await api.listDetectedAccounts();
    const axis = found.find(a => a.bank_code === 'AXIS')!;
    expect(axis.masked_suffix).toBe('5512');
    expect(axis.confirmation_state).toBe('pending');
    // pending accounts are not in the normal list
    expect((await api.listAccounts()).some(a => a.id === axis.id)).toBe(false);
    expect(
      (await api.listAccounts({ include_all: true })).some(a => a.id === axis.id),
    ).toBe(true);
    // decide later: not asked again, still listed
    await api.decideAccount(axis.id, 'later');
    expect((await api.listDetectedAccounts()).some(a => a.id === axis.id)).toBe(false);
    // add to my accounts: now a normal account, later SMS go to it
    await api.decideAccount(axis.id, 'confirm', 'Pension');
    const mine = await api.listAccounts();
    expect(mine.find(a => a.id === axis.id)?.nickname).toBe('Pension');
    const r2 = await api.postEvents([
      sms({ event_key: 'b', bank_code: 'AXIS', account_suffix: '5512', balance_paise: 999900, occurred_at: at }),
    ]);
    expect(r2.transactions[0].account_id).toBe(axis.id);
    expect((await api.listAccounts()).find(a => a.id === axis.id)?.reported_balance_paise).toBe(999900);
  });

  test('"not my account" is never asked again and its payments are not added', async () => {
    const api = createMockApi({ latencyMs: 0 });
    await api.postEvents([
      sms({ event_key: 'c', bank_code: 'KOTAK', account_suffix: '1111', occurred_at: at }),
    ]);
    const k = (await api.listDetectedAccounts()).find(a => a.bank_code === 'KOTAK')!;
    await api.decideAccount(k.id, 'reject');
    const r = await api.postEvents([
      sms({ event_key: 'd', bank_code: 'KOTAK', account_suffix: '1111', occurred_at: at }),
    ]);
    expect(r.accepted).toBe(0);
    expect(r.skipped).toBe(1);
    expect((await api.listDetectedAccounts()).some(a => a.id === k.id)).toBe(false);
  });

  test('unknown direction is kept for a look, then saved or ignored', async () => {
    const api = createMockApi({ latencyMs: 0 });
    const before = (await api.listUnsureEvents()).length;
    const r = await api.postEvents([
      sms({ event_key: 'u1', direction: 'unknown', bank_code: 'HDFC', account_suffix: '4821', occurred_at: at }),
      sms({ event_key: 'u2', direction: 'unknown', bank_code: 'HDFC', account_suffix: '4821', occurred_at: at }),
    ]);
    expect(r.accepted).toBe(0);
    expect(r.needs_review).toBe(2);
    const list = await api.listUnsureEvents();
    expect(list).toHaveLength(before + 2);
    const tx = await api.resolveUnsureEvent(list[list.length - 1].id, 'in');
    expect(tx.direction).toBe('in');
    await api.ignoreUnsureEvent(list[list.length - 2].id);
    expect(await api.listUnsureEvents()).toHaveLength(before);
  });

  test('"these are different" makes one source its own payment', async () => {
    const api = createMockApi({ latencyMs: 0 });
    const joined = api.db.transactions.find(t => (t.sources?.length ?? 0) > 1)!;
    expect(joined).toBeTruthy();
    const smsSrc = joined.sources!.find(s => s.source === 'sms')!;
    const r = await api.splitTransactionSource(joined.id, smsSrc.id);
    expect(r.kept.sources).toHaveLength(1);
    expect(r.created.source).toBe('sms');
    expect(r.created.amount_paise).toBe(joined.amount_paise);
    expect(r.created.needs_review).toBe(true);
    await expect(
      api.splitTransactionSource(joined.id, r.kept.sources![0].id),
    ).rejects.toBeTruthy();
  });
});

describe('screens', () => {
  jest.useFakeTimers();

  test('My bank accounts: found account asks once; balance says "as reported in the SMS"', async () => {
    const h = await renderApp({ seenGuides: ['bankAccounts'] });
    await h.go('settings', 'BankAccounts');
    const txt = h.text();
    expect(txt).toContain('My bank accounts');
    expect(txt).toContain('Waiting for your answer');
    expect(txt).toContain('Union Bank of India ••8266');
    expect(txt).toContain('HDFC Bank ••4821');
    expect(txt).toContain('as reported in the SMS on');
    expect(txt).toContain('It is not a live balance.');
    const union = (await h.settle(h.api.listAccounts({ include_all: true }))).find(
      a => a.bank_code === 'UNION',
    )!;
    await h.press(`bank-add-${union.id}`);
    const mine = await h.settle(h.api.listAccounts());
    expect(mine.some(a => a.id === union.id)).toBe(true);
    await h.unmount();
  }, 30000);

  test('Home shows the found-account card with three plain choices', async () => {
    const h = await renderApp({ seenGuides: ['home'] });
    const txt = h.text();
    expect(txt).toContain('New bank account found');
    expect(txt).toContain('Add to my accounts');
    expect(txt).toContain('Not my account');
    expect(txt).toContain('Decide later');
    const union = (await h.settle(h.api.listDetectedAccounts()))[0];
    await h.press(`bank-later-${union.id}`);
    expect(h.text()).not.toContain('New bank account found');
    await h.unmount();
  }, 30000);

  test('Payment detail: "Where this payment came from" and "These are different"', async () => {
    const h = await renderApp({ seenGuides: ['txnDetail'] });
    const list = await h.settle(h.api.listTransactions({ limit: 500 }));
    const tx = list.items.find(t => (t.sources?.length ?? 0) > 1)!;
    await h.go('transactions', 'TransactionDetail', { id: tx.id });
    expect(h.text()).toContain('Where this payment came from');
    expect(h.text()).toContain('Bank SMS · from AD-HDFCBK');
    const smsSrc = tx.sources!.find(s => s.source === 'sms')!;
    await h.press(`source-split-${smsSrc.id}`);
    expect(h.text()).toContain('Separate this record?');
    await h.pressText('Yes, separate it');
    const after = await h.settle(h.api.getTransaction(tx.id));
    expect(after.sources).toHaveLength(1);
    await h.unmount();
  }, 30000);
});
