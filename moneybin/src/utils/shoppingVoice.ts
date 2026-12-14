/**
 * Voice shopping: turns dictated text into cart operations, locally and deterministically.
 *
 *   "add rice 500, two milk packets 30 each and three biscuits 20 each"  → 3 adds (₹620)
 *   "remove one biscuit packet" → remove 1 biscuit       "apply 20% discount" → bill 20 %
 *   "rendu milk packets 30 each" (te)  ·  "do doodh 30 wala" (hi)  ·  "what is my total"
 *
 * English, Telugu and Hindi number words (Latin and native script), ₹ / rs / rupees / rupaye,
 * "each" / "x" / "per" / "wala" / "okkokati" / "har ek". It NEVER guesses a price: an item with no
 * price, or "two milk 60" (₹60 each or for both?), comes back with `needs_confirm` and is not
 * applied. Anything it can't read goes to `unknown`. Pure functions — the Maya agent can reuse it.
 */
import { divHalfUp } from './cartMath';

export type ShoppingLang = 'en' | 'te' | 'hi';

export type ShoppingOp =
  | {
      op: 'add';
      name: string;
      qty: number;
      unit_price_paise: number | null;
      line_total_paise?: number;
      needs_confirm?: 'each_or_total' | 'price_missing';
      raw: string;
    }
  | { op: 'remove'; name: string; qty: number | 'all'; raw: string }
  | { op: 'set_price'; name: string; unit_price_paise: number; raw: string }
  | { op: 'discount'; scope: 'bill'; bps?: number; paise?: number; raw: string }
  | { op: 'total'; raw: string }
  | { op: 'undo'; raw: string }
  | { op: 'clear'; raw: string };

export interface ShoppingParse {
  ops: ShoppingOp[];
  unknown: string[];
}

export interface VoiceLine {
  name: string;
  qty: number;
  unit_price_paise: number | null;
}

export interface VoiceCart {
  lines: VoiceLine[];
  bill_discount_bps: number | null;
  bill_discount_paise: number | null;
}

export type VoiceMessage =
  | { kind: 'added'; name: string; qty: number }
  | { kind: 'removed'; name: string; qty: number }
  | { kind: 'not_found'; name: string }
  | { kind: 'price_set'; name: string; unit_price_paise: number }
  | { kind: 'discount'; bps: number | null; paise: number | null }
  | { kind: 'total'; total_paise: number }
  | { kind: 'undo' }
  | { kind: 'cleared' }
  | { kind: 'needs_confirm'; name: string; reason: 'each_or_total' | 'price_missing' };

export const VOICE_MAX_UNIT_PAISE = 100_000_000; // ₹10 lakh
export const VOICE_MAX_QTY = 1000;

export const EMPTY_VOICE_CART: VoiceCart = {
  lines: [],
  bill_discount_bps: null,
  bill_discount_paise: null,
};

// ---------------- vocabulary ----------------

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, a: 1, an: 1, dozen: 12,
  // Telugu (romanised)
  okati: 1, oka: 1, okka: 1, rendu: 2, moodu: 3, mudu: 3, naalugu: 4, nalugu: 4, aidu: 5,
  ayidu: 5, aaru: 6, edu: 7, yedu: 7, enimidi: 8, tommidi: 9, padi: 10, iravai: 20, muppai: 30,
  nalabhai: 40, yabhai: 50,
  // Hindi (romanised)
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7,
  aath: 8, nau: 9, das: 10, bees: 20, tees: 30, chalis: 40, pachas: 50,
  // Telugu script
  'ఒకటి': 1, 'ఒక': 1, 'రెండు': 2, 'మూడు': 3, 'నాలుగు': 4, 'ఐదు': 5, 'ఆరు': 6, 'ఏడు': 7,
  'ఎనిమిది': 8, 'తొమ్మిది': 9, 'పది': 10,
  // Devanagari
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6, 'छे': 6,
  'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'बीस': 20,
};
const HUNDREDS = new Set(['hundred', 'sau', 'vanda', 'vandha', 'వంద', 'सौ']);
const THOUSANDS = new Set(['thousand', 'hazaar', 'hazar', 'veyyi', 'వెయ్యి', 'हज़ार', 'हजार']);

const CURRENCY = new Set([
  '₹', 'rs', 'rs.', 'inr', 'rupees', 'rupee', 'rupaye', 'rupay', 'rupaiye', 'rupayalu',
  'rupaayalu', 'रुपये', 'रुपए', 'रुपया', 'రూపాయలు', 'రూపాయి',
]);
const PER_UNIT = new Set([
  'each', 'per', 'x', '×', 'wala', 'vala', 'waala', 'wale', 'vale', 'waale', 'okkokati',
  'okkokkati', 'okkoti', 'har_ek', 'apiece', 'piece_each', 'ఒక్కొక్కటి', 'वाला', 'वाले', 'प्रति',
]);
// words dropped from names (pack sizes, fillers, politeness)
const NOISE = new Set([
  'packet', 'packets', 'pack', 'packs', 'pkt', 'pkts', 'pouch', 'pouches', 'piece', 'pieces',
  'pc', 'pcs', 'nos', 'the', 'of', 'my', 'please', 'also', 'some', 'for', 'at', 'to', 'in',
  'ka', 'ki', 'ke', 'ko', 'lo', 'ni', 'kuda', 'bhi', 'cart', 'list', 'item', 'items',
  'is', 'with', 'from', 'it', 'and', 'only', 'more', 'then', 'now',
  'ప్యాకెట్', 'ప్యాకెట్లు', 'పాకెట్లు', 'पैकेट', 'पैकेट्स', 'का', 'की', 'के',
]);
const WEIGHT_UNITS = new Set(['kg', 'kgs', 'kilo', 'kilos', 'g', 'gm', 'gms', 'gram', 'grams', 'l', 'ltr', 'litre', 'liter', 'litres', 'liters', 'ml']);
const REMOVE_VERBS = new Set([
  'remove', 'delete', 'take_out', 'minus', 'hatao', 'hata_do', 'nikalo', 'nikal_do', 'teeseyi',
  'teesey', 'tisey', 'teesei', 'తీసేయి', 'తీసేయ్', 'हटाओ', 'निकालो', 'cancel',
]);
const ADD_VERBS = new Set([
  'add', 'put', 'plus', 'daalo', 'dalo', 'jodo', 'vey', 'veyyi', 'add_cheyyi', 'కలుపు', 'వేయి',
  'डालो', 'जोड़ो', 'जोडो', 'also_add', 'include',
]);
const ALL_WORDS = new Set(['all', 'sab', 'saare', 'anni', 'అన్ని', 'सब', 'everything']);
const PRICE_WORDS = new Set(['price', 'rate', 'costs', 'cost', 'daam', 'dhara', 'vela', 'ధర', 'दाम', 'कीमत']);

// multi-word phrases → one token (applied before splitting)
const PHRASES: [RegExp, string][] = [
  [/\bwhat(?:'s| is) (?:my |the )?total\b/g, ' total_q '],
  [/\bhow much(?: is it| now| so far)?\b/g, ' total_q '],
  [/\b(?:total )?kitna(?: hua| huaa| ho gaya)?\b/g, ' total_q '],
  [/\b(?:total )?entha(?: ayyindi| aindi)?\b/g, ' total_q '],
  [/कितना(?: हुआ)?/g, ' total_q '],
  [/ఎంత(?: అయింది| అయ్యింది)?/g, ' total_q '],
  [/\b(?:cancel|remove) (?:the )?last(?: one| item)?\b/g, ' undo_q '],
  [/\bundo\b|\bwapas\b|वापस/g, ' undo_q '],
  [/\b(?:clear|empty)(?: all| everything| the list| cart)?\b|\bstart (?:again|over)\b/g, ' clear_q '],
  [/\btake out\b/g, ' take_out '],
  [/\bhata do\b/g, ' hata_do '],
  [/\bnikal do\b/g, ' nikal_do '],
  [/\badd cheyyi\b|\badd chey\b/g, ' add_cheyyi '],
  [/\bhar ek\b|हर एक/g, ' har_ek '],
  [/\bper (?:piece|packet|pack|unit)\b/g, ' each '],
  [/\bpercent(?:age)?\b|\bpratishat\b|प्रतिशत|\bshatam\b|శాతం/g, ' % '],
];

const SEPARATORS =
  /\s*(?:,|;|\band then\b|\bthen\b|\band\b|\baur\b|और|\bmariyu\b|మరియు|\binka\b|ఇంకా|&|\bplus\b)\s*/;

const NATIVE_DIGITS: [RegExp, number][] = [
  [/[०-९]/g, 0x0966],
  [/[౦-౯]/g, 0x0c66],
];

function normalise(text: string): string {
  let s = (text ?? '').toLowerCase();
  for (const [re, base] of NATIVE_DIGITS) {
    s = s.replace(re, ch => String(ch.charCodeAt(0) - base));
  }
  s = s
    .replace(/[“”"!?]/g, ' ')
    .replace(/₹/g, ' ₹ ')
    .replace(/%/g, ' % ')
    .replace(/×/g, ' x ')
    // "500rs" / "rs500" / "rs.500"
    .replace(/(\d)\s*(rs|rupees?)\b/g, '$1 $2')
    .replace(/\brs\.?\s*(\d)/g, 'rs $1')
    // "30x2" → "30 x 2" (but not "1e9")
    .replace(/(\d)x(\d)/g, '$1 x $2')
    // "5kg" → "5 kg"
    .replace(/(\d)(kg|kgs|g|gm|gms|ml|l|ltr)\b/g, '$1 $2')
    // sentence dots (not decimals)
    .replace(/\.(?!\d)/g, ' ');
  for (const [re, rep] of PHRASES) {
    s = s.replace(re, rep);
  }
  return s.replace(/\s+/g, ' ').trim();
}

// ---------------- tokens ----------------

type Tok =
  | { t: 'num'; v: number; text: string; decimal: boolean }
  | { t: 'cur' }
  | { t: 'per'; w: string }
  | { t: 'pct' }
  | { t: 'word'; w: string }
  | { t: 'kw'; w: string } // verbs and markers
  | { t: 'bad'; w: string };

/** Paise for "30" / "30.50" / "1,200"; null if not a plain amount. */
function digitsToPaise(s: string): number | null {
  const m = /^(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) {
    return null;
  }
  const whole = m[1].replace(/,/g, '');
  if (whole.length > 9) {
    return Number.MAX_SAFE_INTEGER;
  }
  return parseInt(whole, 10) * 100 + (m[2] ? parseInt((m[2] + '0').slice(0, 2), 10) : 0);
}

function tokenise(seg: string): Tok[] {
  const words = seg.split(' ').filter(Boolean);
  const out: Tok[] = [];
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    if (/\d/.test(w)) {
      const p = digitsToPaise(w);
      if (p === null) {
        out.push({ t: 'bad', w });
      } else {
        out.push({ t: 'num', v: p / 100, text: w, decimal: p % 100 !== 0 });
      }
      i += 1;
      continue;
    }
    // number words (possibly several: "two hundred fifty", "rendu vandalu")
    if (w in UNITS || HUNDREDS.has(w) || (THOUSANDS.has(w) && w !== 'veyyi')) {
      let total = 0;
      let cur = 0;
      let used = 0;
      while (i < words.length) {
        const x = words[i];
        if (x in UNITS) {
          // "a"/"an" only count as a lone number
          if ((x === 'a' || x === 'an') && used > 0) {
            break;
          }
          cur += UNITS[x];
        } else if (HUNDREDS.has(x)) {
          cur = (cur || 1) * 100;
        } else if (THOUSANDS.has(x) && (x !== 'veyyi' || used > 0)) {
          total += (cur || 1) * 1000;
          cur = 0;
        } else {
          break;
        }
        used += 1;
        i += 1;
      }
      out.push({ t: 'num', v: total + cur, text: words.slice(i - used, i).join(' '), decimal: false });
      continue;
    }
    if (CURRENCY.has(w)) {
      out.push({ t: 'cur' });
    } else if (PER_UNIT.has(w)) {
      out.push({ t: 'per', w });
    } else if (w === '%') {
      out.push({ t: 'pct' });
    } else if (
      REMOVE_VERBS.has(w) || ADD_VERBS.has(w) || ALL_WORDS.has(w) || PRICE_WORDS.has(w) ||
      /^(total_q|undo_q|clear_q|discount|off|chhoot|chhut|chhoot|छूट|డిస్కౌంట్|తగ్గింపు|डिस्काउंट|total|apply|give|lagao|pettu)$/.test(w)
    ) {
      out.push({ t: 'kw', w });
    } else {
      out.push({ t: 'word', w });
    }
    i += 1;
  }
  return out;
}

// ---------------- names ----------------

/** Singular, noise-free key used to match "biscuit packet" with "biscuits". */
export function normaliseItemName(name: string): string {
  return name
    .toLowerCase()
    .split(/\s+/)
    .filter(w => w && !NOISE.has(w))
    .map(w => {
      if (w.length > 4 && w.endsWith('ies')) {
        return `${w.slice(0, -3)}y`;
      }
      if (w.length > 4 && /(?:ches|shes|sses|xes)$/.test(w)) {
        return w.slice(0, -2);
      }
      if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) {
        return w.slice(0, -1);
      }
      return w;
    })
    .join(' ');
}

function cleanName(words: string[]): string {
  return words.filter(w => !NOISE.has(w)).join(' ').trim();
}

// ---------------- segment parsing ----------------

const toPaise = (v: number) => Math.round(v * 100);

type Verb = 'add' | 'remove' | null;

function parseSegment(raw: string, seg: string, inherited: Verb): { op: ShoppingOp | null; verb: Verb } {
  const toks = tokenise(seg);
  if (!toks.length) {
    return { op: null, verb: inherited };
  }
  const kws = new Set(toks.filter(t => t.t === 'kw').map(t => (t as { w: string }).w));
  const nums = toks.filter(t => t.t === 'num') as Extract<Tok, { t: 'num' }>[];
  if (toks.some(t => t.t === 'bad')) {
    return { op: null, verb: inherited };
  }
  const words = toks.filter(t => t.t === 'word').map(t => (t as { w: string }).w);

  if (kws.has('undo_q')) {
    return { op: { op: 'undo', raw }, verb: inherited };
  }
  if (kws.has('clear_q')) {
    return { op: { op: 'clear', raw }, verb: inherited };
  }
  if ((kws.has('total_q') || (kws.has('total') && !nums.length)) && !nums.length) {
    return { op: { op: 'total', raw }, verb: inherited };
  }

  // discount: "apply 20% discount", "20 percent off", "discount 50 rupees", "20 % chhoot"
  const hasPct = toks.some(t => t.t === 'pct');
  const discountWord = [...kws].some(w =>
    /^(discount|off|chhoot|chhut|छूट|డిస్కౌంట్|తగ్గింపు|डिस्काउंट)$/.test(w),
  );
  if (hasPct || discountWord) {
    if (nums.length !== 1 || words.filter(w => !NOISE.has(w) && !/^(bill|on|whole|the)$/.test(w)).length > 0) {
      return { op: null, verb: inherited };
    }
    const n = nums[0];
    if (hasPct) {
      const bps = toPaise(n.v);
      if (bps <= 0 || bps > 10000) {
        return { op: null, verb: inherited };
      }
      return { op: { op: 'discount', scope: 'bill', bps, raw }, verb: inherited };
    }
    const paise = toPaise(n.v);
    if (paise <= 0 || paise > VOICE_MAX_UNIT_PAISE * 10) {
      return { op: null, verb: inherited };
    }
    return { op: { op: 'discount', scope: 'bill', paise, raw }, verb: inherited };
  }

  let verb: Verb = inherited;
  if ([...kws].some(w => REMOVE_VERBS.has(w))) {
    verb = 'remove';
  } else if ([...kws].some(w => ADD_VERBS.has(w))) {
    verb = 'add';
  }

  // weights glued to a number become part of the name ("rice 5 kg 300" → name "rice 5 kg")
  const nameParts: string[] = [];
  const priced: { v: number; idx: number; cur: boolean }[] = [];
  let seenWord = false;
  let firstWordIdx = -1;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const next = toks[i + 1];
    if (t.t === 'num' && next?.t === 'word' && WEIGHT_UNITS.has(next.w)) {
      nameParts.push(t.text, next.w);
      i += 1;
      seenWord = true;
      continue;
    }
    if (t.t === 'word' && t.w === 'half' && next?.t === 'word' && WEIGHT_UNITS.has(next.w)) {
      nameParts.push('half', next.w);
      i += 1;
      continue;
    }
    if (t.t === 'word') {
      if (!seenWord) {
        firstWordIdx = i;
      }
      seenWord = true;
      nameParts.push(t.w);
    } else if (t.t === 'num') {
      const cur = toks[i - 1]?.t === 'cur' || next?.t === 'cur';
      priced.push({ v: t.v, idx: i, cur });
    }
  }
  const name = cleanName(nameParts);
  const perUnit = toks.some(t => t.t === 'per');
  const xIdx = toks.findIndex(t => t.t === 'per' && t.w === 'x');

  // set price: "milk price 28", "milk is 28", "milk rate 28"
  const saysIs = verb === inherited && /^[^\d]+ is (?:₹ |rs )?\d/.test(seg);
  if (
    verb !== 'remove' &&
    ([...kws].some(w => PRICE_WORDS.has(w)) || saysIs) &&
    priced.length === 1 &&
    name
  ) {
    const p = toPaise(priced[0].v);
    if (p < 0 || p > VOICE_MAX_UNIT_PAISE) {
      return { op: null, verb };
    }
    return { op: { op: 'set_price', name, unit_price_paise: p, raw }, verb };
  }

  if (!name) {
    return { op: null, verb };
  }

  if (verb === 'remove') {
    if (priced.length > 1) {
      return { op: null, verb };
    }
    const all = [...kws].some(w => ALL_WORDS.has(w));
    if (priced.length === 0 || all) {
      return { op: { op: 'remove', name, qty: 'all', raw }, verb };
    }
    const q = priced[0].v;
    if (!Number.isInteger(q) || q < 1 || q > VOICE_MAX_QTY) {
      return { op: null, verb };
    }
    return { op: { op: 'remove', name, qty: q, raw }, verb };
  }

  // ----- add -----
  if (priced.length === 0 && verb === null) {
    return { op: null, verb }; // no number and no "add": we did not understand it
  }
  let qty = 1;
  let price: number | null = null;
  if (priced.length === 0) {
    // "add sugar" → price missing
  } else if (priced.length === 1) {
    const n = priced[0];
    // a lone number BEFORE the name and not money is a quantity ("two sugar")
    if (!n.cur && seenWord && n.idx < firstWordIdx) {
      qty = n.v;
    } else {
      price = n.v;
    }
  } else if (priced.length === 2) {
    const [a, b] = priced;
    if (xIdx >= 0 && a.idx < xIdx && b.idx > xIdx) {
      // "milk 30 x 2" → price × qty
      price = a.v;
      qty = b.v;
    } else if (a.cur && !b.cur) {
      price = a.v;
      qty = b.v;
    } else {
      qty = a.v;
      price = b.v;
    }
  } else {
    return { op: null, verb };
  }
  if (!Number.isInteger(qty) || qty < 1 || qty > VOICE_MAX_QTY) {
    return { op: null, verb };
  }
  if (price === null) {
    return {
      op: { op: 'add', name, qty, unit_price_paise: null, needs_confirm: 'price_missing', raw },
      verb: 'add',
    };
  }
  const paise = toPaise(price);
  if (paise < 0 || paise > VOICE_MAX_UNIT_PAISE * (perUnit || qty === 1 ? 1 : qty)) {
    return { op: null, verb };
  }
  if (qty === 1 || perUnit) {
    return { op: { op: 'add', name, qty, unit_price_paise: paise, raw }, verb: 'add' };
  }
  return {
    op: {
      op: 'add',
      name,
      qty,
      unit_price_paise: null,
      line_total_paise: paise,
      needs_confirm: 'each_or_total',
      raw,
    },
    verb: 'add',
  };
}

/**
 * Parse one dictated utterance into cart operations. `lang` is a hint only — all three languages'
 * words are understood in any mode (people mix them).
 */
export function parseShoppingUtterance(
  text: string,
  _lang: ShoppingLang = 'en',
): ShoppingParse {
  const ops: ShoppingOp[] = [];
  const unknown: string[] = [];
  const rawParts = (text ?? '').split(SEPARATORS_RAW).map(s => s.trim()).filter(Boolean);
  let verb: Verb = null;
  for (const rawPart of rawParts) {
    const segs = normalise(rawPart).split(SEPARATORS).map(s => s.trim()).filter(Boolean);
    for (const seg of segs) {
      const r = parseSegment(segs.length === 1 ? rawPart : seg, seg, verb);
      verb = r.verb;
      if (r.op) {
        ops.push(r.op);
      } else if (seg.replace(/\b(?:and|please|ok|okay)\b/g, '').trim()) {
        unknown.push(segs.length === 1 ? rawPart : seg);
      }
    }
  }
  return { ops, unknown };
}

// split raw text first on clear separators so `raw` keeps the user's own words
const SEPARATORS_RAW = /\s*(?:[,;]|\band then\b|\band\b|\baur\b|और|\bmariyu\b|మరియు|\binka\b|ఇంకా|&)\s*/i;

// ---------------- applying ----------------

export function isLowRisk(op: ShoppingOp): boolean {
  switch (op.op) {
    case 'add':
      return op.unit_price_paise !== null && !op.needs_confirm;
    case 'remove':
      return op.qty !== 'all';
    case 'set_price':
      return true;
    case 'discount':
      return op.bps !== undefined ? op.bps < 5000 : true;
    case 'total':
    case 'undo':
      return true;
    case 'clear':
      return false;
  }
}

export interface VoiceBreakdown {
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  unpriced_count: number;
}

export function voiceCartBreakdown(cart: VoiceCart): VoiceBreakdown {
  let sub = 0;
  let unpriced = 0;
  for (const l of cart.lines) {
    if (l.unit_price_paise === null) {
      unpriced += 1;
    } else {
      sub += l.unit_price_paise * l.qty;
    }
  }
  let disc = 0;
  if (cart.bill_discount_bps) {
    disc = divHalfUp(sub * cart.bill_discount_bps, 10000);
  } else if (cart.bill_discount_paise) {
    disc = cart.bill_discount_paise;
  }
  disc = Math.max(0, Math.min(disc, sub));
  return { subtotal_paise: sub, discount_paise: disc, total_paise: sub - disc, unpriced_count: unpriced };
}

export function voiceCartTotal(cart: VoiceCart): number {
  return voiceCartBreakdown(cart).total_paise;
}

/**
 * Apply operations to a cart (immutably). Ops with `needs_confirm` are returned in `needsConfirm`
 * and NOT applied. `undo` only produces a message — the caller keeps the history and restores it.
 * Callers should ask the user before passing ops where `isLowRisk(op)` is false.
 */
export function applyShoppingOps(
  cart: VoiceCart,
  ops: ShoppingOp[],
): { cart: VoiceCart; applied: ShoppingOp[]; needsConfirm: ShoppingOp[]; messages: VoiceMessage[] } {
  let lines = cart.lines.map(l => ({ ...l }));
  let bps = cart.bill_discount_bps;
  let flat = cart.bill_discount_paise;
  const applied: ShoppingOp[] = [];
  const needsConfirm: ShoppingOp[] = [];
  const messages: VoiceMessage[] = [];
  for (const op of ops) {
    switch (op.op) {
      case 'add': {
        if (op.needs_confirm || op.unit_price_paise === null) {
          needsConfirm.push(op);
          messages.push({
            kind: 'needs_confirm',
            name: op.name,
            reason: op.needs_confirm ?? 'price_missing',
          });
          break;
        }
        const key = normaliseItemName(op.name);
        const same = lines.find(
          l => normaliseItemName(l.name) === key && l.unit_price_paise === op.unit_price_paise,
        );
        if (same && same.qty + op.qty <= VOICE_MAX_QTY) {
          same.qty += op.qty;
        } else {
          lines.push({ name: op.name, qty: op.qty, unit_price_paise: op.unit_price_paise });
        }
        applied.push(op);
        messages.push({ kind: 'added', name: op.name, qty: op.qty });
        break;
      }
      case 'remove': {
        const key = normaliseItemName(op.name);
        const idxs = lines
          .map((l, i) => (normaliseItemName(l.name) === key ? i : -1))
          .filter(i => i >= 0);
        if (!idxs.length) {
          messages.push({ kind: 'not_found', name: op.name });
          break;
        }
        let left = op.qty === 'all' ? Infinity : op.qty;
        let removed = 0;
        for (const i of [...idxs].reverse()) {
          if (left <= 0) {
            break;
          }
          const take = Math.min(left, lines[i].qty);
          lines[i].qty -= take;
          left -= take;
          removed += take;
        }
        lines = lines.filter(l => l.qty > 0);
        applied.push(op);
        messages.push({ kind: 'removed', name: op.name, qty: removed });
        break;
      }
      case 'set_price': {
        const key = normaliseItemName(op.name);
        const matches = lines.filter(l => normaliseItemName(l.name) === key);
        if (!matches.length) {
          messages.push({ kind: 'not_found', name: op.name });
          break;
        }
        const unpriced = matches.filter(l => l.unit_price_paise === null);
        for (const l of unpriced.length ? unpriced : [matches[matches.length - 1]]) {
          l.unit_price_paise = op.unit_price_paise;
        }
        applied.push(op);
        messages.push({ kind: 'price_set', name: op.name, unit_price_paise: op.unit_price_paise });
        break;
      }
      case 'discount':
        // replaces any earlier bill discount — never stacks
        bps = op.bps ?? null;
        flat = op.bps !== undefined ? null : op.paise ?? null;
        applied.push(op);
        messages.push({ kind: 'discount', bps, paise: flat });
        break;
      case 'total':
        applied.push(op);
        messages.push({
          kind: 'total',
          total_paise: voiceCartTotal({ lines, bill_discount_bps: bps, bill_discount_paise: flat }),
        });
        break;
      case 'undo':
        applied.push(op);
        messages.push({ kind: 'undo' });
        break;
      case 'clear':
        lines = [];
        bps = null;
        flat = null;
        applied.push(op);
        messages.push({ kind: 'cleared' });
        break;
    }
  }
  return {
    cart: { lines, bill_discount_bps: bps, bill_discount_paise: flat },
    applied,
    needsConfirm,
    messages,
  };
}
