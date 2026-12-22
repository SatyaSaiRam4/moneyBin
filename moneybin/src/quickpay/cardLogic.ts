import { ApiError } from '../api/client';
import { translate, type Lang, type StringKey } from '../i18n';

/** What to call the proposed purpose on the card: category, translated quick-pick, or the user's own words. */
export function proposalLabel(
  fields: Record<string, unknown> | undefined,
  lang: Lang,
  fallbackText: string,
): string {
  const f = fields ?? {};
  if (typeof f.person_name === 'string' && f.person_name) {
    // "Munawar" or "Munawar · Food"
    const rest = proposalLabel({ ...f, person_name: undefined }, lang, '');
    return rest ? `${f.person_name} · ${rest}` : f.person_name;
  }
  if (typeof f.category_name === 'string' && f.category_name) {
    return f.category_name;
  }
  const purpose = typeof f.purpose === 'string' ? f.purpose : '';
  if (f.quick_pick === true && purpose) {
    return translate(lang, `purpose.${purpose}` as StringKey);
  }
  return purpose || fallbackText;
}

/**
 * The payment is not on the server yet (404) or there is no connection: the words are kept on the phone
 * (still confirmed with Yes) and sent with the event.
 */
export function keepOnPhone(e: unknown): boolean {
  return e instanceof ApiError && (e.isOffline || e.status === 404);
}

const LEAD_PATTERNS = [
  /^(?:i\s+)?(?:paid|sent|gave)(?:\s+money)?(?:\s+to)?\s+/i,
  /^(?:i\s+)?(?:received|got)(?:\s+money)?(?:\s+from)?\s+/i,
  /^(?:it\s+was|it's|its|this\s+is|this\s+was|that\s+was)(?:\s+(?:from|to|by))?\s+/i,
  /^(?:from|to|by)\s+/i,
  /^(?:నేను|ఇది|మైనే|मैंने|ये|यह|वो)\s+/,
];
const TRAIL_VERB = /\s+(?:ఇచ్చాను|పంపాను|చెల్లించాను|दिया|दिए|दिये|भेजा|भेजे)$/;
const ARTICLES = /^(?:the|a|an|my|some|his|her|our|your)\s+/i;
const EN_MARKERS = new Set(['for', 'about', 'regarding']);
const POSTPOS = new Set(['కి', 'కు', 'ను', 'को', 'से', 'ने', 'ki', 'ko']);
// "Shekhar sent on rupee": a verb of giving / receiving AFTER the name ends the name; the words after it are dropped
// unless they hold a purpose marker ("for X" / కోసం / के लिए).
const VERBS = new Set([
  'sent', 'send', 'sends', 'paid', 'pays', 'pay', 'gave', 'give', 'gives', 'transferred', 'transfer',
  'received', 'got', 'పంపాడు', 'పంపింది', 'ఇచ్చాడు', 'ఇచ్చింది', 'ఇచ్చాను', 'పంపాను', 'చెల్లించాను',
  'भेजा', 'भेजे', 'दिया', 'दिए', 'दिये',
]);
const AUX = new Set(['has', 'have', 'had']);
const PAY_BRANDS = new Set([
  'amazon', 'google', 'phone', 'samsung', 'apple', 'airtel', 'jio', 'whatsapp', 'bhim', 'mobikwik',
]);
// amounts are never part of a name or a purpose: 500, ₹500, rs.500, 500/-, "one rupee", "500 rs", "on rupee"
const AMOUNT_RE = /^(?:₹|rs\.?|inr)?[0-9][0-9,]*(?:\.[0-9]+)?(?:\/-|rs\.?|₹)?$/;
const AMOUNT_WORDS = new Set([
  '₹', 'rs', 'rs.', 'inr', 'rupee', 'rupees', 'rupaye', 'rupaya', 'rupay', 'rupiya', 'on', 'one', 'two',
  'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'hundred', 'thousand', 'lakh',
  'lakhs', 'రూపాయి', 'రూపాయలు', 'रुपये', 'रुपए', 'रुपया', 'रूपये',
]);
export const MAX_NAME_WORDS = 6;
export const MAX_NAME_CHARS = 40;

function indicMarker(tokens: string[]): [number, number] {
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (['కోసం', 'గురించి', 'लिए', 'लिये'].includes(tk)) {
      return [i, 1];
    }
    if (tk === 'के' && i + 1 < tokens.length) {
      if (tokens[i + 1] === 'लिए' || tokens[i + 1] === 'लिये') {
        return [i, 2];
      }
      if (tokens[i + 1] === 'बारे' && tokens[i + 2] === 'में') {
        return [i, 3];
      }
    }
  }
  return [-1, 0];
}

function key(tk: string): string {
  return tk.toLowerCase().replace(/^[,.!?]+|[,.!?]+$/g, '');
}

function isAmount(tk: string): boolean {
  const k = key(tk);
  return AMOUNT_WORDS.has(k) || AMOUNT_RE.test(k);
}

/** [name end, index after the verb] of the first giving / receiving verb after the first word, else null. */
function verbAt(tokens: string[]): [number, number] | null {
  for (let i = 1; i < tokens.length; i++) {
    const k = key(tokens[i]);
    if (VERBS.has(k) && !((k === 'pay' || k === 'pays') && PAY_BRANDS.has(key(tokens[i - 1])))) {
      const start = i > 1 && AUX.has(key(tokens[i - 1])) ? i - 1 : i;
      return [start, i + 1];
    }
  }
  return null;
}

type MarkerKind = 'en' | 'indic' | null;

/** [name words, purpose words, marker kind] around the first "for / about" marker. */
function splitMarker(tokens: string[]): [string[], string[], MarkerKind] {
  const en = tokens.findIndex(tk => EN_MARKERS.has(key(tk)));
  if (en >= 0) {
    return [tokens.slice(0, en), tokens.slice(en + 1), 'en'];
  }
  const [m, len] = indicMarker(tokens);
  if (m < 0) {
    return [tokens, [], null];
  }
  const after = tokens.slice(m + len);
  const head = tokens.slice(0, m);
  for (let j = 1; j < head.length; j++) {
    if (POSTPOS.has(head[j])) {
      return [head.slice(0, j), head.slice(j + 1), 'indic']; // "X కి <purpose> కోసం"
    }
  }
  return [head, after, 'indic']; // "X కోసం <purpose>": it follows the marker
}

function trimAmounts(words: string[]): string[] {
  let a = 0;
  let b = words.length;
  while (a < b && isAmount(words[a])) {
    a++;
  }
  while (b > a && isAmount(words[b - 1])) {
    b--;
  }
  return words.slice(a, b);
}

export interface NameSplit {
  name: string;
  purpose: string | null;
  /** 'empty' = no name in the words; 'long' = too long to be a name (never save a sentence as a name) */
  error: 'empty' | 'long' | null;
}

/**
 * One sentence -> name + purpose: "I paid to Munawar for the books purchase" → Munawar / "books purchase";
 * "Shekhar sent on rupee" → Shekhar (a verb after the name ends it; amounts are never kept).
 * Same rules (and the same shared corpus, __tests__/data/name_split_corpus.json) as the server's
 * `parse_name_purpose` and the phone's `NameParse.split`. Keep the three in sync.
 */
export function parseNamePurpose(text: string): NameSplit {
  let t = (text || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/[.,!?।]+$/, '').trim();
  for (let n = 0; n < 4; n++) {
    const before = t;
    for (const rx of LEAD_PATTERNS) {
      t = t.replace(rx, '');
    }
    if (t === before) {
      break;
    }
  }
  t = t.replace(TRAIL_VERB, '');
  const tokens = t ? t.split(' ') : [];
  const verb = verbAt(tokens);
  let head: string[];
  let rest: string[];
  if (verb === null) {
    [head, rest] = splitMarker(tokens);
  } else {
    // "Ravi sent 500 for rent": the name ends at the verb
    let kind: MarkerKind;
    [head, rest, kind] = splitMarker(tokens.slice(0, verb[0]));
    if (kind === null) {
      let beforeM: string[];
      [beforeM, rest, kind] = splitMarker(tokens.slice(verb[1]));
      if (kind === null) {
        rest = []; // "Shekhar sent on rupee": no purpose in it
      } else if (kind === 'indic' && trimAmounts(rest).length === 0) {
        rest = beforeM; // "రవి పంపాడు పుస్తకాల కోసం"
      }
    }
  }
  head = trimAmounts(head); // "రవి 500 పంపాడు", "राम ने 500 भेजे"
  if (head.length > 1 && POSTPOS.has(head[head.length - 1])) {
    head = head.slice(0, -1);
  }
  let name = head.join(' ').replace(/[\s.,!?]+$/, '').trim();
  let purpose = rest.join(' ').trim();
  for (;;) {
    const p2 = purpose.replace(ARTICLES, '');
    if (p2 === purpose) {
      break;
    }
    purpose = p2;
  }
  const edges = /^[\s.,!?]+|[\s.,!?]+$/g;
  purpose = purpose
    ? trimAmounts(purpose.replace(edges, '').split(' ')).join(' ').replace(edges, '')
    : '';
  if (!name) {
    return { name: '', purpose: null, error: 'empty' };
  }
  if (name.split(' ').length > MAX_NAME_WORDS || name.length > MAX_NAME_CHARS) {
    return { name: '', purpose: null, error: 'long' };
  }
  if (name === name.toLowerCase() && name !== name.toUpperCase()) {
    name = name
      .split(' ')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  return { name, purpose: purpose ? purpose.slice(0, 100) : null, error: null };
}

/** Offline fallback for what Maya's server would do (kept for callers that only need name + purpose). */
export function splitNamePurpose(text: string): {
  name: string;
  purpose: string | null;
} {
  const { name, purpose } = parseNamePurpose(text);
  return { name, purpose };
}
