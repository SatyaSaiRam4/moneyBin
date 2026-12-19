import { en, type StringKey as CoreKey } from './en';
import { hi } from './hi';
import { te } from './te';
import {
  peopleEn,
  peopleHi,
  peopleTe,
  type PeopleKey,
} from './parts/people';

export type Lang = 'en' | 'te' | 'hi';
/** Core keys plus the per-feature files in ./parts (each part has its own en / te / hi table). */
export type StringKey = CoreKey | PeopleKey;

export const LANGUAGES: { code: Lang; label: string; native: string }[] = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
];

export type Vars = Record<string, string | number>;

const TABLES: Record<Lang, Record<StringKey, string>> = {
  en: { ...en, ...peopleEn },
  te: { ...te, ...peopleTe },
  hi: { ...hi, ...peopleHi },
};
const EN_TABLE = TABLES.en;

/** Replace `{name}` placeholders. Unknown placeholders are left as-is. */
export function interpolate(s: string, vars?: Vars): string {
  if (!vars) {
    return s;
  }
  return s.replace(/\{(\w+)\}/g, (m, k: string) =>
    vars[k] !== undefined ? String(vars[k]) : m,
  );
}

export function translate(lang: Lang, key: StringKey, vars?: Vars): string {
  const table = TABLES[lang] ?? en;
  return interpolate(table[key] ?? EN_TABLE[key] ?? key, vars);
}

/** Pick singular/plural key by count: `{base}.one` / `{base}.other`. */
export function plural(
  lang: Lang,
  base: string,
  count: number,
  vars?: Vars,
): string {
  const key = `${base}.${count === 1 ? 'one' : 'other'}` as StringKey;
  return translate(lang, key, { n: count, ...vars });
}

export type TFunction = (key: StringKey, vars?: Vars) => string;
