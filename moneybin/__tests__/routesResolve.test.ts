/**
 * Every route name the app can navigate to must be a real screen: calls in screens, Maya's screen names,
 * Reports → More tools, the tab roots, the legacy-tab map and notification / deep-link targets.
 * Also: the four tab roots are the only roots, and the advanced tools stay reachable (but not as tabs).
 */
// Node helpers (the tsconfig has no node types; jest runs in node)
declare const require: (m: string) => any;
declare const __dirname: string;
const fs = require('fs');
const path = require('path');
import { SCREENS } from '../src/navigation/AppNavigator';
import { LEGACY_TAB, TAB_ROOTS } from '../src/navigation/routes';
import { MORE_TOOLS } from '../src/screens/reports/ReportsScreen';
import { parseDeepLink } from '../src/services/deepLinks';

const SRC = path.join(__dirname, '..', 'src');
const ROUTES = new Set(Object.keys(SCREENS));

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

const FILES = walk(SRC).filter(f => !f.includes(`${path.sep}i18n${path.sep}`));
const read = (f: string) => fs.readFileSync(f, 'utf8');

function used(re: RegExp): { name: string; file: string }[] {
  const found: { name: string; file: string }[] = [];
  for (const f of FILES) {
    for (const m of read(f).matchAll(re)) {
      found.push({ name: m[1], file: path.relative(SRC, f) });
    }
  }
  return found;
}

describe('routes resolve', () => {
  test('navigate / push / replace targets exist', () => {
    const calls = used(
      /\b(?:nav|c\.nav|ref\.current\.nav|navigation)\.(?:push|replace|navigate)\(\s*'([A-Z][A-Za-z]+)'/g,
    );
    expect(calls.length).toBeGreaterThan(30);
    const bad = calls.filter(c => !ROUTES.has(c.name));
    expect(bad).toEqual([]);
  });

  test('pushInTab targets exist', () => {
    const calls = used(/pushInTab\(\s*'[a-z]+'\s*,\s*'([A-Z][A-Za-z]+)'/g);
    expect(calls.length).toBeGreaterThan(5);
    expect(calls.filter(c => !ROUTES.has(c.name))).toEqual([]);
  });

  test('every tab root and legacy-tab route is a screen', () => {
    for (const r of Object.values(TAB_ROOTS)) {
      expect(ROUTES.has(r)).toBe(true);
    }
    for (const v of Object.values(LEGACY_TAB)) {
      if (v.route) {
        expect(ROUTES.has(v.route)).toBe(true);
      }
    }
  });

  test('Maya screen names and the Reports "More tools" list are screens', () => {
    const names = new Set<string>();
    const router = read(path.join(SRC, 'maya', 'router.ts'));
    for (const m of router.matchAll(/\[\/.*\/,\s*'([A-Z][A-Za-z]+)'\]/g)) {
      names.add(m[1]);
    }
    expect(names.size).toBeGreaterThan(10);
    expect([...names].filter(n => !ROUTES.has(n))).toEqual([]);
    expect(MORE_TOOLS.filter(m => !ROUTES.has(m.route))).toEqual([]);
  });

  test('every deep link / notification target resolves to a screen', () => {
    const targets: Record<string, string[]> = {
      'moneytrack://person/abc': ['PersonDetail'],
      'moneytrack://transaction/abc': ['TransactionDetail'],
      'moneytrack://budgets': ['Budgets'],
      'moneytrack://recurring': ['Regular'],
      'moneytrack://review': ['Review'],
      'moneytrack://notifications': ['Notifications'],
      'moneytrack://needs-answer': ['NeedsAnswer'],
      'moneytrack://money': ['Money'],
      'moneytrack://maya?listen=1&src=shortcut': ['Maya'],
    };
    const bridge = read(path.join(SRC, 'services', 'NativeBridges.tsx'));
    for (const [url, screens] of Object.entries(targets)) {
      const link = parseDeepLink(url);
      expect(link.type).not.toBe('unknown');
      for (const s of screens) {
        expect(ROUTES.has(s)).toBe(true);
        expect(bridge).toContain(`'${s}'`);
      }
    }
  });

  test('the shopping, cart and old plan screens are gone', () => {
    for (const gone of ['Shopping', 'SmartCart', 'Cart', 'ReportsClassic']) {
      expect(ROUTES.has(gone)).toBe(false);
    }
    // no code path, Maya intent or native bridge mentions the removed feature (the "Shopping" spending
    // category is a normal category and is fine)
    const dead =
      /smart\s*cart|SmartCart|shoppingVoice|registerShoppingVoice|barcode scanner|open\s*food\s*facts/i;
    expect(
      FILES.filter(f => dead.test(read(f))).map(f => path.relative(SRC, f)),
    ).toEqual([]);
    // old names are aliases of the one "Regular payments" screen
    expect(SCREENS.Recurring).toBe(SCREENS.Regular);
    expect(SCREENS.UpcomingDues).toBe(SCREENS.Regular);
  });

  test('tab roots are Home, People, Reports, Maya; advanced tools are not tabs', () => {
    expect(Object.values(TAB_ROOTS)).toEqual([
      'Home',
      'People',
      'Reports',
      'Maya',
    ]);
    const moreRoutes = MORE_TOOLS.map(m => m.route);
    for (const advanced of ['Import', 'Vault', 'ComparePeriods', 'Review']) {
      expect(Object.values(TAB_ROOTS)).not.toContain(advanced);
    }
    expect(moreRoutes).toContain('ComparePeriods');
    // Import / Review / Vault are linked from Settings screens
    const settings = ['SettingsScreen', 'SettingsPages', 'TrackingScreens']
      .map(n => read(path.join(SRC, 'screens', 'settings', `${n}.tsx`)))
      .join('\n');
    for (const r of ['Import', 'Review', 'Vault']) {
      expect(settings).toContain(`nav.push('${r}')`);
    }
  });

  test('every route name has a screen component (no dead entries)', () => {
    for (const [name, comp] of Object.entries(SCREENS)) {
      expect(comp).toBeTruthy();
      expect(name).toMatch(/^[A-Z]/);
    }
  });
});
