/**
 * Smart Shopping "Scan the full bill": OCR text of a shop bill → store, date, lines (qty, unit price,
 * MRP, amount), discounts, taxes and the bill total. Builds on receiptParse (store / date / total).
 *
 * Rules (same as receiptParse): every number is copied from the bill, never guessed. A line whose
 * maths doesn't check out (qty × rate ≠ amount) or that has only an amount is marked `uncertain`, and
 * the app shows it for review. Money is integer paise; quantity milli-units.
 */
import { parseAmountToPaise, parseReceipt } from './receiptParse';
import { divHalfUp, type CartTotals, type CartUnit } from './cartMath';

export type BillLineReason = 'math_mismatch' | 'amount_only' | 'joined_lines';

export interface BillLine {
  name: string;
  unit: CartUnit;
  qty_milli: number;
  unit_price_paise: number | null;
  mrp_paise: number | null;
  /** the line total printed on the bill */
  amount_paise: number;
  confidence: number;
  uncertain: boolean;
  reason: BillLineReason | null;
}

export interface ShoppingBill {
  store: string | null;
  date: string | null;
  gstin: string | null;
  lines: BillLine[];
  subtotal_paise: number | null;
  /** bill-level discount lines ("Discount", "Less", "Coupon") */
  discount_paise: number;
  /** CGST + SGST + IGST + cess printed on the bill (usually already inside the prices) */
  tax_paise: number;
  /** "You saved ₹X" printed by the shop (the shop's own claim vs MRP) */
  printed_savings_paise: number | null;
  total_paise: number | null;
  lines_sum_paise: number;
  /** total − (lines − discount); 0 when everything adds up, null without a total */
  mismatch_paise: number | null;
  uncertain_count: number;
  confidence: { store: number; date: number; total: number; lines: number };
}

const NUM = /(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,3})?|\d+(?:\.\d{1,3})?)/g;
const SKIP =
  /(total|sub\s*-?\s*total|grand|net\s*payable|payable|amount\s*due|round\s*off|change|tendered|cash|card|upi|paid|balance|gstin|invoice|bill\s*no|date|time|phone|ph\.|tel|mob|fssai|thank|visit|cashier|counter|hsn\s*code|items?\s*:|qty\s*:|no\s*of\s*items|description|particulars)/i;
const HEADER = /\b(item|description|particulars)\b.*\b(qty|quantity)\b/i;
const DISCOUNT = /\b(discount|disc\b|less\b|coupon|promo|offer\s*discount|instant\s*discount)/i;
const SAVED = /(you\s*(have\s*)?saved|your\s*savings|total\s*savings|savings)/i;
const TAX = /\b(cgst|sgst|igst|utgst|cess|gst)\b/i;
const MAX_LINE_PAISE = 10_000_000 * 100;

const letters = (s: string) => (s.match(/[A-Za-zऀ-ॿఀ-౿]/g) ?? []).length;

function tidy(s: string): string {
  return s
    .replace(/[*=_~#|]+/g, ' ')
    .replace(/^\s*\d{1,3}[.)]\s+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 80);
}

/** Trailing numbers of a line and the text before them. */
function splitTail(line: string): { name: string; nums: string[] } {
  const parts = line.trim().split(/\s+/);
  const nums: string[] = [];
  while (parts.length) {
    const tok = parts[parts.length - 1].replace(/^(₹|rs\.?)/i, '').replace(/\/-$/, '');
    if (/^(x|@|\*|×)$/i.test(tok)) {
      parts.pop();
      continue;
    }
    if (/^\d{1,3}(?:,\d{2,3})+(?:\.\d{1,3})?$|^\d+(?:\.\d{1,3})?$/.test(tok)) {
      nums.unshift(tok);
      parts.pop();
      continue;
    }
    break;
  }
  return { name: parts.join(' '), nums };
}

const money = (raw: string): number | null => {
  const s = raw.replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) {
    return null;
  }
  const p = parseAmountToPaise(s);
  return p !== null && p <= MAX_LINE_PAISE ? p : null;
};

/** "2" → 2000 pc; "0.750" → 750 kg; null when not a sensible quantity. */
function qty(raw: string): { unit: CartUnit; qty_milli: number } | null {
  const s = raw.replace(/,/g, '');
  if (!/^\d{1,4}(\.\d{1,3})?$/.test(s)) {
    return null;
  }
  const [i, f = ''] = s.split('.');
  const milli = Number(i) * 1000 + Number((f + '000').slice(0, 3));
  if (!(milli > 0) || milli > 1_000_000) {
    return null;
  }
  return milli % 1000 === 0 ? { unit: 'pc', qty_milli: milli } : { unit: 'kg', qty_milli: milli };
}

const lineOf = (unitPrice: number, q: { qty_milli: number }) =>
  divHalfUp(unitPrice * q.qty_milli, 1000);

/** Read one item line from its trailing numbers. */
function readItem(name: string, nums: string[]): Omit<BillLine, 'name'> | null {
  const amount = money(nums[nums.length - 1]);
  if (amount === null || amount <= 0) {
    return null;
  }
  const one = { unit: 'pc' as CartUnit, qty_milli: 1000 };
  const base = { mrp_paise: null as number | null };
  const head = nums.slice(0, -1);
  // qty mrp rate amount
  if (head.length >= 3) {
    const [qs, ms, rs] = head.slice(-3);
    const q = qty(qs);
    const mrp = money(ms);
    const rate = money(rs);
    if (q && rate !== null && lineOf(rate, q) === amount) {
      return { ...q, unit_price_paise: rate, mrp_paise: mrp, amount_paise: amount, confidence: 0.92, uncertain: false, reason: null };
    }
  }
  if (head.length >= 2) {
    const [a, b] = head.slice(-2);
    // qty rate amount
    const q = qty(a);
    const rate = money(b);
    if (q && rate !== null && lineOf(rate, q) === amount) {
      return { ...q, unit_price_paise: rate, ...base, amount_paise: amount, confidence: 0.9, uncertain: false, reason: null };
    }
    // mrp rate amount (qty 1)
    const mrp = money(a);
    if (mrp !== null && rate === amount && mrp >= amount) {
      return { ...one, unit_price_paise: rate, mrp_paise: mrp, amount_paise: amount, confidence: 0.85, uncertain: false, reason: null };
    }
    // rate qty amount
    const q2 = qty(b);
    const rate2 = money(a);
    if (q2 && rate2 !== null && lineOf(rate2, q2) === amount) {
      return { ...q2, unit_price_paise: rate2, ...base, amount_paise: amount, confidence: 0.85, uncertain: false, reason: null };
    }
  }
  if (head.length >= 1) {
    const a = head[head.length - 1];
    const q = /\./.test(a) && !/\.\d{3}$/.test(a) ? null : qty(a);
    if (q && q.unit === 'pc' && q.qty_milli <= 100_000) {
      // "2 60.00": qty and amount; unit price only when it divides exactly
      const unit = (amount * 1000) % q.qty_milli === 0 ? (amount * 1000) / q.qty_milli : null;
      return { ...q, unit_price_paise: unit, ...base, amount_paise: amount, confidence: 0.75, uncertain: unit === null, reason: unit === null ? 'math_mismatch' : null };
    }
    const rate = money(a);
    if (rate !== null && rate === amount) {
      return { ...one, unit_price_paise: rate, ...base, amount_paise: amount, confidence: 0.8, uncertain: false, reason: null };
    }
    if (q) {
      return { ...q, unit_price_paise: null, ...base, amount_paise: amount, confidence: 0.45, uncertain: true, reason: 'math_mismatch' };
    }
    return { ...one, unit_price_paise: null, ...base, amount_paise: amount, confidence: 0.45, uncertain: true, reason: 'math_mismatch' };
  }
  return { ...one, unit_price_paise: null, ...base, amount_paise: amount, confidence: 0.55, uncertain: true, reason: 'amount_only' };
}

const lastMoney = (line: string): number | null => {
  const m = [...line.matchAll(NUM)].map(x => money(x[1])).filter((x): x is number => x !== null);
  return m.length ? m[m.length - 1] : null;
};

/** Parse the OCR text of a shopping bill. */
export function parseShoppingBill(text: string | null | undefined): ShoppingBill {
  const base = parseReceipt(text || '');
  const raw = (text || '')
    .split(/\r?\n/)
    .map(l => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const lines: BillLine[] = [];
  let discount = 0;
  let tax = 0;
  let saved: number | null = null;
  let subtotal: number | null = null;
  let started = false;
  let pendingName: string | null = null;
  for (const line of raw) {
    if (HEADER.test(line)) {
      started = true;
      pendingName = null;
      continue;
    }
    if (SAVED.test(line)) {
      saved = lastMoney(line) ?? saved;
      continue;
    }
    if (/sub\s*-?\s*total/i.test(line)) {
      subtotal = lastMoney(line) ?? subtotal;
      continue;
    }
    if (TAX.test(line) && !/incl/i.test(line)) {
      const t = lastMoney(line);
      // "CGST 2.5% 12.50": the last number is the tax amount
      if (t !== null && !/%\s*$/.test(line)) {
        tax += t;
      }
      continue;
    }
    if (DISCOUNT.test(line)) {
      const d = lastMoney(line);
      if (d !== null) {
        discount += d;
      }
      continue;
    }
    if (SKIP.test(line)) {
      if (lines.length && /total|payable|grand/i.test(line)) {
        started = false;
      }
      pendingName = null;
      continue;
    }
    const { name, nums } = splitTail(line);
    if (!nums.length) {
      // a name line whose numbers are on the next line (two-line bills)
      pendingName = letters(line) >= 2 ? line : null;
      continue;
    }
    let itemName = name;
    let joined = false;
    if (letters(itemName) < 2 && pendingName) {
      itemName = pendingName;
      joined = true;
    }
    pendingName = null;
    if (letters(itemName) < 2) {
      continue;
    }
    // a line with only small whole numbers and no decimals is not an item (e.g. "Items 3 Qty 5")
    if (!nums.some(n => n.includes('.')) && !started) {
      continue;
    }
    const read = readItem(itemName, nums);
    if (!read) {
      continue;
    }
    lines.push({
      name: tidy(itemName),
      ...read,
      confidence: joined ? Math.min(read.confidence, 0.7) : read.confidence,
      uncertain: read.uncertain,
      reason: read.reason ?? (joined ? null : null),
    });
  }
  const sum = lines.reduce((s, l) => s + l.amount_paise, 0);
  const total = base.total_paise;
  const mismatch = total === null || !lines.length ? null : total - (sum - discount);
  // the bill's own maths: lines − discount = total (tax is inside the prices) or + tax
  const adds =
    mismatch !== null && (mismatch === 0 || (tax > 0 && mismatch === tax));
  const linesConfidence = !lines.length
    ? 0
    : adds
      ? 0.9
      : Math.min(0.6, lines.reduce((s, l) => s + l.confidence, 0) / lines.length);
  return {
    store: base.merchant,
    date: base.date,
    gstin: base.gstin,
    lines: lines.slice(0, 300),
    subtotal_paise: subtotal,
    discount_paise: discount,
    tax_paise: tax,
    printed_savings_paise: saved,
    total_paise: total,
    lines_sum_paise: sum,
    mismatch_paise: adds ? 0 : mismatch,
    uncertain_count: lines.filter(l => l.uncertain).length + (adds || mismatch === null ? 0 : 1),
    confidence: {
      store: base.confidence.merchant,
      date: base.confidence.date,
      total: adds ? Math.max(base.confidence.total, 0.9) : base.confidence.total,
      lines: linesConfidence,
    },
  };
}

/** Body for POST /v1/carts/{id}/apply-bill from the lines the user checked. */
export function billToApplyBody(
  bill: ShoppingBill,
  checked: (BillLine & { id?: string; cart_item_id?: string | null })[],
  totalPaise: number,
  clientUpdatedAt: string,
  attachmentId: string | null = null,
) {
  return {
    bill_total_paise: totalPaise,
    store_name: bill.store,
    bill_date: bill.date,
    tax_paise: bill.tax_paise || null,
    discount_paise: bill.discount_paise || null,
    attachment_id: attachmentId,
    add_missing: true,
    client_updated_at: clientUpdatedAt,
    items: checked.map(l => ({
      id: l.id,
      cart_item_id: l.cart_item_id ?? null,
      name: l.name,
      unit: l.unit,
      qty_milli: l.qty_milli,
      unit_price_paise: l.unit_price_paise,
      mrp_paise: l.mrp_paise,
      amount_paise: l.amount_paise,
    })),
  };
}

/**
 * Planned (what the cart said) vs actual (the bill). "saved" only when the bill lines or a confirmed
 * offer back it up — otherwise it's just "less" (we can't tell why).
 */
export function compareEstimate(
  plannedPaise: number,
  actualPaise: number,
  backedUp: boolean,
): { difference_paise: number; kind: 'same' | 'more' | 'saved' | 'less' } {
  const d = actualPaise - plannedPaise;
  return {
    difference_paise: d,
    kind: d === 0 ? 'same' : d > 0 ? 'more' : backedUp ? 'saved' : 'less',
  };
}

/** Same as the backend's bill_check: planned vs actual for a cart (null when there's no bill). */
export function billCheck(
  t: CartTotals,
  billTotal: number | null,
): {
  planned_paise: number;
  actual_paise: number;
  difference_paise: number;
  kind: 'same' | 'more' | 'saved' | 'less';
  planned_is_estimate: boolean;
} | null {
  if (billTotal === null && !t.receipt_line_count) {
    return null;
  }
  const actual = billTotal ?? t.total_paise;
  const backed =
    t.receipt_line_count > 0 ||
    t.offer_discount_paise > 0 ||
    t.bill_offers.some(b => b.status === 'applied');
  const c = compareEstimate(t.planned_total_paise, actual, backed);
  return {
    planned_paise: t.planned_total_paise,
    actual_paise: actual,
    difference_paise: c.difference_paise,
    kind: c.kind,
    planned_is_estimate: t.is_estimate,
  };
}
