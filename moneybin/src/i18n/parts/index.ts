/**
 * Feature string "parts": extra dictionaries merged ON TOP of the base en/te/hi tables
 * (src/i18n/index.ts). Add a part here; keys may also override base keys.
 */
import { maya, type MayaKey } from './maya';
import {
  peopleEn,
  peopleHi,
  peopleTe,
  type PeopleKey,
} from './people';

export type PartKey = MayaKey | PeopleKey;

const people = { en: peopleEn, te: peopleTe, hi: peopleHi };

export const PARTS: {
  en: Record<string, string>;
  te: Record<string, string>;
  hi: Record<string, string>;
}[] = [maya, people];
