/** "Pearl" white theme: every text colour must be ≥4.5:1 on its surfaces; avatars are stable. */
import { night, pearl, type Palette } from '../src/theme/colors';
import { avatarColors, avatarPairs, hashName } from '../src/theme/avatarColors';
import { DEFAULT_PREFS } from '../src/state/PrefsContext';

const lum = (hex: string) => {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const SURFACES: (keyof Palette)[] = ['bg', 'surface', 'surface2', 'surface3'];
const TEXTS: (keyof Palette)[] = [
  'text',
  'textMuted',
  'textFaint',
  'accent',
  'moneyOut',
  'warning',
];

describe.each([pearl, night])('palette %# contrast', p => {
  test.each(TEXTS)('%s is ≥4.5:1 on every surface', key => {
    for (const s of SURFACES) {
      expect(contrast(p[key] as string, p[s] as string)).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
  test('button / banner text colours', () => {
    expect(contrast(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.accent, p.accentSoft)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.moneyIn, p.moneyInBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.moneyOut, p.moneyOutBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.warning, p.warningBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.text, p.accentSoft)).toBeGreaterThanOrEqual(4.5);
  });
  test('old gold names point at the single accent', () => {
    expect(p.gold).toBe(p.accent);
    expect(p.goldLight).toBe(p.accent);
    expect(p.onGold).toBe(p.onAccent);
  });
});

test('the page is white and the light theme is the default', () => {
  expect(pearl.bg).toBe('#FFFFFF');
  expect(pearl.surface2).toBe('#F5F6F8');
  expect(pearl.border).toBe('#DDE2E9');
  expect(pearl.text).toBe('#111827');
  expect(DEFAULT_PREFS.theme).toBe('light');
});

describe.each([pearl, night])('avatar colours %#', p => {
  test('every pastel pair is readable', () => {
    for (const [bg, fg] of avatarPairs(p)) {
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
  test('same name, same colour; different names spread out', () => {
    expect(avatarColors(p, 'Ravi Kumar')).toEqual(avatarColors(p, ' ravi kumar '));
    const names = ['Ravi', 'Sita', 'Anil', 'Meena', 'Kiran', 'Lakshmi', 'Raju', 'Priya'];
    expect(new Set(names.map(n => hashName(n) % avatarPairs(p).length)).size).toBeGreaterThan(3);
  });
});
