/**
 * Text → what is safe and natural to say out loud. A tiny adapter: Indian number words come from
 * numbers.ts `toSpeakable` today; when the brain builder's `src/maya/speech.ts` lands, change the one
 * import below. Nothing else in the voice code needs to know.
 */
import type { Lang } from '../i18n';
import { toSpeakable } from './numbers';

/** Digit runs that look like an OTP / PIN / password are never read aloud. */
const SECRET_NEAR = /\b(otp|one[- ]time|password|passcode|pin|cvv|code|ఓటీపీ|పాస్‌వర్డ్|ओटीपी|पासवर्ड)\b[^.\n]{0,24}?\b\d{3,8}\b/gi;
const LONG_DIGITS = /\b\d{9,}\b/g;
const MASKED_AMOUNT = /(?:₹|Rs\.?|INR)\s?[\d,]+(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?(?:rupees|rs|రూపాయలు|रुपये)\b/gi;

export interface SpeakGuard {
  /** app lock is showing: say nothing about money */
  locked: boolean;
  /** "Hide amounts" is on: do not read figures aloud */
  privacyMode: boolean;
}

export function redactForSpeech(text: string, lang: Lang, g: SpeakGuard): string {
  let t = text
    .replace(SECRET_NEAR, m => m.replace(/\d{3,8}/, lang === 'te' ? 'దాచబడింది' : lang === 'hi' ? 'छिपा हुआ' : 'hidden'))
    .replace(LONG_DIGITS, lang === 'te' ? 'ఒక సంఖ్య' : lang === 'hi' ? 'एक नंबर' : 'a number');
  if (g.privacyMode) {
    const hidden = lang === 'te' ? 'దాచిన మొత్తం' : lang === 'hi' ? 'छिपी हुई रकम' : 'a hidden amount';
    t = t.replace(MASKED_AMOUNT, hidden);
  }
  return t;
}

export function spokenText(text: string, lang: Lang, g: SpeakGuard = { locked: false, privacyMode: false }): string {
  if (g.locked) {
    return '';
  }
  return toSpeakable(redactForSpeech(text, lang, g), lang);
}
