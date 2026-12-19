/**
 * Feature string "parts": extra dictionaries merged ON TOP of the base en/te/hi tables
 * (src/i18n/index.ts). Add a part here; keys may also override base keys.
 */
import { maya, type MayaKey } from './maya';

export type PartKey = MayaKey;

export const PARTS: {
  en: Record<string, string>;
  te: Record<string, string>;
  hi: Record<string, string>;
}[] = [maya];
