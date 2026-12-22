/**
 * Final UI pass guards: real icons (no emoji), colours only from the theme, one header pattern,
 * every Icon name draws, and the plain Settings descriptors.
 */
// Node helpers (the tsconfig has no node types; jest runs in node)
declare const __dirname: string;
const fs: any = jest.requireActual('fs');
const path: any = jest.requireActual('path');
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Icon, type IconName } from '../src/components/Icon';
import { translate } from '../src/i18n';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const ROOT = path.join(__dirname, '..', 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) {
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(f)) {
      out.push(p);
    }
  }
  return out;
}

/** Source without comments (comments may use arrows and symbols freely). */
function code(p: string): string {
  return fs
    .readFileSync(p, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l: string) =>
      /https?:\/\//.test(l) ? l : l.replace(/(^|\s)\/\/.*$/, '$1'),
    )
    .join('\n');
}

const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join('/');

// Emoji, pictographs, dingbats, arrows, geometric shapes, fullwidth plus, variation selectors.
const PICTO =
  /[\u{1F000}-\u{1FFFF}\u{2190}\u{2192}\u{2194}-\u{21FF}\u{2300}-\u{23FF}\u{25A0}-\u{25FF}\u{2600}-\u{2712}\u{2714}-\u{27BF}\u{2900}-\u{297F}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{FF0B}\u{29C9}]/u;

/** Files allowed to contain pictograph characters on purpose. */
const EMOJI_EXCEPTIONS = new Set([
  // strips emoji/symbols out of text before Maya speaks it (the regex must name them)
  'maya/speech.ts',
]);
// Demo-only sample data and developer mocks are not production UI.
const SKIP = (r: string) =>
  r.startsWith('api/mock') || r.startsWith('api/groups/mock');

describe('no emoji in production UI', () => {
  const files = walk(ROOT).filter(p => !SKIP(rel(p)));
  test('source files hold none of the pictograph characters (only ₹ ✓ ↑ ↓ · — • › ‹ allowed)', () => {
    const bad: string[] = [];
    for (const p of files) {
      if (EMOJI_EXCEPTIONS.has(rel(p))) {
        continue;
      }
      code(p)
        .split('\n')
        .forEach((l, i) => {
          if (PICTO.test(l)) {
            bad.push(`${rel(p)}:${i + 1}: ${l.trim().slice(0, 80)}`);
          }
        });
    }
    expect(bad).toEqual([]);
  });
  test('Android notification strings have none either', () => {
    const res = path.join(
      __dirname,
      '..',
      'android',
      'app',
      'src',
      'main',
      'res',
    );
    const bad: string[] = [];
    for (const dir of fs
      .readdirSync(res)
      .filter((d: string) => d.startsWith('values'))) {
      const f = path.join(res, dir, 'strings.xml');
      if (fs.existsSync(f) && PICTO.test(fs.readFileSync(f, 'utf8'))) {
        bad.push(dir);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('colours come from the theme', () => {
  test('no hex or rgba colours in screens, components, quickpay or maya', () => {
    const bad: string[] = [];
    for (const dir of [
      'screens',
      'components',
      'quickpay',
      'maya',
      'navigation',
    ]) {
      for (const p of walk(path.join(ROOT, dir))) {
        code(p)
          .split('\n')
          .forEach((l, i) => {
            if (/#[0-9a-fA-F]{3,8}\b/.test(l) || /rgba?\(/.test(l)) {
              bad.push(`${rel(p)}:${i + 1}: ${l.trim().slice(0, 80)}`);
            }
          });
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('one header pattern', () => {
  test('no screen passes a subtitle or eyebrow to <Screen>', () => {
    const bad: string[] = [];
    for (const p of walk(path.join(ROOT, 'screens'))) {
      const src = code(p);
      const re = /<Screen\b[^>]*>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        if (/\b(subtitle|eyebrow)=/.test(m[0])) {
          bad.push(rel(p));
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('icons', () => {
  // Listing every name here makes the compiler fail when an IconName is added without a test.
  const ALL: Record<IconName, true> = {
    home: true,
    list: true,
    people: true,
    plan: true,
    settings: true,
    plus: true,
    close: true,
    chevronRight: true,
    chevronLeft: true,
    chevronDown: true,
    search: true,
    check: true,
    arrowUp: true,
    arrowDown: true,
    alert: true,
    filter: true,
    dots: true,
    swap: true,
    inbox: true,
    bell: true,
    mic: true,
    contact: true,
    bank: true,
    phone: true,
    calendar: true,
    receipt: true,
    arrowIn: true,
    arrowOut: true,
    merge: true,
    edit: true,
    share: true,
    minus: true,
    lock: true,
    unlock: true,
    eye: true,
    eyeOff: true,
    shield: true,
    key: true,
    language: true,
    palette: true,
    help: true,
    info: true,
    send: true,
    camera: true,
    image: true,
    trash: true,
    download: true,
    upload: true,
    refresh: true,
    wallet: true,
    goal: true,
    repeat: true,
    voice: true,
    sparkle: true,
    group: true,
    clock: true,
    tag: true,
    link: true,
    mail: true,
    cash: true,
    store: true,
    scissors: true,
    undo: true,
    pause: true,
    play: true,
    stop: true,
    calculator: true,
    speaker: true,
    folder: true,
    health: true,
    flag: true,
    logout: true,
    bolt: true,
    moon: true,
    sun: true,
    checkCircle: true,
    chat: true,
    backspace: true,
    user: true,
    file: true,
    note: true,
    chart: true,
    google: true,
    checkbox: true,
    checkboxOn: true,
    copy: true,
    reports: true,
    maya: true,
    profile: true,
    sms: true,
  };
  test.each(Object.keys(ALL))('%s draws something', name => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      tree = ReactTestRenderer.create(
        React.createElement(Icon, {
          name: name as IconName,
          size: 24,
          color: '#000',
        }),
      );
    });
    const box = tree.toJSON() as { children: unknown[] | null };
    expect(box.children?.length ?? 0).toBeGreaterThan(0);
  });
});

describe('Settings descriptors', () => {
  const KEYS = [
    'set5.tracking.sub',
    'set5.bank.sub',
    'set5.alerts.sub',
    'set5.maya.sub',
    'set5.appearance.sub',
    'set5.privacy.sub',
    'set5.account.sub',
    'set5.help.sub',
  ] as const;
  test('each is at most 5 words in English and translated', () => {
    for (const k of KEYS) {
      expect(translate('en', k).split(/\s+/).length).toBeLessThanOrEqual(5);
      expect(translate('te', k)).not.toBe(translate('en', k));
      expect(translate('hi', k)).not.toBe(translate('en', k));
    }
    expect(
      translate('en', 'set5.tracking.intro').split(/\s+/).length,
    ).toBeLessThanOrEqual(14);
  });
  test('Settings shows one short line under every row', async () => {
    const h = await renderApp();
    await h.go('settings', 'Settings');
    const txt = h.text();
    for (const k of KEYS) {
      expect(txt).toContain(translate('en', k));
    }
    await h.unmount();
  }, 30000);
  test('Tracking opens with the one plain sentence', async () => {
    const h = await renderApp();
    await h.go('settings', 'Settings');
    await h.press('settings-tracking');
    expect(h.text()).toContain(translate('en', 'set5.tracking.intro'));
    await h.unmount();
  }, 30000);
});
