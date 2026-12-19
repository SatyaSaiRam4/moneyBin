/** InfoTip: the small ⓘ with a plain-English bubble (replaces the big "How does this work?" button). */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { GuideTip, InfoTip, TIP_AUTO_CLOSE_MS } from '../src/components';
import { guideLines } from '../src/components/guide';
import { translate, type TFunction } from '../src/i18n';
import { PrefsProvider } from '../src/state/PrefsContext';
import { ThemeProvider } from '../src/theme';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

type R = ReactTestRenderer.ReactTestRenderer;

const texts = (r: R) =>
  r.root
    .findAllByType(Text)
    .map(n => [n.props.children].flat().join(''))
    .join(' | ');
const icon = (r: R) =>
  r.root.findAll(
    n => (n.props.testID === 'info-tip' || String(n.props.testID).startsWith('guide-open-')) && typeof n.props.onPress === 'function',
  )[0];

async function mount(el: React.ReactElement, theme: 'dark' | 'light' = 'light'): Promise<R> {
  let r!: R;
  await ReactTestRenderer.act(async () => {
    r = ReactTestRenderer.create(
      <ThemeProvider name={theme}>
        <PrefsProvider>{el}</PrefsProvider>
      </ThemeProvider>,
    );
  });
  return r;
}
const act = (fn: () => void) => ReactTestRenderer.act(async () => fn());

test('closed by default; tap opens a bubble with the lines; no layout wrapper changes', async () => {
  const r = await mount(<InfoTip lines={['Money in minus money out.', 'Example: 5000 − 3000 = 2000']} about="Left over" />);
  expect(texts(r)).not.toContain('Money in minus');
  expect(icon(r).props.accessibilityLabel).toBe('More about Left over');
  expect(icon(r).props.accessibilityHint).toContain('Money in minus money out.');
  await act(() => icon(r).props.onPress());
  expect(texts(r)).toContain('Money in minus money out.');
  expect(texts(r)).toContain('Example: 5000');
});

test('long-press and hover also open it', async () => {
  const r = await mount(<InfoTip lines={['Hello']} />, 'dark');
  await act(() => icon(r).props.onLongPress());
  expect(texts(r)).toContain('Hello');
  await act(() => r.root.findByProps({ testID: 'info-tip-backdrop' }).props.onPress());
  expect(texts(r)).not.toContain('Hello');
  await act(() => icon(r).props.onHoverIn());
  expect(texts(r)).toContain('Hello');
});

test('tap elsewhere closes it; it also closes by itself after about 6 seconds', async () => {
  const r = await mount(<InfoTip lines={['Short help']} />);
  await act(() => icon(r).props.onPress());
  await act(() => r.root.findByProps({ testID: 'info-tip-backdrop' }).props.onPress());
  expect(texts(r)).not.toContain('Short help');
  await act(() => icon(r).props.onPress());
  expect(texts(r)).toContain('Short help');
  await act(() => {
    jest.advanceTimersByTime(TIP_AUTO_CLOSE_MS + 50);
  });
  expect(texts(r)).not.toContain('Short help');
});

test('touch target is at least 48 dp (32 visible + 8 hit slop each side)', async () => {
  const r = await mount(<InfoTip lines={['x']} />);
  const n = icon(r);
  const flat = [n.props.style].flat(3).filter(Boolean);
  const size = Object.assign({}, ...flat) as { width: number };
  expect(size.width + 2 * n.props.hitSlop).toBeGreaterThanOrEqual(48);
});

test('renders nothing without lines', async () => {
  const r = await mount(<InfoTip lines={[]} />);
  expect(r.root.findAll(n => n.props.testID === 'info-tip')).toHaveLength(0);
});

test('guide tips: at most two short lines, in all three languages', () => {
  const t = (lang: 'en' | 'te' | 'hi'): TFunction => k => translate(lang, k);
  for (const lang of ['en', 'te', 'hi'] as const) {
    const lines = guideLines({ key: 'reports-save' }, t(lang));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.length).toBeLessThanOrEqual(2);
  }
  // no tip string: falls back to the first two old steps
  const fb = guideLines(
    { key: 'nope', steps: [{ glyph: '', text: 'a' }, { glyph: '', text: 'b' }, { glyph: '', text: 'c' }] },
    t('en'),
  );
  expect(fb).toEqual(['a', 'b']);
});

test('GuideTip shows the guide text', async () => {
  const r = await mount(<GuideTip guide={{ key: 'money2' }} />);
  await act(() => icon(r).props.onPress());
  expect(texts(r)).toContain('To receive');
});
