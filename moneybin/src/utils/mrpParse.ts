/**
 * Reads an MRP / shelf price / net quantity from on-device OCR text of a pack or a shelf label
 * (Smart Cart "MRP" scanner mode; text from the existing ML Kit ReceiptOcrModule).
 *
 * It is deliberately conservative: a value is returned only when it is labelled ("MRP", "M.R.P.",
 * "Max. Retail Price", "Our price", "Offer price", ...) and unambiguous. Otherwise the field is null
 * and the user types the price — MoneyTrack never guesses a price. Unlabelled ₹ amounts are offered
 * only as `suggestions` the user must tap.
 */
import type { CartUnit } from './cartMath';

export interface MrpReading {
  mrp_paise: number | null;
  mrp_confidence: number;
  /** shelf / offer / selling price (what the shop charges), when labelled */
  price_paise: number | null;
  price_confidence: number;
  net_qty: { unit: CartUnit; qty_milli: number; text: string } | null;
  /** labelled per-kg / per-litre price ("₹ 120 / kg") */
  per_unit: { unit: CartUnit; price_paise: number } | null;
  /** unlabelled currency amounts — shown as tappable chips, never auto-filled */
  suggestions: number[];
}

export const MIN_CONFIDENCE = 0.7;
const MAX_PAISE = 100_000_000; // ₹10 lakh

const MRP_KEY =
  /\b(?:m\s?\.?\s?r\s?\.?\s?p\b\.?|m\.r\.p|maximum\s+retail\s+price|max\.?\s*retail\s*price|mrp)/i;
const PRICE_KEY =
  /\b(?:our\s+price|offer\s+price|selling\s+price|special\s+price|sale\s+price|deal\s+price|you\s+pay|best\s+price|member\s+price|net\s+price|s\.?\s?p\.?(?=\s*[:₹r])|price)\b/i;
// lines that carry numbers which are never prices
const NOISE =
  /\b(?:batch|b\.?\s?no|lot|mfg|mfd|manufactured|exp|expiry|best\s+before|use\s+by|pkd|packed|lic|fssai|cust(?:omer)?\s*care|ph(?:one)?|tel|toll|email|www|gstin|cin|barcode|ean|pin(?:code)?)\b/i;
const UNIT_SALE = /\b(?:usp|unit\s+sale\s+price)\b/i;
const CURRENCY = /(?:₹|\brs\.?|\binr\b|\br5\.?)/i;
// 1,234.50 | 1234.5 | 45 | 45/- ; OCR may print O for 0 inside numbers
const AMOUNT = /(\d{1,3}(?:,\d{2,3})+|\d{1,7})(?:[.,](\d{1,2}))?\s*(\/-)?/;
const NET_QTY =
  /\b(?:net\s*(?:qty|quantity|wt|weight|vol|volume|content|contents|mass)|qty|quantity)\b\.?\s*[:-]?\s*(\d+(?:[.,]\d+)?)\s*(kg|kgs|g|gm|gms|gram|grams|mg|l|ltr|litre|liter|lt|ml|n|nos|pcs|pieces|u)\b/i;
const PER_UNIT =
  /(?:₹|rs\.?)\s*(\d{1,7}(?:[.,]\d{1,2})?)\s*(?:\/|per)\s*(kg|1\s?kg|l|ltr|litre|1\s?l|100\s?g|100\s?ml)\b/i;

function fixOcrDigits(s: string): string {
  // "45.0O" / "1O0" -> digits (only between/after digits)
  return s.replace(/(\d)[oO](?=\d|\b)/g, '$10').replace(/(\d)[oO]/g, '$10');
}

function toPaise(intPart: string, frac?: string): number | null {
  const digits = intPart.replace(/,/g, '');
  if (!/^\d+$/.test(digits)) {
    return null;
  }
  const paise = parseInt(digits, 10) * 100 + (frac ? parseInt((frac + '0').slice(0, 2), 10) : 0);
  return paise > 0 && paise <= MAX_PAISE ? paise : null;
}

interface Hit {
  paise: number;
  confidence: number;
}

/** First amount after a keyword on the same line (or the next line when the keyword ends the line). */
function labelled(lines: string[], key: RegExp): Hit[] {
  const hits: Hit[] = [];
  lines.forEach((ln, i) => {
    const m = key.exec(ln);
    if (!m || UNIT_SALE.test(ln)) {
      return;
    }
    let rest = ln.slice(m.index + m[0].length);
    let nextLine = false;
    if (!/\d/.test(rest) && i + 1 < lines.length) {
      rest = lines[i + 1];
      nextLine = true;
    }
    rest = fixOcrDigits(rest);
    // skip a few non-digit chars (":", "₹", "Rs.", "(incl. of all taxes)" comes after)
    const a = /^[^\d]{0,14}?((?:₹|rs\.?|inr|r5\.?)?\s*)(\d{1,3}(?:,\d{2,3})+|\d{1,7})(?:[.,](\d{1,2}))?\s*(\/-)?/i.exec(
      rest,
    );
    if (!a) {
      return;
    }
    const paise = toPaise(a[2], a[3]);
    if (paise === null) {
      return;
    }
    const prefix = rest.slice(0, rest.indexOf(a[2]));
    if (/%|x\s*$/i.test(prefix) || /^\s*%/.test(rest.slice(rest.indexOf(a[2]) + a[2].length))) {
      return; // "10% off", "2 x"
    }
    let confidence = 0.75;
    if (CURRENCY.test(a[1] ?? '') || CURRENCY.test(prefix)) {
      confidence += 0.15;
    }
    if (a[3] || a[4]) {
      confidence += 0.05;
    }
    if (nextLine) {
      confidence -= 0.1;
    }
    if (NOISE.test(ln)) {
      confidence -= 0.3;
    }
    hits.push({ paise, confidence: Math.min(0.99, confidence) });
  });
  return hits;
}

/** Agreeing hits raise confidence; conflicting values make the reading unusable (null). */
function decide(hits: Hit[]): { paise: number | null; confidence: number } {
  if (!hits.length) {
    return { paise: null, confidence: 0 };
  }
  const values = Array.from(new Set(hits.map(h => h.paise)));
  if (values.length > 1) {
    return { paise: null, confidence: 0.3 };
  }
  const best = Math.max(...hits.map(h => h.confidence));
  const confidence = Math.min(0.99, best + (hits.length > 1 ? 0.05 : 0));
  return confidence >= MIN_CONFIDENCE
    ? { paise: values[0], confidence }
    : { paise: null, confidence };
}

function netQty(text: string): MrpReading['net_qty'] {
  const m = NET_QTY.exec(text);
  if (!m) {
    return null;
  }
  const n = parseFloat(m[1].replace(',', '.'));
  const u = m[2].toLowerCase();
  let unit: CartUnit;
  let milli: number;
  if (['kg', 'kgs'].includes(u)) {
    unit = 'kg';
    milli = Math.round(n * 1000);
  } else if (['g', 'gm', 'gms', 'gram', 'grams'].includes(u)) {
    unit = 'kg';
    milli = Math.round(n);
  } else if (['l', 'ltr', 'litre', 'liter', 'lt'].includes(u)) {
    unit = 'l';
    milli = Math.round(n * 1000);
  } else if (u === 'ml') {
    unit = 'l';
    milli = Math.round(n);
  } else if (u === 'mg') {
    return null;
  } else {
    unit = 'pc';
    milli = Math.round(n) * 1000;
  }
  if (!(milli > 0) || milli > 1_000_000) {
    return null;
  }
  return { unit, qty_milli: milli, text: `${m[1]} ${m[2]}` };
}

function perUnit(text: string): MrpReading['per_unit'] {
  const m = PER_UNIT.exec(fixOcrDigits(text));
  if (!m) {
    return null;
  }
  const [i, f] = m[1].replace(',', '.').split('.');
  const paise = toPaise(i, f);
  if (paise === null) {
    return null;
  }
  const u = m[2].toLowerCase().replace(/\s/g, '');
  if (u === '100g' || u === '100ml') {
    return { unit: u === '100g' ? 'kg' : 'l', price_paise: paise * 10 };
  }
  return { unit: u.includes('k') || u === '1kg' ? 'kg' : 'l', price_paise: paise };
}

export function parseMrp(text: string | null | undefined): MrpReading {
  const empty: MrpReading = {
    mrp_paise: null,
    mrp_confidence: 0,
    price_paise: null,
    price_confidence: 0,
    net_qty: null,
    per_unit: null,
    suggestions: [],
  };
  if (!text || !text.trim()) {
    return empty;
  }
  const lines = text
    .split(/\r?\n/)
    .map(l => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const mrp = decide(labelled(lines, MRP_KEY));
  // shelf-price keywords, excluding lines that are actually the MRP line
  const priceLines = lines.map(l => (MRP_KEY.test(l) ? '' : l));
  const price = decide(labelled(priceLines, PRICE_KEY));
  const suggestions: number[] = [];
  for (const ln of lines) {
    if (NOISE.test(ln) || UNIT_SALE.test(ln)) {
      continue;
    }
    const re = new RegExp(`(?:₹|\\brs\\.?)\\s*${AMOUNT.source}`, 'gi');
    let m: RegExpExecArray | null;
    const fixed = fixOcrDigits(ln);
    while ((m = re.exec(fixed))) {
      const p = toPaise(m[1], m[2]);
      if (p !== null && p !== mrp.paise && p !== price.paise && !suggestions.includes(p)) {
        suggestions.push(p);
      }
    }
  }
  return {
    mrp_paise: mrp.paise,
    mrp_confidence: Math.round(mrp.confidence * 100) / 100,
    price_paise: price.paise,
    price_confidence: Math.round(price.confidence * 100) / 100,
    net_qty: netQty(text),
    per_unit: perUnit(text),
    suggestions: suggestions.slice(0, 4),
  };
}
