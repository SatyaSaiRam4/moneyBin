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

/**
 * Offline fallback for what Maya's server would do: "Munawar for food" → { name: "Munawar", purpose: "food" }.
 * The name is what comes first; "for / about / కోసం / के लिए" starts the purpose.
 */
export function splitNamePurpose(text: string): {
  name: string;
  purpose: string | null;
} {
  let t = text.replace(/\s+/g, ' ').trim();
  t = t.replace(/^(?:it was|it's|its|this is|from|to|by|ఇది|ये|यह)\s+/i, '');
  const m = t.match(/\s+(?:for|about|కోసం|के लिए|के लिये)\s+(.+)$/i);
  const rawName = m ? t.slice(0, m.index) : t;
  let name = rawName.replace(/[.,!?]+$/, '').trim();
  if (name && name === name.toLowerCase()) {
    name = name.replace(/\b([a-z])/g, c => c.toUpperCase());
  }
  const purpose = m ? m[1].replace(/^[\s.,!?]+|[\s.,!?]+$/g, '') : '';
  return { name: name.slice(0, 100), purpose: purpose ? purpose.slice(0, 100) : null };
}
