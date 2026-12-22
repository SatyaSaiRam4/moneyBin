/**
 * Real-user audit (first run): Welcome in every language → sign-in form; the "Banks you use" step
 * searches, picks and finishes; nothing shows a raw translation key.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Onboarding } from '../src/screens/onboarding/Onboarding';
import { PrefsProvider } from '../src/state/PrefsContext';
import { SessionProvider } from '../src/state/SessionContext';
import { ToastProvider } from '../src/state/ToastContext';
import { ThemeProvider } from '../src/theme';
import { rawKeys } from '../testUtils/rawKeys';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

type R = ReactTestRenderer.ReactTestRenderer;
const text = (tree: R) =>
  tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
    .join(' ');
const act = (f: () => void) =>
  ReactTestRenderer.act(async () => {
    f();
    jest.advanceTimersByTime(600);
  });
const node = (tree: R, testID: string, prop: 'onPress' | 'onChangeText' = 'onPress') =>
  tree.root.findAll(n => n.props.testID === testID && typeof n.props[prop] === 'function').pop();

async function mount(step: 'welcome' | 'banks', language: 'en' | 'te' | 'hi', onFinish = jest.fn()) {
  let tree!: R;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ onboarded: false, language }}>
        <SessionProvider initialSession={step === 'banks' ? { mode: 'demo' } : null}>
          <ThemeProvider name="dark">
            <ToastProvider>
              <Onboarding initialStep={step} onFinish={onFinish} />
            </ToastProvider>
          </ThemeProvider>
        </SessionProvider>
      </PrefsProvider>,
    );
  });
  await act(() => undefined);
  return tree;
}

test.each(['en', 'te', 'hi'] as const)('Welcome → sign in (%s): no raw keys, back returns', async lang => {
  const tree = await mount('welcome', lang);
  expect(rawKeys(tree)).toEqual([]);
  expect(text(tree).length).toBeGreaterThan(20);
  await act(() => node(tree, 'welcome-begin')!.props.onPress());
  expect(rawKeys(tree)).toEqual([]);
  expect(node(tree, 'onb-back')).toBeTruthy();
  await act(() => node(tree, 'onb-back')!.props.onPress());
  expect(node(tree, 'welcome-begin')).toBeTruthy();
  ReactTestRenderer.act(() => tree.unmount());
});

test('Banks you use: search finds a bank, picking it changes Skip to Continue, Continue finishes', async () => {
  const onFinish = jest.fn();
  const tree = await mount('banks', 'en', onFinish);
  expect(text(tree)).toMatch(/Skip/i);
  await act(() => node(tree, 'bank-search', 'onChangeText')!.props.onChangeText('State Bank'));
  const hit = tree.root.findAll(
    n => typeof n.props.testID === 'string' && n.props.testID.startsWith('bank-') && typeof n.props.onPress === 'function' && /^bank-(?!search|more|chips|empty|hint|results)/.test(n.props.testID),
  )[0];
  expect(hit).toBeTruthy();
  await act(() => hit.props.onPress());
  expect(node(tree, 'banks-skip')).toBeTruthy();
  await act(() => node(tree, 'banks-continue')!.props.onPress());
  await act(() => undefined);
  expect(onFinish).toHaveBeenCalledWith(null);
  ReactTestRenderer.act(() => tree.unmount());
});
