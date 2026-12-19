/**
 * Extra string tables ("parts") merged into the base en / te / hi dictionaries by ../index.ts.
 * Each part is its own file so features can add strings without touching en.ts / te.ts / hi.ts.
 * A part exports `{ en, te, hi }`; te / hi are typed against the part's English keys, so tsc catches
 * a missing translation, and the parity test checks placeholders.
 */
import { shopping } from './shopping';

export interface Part<K extends string> {
  en: Record<K, string>;
  te: Record<K, string>;
  hi: Record<K, string>;
}

export const PARTS = { shopping };

export type PartKey = keyof typeof shopping.en;

export const PART_TABLES = {
  en: { ...shopping.en },
  te: { ...shopping.te },
  hi: { ...shopping.hi },
};
