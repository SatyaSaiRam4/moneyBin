/**
 * Keeps the phone's small encrypted list of the user's people (names only, never amounts) fresh, so a payment
 * alert that prints "BOSETTI GANGADHAR" can be asked as "Is it Gangadhar?" right away, with the app closed and no
 * connection (the server cannot reach the phone in time). Sent when the app opens / returns to the foreground, at
 * most once every few minutes (one small request: `GET /v1/persons/names`).
 */
import type { PersonNameRow, QuickPayApi } from '../api/quickpayTypes';
import type { PersonNames } from '../native/quickPay';

export const PEOPLE_SYNC_GAP_MS = 10 * 60 * 1000;
const MAX_PEOPLE = 2000;

let lastAt: number | null = null;

export interface PeopleNative {
  isSupported(): boolean;
  setPeople(people: PersonNames[]): Promise<void>;
}

/** The rows the phone keeps: id, name, up to 10 other names; blanks dropped. */
export function toPhoneList(rows: PersonNameRow[]): PersonNames[] {
  return rows
    .filter(r => r && r.id && typeof r.name === 'string' && r.name.trim())
    .slice(0, MAX_PEOPLE)
    .map(r => ({
      id: r.id,
      name: r.name.trim(),
      aliases: (r.aliases ?? [])
        .filter(a => typeof a === 'string' && a.trim())
        .slice(0, 10),
    }));
}

/** Returns how many names were sent to the phone (null = skipped: too soon, no native side, or offline). */
export async function syncPeopleNames(
  api: Pick<QuickPayApi, 'personNames'>,
  native: PeopleNative,
  opts: { force?: boolean; now?: number } = {},
): Promise<number | null> {
  const now = opts.now ?? Date.now();
  if (!native.isSupported() || (!opts.force && lastAt != null && now - lastAt < PEOPLE_SYNC_GAP_MS)) {
    return null;
  }
  try {
    const r = await api.personNames();
    const list = toPhoneList(r?.items ?? []);
    await native.setPeople(list);
    lastAt = now;
    return list.length;
  } catch {
    return null; // offline / signed out: the old list stays
  }
}

/** Tests: forget the last sync time. */
export function resetPeopleSync(): void {
  lastAt = null;
}
