/**
 * Reads a shop's offer label from on-device OCR text ("Buy 1 Get 1 Free", "Buy 2 for ₹99",
 * "Flat 20% off", "₹100 off on bill above ₹999", "Use code SAVE10 for 10% off", ...).
 *
 * Conservative like mrpParse: it returns an offer only when the wording is clear, always with
 * `confirmed: false` — the user must confirm before it changes any price. Confidence is lowered
 * (≤ 0.6) when parts are missing or several different offers compete; null when nothing is found.
 */
import type { BillOffer, ItemOffer } from './cartMath';

export interface OfferReading {
  offer: ItemOffer | BillOffer;
  confidence: number;
  text: string;
}

const MAX_PAISE = 100_000_000; // ₹10 lakh
const AMT = String.raw`(\d{1,3}(?:,\d{2,3})+|\d{1,7})(?:\.(\d{1,2}))?`;
const CUR = String.raw`(?:₹|rs\.?|inr|rupees?)`;
const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

function toPaise(intPart: string | undefined, frac?: string): number | null {
  if (!intPart) {
    return null;
  }
  const n = parseInt(intPart.replace(/,/g, ''), 10);
  const p = n * 100 + (frac ? parseInt((frac + '0').slice(0, 2), 10) : 0);
  return p > 0 && p <= MAX_PAISE ? p : null;
}

function toBps(intPart: string, frac?: string): number | null {
  const p = toPaise(intPart, frac);
  return p !== null && p < 10000 ? p : null; // 0 < % < 100
}

const count = (s: string) => NUM_WORDS[s] ?? parseInt(s, 10);

function clean(text: string): string {
  return text
    .toLowerCase()
    .replace(/(\d)[oO](?=[\d%\s.,/]|$)/g, '$10')
    .replace(/(\d)[oO]/g, '$10')
    .replace(/(^|[\s₹])[oO](?=\d)/g, '$10')
    .replace(/(\d)\s*[lI|](?=\d)/g, '$11')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Cand {
  offer: ItemOffer | BillOffer;
  confidence: number;
  /** category for "competing" detection */
  kind: string;
}

const BILL = String.raw`(?:bill|order|orders|purchase|purchases|shopping|cart|total)`;
const ABOVE = String.raw`(?:above|over|of|min(?:imum)?|worth|more than|>=?)`;

function findAll(s: string): Cand[] {
  const out: Cand[] = [];
  let m: RegExpExecArray | null;

  // ---- bill level ----
  const minBill = new RegExp(String.raw`${BILL}[^\d₹]{0,25}?${ABOVE}\s*${CUR}?\s*${AMT}`).exec(s) ??
    new RegExp(String.raw`${ABOVE}\s*${CUR}\s*${AMT}`).exec(s);
  const min_bill_paise = minBill ? toPaise(minBill[1], minBill[2]) ?? undefined : undefined;
  const maxM = new RegExp(String.raw`(?:up\s?to|upto|max(?:imum)?)\s*${CUR}?\s*${AMT}`).exec(s);
  const max_paise = maxM ? toPaise(maxM[1], maxM[2]) ?? undefined : undefined;
  const isBill = new RegExp(String.raw`\b(?:on|of|your)\s+(?:the\s+|your\s+|total\s+)?${BILL}\b|${BILL}\s+(?:above|over|value)`).test(s) ||
    min_bill_paise !== undefined;

  const pct = new RegExp(String.raw`(?:^|[^\d.,])(\d{1,3})(?:\.(\d{1,2}))?\s*%\s*(?:off|discount|savings?|cashback)?`).exec(s);
  const flat = new RegExp(String.raw`(?:flat|save|get)?\s*${CUR}\s*${AMT}\s*(?:\/-\s*)?(?:off|discount|less)`).exec(s) ??
    new RegExp(String.raw`(?:flat|save)\s*${CUR}?\s*${AMT}\s*(?:\/-\s*)?(?:off)?(?!\s*%)`).exec(s);
  const pctOk = pct && (/%\s*(off|discount|saving|cashback)/.test(s) || /flat|save|discount|off/.test(s));

  // coupon
  m = /\b(?:coupon(?:\s*code)?|promo\s*code|use\s+code|code)\s*[:-]?\s*([a-z0-9]{3,20})\b/.exec(s);
  if (m && /[a-z]/.test(m[1]) && !/^(for|off|get|and|the)$/.test(m[1])) {
    const code = m[1].toUpperCase();
    if (pct && toBps(pct[1], pct[2]) !== null) {
      out.push({ kind: 'coupon', confidence: 0.85, offer: { kind: 'coupon', code, bps: toBps(pct[1], pct[2])!, max_paise, min_bill_paise, confirmed: false } });
    } else if (flat && toPaise(flat[1], flat[2]) !== null) {
      out.push({ kind: 'coupon', confidence: 0.85, offer: { kind: 'coupon', code, paise: toPaise(flat[1], flat[2])!, min_bill_paise, confirmed: false } });
    }
    // a code without an amount is not an offer we can use
    return dedupe(out.map(c => ({ ...c, offer: strip(c.offer) })));
  }

  if (/\bmembers?(?:hip)?\b|\bloyalty\b|\bclub\s+card\b/.test(s)) {
    if (pct && pctOk && toBps(pct[1], pct[2]) !== null) {
      out.push({ kind: 'membership', confidence: 0.8, offer: { kind: 'membership', bps: toBps(pct[1], pct[2])!, max_paise, min_bill_paise, confirmed: false } });
    } else if (flat && toPaise(flat[1], flat[2]) !== null) {
      out.push({ kind: 'membership', confidence: 0.8, offer: { kind: 'membership', paise: toPaise(flat[1], flat[2])!, min_bill_paise, confirmed: false } });
    }
  } else if (isBill) {
    if (pct && toBps(pct[1], pct[2]) !== null) {
      out.push({ kind: 'bill', confidence: 0.85, offer: { kind: 'bill_percent', bps: toBps(pct[1], pct[2])!, max_paise, min_bill_paise, confirmed: false } });
    } else if (flat && toPaise(flat[1], flat[2]) !== null) {
      const paise = toPaise(flat[1], flat[2])!;
      // "₹100 off on bill above ₹999": make sure the flat amount isn't the minimum itself
      if (paise !== min_bill_paise) {
        out.push({ kind: 'bill', confidence: 0.85, offer: { kind: 'bill_flat', paise, min_bill_paise, confirmed: false } });
      }
    }
  }

  // ---- item level ----
  const bogo = /\bbogo\b|\bbuy\s*1\s*get\s*1\b|\bbuy\s*one\s*get\s*one\b/.test(s);
  m = /\bbuy\s*(\d{1,2}|one|two|three|four|five)\s*(?:,|and|&)?\s*get\s*(\d{1,2}|one|two|three|four|five)\b(\s*free)?/.exec(s);
  if (m || bogo) {
    const buy = m ? count(m[1]) : 1;
    const get = m ? count(m[2]) : 1;
    if (buy >= 1 && buy <= 20 && get >= 1 && get <= 20) {
      out.push({ kind: 'buy_get', confidence: 0.9, offer: { kind: 'buy_get', buy, get, confirmed: false } });
    }
  } else if ((m = /(?:^|[^\d.,₹])(\d)\s*\+\s*(\d)(?!\d)(\s*free|\s*offer)?/.exec(s))) {
    const buy = parseInt(m[1], 10);
    const get = parseInt(m[2], 10);
    if (buy >= 1 && get >= 1) {
      out.push({ kind: 'buy_get', confidence: m[3] ? 0.85 : 0.7, offer: { kind: 'buy_get', buy, get, confirmed: false } });
    }
  }

  // quantity price: "buy 5 or more at ₹40 each", "5+ @ 40"
  m = new RegExp(String.raw`(?:buy\s*)?(\d{1,3})\s*(?:or\s+more|\+|and\s+above|& above|pcs?\s+or\s+more)\s*(?:@|at|for)?\s*${CUR}?\s*${AMT}\s*(?:each|\/\s*(?:pc|piece|unit)|per\s*(?:pc|piece|unit)|ea)`).exec(s);
  if (m) {
    const n = parseInt(m[1], 10);
    const price = toPaise(m[2], m[3]);
    if (n >= 2 && n <= 1000 && price !== null) {
      out.push({ kind: 'qty_price', confidence: 0.85, offer: { kind: 'qty_price', min_qty_milli: n * 1000, unit_price_paise: price, confirmed: false } });
    }
  } else {
    // multi price: "buy 2 for ₹99", "2 for 99", "any 2 @ 99", "3 at rs 100"
    m = new RegExp(String.raw`(?:\bbuy\s*|\bany\s*)?\b(\d{1,2}|two|three|four|five)\s*(?:pcs?\s*|packs?\s*|items?\s*)?(?:for|@|at)\s*(${CUR})?\s*${AMT}(?!\s*(?:%|each|\/\s*kg|per))`).exec(s);
    if (m) {
      const n = count(m[1]);
      const price = toPaise(m[3], m[4]);
      const sure = !!m[2] || /\b(?:buy|any)\b/.test(m[0]);
      if (n >= 2 && n <= 50 && price !== null) {
        out.push({ kind: 'multi_price', confidence: sure ? 0.85 : 0.7, offer: { kind: 'multi_price', count: n, price_paise: price, confirmed: false } });
      }
    }
  }

  if (!isBill && !/\bmembers?(?:hip)?\b|\bloyalty\b|\bclub\s+card\b/.test(s)) {
    if (pct && pctOk && toBps(pct[1], pct[2]) !== null) {
      out.push({ kind: 'percent', confidence: /%\s*off|flat/.test(s) ? 0.9 : 0.75, offer: { kind: 'percent', bps: toBps(pct[1], pct[2])!, confirmed: false } });
    } else if (flat && toPaise(flat[1], flat[2]) !== null && /off|less|discount|save/.test(flat[0])) {
      out.push({ kind: 'flat', confidence: /flat/.test(flat[0]) ? 0.9 : 0.8, offer: { kind: 'flat', paise: toPaise(flat[1], flat[2])!, confirmed: false } });
    }
  }
  return dedupe(out.map(c => ({ ...c, offer: strip(c.offer) })));
}

/** drop undefined optional fields so offers compare cleanly */
function strip<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

function dedupe(c: Cand[]): Cand[] {
  const seen = new Set<string>();
  return c.filter(x => {
    const k = JSON.stringify(x.offer);
    if (seen.has(k)) {
      return false;
    }
    seen.add(k);
    return true;
  });
}

export function parseOffer(text: string | null | undefined): OfferReading | null {
  if (!text || !text.trim()) {
    return null;
  }
  const s = clean(text);
  const found = findAll(s);
  if (!found.length) {
    return null;
  }
  const best = found[0];
  let confidence = best.confidence;
  if (new Set(found.map(f => f.kind)).size > 1) {
    confidence = Math.min(confidence, 0.5); // several different offers on one label: ask
  }
  return { offer: best.offer, confidence, text: text.trim() };
}

// ---------------- describing ----------------

const rupees = (p: number) =>
  p % 100 ? `₹${Math.floor(p / 100)}.${String(p % 100).padStart(2, '0')}` : `₹${p / 100}`;
const pct = (bps: number) =>
  bps % 100 ? `${Math.floor(bps / 100)}.${String(bps % 100).padStart(2, '0').replace(/0$/, '')}` : String(bps / 100);

/**
 * An i18n key + vars to show an offer in plain words. Keys:
 * shop.offer.percent {pct} · shop.offer.flat {amount} · shop.offer.bogo · shop.offer.buyGet {buy,get}
 * · shop.offer.multiPrice {count,amount} · shop.offer.qtyPrice {qty,amount} · shop.offer.billPercent
 * {pct} · shop.offer.billPercentMin {pct,min} · shop.offer.billFlat {amount} · shop.offer.billFlatMin
 * {amount,min} · shop.offer.coupon {code,value} · shop.offer.membership {value}
 */
export function describeOffer(offer: ItemOffer | BillOffer): {
  key: string;
  vars: Record<string, string | number>;
} {
  switch (offer.kind) {
    case 'percent':
      return { key: 'shop.offer.percent', vars: { pct: pct(offer.bps) } };
    case 'flat':
      return { key: 'shop.offer.flat', vars: { amount: rupees(offer.paise) } };
    case 'buy_get':
      return offer.buy === 1 && offer.get === 1
        ? { key: 'shop.offer.bogo', vars: {} }
        : { key: 'shop.offer.buyGet', vars: { buy: offer.buy, get: offer.get } };
    case 'multi_price':
      return { key: 'shop.offer.multiPrice', vars: { count: offer.count, amount: rupees(offer.price_paise) } };
    case 'qty_price':
      return {
        key: 'shop.offer.qtyPrice',
        vars: { qty: Math.floor(offer.min_qty_milli / 1000), amount: rupees(offer.unit_price_paise) },
      };
    case 'bill_percent':
      return offer.min_bill_paise
        ? { key: 'shop.offer.billPercentMin', vars: { pct: pct(offer.bps), min: rupees(offer.min_bill_paise) } }
        : { key: 'shop.offer.billPercent', vars: { pct: pct(offer.bps) } };
    case 'bill_flat':
      return offer.min_bill_paise
        ? { key: 'shop.offer.billFlatMin', vars: { amount: rupees(offer.paise), min: rupees(offer.min_bill_paise) } }
        : { key: 'shop.offer.billFlat', vars: { amount: rupees(offer.paise) } };
    case 'coupon':
      return {
        key: 'shop.offer.coupon',
        vars: { code: offer.code, value: offer.bps !== undefined ? `${pct(offer.bps)}%` : rupees(offer.paise ?? 0) },
      };
    case 'membership':
      return {
        key: 'shop.offer.membership',
        vars: { value: offer.bps !== undefined ? `${pct(offer.bps)}%` : rupees(offer.paise ?? 0) },
      };
  }
}
