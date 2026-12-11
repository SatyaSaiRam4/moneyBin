/**
 * Money helpers. Amounts are ALWAYS integer paise internally.
 * Indian digit grouping is implemented by hand (Hermes' Intl en-IN support is unreliable).
 */

/** Group an integer string the Indian way: 1234567 -> "12,34,567". */
export function groupIndian(intDigits: string): string {
  if (intDigits.length <= 3) {
    return intDigits;
  }
  const last3 = intDigits.slice(-3);
  let rest = intDigits.slice(0, -3);
  const groups: string[] = [];
  while (rest.length > 2) {
    groups.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest.length) {
    groups.unshift(rest);
  }
  return `${groups.join(',')},${last3}`;
}

export interface FormatOptions {
  /** 'auto' shows paise only when non-zero; 'always' forces two decimals; 'never' rounds to rupees. */
  decimals?: 'auto' | 'always' | 'never';
  /** Prefix '+' for positive values. */
  showPlus?: boolean;
  symbol?: boolean;
}

export function formatPaise(paise: number, opts: FormatOptions = {}): string {
  const { decimals = 'auto', showPlus = false, symbol = true } = opts;
  const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
  const negative = safe < 0;
  let abs = Math.abs(safe);
  if (decimals === 'never') {
    abs = Math.round(abs / 100) * 100;
  }
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  let out = groupIndian(String(rupees));
  if (decimals === 'always' || (decimals === 'auto' && p !== 0)) {
    out += `.${p < 10 ? '0' : ''}${p}`;
  }
  const sign = negative ? '-' : showPlus && safe > 0 ? '+' : '';
  return `${sign}${symbol ? '₹' : ''}${out}`;
}

/** Compact Indian notation: ₹950, ₹12.5K, ₹1.2L, ₹3.4Cr. */
export function formatCompact(paise: number): string {
  const rupees = Math.abs(paise) / 100;
  const sign = paise < 0 ? '-' : '';
  const trim = (n: number) => {
    const s = n.toFixed(1);
    return s.endsWith('.0') ? s.slice(0, -2) : s;
  };
  if (rupees >= 1e7) {
    return `${sign}₹${trim(rupees / 1e7)}Cr`;
  }
  if (rupees >= 1e5) {
    return `${sign}₹${trim(rupees / 1e5)}L`;
  }
  if (rupees >= 1e3) {
    return `${sign}₹${trim(rupees / 1e3)}K`;
  }
  return `${sign}₹${Math.round(rupees)}`;
}

/** Parse user text like "1,234.50" or "₹ 500" into paise. Returns null when invalid. */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '');
  if (!/^-?\d+(\.\d{0,2})?$/.test(cleaned)) {
    return null;
  }
  const negative = cleaned.startsWith('-');
  const [intPart, fracPart = ''] = cleaned.replace('-', '').split('.');
  const paise =
    parseInt(intPart, 10) * 100 + parseInt((fracPart + '00').slice(0, 2), 10);
  return negative ? -paise : paise;
}

/** Paise -> plain editable rupee string ("1234.5" style, no grouping). */
export function paiseToInput(paise: number): string {
  const r = Math.floor(Math.abs(paise) / 100);
  const p = Math.abs(paise) % 100;
  return p ? `${r}.${p < 10 ? '0' : ''}${p}`.replace(/0$/, '') : String(r);
}

export const MASK = '₹ ••••';
