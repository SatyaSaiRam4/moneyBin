/** Bank SMS-alert policies on the phone: the "above" rule, active vs upcoming, search, offline fallback. */
import { createMockApi } from '../src/api/mock/mockApi';
import type { BankPolicy } from '../src/api/bankTypes';
import { captureSources } from '../src/native/captureSources';
import { createMockCaptureSources } from '../src/native/captureSources.mock';
import { secureStore } from '../src/native/secureStore';
import {
  BUNDLED_POLICIES,
  isActive,
  isUpcoming,
  loadPolicies,
  loadSelectedIds,
  saveSelectedIds,
  searchBanks,
  smsState,
} from '../src/services/bankPolicy';

const bank = (id: string) => BUNDLED_POLICIES.banks.find(b => b.id === id)!;
// ₹1, 100, 200, 200.01, 499, 500, 500.01, 501 in paise
const AMOUNTS = [100, 10000, 20000, 20001, 49900, 50000, 50001, 50100];

describe('bundled policies', () => {
  test('the verified rows are exact', () => {
    const want: Record<string, [number, number, string | null]> = {
      CANARA: [20000, 50000, '2027-01-01'],
      HDFC: [50000, 50000, '2027-01-01'],
      AIRTELPB: [50000, 50000, '2027-01-01'],
      SURYODAY: [50000, 50000, '2027-01-01'],
      SVC: [50000, 50000, '2027-01-01'],
      ICICI: [50000, 50000, '2027-01-07'],
      AXIS: [50000, 50000, '2027-01-15'],
      IOB: [50000, 50000, '2027-01-17'],
      CUB: [50000, 50000, '2027-01-18'],
      JKB: [50000, 50000, '2027-01-20'],
      INDUSIND: [50000, 50000, null],
    };
    for (const [id, [o, i, d]] of Object.entries(want)) {
      const b = bank(id);
      expect([b.out_threshold_paise, b.in_threshold_paise, b.effective_date]).toEqual([o, i, d]);
      expect(b.status).toBe(d ? 'verified' : 'unconfirmed');
    }
    expect(bank('SBI').status).toBe('rbi_fallback');
    expect(bank('SBI').source_note).toContain('RBI');
  });
});

describe('smsState (above = strictly greater)', () => {
  test.each(AMOUNTS)('Canara %i paise: out above 200, in above 500', paise => {
    const c = bank('CANARA');
    expect(smsState(c, 'out', paise, '2027-01-02')).toBe(paise > 20000 ? 'expected' : 'may_not_send');
    expect(smsState(c, 'in', paise, '2027-01-02')).toBe(paise > 50000 ? 'expected' : 'may_not_send');
  });
  test.each(AMOUNTS)('every other bank %i paise: above 500 both ways', paise => {
    for (const id of ['HDFC', 'ICICI', 'AXIS', 'SBI', 'KOTAK', 'BOB']) {
      for (const d of ['in', 'out'] as const) {
        expect(smsState(bank(id), d, paise, '2027-02-01')).toBe(paise > 50000 ? 'expected' : 'may_not_send');
      }
    }
  });
  test('500 exactly is not above; 500.01 is', () => {
    expect(smsState(bank('ICICI'), 'out', 50000, '2027-03-01')).toBe('may_not_send');
    expect(smsState(bank('ICICI'), 'out', 50001, '2027-03-01')).toBe('expected');
  });
  test('an upcoming rule is never active; unconfirmed never is', () => {
    expect(isActive(bank('ICICI'), '2027-01-06')).toBe(false);
    expect(isUpcoming(bank('ICICI'), '2027-01-06')).toBe(true);
    expect(smsState(bank('ICICI'), 'out', 99999, '2027-01-06')).toBe('upcoming');
    expect(isActive(bank('ICICI'), '2027-01-07')).toBe(true);
    expect(isActive(bank('INDUSIND'), '2040-01-01')).toBe(false);
    expect(smsState(bank('INDUSIND'), 'out', 99999, '2040-01-01')).toBe('unknown_date');
    expect(isActive(bank('CANARA'), '2026-12-31')).toBe(false);
    expect(isActive(bank('CANARA'), '2027-01-01')).toBe(true);
  });
});

describe('searchBanks', () => {
  const all = BUNDLED_POLICIES.banks;
  test('by name and by abbreviation', () => {
    expect(searchBanks(all, 'sbi')[0].id).toBe('SBI');
    expect(searchBanks(all, 'HDFC')[0].id).toBe('HDFC');
    expect(searchBanks(all, 'J&K')[0].id).toBe('JKB');
    expect(searchBanks(all, 'baroda')[0].id).toBe('BOB');
    expect(searchBanks(all, 'canara bank')[0].id).toBe('CANARA');
    expect(searchBanks(all, 'zzzzz')).toEqual([]);
    expect(searchBanks(all, '  ')).toHaveLength(all.length);
  });
});

describe('policy cache and offline fallback', () => {
  beforeEach(async () => {
    await secureStore.removeItem('mt.bankPolicy.v1');
  });
  const newer = (): BankPolicy[] =>
    BUNDLED_POLICIES.banks.map(b => (b.id === 'SBI' ? { ...b, out_threshold_paise: 30000 } : b));

  test('no api: the bundled copy', async () => {
    const r = await loadPolicies(null);
    expect(r.source).toBe('bundled');
    expect(r.set.version).toBe(BUNDLED_POLICIES.version);
  });
  test('a newer server set is used and cached; offline then uses the cache', async () => {
    const v = BUNDLED_POLICIES.version + 1;
    const api = { getBankPolicy: jest.fn(async () => ({ version: v, changed: true, banks: newer() })) };
    const a = await loadPolicies(api);
    expect(a.source).toBe('server');
    expect(a.set.banks.find(b => b.id === 'SBI')!.out_threshold_paise).toBe(30000);
    const offline = { getBankPolicy: jest.fn(async () => { throw new Error('offline'); }) };
    const b = await loadPolicies(offline);
    expect(b.source).toBe('cache');
    expect(b.set.version).toBe(v);
    expect(offline.getBankPolicy).toHaveBeenCalledWith(v);
  });
  test('server says unchanged: keep what we have', async () => {
    const api = { getBankPolicy: jest.fn(async () => ({ version: BUNDLED_POLICIES.version, changed: false, banks: [] })) };
    expect((await loadPolicies(api)).source).toBe('bundled');
  });
  test('an empty or older server answer never replaces the copy', async () => {
    const api = { getBankPolicy: jest.fn(async () => ({ version: 0, changed: true, banks: [] })) };
    expect((await loadPolicies(api)).set.banks.length).toBe(BUNDLED_POLICIES.banks.length);
  });
  test('a corrupt cache falls back to the bundled copy', async () => {
    await secureStore.setItem('mt.bankPolicy.v1', '{not json');
    expect((await loadPolicies(null)).source).toBe('bundled');
  });
});

describe('selected banks', () => {
  test('saved on the phone first; offline reads the phone copy', async () => {
    const down = { setMyBanks: jest.fn(async () => { throw new Error('offline'); }) };
    expect(await saveSelectedIds(down, 'u1', ['SBI', 'CANARA'])).toBe(false);
    const getDown = { getMyBanks: jest.fn(async () => { throw new Error('offline'); }) };
    expect(await loadSelectedIds(getDown, 'u1')).toEqual(['SBI', 'CANARA']);
    expect(await loadSelectedIds(null, 'other-user')).toEqual([]);
  });
  test('the demo API keeps picks and rejects nothing it knows', async () => {
    const api = createMockApi();
    expect((await api.getMyBanks()).banks).toEqual([]);
    const r = await api.setMyBanks(['CANARA', 'SBI', 'SBI']);
    expect(r.banks.map(b => b.id).sort()).toEqual(['CANARA', 'SBI']);
    const c = await api.getTrackingCoverage();
    expect(Object.keys(c.by_source)).toEqual(['sms', 'notification', 'email', 'receipt', 'statement', 'manual']);
  });
});

describe('captureSources wrapper', () => {
  test('without the native module sources read as today (every source on, email included) and writes do nothing', async () => {
    const s = await captureSources.status();
    expect(s.sms).toEqual({ permitted: false, enabled: true, lastCaptureAt: null });
    expect(s.email.enabled).toBe(true);
    await expect(captureSources.setEnabled('email', true)).resolves.toBeUndefined();
    await expect(captureSources.openPermissionSettings('sms')).resolves.toBeUndefined();
    expect(captureSources.isSupported()).toBe(false);
  });
  test('the mock remembers switches', async () => {
    const m = createMockCaptureSources({ email: { permitted: true, enabled: false, lastCaptureAt: null } });
    await m.setEnabled('email', true);
    expect((await m.status()).email.enabled).toBe(true);
    expect(m.calls).toEqual([{ kind: 'email', on: true }]);
  });
});
