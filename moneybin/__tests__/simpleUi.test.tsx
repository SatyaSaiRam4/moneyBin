/**
 * Simple UI building blocks (see DESIGN_SIMPLE.md): big buttons, tiles, step header/buttons,
 * plain empty states, "More options", success panel, and the "How does this work?" guide that
 * opens by itself once and is remembered on the phone.
 */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {
  ActionTile,
  BigActionButton,
  HowItWorks,
  MoreOptions,
  PlainEmptyState,
  StepButtons,
  StepHeader,
  SuccessPanel,
  TileGrid,
} from '../src/components';
import { secureStore } from '../src/native/secureStore';
import { PrefsProvider, usePrefs } from '../src/state/PrefsContext';
import { ThemeProvider } from '../src/theme';
import { MIN_TOUCH, BIG_TOUCH, type } from '../src/theme/tokens';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

type R = ReactTestRenderer.ReactTestRenderer;

function allText(r: R): string {
  return r.root
    .findAllByType(Text)
    .map(n => {
      const c = n.props.children;
      return Array.isArray(c) ? c.join('') : String(c ?? '');
    })
    .join(' | ');
}

/** The pressable host node with this testID. */
function byId(r: R, id: string) {
  const n = r.root
    .findAllByProps({ testID: id })
    .find(x => typeof x.props.onPress === 'function' && x.props.accessibilityRole);
  if (!n) {
    throw new Error(`no pressable ${id}`);
  }
  return n;
}

async function press(r: R, id: string) {
  await ReactTestRenderer.act(async () => {
    byId(r, id).props.onPress();
  });
}

async function render(el: React.ReactElement, initial?: object): Promise<R> {
  let r!: R;
  await ReactTestRenderer.act(async () => {
    r = ReactTestRenderer.create(
      <ThemeProvider name="dark">
        <PrefsProvider initial={initial as never}>{el}</PrefsProvider>
      </ThemeProvider>,
    );
  });
  return r;
}

const GUIDE = {
  key: 'demo',
  autoOpen: true,
  steps: [
    { glyph: '1️⃣', text: 'First you tap the big button.' },
    { glyph: '2️⃣', text: 'Then you type the amount.' },
    { glyph: '3️⃣', text: 'Then you save it.' },
  ],
};

let seenProbe: string[] = [];
function SeenProbe() {
  seenProbe = usePrefs().prefs.seenGuides;
  return null;
}

describe('simple UI sizes', () => {
  test('touch targets and text are big enough for everyone', () => {
    expect(MIN_TOUCH).toBeGreaterThanOrEqual(56);
    expect(BIG_TOUCH).toBeGreaterThanOrEqual(64);
    expect(type.body.fontSize).toBeGreaterThanOrEqual(17);
    expect(type.button.fontSize).toBeGreaterThanOrEqual(18);
  });
});

describe('BigActionButton', () => {
  test('shows icon + words, reads label and hint, and presses', async () => {
    const onPress = jest.fn();
    const r = await render(
      <BigActionButton label="Add a payment" glyph="✍️" hint="Money you paid or got" onPress={onPress} testID="b" />,
    );
    expect(allText(r)).toContain('Add a payment');
    expect(allText(r)).toContain('Money you paid or got');
    const b = byId(r, 'b');
    expect(b.props.accessibilityRole).toBe('button');
    expect(b.props.accessibilityLabel).toBe('Add a payment. Money you paid or got');
    await press(r, 'b');
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('disabled button cannot be pressed and says so', async () => {
    const r = await render(<BigActionButton label="Save" onPress={jest.fn()} disabled testID="b" />);
    const b = r.root.findAllByProps({ testID: 'b' }).find(x => x.props.accessibilityRole)!;
    expect(b.props.accessibilityState).toEqual({ disabled: true, busy: false });
    expect(b.props.onPress).toBeUndefined();
  });
});

describe('ActionTile / TileGrid', () => {
  test('tiles show a picture, a title and a sentence', async () => {
    const onPress = jest.fn();
    const r = await render(
      <TileGrid>
        <ActionTile glyph="🛒" title="Add payment" subtitle="Write down money in or out" onPress={onPress} testID="t1" />
        <ActionTile glyph="📊" title="Where did my money go?" onPress={() => undefined} testID="t2" />
      </TileGrid>,
    );
    const text = allText(r);
    expect(text).toContain('Add payment');
    expect(text).toContain('Where did my money go?');
    expect(byId(r, 't1').props.accessibilityLabel).toBe('Add payment. Write down money in or out');
    await press(r, 't1');
    expect(onPress).toHaveBeenCalled();
  });
});

describe('StepHeader / StepButtons', () => {
  test('says "Step 1 of 3" and has big Back + Next', async () => {
    const back = jest.fn();
    const next = jest.fn();
    const r = await render(
      <>
        <StepHeader step={1} total={3} title="How much money?" />
        <StepButtons onBack={back} onNext={next} nextTestID="next" />
      </>,
    );
    const text = allText(r);
    expect(text).toContain('Step 1 of 3');
    expect(text).toContain('How much money?');
    expect(text).toContain('Next');
    expect(text).toContain('Back');
    await press(r, 'next');
    expect(next).toHaveBeenCalled();
  });

  test('Next can be switched off until the step is filled in', async () => {
    const next = jest.fn();
    const r = await render(<StepButtons onNext={next} nextDisabled nextTestID="next" />);
    const n = r.root.findAllByProps({ testID: 'next' }).find(x => x.props.accessibilityRole)!;
    expect(n.props.accessibilityState.disabled).toBe(true);
    expect(n.props.onPress).toBeUndefined();
  });
});

describe('PlainEmptyState / MoreOptions / SuccessPanel', () => {
  test('empty state tells what to do and has a big button', async () => {
    const add = jest.fn();
    const r = await render(
      <PlainEmptyState
        title="No payments yet"
        body="Tap below to add your first one."
        actionLabel="Add a payment"
        onAction={add}
      />,
    );
    expect(allText(r)).toContain('No payments yet');
    expect(allText(r)).toContain('Tap below to add your first one.');
    await ReactTestRenderer.act(async () => {
      r.root
        .findAll(n => n.props.accessibilityLabel === 'Add a payment' && typeof n.props.onPress === 'function')[0]
        .props.onPress();
    });
    expect(add).toHaveBeenCalled();
  });

  test('"More options" hides rare things until tapped (nothing removed)', async () => {
    const r = await render(
      <MoreOptions label="More options" testID="more">
        <Text>Rare setting</Text>
      </MoreOptions>,
    );
    expect(allText(r)).not.toContain('Rare setting');
    expect(byId(r, 'more').props.accessibilityState).toEqual({ expanded: false });
    await press(r, 'more');
    expect(allText(r)).toContain('Rare setting');
    expect(byId(r, 'more').props.accessibilityState).toEqual({ expanded: true });
  });

  test('"More options" opens by itself when asked', async () => {
    const r = await render(
      <MoreOptions label="More options" initiallyOpen>
        <Text>Brand</Text>
      </MoreOptions>,
    );
    expect(allText(r)).toContain('Brand');
  });

  test('success panel says what happened in one sentence', async () => {
    const r = await render(<SuccessPanel title="Saved" sentence="You paid ₹500 to Ravi." />);
    expect(allText(r)).toContain('Saved');
    expect(allText(r)).toContain('You paid ₹500 to Ravi.');
  });
});

describe('"How does this work?" guide', () => {
  beforeEach(async () => {
    await secureStore.removeItem('mt.prefs.v1');
  });

  test('opens by itself on the first visit, is remembered, and can be reopened', async () => {
    // First visit (prefs loaded from the phone): opens by itself.
    let r = await render(
      <>
        <HowItWorks guide={GUIDE} />
        <SeenProbe />
      </>,
    );
    expect(allText(r)).toContain('First you tap the big button.');
    expect(allText(r)).toContain('Got it');
    expect(seenProbe).toEqual([]);

    await press(r, 'guide-got-it');
    expect(allText(r)).not.toContain('First you tap the big button.');
    expect(seenProbe).toEqual(['demo']);
    const saved = JSON.parse((await secureStore.getItem('mt.prefs.v1')) ?? '{}');
    expect(saved.seenGuides).toEqual(['demo']);
    r.unmount();

    // Next visit (app restarted): does not open by itself.
    r = await render(
      <>
        <HowItWorks guide={GUIDE} />
        <SeenProbe />
      </>,
    );
    expect(allText(r)).not.toContain('First you tap the big button.');
    expect(allText(r)).toContain('How does this work?');

    // …but the button always opens it again, and closing does not add it twice.
    await press(r, 'guide-open-demo');
    expect(allText(r)).toContain('First you tap the big button.');
    await press(r, 'guide-got-it');
    expect(allText(r)).not.toContain('First you tap the big button.');
    expect(seenProbe).toEqual(['demo']);
  });

  test('a guide without autoOpen stays closed until asked', async () => {
    const r = await render(<HowItWorks guide={{ ...GUIDE, key: 'quiet', autoOpen: false }} />);
    expect(allText(r)).not.toContain('First you tap the big button.');
    await press(r, 'guide-open-quiet');
    expect(allText(r)).toContain('First you tap the big button.');
  });

  test('another guide is still shown after one was seen', async () => {
    const r = await render(<HowItWorks guide={{ ...GUIDE, key: 'other' }} />, {
      seenGuides: ['demo'],
    });
    expect(allText(r)).toContain('First you tap the big button.');
  });
});
