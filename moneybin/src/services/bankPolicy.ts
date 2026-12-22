/**
 * Bank SMS-alert policies on the phone: the bundled offline copy, the encrypted cache of the newest copy from
 * the server, search, and the "is it active yet" rule.
 *
 * Rules (they mirror Backend/app/services/bank_policy.py):
 *  - money is integer paise; "above" means strictly greater;
 *  - a policy is active only when its effective date is on or before today (IST); an unconfirmed date never is;
 *  - a limit only says when a bank is expected to send an SMS. It never decides what is recorded.
 */
import type { Api } from '../api/Api';
import type { BankPolicy, BankPolicySet } from '../api/bankTypes';
import bundledJson from '../assets/bankPolicies.json';
import { secureStore } from '../native/secureStore';
import { istDayKey } from '../utils/date';

export const BUNDLED_POLICIES: BankPolicySet = bundledJson as BankPolicySet;

const CACHE_KEY = 'mt.bankPolicy.v1';
const SELECTED_KEY = (userId: string) => `mt.banks.selected.${userId}`;

export type PolicySource = 'server' | 'cache' | 'bundled';

/** Today's date in IST as YYYY-MM-DD (injectable in tests). */
export const todayKey = (now: Date = new Date()): string => istDayKey(now);

export function isActive(
  p: Pick<BankPolicy, 'effective_date'>,
  today: string = todayKey(),
): boolean {
  return !!p.effective_date && p.effective_date <= today;
}

/** True when the rule is known but has not started yet. */
export function isUpcoming(
  p: Pick<BankPolicy, 'effective_date'>,
  today: string = todayKey(),
): boolean {
  return !!p.effective_date && p.effective_date > today;
}

export type SmsState = 'expected' | 'may_not_send' | 'upcoming' | 'unknown_date';

/** Would the bank be expected to send an SMS for this amount? Never a guarantee, never a reason to drop a payment. */
export function smsState(
  p: BankPolicy,
  direction: 'in' | 'out',
  amountPaise: number,
  today: string = todayKey(),
): SmsState {
  if (!p.effective_date) {
    return 'unknown_date';
  }
  if (p.effective_date > today) {
    return 'upcoming';
  }
  const th = direction === 'out' ? p.out_threshold_paise : p.in_threshold_paise;
  return amountPaise > th ? 'expected' : 'may_not_send';
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, '')
    .trim();

/** Find by name or abbreviation: exact abbreviation first, then prefixes, then any part. */
export function searchBanks(banks: BankPolicy[], q: string): BankPolicy[] {
  const nq = norm(q);
  if (!nq) {
    return banks;
  }
  const scored: { s: number; b: BankPolicy }[] = [];
  for (const b of banks) {
    const shorts = b.short_names.map(norm);
    const names = [norm(b.name), ...shorts, b.id.toLowerCase()];
    let s = -1;
    if (shorts.includes(nq) || b.id.toLowerCase() === nq) {
      s = 0;
    } else if (names.some(n => n.startsWith(nq))) {
      s = 1;
    } else if (names.some(n => n.includes(nq))) {
      s = 2;
    } else if (nq.split(' ').every(w => names.join(' ').includes(w))) {
      s = 3;
    }
    if (s >= 0) {
      scored.push({ s, b });
    }
  }
  scored.sort((a, c) => a.s - c.s || a.b.name.localeCompare(c.b.name));
  return scored.map(x => x.b);
}

/** Do both directions have the same limit? (then one line is enough) */
export const sameLimit = (p: BankPolicy): boolean =>
  p.out_threshold_paise === p.in_threshold_paise;

async function readCache(): Promise<BankPolicySet | null> {
  try {
    const raw = await secureStore.getItem(CACHE_KEY);
    if (!raw) {
      return null;
    }
    const v = JSON.parse(raw) as BankPolicySet;
    return v && typeof v.version === 'number' && Array.isArray(v.banks)
      ? v
      : null;
  } catch {
    return null;
  }
}

/**
 * The newest policy set we have: the server's when reachable (cached, encrypted, for next time), else the cached
 * copy, else the bundled one. Never throws: offline always works.
 */
export async function loadPolicies(
  api: Pick<Api, 'getBankPolicy'> | null,
): Promise<{ set: BankPolicySet; source: PolicySource }> {
  const cached = await readCache();
  let base: BankPolicySet = BUNDLED_POLICIES;
  let source: PolicySource = 'bundled';
  if (cached && cached.version >= BUNDLED_POLICIES.version) {
    base = cached;
    source = 'cache';
  }
  if (!api) {
    return { set: base, source };
  }
  try {
    const r = await api.getBankPolicy(base.version);
    if (r.changed && r.banks.length > 0 && r.version > base.version) {
      const set = { version: r.version, banks: r.banks };
      await secureStore.setItem(CACHE_KEY, JSON.stringify(set)).catch(() => undefined);
      return { set, source: 'server' };
    }
    return { set: base, source: source === 'bundled' ? 'bundled' : 'cache' };
  } catch {
    return { set: base, source };
  }
}

/** The ids the user picked: the server's list when reachable, else the copy kept on this phone. */
export async function loadSelectedIds(
  api: Pick<Api, 'getMyBanks'> | null,
  userId: string,
): Promise<string[]> {
  try {
    if (api) {
      const r = await api.getMyBanks();
      const ids = r.banks.map(b => b.id);
      await secureStore.setItem(SELECTED_KEY(userId), JSON.stringify(ids)).catch(() => undefined);
      return ids;
    }
  } catch {
    // offline: use the local copy
  }
  try {
    const raw = await secureStore.getItem(SELECTED_KEY(userId));
    const ids = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Save the picks on this phone first (so they survive being offline), then on the server. Returns false if the server said no. */
export async function saveSelectedIds(
  api: Pick<Api, 'setMyBanks'> | null,
  userId: string,
  ids: string[],
): Promise<boolean> {
  await secureStore.setItem(SELECTED_KEY(userId), JSON.stringify(ids)).catch(() => undefined);
  if (!api) {
    return true;
  }
  try {
    await api.setMyBanks(ids);
    return true;
  } catch {
    return false;
  }
}
