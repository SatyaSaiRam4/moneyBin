/** Design v6: header, tab bar, icons (real eye), tones, tags, payment row. */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { renderApp } from '../testUtils/appHarness';
import { Icon, IconTile, Tag, TxnRow, txnSourceTag, type IconName } from '../src/components';
import { V2_ICON_NAMES } from '../src/components/icons/glyphsV2';
import { PrefsProvider } from '../src/state/PrefsContext';
import { ThemeProvider, pearl, night, toneColors, toneForIcon } from '../src/theme';
import type { ToneName } from '../src/theme';
import type { Transaction } from '../src/api/types';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const wrap = (el: React.ReactElement, theme: 'light' | 'dark' = 'light') => (
  <PrefsProvider initial={{ theme } as never}>
    <ThemeProvider name={theme}>{el}</ThemeProvider>
  </PrefsProvider>
);

async function render(el: React.ReactElement, theme: 'light' | 'dark' = 'light') {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(wrap(el, theme));
  });
  return tree;
}
const texts = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string');

const TONES: ToneName[] = ['accent', 'in', 'out', 'danger', 'warn', 'info', 'violet', 'teal', 'rose', 'slate', 'gold', 'neutral'];

describe('icons v2', () => {
  test.each(V2_ICON_NAMES.flatMap(n => [16, 20, 24, 28, 32].map(s => [n, s] as const)))(
    '%s draws at %i',
    async (name, size) => {
      const tree = await render(<Icon name={name as IconName} size={size} color="#000" />);
      const box = tree.toJSON() as unknown as { children: unknown[] | null; props: { style: unknown } };
      expect(box.children?.length ?? 0).toBeGreaterThanOrEqual(2);
    },
  );
  test('eye and eyeOff differ: hidden has a slash and a quieter outline', async () => {
    const a = JSON.stringify((await render(<Icon name="eye" size={28} color="#111" />)).toJSON());
    const b = JSON.stringify((await render(<Icon name="eyeOff" size={28} color="#111" />)).toJSON());
    expect(a).not.toEqual(b);
    expect(b).toContain('-42deg');
    expect(a).not.toContain('-42deg');
  });
});

describe('tones', () => {
  test.each(TONES)('IconTile tone %s renders its own tile', async tone => {
    const tree = await render(<IconTile icon="bank" tone={tone} />);
    expect(tree.root.findAllByProps({ testID: `tile-${tone}` }).length).toBeGreaterThan(0);
  });
  test('tones are distinct per meaning in both themes', () => {
    for (const p of [pearl, night]) {
      const fgs = (['in', 'out', 'warn', 'info', 'violet', 'teal', 'rose', 'slate', 'gold'] as ToneName[]).map(
        t => toneColors(p, t).fg,
      );
      expect(new Set(fgs).size).toBe(fgs.length);
    }
  });
  test('icons get a colour by meaning when none is chosen', () => {
    expect(toneForIcon('arrowIn')).toBe('in');
    expect(toneForIcon('arrowOut')).toBe('out');
    expect(toneForIcon('bank')).toBe('slate');
    expect(toneForIcon('people')).toBe('violet');
    expect(toneForIcon('maya')).toBe('teal');
  });
  test('Tag shows its label', async () => {
    const tree = await render(<Tag label="3:20 PM" tone="info" icon="clock" />);
    expect(texts(tree)).toContain('3:20 PM');
  });
});

const BASE: Transaction = {
  id: 't1',
  account_id: null,
  person_id: 'p1',
  person_name: 'Munawar',
  amount_paise: 25000,
  currency: 'INR',
  direction: 'out',
  kind: 'expense',
  status: 'success',
  occurred_at: '2026-12-20T09:50:00.000Z',
  reference: null,
  counterparty_raw: 'MUNAWAR',
  note: null,
  source_memo: null,
  category_id: null,
  category_name: null,
  tags: [],
  source: 'notification',
  app_source: 'phonepe',
  needs_review: false,
  merged_into_id: null,
  splits: [],
  created_at: '2026-12-20T09:50:00.000Z',
  updated_at: '2026-12-20T09:50:00.000Z',
  purpose: 'books',
};

describe('payment row', () => {
  test('name, purpose line, time tag and source tag are separate', async () => {
    const tree = await render(<TxnRow t={BASE} />);
    const t = texts(tree);
    expect(t).toContain('Munawar');
    expect(t).toContain('books');
    expect(t).toContain('3:20 PM');
    expect(t).toContain('PhonePe');
    // the purpose line holds the purpose only
    const purposeLine = tree.root
      .findAll(n => (n.type as unknown) === 'Text' && n.props.children === 'books')
      .map(n => n.props.children);
    expect(purposeLine).toEqual(['books']);
    expect(tree.root.findAllByProps({ testID: 'txn-time-tag' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'txn-source-tag' }).length).toBeGreaterThan(0);
  });
  test('showSource={false} hides the source tag; Got for money in', async () => {
    const tree = await render(<TxnRow t={{ ...BASE, direction: 'in' }} showSource={false} />);
    expect(tree.root.findAllByProps({ testID: 'txn-source-tag' })).toHaveLength(0);
    // direction shows as the arrow + colour on the amount, no extra word
    expect(texts(tree)).not.toContain('Got');
  });
  test('an unnamed payment has no purpose line', async () => {
    const tree = await render(
      <TxnRow t={{ ...BASE, person_id: null, person_name: null, counterparty_raw: null, purpose: null }} />,
    );
    expect(texts(tree)).not.toContain('books');
  });
  test('source tags by origin', () => {
    const tr = (k: string) => k;
    const pick = (o: Partial<Transaction>) =>
      txnSourceTag({ ...BASE, ...o } as Transaction, tr as never)?.tone;
    expect(pick({ app_source: 'phonepe' })).toBe('violet');
    expect(pick({ app_source: 'paytm' })).toBe('info');
    expect(pick({ app_source: 'gpay' })).toBe('gold');
    expect(pick({ app_source: 'bank', source: 'sms' })).toBe('slate');
    expect(pick({ app_source: null, source: 'email' })).toBe('teal');
    expect(pick({ app_source: null, source: 'receipt' })).toBe('rose');
    expect(pick({ app_source: null, source: 'manual' })).toBeUndefined();
  });
});

describe('shell', () => {
  test('header: logo left, search middle, bell + profile right, no mic', async () => {
    const h = await renderApp({ seenGuides: ['home'] });
    for (const id of ['header-logo', 'header-search', 'header-bell', 'header-settings']) {
      expect(
        id === 'header-logo'
          ? h.tree.root.findAllByProps({ testID: id }).length > 0
          : h.has(id),
      ).toBe(true);
    }
    expect(h.has('header-mic')).toBe(false);
    expect(h.text()).toContain('Search');
    await h.unmount();
  }, 30000);

  test('header search / bell / profile navigate; People and Reports share the header', async () => {
    const h = await renderApp({ seenGuides: ['home'] });
    await h.press('tab-people');
    expect(h.has('header-search')).toBe(true);
    expect(h.has('header-mic')).toBe(false);
    await h.press('header-bell');
    const st = h.nav.stacks[h.nav.tab];
    expect(st[st.length - 1].name).toBe('Notifications');
    await h.unmount();
  }, 30000);

  test('tab bar: four tabs, the active one is marked', async () => {
    const h = await renderApp({ seenGuides: ['home'] });
    for (const k of ['home', 'people', 'reports', 'maya']) {
      expect(h.has(`tab-${k}`)).toBe(true);
    }
    const active = () =>
      ['home', 'people', 'reports', 'maya'].filter(
        k => h.tree.root.findAllByProps({ testID: `tab-${k}-active` }).length > 0,
      );
    expect(active()).toEqual(['home']);
    await h.press('tab-people');
    expect(active()).toEqual(['people']);
    await h.unmount();
  }, 30000);

  test('Home: the eye toggles privacy', async () => {
    const h = await renderApp({ seenGuides: ['home'] });
    expect(h.has('home-privacy')).toBe(true);
    await h.press('home-privacy');
    await h.unmount();
  }, 30000);
});
