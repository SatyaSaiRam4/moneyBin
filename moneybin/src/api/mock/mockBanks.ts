import type {
  BankPolicySet,
  BanksApi,
  CaptureSourceKey,
  SourceCoverage,
  TrackingCoverage,
} from '../bankTypes';
import type { MockDb } from './db';
import { BUNDLED_POLICIES, searchBanks } from '../../services/bankPolicy';

const KEYS: CaptureSourceKey[] = [
  'sms',
  'notification',
  'email',
  'receipt',
  'statement',
  'manual',
];

const groupOf = (s: string): CaptureSourceKey =>
  s === 'csv_import' || s === 'pdf_import'
    ? 'statement'
    : (KEYS as string[]).includes(s)
    ? (s as CaptureSourceKey)
    : 'manual';

/** Demo mode: the bundled policy set, a selection kept in memory, coverage from the sample payments. */
export function createMockBanks(
  db: MockDb,
  respond: <T>(fn: () => T) => Promise<T>,
): BanksApi {
  let selected: string[] = [];
  const set = (ids: string[]): BankPolicySet => ({
    version: BUNDLED_POLICIES.version,
    banks: BUNDLED_POLICIES.banks.filter(b => ids.includes(b.id)),
  });
  return {
    listBanks: q =>
      respond(() => ({
        version: BUNDLED_POLICIES.version,
        banks: searchBanks(BUNDLED_POLICIES.banks, q ?? ''),
      })),
    getBankPolicy: since =>
      respond(() => ({
        version: BUNDLED_POLICIES.version,
        changed: since < BUNDLED_POLICIES.version,
        banks: since < BUNDLED_POLICIES.version ? BUNDLED_POLICIES.banks : [],
      })),
    getMyBanks: () => respond(() => set(selected)),
    setMyBanks: ids =>
      respond(() => {
        selected = Array.from(new Set(ids));
        return set(selected);
      }),
    getTrackingCoverage: () =>
      respond(() => {
        const by = {} as Record<CaptureSourceKey, SourceCoverage>;
        KEYS.forEach(k => {
          by[k] = {
            count: 0,
            last_capture_at: null,
            min_in_paise: null,
            min_out_paise: null,
          };
        });
        for (const t of db.transactions) {
          if (t.merged_into_id || t.status !== 'success') {
            continue;
          }
          const e = by[groupOf(String(t.source))];
          e.count += 1;
          const key = t.direction === 'in' ? 'min_in_paise' : 'min_out_paise';
          e[key] = e[key] == null ? t.amount_paise : Math.min(e[key]!, t.amount_paise);
          if (!e.last_capture_at || t.occurred_at > e.last_capture_at) {
            e.last_capture_at = t.occurred_at;
          }
        }
        const auto = KEYS.filter(k => k !== 'manual').map(k => by[k]);
        const lasts = auto
          .map(a => a.last_capture_at)
          .filter((x): x is string => !!x)
          .sort();
        const min = (f: 'min_in_paise' | 'min_out_paise') => {
          const v = KEYS.map(k => by[k][f]).filter((x): x is number => x != null);
          return v.length ? Math.min(...v) : null;
        };
        const out: TrackingCoverage = {
          last_capture_at: lasts.length ? lasts[lasts.length - 1] : null,
          min_in_paise: min('min_in_paise'),
          min_out_paise: min('min_out_paise'),
          by_source: by,
        };
        return out;
      }),
  };
}
