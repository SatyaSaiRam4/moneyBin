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
const POSTPOS = new Set(['కి', 'కు', 'ను', 'को', 'से', 'ki', 'ko']);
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

export interface NameSplit {
  name: string;
  purpose: string | null;
  /** 'empty' = no name in the words; 'long' = too long to be a name (never save a sentence as a name) */
  error: 'empty' | 'long' | null;
}

/**
 * One sentence -> name + purpose: "I paid to Munawar for the books purchase" → Munawar / "books purchase".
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
  let head = tokens;
  let rest: string[] = [];
  const en = tokens.findIndex(tk => EN_MARKERS.has(tk.toLowerCase().replace(/^,+|,+$/g, '')));
  if (en >= 0) {
    head = tokens.slice(0, en);
    rest = tokens.slice(en + 1);
  } else {
    const [m, len] = indicMarker(tokens);
    if (m >= 0) {
      const after = tokens.slice(m + len);
      head = tokens.slice(0, m);
      let split = false;
      for (let j = 1; j < head.length; j++) {
        if (POSTPOS.has(head[j])) {
          rest = head.slice(j + 1);
          head = head.slice(0, j);
          split = true;
          break;
        }
      }
      if (!split) {
        rest = after; // "X కోసం <purpose>": it follows the marker
      }
    }
  }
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
  purpose = purpose.replace(/^[\s.,!?]+|[\s.,!?]+$/g, '');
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
