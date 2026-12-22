/** Play prominent disclosure: a plain sheet before the SMS dialog / Notification-access page, with "Not now". */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DisclosureHost } from '../src/components/DisclosureHost';
import { askDisclosure } from '../src/services/disclosure';
import { PrefsProvider } from '../src/state/PrefsContext';
import { ThemeProvider } from '../src/theme';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

async function mount(language: 'en' | 'te' = 'en') {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ onboarded: true, language } as never}>
        <ThemeProvider name="light">
          <DisclosureHost />
        </ThemeProvider>
      </PrefsProvider>,
    );
  });
  const text = () =>
    tree.root
      .findAll(n => (n.type as unknown) === 'Text')
      .map(n => n.props.children)
      .flat(Infinity)
      .filter((c: unknown) => typeof c === 'string')
      .join(' ');
  const press = async (id: string) => {
    const n = tree.root.findAll(x => x.props.testID === id && typeof x.props.onPress === 'function').pop()!;
    await ReactTestRenderer.act(async () => n.props.onPress());
  };
  return { tree, text, press };
}

test('SMS sheet says what is read and saved, and Allow resolves yes', async () => {
  const h = await mount();
  let answer: boolean | undefined;
  await ReactTestRenderer.act(async () => {
    askDisclosure('sms').then(a => (answer = a));
  });
  expect(h.text()).toContain('Read bank SMS?');
  expect(h.text()).toContain('The message text is never uploaded.');
  expect(h.text()).toContain('Not now');
  await h.press('disclosure-allow');
  expect(answer).toBe(true);
});

test('Not now resolves no (the system prompt is never shown)', async () => {
  const h = await mount();
  let answer: boolean | undefined;
  await ReactTestRenderer.act(async () => {
    askDisclosure('access').then(a => (answer = a));
  });
  expect(h.text()).toContain('Read payment alerts?');
  expect(h.text()).toContain('bank alert emails');
  await h.press('disclosure-later');
  expect(answer).toBe(false);
});

test('Telugu sheet', async () => {
  const h = await mount('te');
  await ReactTestRenderer.act(async () => {
    askDisclosure('sms');
  });
  expect(h.text()).toContain('బ్యాంక్ SMS చదవాలా?');
});
