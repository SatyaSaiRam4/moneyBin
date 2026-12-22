/** Bank SMS-alert policies and tracking coverage (Backend/API_CONTRACT.md → "Bank coverage"). */

/** verified = bank-specific and confirmed; rbi_fallback = the RBI rule, not bank-specific; unconfirmed = start date unknown. */
export type BankPolicyStatus = 'verified' | 'rbi_fallback' | 'unconfirmed';

export interface BankProductPolicy {
  product: string;
  out_threshold_paise: number;
  in_threshold_paise: number;
}

export interface BankPolicy {
  id: string;
  name: string;
  short_names: string[];
  kind: string;
  products: BankProductPolicy[];
  /** SMS alerts for money going out are sent ABOVE this (paise). */
  out_threshold_paise: number;
  /** SMS alerts for money coming in are sent ABOVE this (paise). */
  in_threshold_paise: number;
  /** YYYY-MM-DD; null = not confirmed. */
  effective_date: string | null;
  status: BankPolicyStatus;
  source_note: string | null;
  /** Server's view of "already started today"; the app recomputes it from `effective_date`. */
  active?: boolean;
}

export interface BankPolicySet {
  version: number;
  banks: BankPolicy[];
}

export interface BankPolicyResponse extends BankPolicySet {
  /** false = the app's copy is current (no rows sent). */
  changed: boolean;
}

export type CaptureSourceKey =
  | 'sms'
  | 'notification'
  | 'email'
  | 'receipt'
  | 'statement'
  | 'manual';

export interface SourceCoverage {
  count: number;
  last_capture_at: string | null;
  min_in_paise: number | null;
  min_out_paise: number | null;
}

/** `GET /v1/events/coverage`: from the profile's own payments. Minimums are "smallest seen", never a bank limit. */
export interface TrackingCoverage {
  last_capture_at: string | null;
  min_in_paise: number | null;
  min_out_paise: number | null;
  by_source: Record<CaptureSourceKey, SourceCoverage>;
}

export interface BanksApi {
  /** `GET /v1/banks?q=` */
  listBanks(q?: string): Promise<BankPolicySet>;
  /** `GET /v1/banks/policy?since_version=` */
  getBankPolicy(sinceVersion: number): Promise<BankPolicyResponse>;
  /** `GET /v1/me/banks` */
  getMyBanks(): Promise<BankPolicySet>;
  /** `PUT /v1/me/banks`: replaces the selection. */
  setMyBanks(bankIds: string[]): Promise<BankPolicySet>;
  /** `GET /v1/events/coverage` */
  getTrackingCoverage(): Promise<TrackingCoverage>;
}
