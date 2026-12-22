/** Design system v4: tokens, shared components, and "no subtitles / no status prose" density rules. */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { PrimaryButton, Row, Section, SwitchRow } from '../src/components';
import {
  BUTTON_HEIGHT,
  radii,
  ROW_HEIGHT,
  ROW_HEIGHT_COMPACT,
  SCREEN_PAD,
  SECTION_GAP,
  TILE,
  TOUCH,
  type,
} from '../src/theme/tokens';
import { night, pearl } from '../src/theme/colors';
import { PrefsProvider } from '../src/state/PrefsContext';
import { ThemeProvider } from '../src/theme';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const lum = (hex: string) => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v =>
    v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('tokens follow the premium spec', () => {
  expect([SCREEN_PAD, SECTION_GAP, ROW_HEIGHT, ROW_HEIGHT_COMPACT, TILE]).toEqual([16, 16, 60, 52, 40]);
  expect(radii.xl).toBe(16);
  expect(radii.tile).toBe(12);
  expect(BUTTON_HEIGHT).toBe(56);
  expect(TOUCH).toBeGreaterThanOrEqual(48);
  expect([type.display.fontSize, type.title.fontSize, type.heading.fontSize]).toEqual([34, 22, 20]);
  expect(type.body.fontSize).toBe(17);
  expect(type.caption.fontSize).toBeGreaterThanOrEqual(13);
  expect(pearl.border).toBe('#DDE2E9');
});

test('text, muted and accent colours keep contrast ≥ 4.5 on the card and tile, light and dark', () => {
  for (const p of [pearl, night]) {
    for (const bg of [p.surface, p.bg, p.accentSoft]) {
      expect(ratio(p.text, bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.accent, bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(ratio(p.textMuted, p.surface)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5);
  }
});

const texts = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string')
    .join(' ');

test('Section, Row, SwitchRow and PrimaryButton render title + short value, no ⓘ', async () => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ theme: 'light' } as never}>
        <ThemeProvider name="light">
          <>
            <Section>
              <Row title="One" value="On" onPress={() => undefined} />
              <SwitchRow title="Two" value onValueChange={() => undefined} />
            </Section>
            <PrimaryButton label="Go" />
          </>
        </ThemeProvider>
      </PrefsProvider>,
    );
  });
  const t = texts(tree);
  expect(t).toContain('One');
  expect(t).toContain('On');
  expect(t).not.toContain('ⓘ');
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('Settings is one list: titles (+ short value), no enabled/disabled prose', async () => {
  const h = await renderApp();
  await h.go('settings', 'Settings');
  const txt = h.text();
  expect(txt).not.toMatch(/enabled|disabled|tap to/i);
  // no subtitle line under any screen title (Screen ignores `subtitle`)
  expect(txt).not.toContain('Your account and how the app works');
  for (const id of ['settings-tracking', 'settings-bank', 'settings-alerts', 'settings-maya', 'settings-appearance', 'settings-privacy', 'settings-account', 'settings-help', 'settings-signout']) {
    expect(h.has(id)).toBe(true);
  }
  // sample-data session: no attention dot is drawn when tracking is not applicable
  await h.unmount();
}, 30000);
