/**
 * Receipt text → structured fields (A16). Runs on the phone after on-device OCR (ML Kit).
 *
 * Rules: every value returned is copied from the receipt text — nothing is guessed or invented.
 * A field that can't be found is null (items: empty) with confidence 0. Money is integer paise.
 */
import type { ParsedReceipt, ReceiptItem } from '../api/attachmentTypes';

// ₹1,23,456.78 · Rs. 450 · INR 1,234.5 · 99.00
const AMOUNT_RE =
  /(?:₹|rs\.?|inr)?\s*((?:\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?![\d/:-])/gi;
const MAX_PAISE = 10_000_000 * 100; // ₹1 crore — anything bigger on a receipt is not a bill total

const STRONG_TOTAL =
  /(grand\s*total|net\s*payable|amount\s*payable|net\s*amount|net\s*amt|total\s*payable|bill\s*total|order\s*total|amount\s*due|to\s*pay|total\s*due|invoice\s*total|कुल\s*राशि|कुल\s*योग|మొత్తం\s*మొత్తం)/i;
const TOTAL =
  /(\btotal\b|\btotal\s*amount\b|\bbill\s*amount\b|\btotal\s*amt\b|\bnet\b|कुल|మొత్తం)/i;
const WEAK_TOTAL = /(\bamount\b|\bamt\b|\bsale\b|\bpaid\b)/i;
const NOT_TOTAL =
  /(sub\s*-?\s*total|item\s*total|items?\s*total|total\s*(qty|quantity|items?|tax|gst|savings?|discount|saved|mrp|weight|kg|ltrs?)|\btax\b|\bgst\b|cgst|sgst|igst|\bcess\b|discount|savings|you\s*saved|change|tendered|round\s*off|\bqty\b|\brate\b|\bvolume\b|\bmrp\b|cash\s*received|balance)/i;

const NOT_ITEM =
  /(total|tax|gst|cgst|sgst|igst|cess|discount|savings|saved|change|tendered|round\s*off|cash|card|upi|paid|balance|payable|amount|amt|invoice|bill\s*no|date|time|gstin|phone|ph\.|tel|mob|fssai|table|waiter|steward|cashier|thank|visit|delivery|packing|platform|handling|service\s*charge|tip|net|vehicle|nozzle|pump|rate|volume|density|fuel|qty|mrp|hsn|batch|exp)/i;

const MERCHANT_SKIP =
  /(gstin|gst\s*no|fssai|invoice|tax\s*invoice|bill\s*of\s*supply|cash\s*memo|receipt|original|duplicate|welcome|phone|\bph[:.\s]|\btel[:.\s]|\bmob\b|mobile|please|visit|e-?mail|www\.|\.com|road|\brd\b|street|\bst\b\.|nagar|colony|near|opp\.?|beside|cross|main|sector|plot|shop\s*no|floor|dist|pin\s*[:-]?\s*\d|\d{6}|date|time|bill\s*no|table|token|order\s*(id|no)|customer|thank)/i;
const MERCHANT_LABEL =
  /^(?:restaurant(?:\s*name)?|merchant|outlet|store|shop|sold\s*by|seller|from|pharmacy|hotel)\s*[:\-–]\s*(.{3,60})$/i;

const GSTIN_RE = /\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/;

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

export function parseAmountToPaise(raw: string): number | null {
  const clean = raw.replace(/[₹\s]|rs\.?|inr/gi, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) {
    return null;
  }
  const [r, p = ''] = clean.split('.');
  const paise = Number(r) * 100 + Number((p + '00').slice(0, 2));
  return Number.isFinite(paise) ? paise : null;
}

interface Found {
  paise: number;
  raw: string;
  hasDecimals: boolean;
  hasCurrency: boolean;
}

/** All money-looking numbers on a line (dates, times, phone numbers and long ids are skipped). */
export function amountsOnLine(line: string): Found[] {
  const cleaned = line
    // dates and times are not money
    .replace(/\b\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?\b/gi, ' ')
    // GSTIN / long ids / phone numbers
    .replace(GSTIN_RE, ' ')
    .replace(/\b\d{8,}\b/g, ' ');
  const out: Found[] = [];
  for (const m of cleaned.matchAll(AMOUNT_RE)) {
    const raw = m[1];
    const paise = parseAmountToPaise(raw);
    if (paise === null || paise <= 0 || paise > MAX_PAISE) {
      continue;
    }
    // a bare 1-2 digit integer is usually a quantity, not money
    if (!raw.includes('.') && !/₹|rs|inr/i.test(m[0]) && raw.length < 3) {
      continue;
    }
    out.push({
      paise,
      raw,
      hasDecimals: raw.includes('.'),
      hasCurrency: /₹|rs|inr/i.test(m[0]),
    });
  }
  return out;
}

function lastAmount(line: string): Found | null {
  const a = amountsOnLine(line);
  return a.length ? a[a.length - 1] : null;
}

function findTotal(lines: string[]): {
  paise: number | null;
  confidence: number;
} {
  let best: { paise: number; rank: number; idx: number } | null = null;
  lines.forEach((line, idx) => {
    let rank = 0;
    if (STRONG_TOTAL.test(line)) {
      rank = 3;
    } else if (NOT_TOTAL.test(line)) {
      return;
    } else if (TOTAL.test(line)) {
      rank = 2;
    } else if (WEAK_TOTAL.test(line)) {
      rank = 1;
    } else {
      return;
    }
    // amount on the same line, else on the next line (two-column OCR output)
    let amt = lastAmount(line);
    if (!amt && idx + 1 < lines.length && !/[a-z]{3,}/i.test(lines[idx + 1])) {
      amt = lastAmount(lines[idx + 1]);
    }
    if (!amt) {
      return;
    }
    if (
      !best ||
      rank > best.rank ||
      (rank === best.rank && amt.paise > best.paise)
    ) {
      best = { paise: amt.paise, rank, idx };
    }
  });
  if (best) {
    const b = best as { paise: number; rank: number };
    return { paise: b.paise, confidence: [0, 0.55, 0.8, 0.92][b.rank] };
  }
  return { paise: null, confidence: 0 };
}

function validDate(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) {
    return false;
  }
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= dim;
}

const pad = (n: number) => String(n).padStart(2, '0');
const yr = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

/** Dates on a line as YYYY-MM-DD (Indian day-first order for numeric dates). */
export function datesOnLine(line: string): string[] {
  const out: string[] = [];
  const push = (y: number, m: number, d: number) => {
    if (validDate(y, m, d)) {
      out.push(`${y}-${pad(m)}-${pad(d)}`);
    }
  };
  for (const m of line.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) {
    push(Number(m[1]), Number(m[2]), Number(m[3]));
  }
  for (const m of line.matchAll(
    /(?<![\d-])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?![\d/.-]\d)/g,
  )) {
    push(yr(m[3]), Number(m[2]), Number(m[1]));
  }
  for (const m of line.matchAll(
    /\b(\d{1,2})(?:st|nd|rd|th)?[\s/.-]*([A-Za-z]{3,9})[\s/.,-]*'?(\d{4}|\d{2})\b/g,
  )) {
    const mon = MONTHS[m[2].toLowerCase().slice(0, 4)] ?? MONTHS[m[2].toLowerCase().slice(0, 3)];
    if (mon) {
      push(yr(m[3]), mon, Number(m[1]));
    }
  }
  for (const m of line.matchAll(
    /\b([A-Za-z]{3,9})[\s.-]+(\d{1,2})(?:st|nd|rd|th)?,?[\s-]+(\d{4})\b/g,
  )) {
    const mon = MONTHS[m[1].toLowerCase().slice(0, 4)] ?? MONTHS[m[1].toLowerCase().slice(0, 3)];
    if (mon) {
      push(Number(m[3]), mon, Number(m[2]));
    }
  }
  return out;
}

function findDate(lines: string[]): { date: string | null; confidence: number } {
  let fallback: string | null = null;
  for (const line of lines) {
    const ds = datesOnLine(line);
    if (!ds.length) {
      continue;
    }
    if (/\b(date|dt|dated|bill\s*date|invoice\s*date|order\s*date)\b|दिनांक|తేదీ/i.test(line)) {
      return { date: ds[0], confidence: 0.9 };
    }
    fallback = fallback ?? ds[0];
  }
  return fallback ? { date: fallback, confidence: 0.7 } : { date: null, confidence: 0 };
}

const letters = (s: string) => (s.match(/[A-Za-zऀ-ॿఀ-౿]/g) ?? []).length;

function findMerchant(lines: string[]): {
  merchant: string | null;
  confidence: number;
} {
  for (const line of lines.slice(0, 12)) {
    const m = line.match(MERCHANT_LABEL);
    if (m && letters(m[1]) >= 3) {
      return { merchant: tidyName(m[1]), confidence: 0.85 };
    }
  }
  for (const line of lines.slice(0, 5)) {
    const s = line.trim();
    if (s.length < 3 || letters(s) < 3 || letters(s) / s.length < 0.5) {
      continue;
    }
    if (MERCHANT_SKIP.test(s) || amountsOnLine(s).length) {
      continue;
    }
    return { merchant: tidyName(s), confidence: 0.6 };
  }
  return { merchant: null, confidence: 0 };
}

function tidyName(s: string): string {
  return s
    .replace(/[*=_~#|]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 60);
}

function findItems(lines: string[], total: number | null): {
  items: ReceiptItem[];
  confidence: number;
} {
  const items: ReceiptItem[] = [];
  let subtotal: number | null = null;
  for (const line of lines) {
    if (/sub\s*-?\s*total|item\s*total/i.test(line)) {
      subtotal = lastAmount(line)?.paise ?? subtotal;
      continue;
    }
    if (STRONG_TOTAL.test(line) || (TOTAL.test(line) && !NOT_TOTAL.test(line))) {
      // items end at the first total line
      if (items.length) {
        break;
      }
      continue;
    }
    const amt = lastAmount(line);
    if (!amt || !amt.hasDecimals) {
      continue;
    }
    const name = line
      .slice(0, line.lastIndexOf(amt.raw))
      // trailing qty / rate columns: "2 x 45.00", "1 @ 120"
      .replace(/(\s+[x@*]?\s*[\d.,]+\s*[x@*]?)+\s*(₹|rs\.?)?\s*$/i, '')
      .replace(/^\s*\d+[.)]?\s+/, '')
      .trim();
    if (letters(name) < 2 || NOT_ITEM.test(name) || MERCHANT_SKIP.test(name)) {
      continue;
    }
    items.push({ name: tidyName(name), amount_paise: amt.paise });
  }
  if (!items.length) {
    return { items, confidence: 0 };
  }
  const sum = items.reduce((s, i) => s + i.amount_paise, 0);
  const confidence =
    (subtotal !== null && sum === subtotal) || (total !== null && sum === total)
      ? 0.85
      : 0.5;
  return { items: items.slice(0, 50), confidence };
}

/** Parse OCR text of a receipt. */
export function parseReceipt(text: string): ParsedReceipt {
  const lines = (text || '')
    .split(/\r?\n/)
    .map(l => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const total = findTotal(lines);
  const date = findDate(lines);
  const merchant = findMerchant(lines);
  const items = findItems(lines, total.paise);
  const gst = lines.map(l => l.toUpperCase().match(GSTIN_RE)).find(Boolean);
  return {
    total_paise: total.paise,
    date: date.date,
    merchant: merchant.merchant,
    gstin: gst ? gst[1] : null,
    items: items.items,
    confidence: {
      total: total.confidence,
      date: date.confidence,
      merchant: merchant.confidence,
      items: items.confidence,
    },
  };
}

/** True when the parse found nothing worth showing. */
export function isEmptyReceipt(r: ParsedReceipt): boolean {
  return !r.total_paise && !r.date && !r.merchant && !r.items.length;
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';
export const confidenceLevel = (c: number): ConfidenceLevel =>
  c >= 0.8 ? 'high' : c >= 0.55 ? 'medium' : 'low';
