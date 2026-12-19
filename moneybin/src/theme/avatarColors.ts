import type { Palette } from './colors';

/** Pastel [background, initials colour] pairs; each pair is ≥4.5:1 (tested). */
const LIGHT: [string, string][] = [
  ['#DCEFE7', '#0A5C45'],
  ['#DDEBFB', '#124A8C'],
  ['#FBE3E3', '#9B1C24'],
  ['#FCEBD3', '#7A4700'],
  ['#EAE3FA', '#4A2D9A'],
  ['#D9F1F3', '#0E5A63'],
  ['#FBE1EE', '#8F1D56'],
  ['#EBEFD2', '#4C5A0A'],
];
const DARK: [string, string][] = [
  ['#16382E', '#8EE6C6'],
  ['#172D49', '#9CC7F5'],
  ['#42201F', '#FFB4B0'],
  ['#41301A', '#F5CB8A'],
  ['#2B2347', '#C7B5F5'],
  ['#143A40', '#8FDDE6'],
  ['#44203A', '#F5B0D8'],
  ['#363A18', '#D5E08A'],
];

export const avatarPairs = (c: Pick<Palette, 'name'>) =>
  c.name === 'night' ? DARK : LIGHT;

/** Stable hash of a name → index (same name, same colour, always). */
export function hashName(name: string | null | undefined): number {
  const s = (name ?? '').trim().toLowerCase();
  let h = 7;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function avatarColors(
  c: Pick<Palette, 'name'>,
  name: string | null | undefined,
): { bg: string; fg: string } {
  const pairs = avatarPairs(c);
  const [bg, fg] = pairs[hashName(name) % pairs.length];
  return { bg, fg };
}
