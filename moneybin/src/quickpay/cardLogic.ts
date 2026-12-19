import { ApiError } from '../api/client';
import { translate, type Lang, type StringKey } from '../i18n';

/** What to call the proposed purpose on the card: category, translated quick-pick, or the user's own words. */
export function proposalLabel(
  fields: Record<string, unknown> | undefined,
  lang: Lang,
  fallbackText: string,
): string {
  const f = fields ?? {};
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
