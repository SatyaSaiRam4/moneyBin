/**
 * Smart Cart money rules — a line-for-line mirror of Backend/app/services/cart_math.py.
 * Both are driven by Backend/tests/fixtures/cart_vectors.json (see __tests__/cartMath.test.ts),
 * so the phone's running total and the server's always agree to the paisa.
 *
 * Money: integer paise. Quantity: integer milli-units (`qty_milli`): 1000 = one piece / kg / litre.
 * `unit` is 'pc' (whole pieces only), 'kg' or 'l'; the price is per piece / kg / litre.
 * Per line, rounding half-up:
 *   gross    = unit_price × qty_milli / 1000
 *   discount = discount_paise, or gross × discount_bps / 10000 (never more than gross)
 *   tax      = 0 when tax_inclusive (Indian MRP already includes GST — never added again),
 *              else (gross − discount) × gst_bps / 10000, added once
 * An item without a price is "unpriced": listed and counted but adds nothing. Prices are never guessed.
 */

export type CartUnit = 'pc' | 'kg' | 'l';
/** Units the user can type; weights/volumes are normalised to kg / l. */
export type InputUnit = 'pc' | 'g' | 'kg' | 'ml' | 'l';
export type BudgetState = 'none' | 'ok' | 'warning' | 'reached' | 'over';

export const UNITS: CartUnit[] = ['pc', 'kg', 'l'];
export const MAX_QTY_MILLI = 1_000_000;
export const MAX_PRICE_PAISE = 100_000_000;
export const MAX_GST_BPS = 2800;
export const DEFAULT_WARN_PERCENT = 80;
export const WARN_CHOICES = [80, 90, 100] as const;

// ---------------- price sources & offers (Smart Shopping upgrade) ----------------

/**
 * Where an item's `unit_price_paise` came from. The cart total prefers, per line:
 *   receipt (bill line, `receipt_total_paise`) > confirmed store price (shelf_scan / store)
 *   > confirmed offer calculation (offer) > manual / last_price > MRP (mrp_scan, or MRP fallback).
 * A line priced from the MRP is an *estimate* and never shows "savings vs MRP".
 */
export type PriceSource =
  | 'manual'
  | 'mrp_scan'
  | 'shelf_scan'
  | 'last_price'
  | 'receipt'
  | 'store'
  | 'offer';

/** Lower rank = stronger evidence. `mrp` is the implicit fallback when only an MRP is known. */
export const PRICE_SOURCE_RANK: Record<PriceSource | 'mrp', number> = {
  receipt: 0,
  shelf_scan: 1,
  store: 1,
  offer: 2,
  manual: 3,
  last_price: 3,
  mrp_scan: 4,
  mrp: 4,
};

interface OfferBase {
  /** stable id: the same offer id is never applied twice */
  id?: string;
  /** offers apply only after the user confirms them (an OCR'd label is unconfirmed) */
  confirmed?: boolean;
  /** optional free text shown to the user ("Buy 1 Get 1 on Lays") */
  label?: string;
}

/** Item-level offers. Quantities are pieces (integers) except `min_qty_milli`. */
export type ItemOffer =
  | (OfferBase & { kind: 'percent'; bps: number; min_qty_milli?: number })
  | (OfferBase & { kind: 'flat'; paise: number; min_qty_milli?: number }) // off the whole line
  | (OfferBase & { kind: 'buy_get'; buy: number; get: number }) // BOGO = 1+1, Buy 3 Get 1 = 3+1
  | (OfferBase & { kind: 'multi_price'; count: number; price_paise: number }) // Buy 2 for ₹X
  | (OfferBase & { kind: 'qty_price'; min_qty_milli: number; unit_price_paise: number }); // ≥ N → ₹X each

/** Bill-level offers (applied after item offers, in list order; one coupon per bill). */
export type BillOffer =
  | (OfferBase & { kind: 'bill_percent'; bps: number; max_paise?: number; min_bill_paise?: number })
  | (OfferBase & { kind: 'bill_flat'; paise: number; min_bill_paise?: number })
  | (OfferBase & {
      kind: 'coupon';
      code: string;
      bps?: number;
      paise?: number;
      max_paise?: number;
      min_bill_paise?: number;
    })
  | (OfferBase & {
      kind: 'membership';
      bps?: number;
      paise?: number;
      max_paise?: number;
      min_bill_paise?: number;
    });

export interface PriceableItem {
  unit?: CartUnit;
  qty_milli: number;
  unit_price_paise?: number | null;
  mrp_paise?: number | null;
  discount_paise?: number | null;
  discount_bps?: number | null;
  tax_inclusive?: boolean;
  gst_bps?: number | null;
  deleted?: boolean;
}

export interface LineResult {
  priced: boolean;
  gross_paise: number;
  discount_paise: number;
  tax_paise: number;
  included_tax_paise: number;
  line_total_paise: number;
  mrp_total_paise: number | null;
}

export interface CartTotals {
  line_count: number;
  piece_count: number;
  weighted_count: number;
  unpriced_count: number;
  subtotal_paise: number;
  discount_paise: number;
  tax_paise: number;
  included_tax_paise: number;
  total_paise: number;
  savings_vs_mrp_paise: number;
  budget_paise: number | null;
  budget_state: BudgetState;
  remaining_budget_paise: number | null;
  budget_used_bps: number | null;
}

export class CartMathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CartMathError';
  }
}

/**
 * Integer n / d rounded half away from zero (d > 0). Exact for |n| < 2^53: the quotient is
 * corrected with the integer remainder, so float division can't round across an integer.
 */
export function divHalfUp(n: number, d: number): number {
  if (!(d > 0)) {
    throw new Error('divisor must be positive');
  }
  if (n < 0) {
    return -divHalfUp(-n, d);
  }
  const num = 2 * n + d;
  const den = 2 * d;
  let q = Math.floor(num / den);
  let r = num - q * den;
  while (r < 0) {
    q -= 1;
    r += den;
  }
  while (r >= den) {
    q += 1;
    r -= den;
  }
  return q;
}

const isInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v);

function checkInt(
  v: unknown,
  field: string,
  lo: number,
  hi: number,
  optional = true,
): number | null {
  if (v === null || v === undefined) {
    if (optional) {
      return null;
    }
    throw new CartMathError(`${field} is required`);
  }
  if (!isInt(v)) {
    throw new CartMathError(`${field} must be a whole number`);
  }
  if (v < lo || v > hi) {
    throw new CartMathError(`${field} must be between ${lo} and ${hi}`);
  }
  return v;
}

export function validateItem(item: PriceableItem): void {
  const unit = item.unit ?? 'pc';
  if (!UNITS.includes(unit)) {
    throw new CartMathError('unit must be pc, kg or l');
  }
  const qty = checkInt(item.qty_milli, 'qty_milli', 1, MAX_QTY_MILLI, false)!;
  if (unit === 'pc' && qty % 1000) {
    throw new CartMathError(
      'pieces must be whole numbers (qty_milli a multiple of 1000)',
    );
  }
  checkInt(item.unit_price_paise, 'unit_price_paise', 0, MAX_PRICE_PAISE);
  checkInt(item.mrp_paise, 'mrp_paise', 1, MAX_PRICE_PAISE);
  const dp = checkInt(
    item.discount_paise,
    'discount_paise',
    0,
    MAX_PRICE_PAISE * 1000,
  );
  const db = checkInt(item.discount_bps, 'discount_bps', 0, 10000);
  if (dp !== null && db !== null) {
    throw new CartMathError(
      'give either discount_paise or discount_bps, not both',
    );
  }
  const gst = checkInt(item.gst_bps, 'gst_bps', 0, MAX_GST_BPS);
  const inclusive = item.tax_inclusive ?? true;
  if (typeof inclusive !== 'boolean') {
    throw new CartMathError('tax_inclusive must be true or false');
  }
  if (gst === null && inclusive === false) {
    throw new CartMathError('a tax-exclusive item needs gst_bps');
  }
}

export function isValidItem(item: PriceableItem): boolean {
  try {
    validateItem(item);
    return true;
  } catch {
    return false;
  }
}

export function line(item: PriceableItem): LineResult {
  validateItem(item);
  const qty = item.qty_milli;
  const mrp = item.mrp_paise ?? null;
  const mrpTotal = mrp !== null ? divHalfUp(mrp * qty, 1000) : null;
  const price = item.unit_price_paise ?? null;
  if (price === null) {
    return {
      priced: false,
      gross_paise: 0,
      discount_paise: 0,
      tax_paise: 0,
      included_tax_paise: 0,
      line_total_paise: 0,
      mrp_total_paise: mrpTotal,
    };
  }
  const gross = divHalfUp(price * qty, 1000);
  let discount = 0;
  if (item.discount_paise !== null && item.discount_paise !== undefined) {
    discount = item.discount_paise;
  } else if (item.discount_bps !== null && item.discount_bps !== undefined) {
    discount = divHalfUp(gross * item.discount_bps, 10000);
  }
  discount = Math.max(0, Math.min(discount, gross));
  const net = gross - discount;
  const gst = item.gst_bps ?? 0;
  let tax = 0;
  let included = 0;
  if (item.tax_inclusive ?? true) {
    included = gst ? divHalfUp(net * gst, 10000 + gst) : 0;
  } else {
    tax = divHalfUp(net * gst, 10000);
  }
  return {
    priced: true,
    gross_paise: gross,
    discount_paise: discount,
    tax_paise: tax,
    included_tax_paise: included,
    line_total_paise: net + tax,
    mrp_total_paise: mrpTotal,
  };
}

/** Line total that never throws (invalid items count as 0 — the editor prevents saving them). */
export function safeLineTotal(item: PriceableItem): number {
  try {
    return line(item).line_total_paise;
  } catch {
    return 0;
  }
}

/** none | ok | warning (≥ warn % of budget) | reached (= budget) | over (> budget). BigInt: no overflow. */
export function budgetState(
  total: number,
  budget: number | null | undefined,
  warnPercent: number = DEFAULT_WARN_PERCENT,
): BudgetState {
  if (budget === null || budget === undefined || budget <= 0) {
    return 'none';
  }
  if (total > budget) {
    return 'over';
  }
  if (total === budget) {
    return 'reached';
  }
  if (BigInt(total) * BigInt(100) >= BigInt(budget) * BigInt(warnPercent)) {
    return 'warning';
  }
  return 'ok';
}

export function totals(
  items: PriceableItem[],
  budgetPaise: number | null = null,
  warnPercent: number = DEFAULT_WARN_PERCENT,
): CartTotals {
  const out = {
    line_count: 0,
    piece_count: 0,
    weighted_count: 0,
    unpriced_count: 0,
    subtotal_paise: 0,
    discount_paise: 0,
    tax_paise: 0,
    included_tax_paise: 0,
    total_paise: 0,
    savings_vs_mrp_paise: 0,
  };
  for (const it of items) {
    if (it.deleted) {
      continue;
    }
    const ln = line(it);
    out.line_count += 1;
    if ((it.unit ?? 'pc') === 'pc') {
      out.piece_count += Math.floor(it.qty_milli / 1000);
    } else {
      out.weighted_count += 1;
    }
    if (!ln.priced) {
      out.unpriced_count += 1;
      continue;
    }
    out.subtotal_paise += ln.gross_paise;
    out.discount_paise += ln.discount_paise;
    out.tax_paise += ln.tax_paise;
    out.included_tax_paise += ln.included_tax_paise;
    out.total_paise += ln.line_total_paise;
    if (ln.mrp_total_paise !== null && ln.mrp_total_paise > ln.line_total_paise) {
      out.savings_vs_mrp_paise += ln.mrp_total_paise - ln.line_total_paise;
    }
  }
  const total = out.total_paise;
  const hasBudget = budgetPaise !== null && budgetPaise !== undefined && budgetPaise > 0;
  return {
    ...out,
    budget_paise: budgetPaise ?? null,
    budget_state: budgetState(total, budgetPaise, warnPercent),
    remaining_budget_paise: hasBudget ? budgetPaise! - total : null,
    budget_used_bps: hasBudget
      ? Number((BigInt(total) * BigInt(10000)) / BigInt(budgetPaise!))
      : null,
  };
}

/** Totals that skip items that fail validation (used for live UI while editing). */
export function safeTotals(
  items: PriceableItem[],
  budgetPaise: number | null = null,
  warnPercent: number = DEFAULT_WARN_PERCENT,
): CartTotals {
  return totals(items.filter(isValidItem), budgetPaise, warnPercent);
}

// ---------------- quantity helpers (UI) ----------------

/**
 * "750" g → { unit: 'kg', qty_milli: 750 }; "1.5" kg → 1500; "2" pc → 2000. Returns null for
 * anything that isn't a positive amount with at most 3 decimals (kg/l) or a whole number (pc).
 */
export function normalizeQty(
  input: string,
  unit: InputUnit,
): { unit: CartUnit; qty_milli: number } | null {
  const s = input.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) {
    return null;
  }
  const [intPart, frac = ''] = s.split('.');
  let milli: number;
  if (unit === 'g' || unit === 'ml') {
    if (frac.replace(/0+$/, '')) {
      return null; // grams / ml are whole numbers
    }
    milli = parseInt(intPart, 10);
  } else {
    if (frac.length > 3 && frac.slice(3).replace(/0+$/, '')) {
      return null;
    }
    milli =
      parseInt(intPart, 10) * 1000 + parseInt((frac + '000').slice(0, 3), 10);
    if (unit === 'pc' && milli % 1000) {
      return null;
    }
  }
  if (!(milli > 0) || milli > MAX_QTY_MILLI) {
    return null;
  }
  const base: CartUnit =
    unit === 'g' || unit === 'kg' ? 'kg' : unit === 'ml' || unit === 'l' ? 'l' : 'pc';
  return { unit: base, qty_milli: milli };
}

/** Display a quantity: 2000 pc → "2"; 750 kg → "750 g"; 1500 kg → "1.5 kg"; 250 l → "250 ml". */
export function formatQty(qtyMilli: number, unit: CartUnit): string {
  if (unit === 'pc') {
    return String(Math.floor(qtyMilli / 1000));
  }
  if (qtyMilli < 1000) {
    return `${qtyMilli} ${unit === 'kg' ? 'g' : 'ml'}`;
  }
  const whole = Math.floor(qtyMilli / 1000);
  const frac = String(qtyMilli % 1000)
    .padStart(3, '0')
    .replace(/0+$/, '');
  return `${whole}${frac ? `.${frac}` : ''} ${unit === 'kg' ? 'kg' : 'L'}`;
}

/** Step a quantity up/down: pieces by 1, weights by 50 g / 50 ml (never below one step). */
export function stepQty(qtyMilli: number, unit: CartUnit, dir: 1 | -1): number {
  const step = unit === 'pc' ? 1000 : 50;
  const next = qtyMilli + dir * step;
  return Math.max(step, Math.min(MAX_QTY_MILLI, next));
}
