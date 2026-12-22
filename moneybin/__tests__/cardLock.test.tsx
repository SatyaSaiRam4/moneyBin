/** The Maya card on a payment notification asks "show it's you" first when the app lock is on. */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { appLock } from '../src/native/appLock';
import { secureStore } from '../src/native/secureStore';
import { LockedQuickMaya } from '../src/screens/lock/CardLock';

const mockClose = jest.fn(async () => undefined);
jest.mock('../src/native/quickPay', () => ({
  quickPay: { closeCard: () => mockClose() },
}));
jest.mock('../src/quickpay/QuickMaya', () => {
  const R = require('react');
  const { Text: T } = require('react-native');
  return { QuickMaya: () => R.createElement(T, { testID: 'maya-card' }, 'Maya card') };
});

const READY = { biometric: 'available' as const, deviceAuth: true };

async function render() {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<LockedQuickMaya />);
  });
  await ReactTestRenderer.act(async () => undefined);
  const has = (id: string) => tree.root.findAll(n => n.props.testID === id).length > 0;
  const press = async (id: string) => {
    await ReactTestRenderer.act(async () => {
      await tree.root.findAll(n => n.props.testID === id && n.props.onPress)[0].props.onPress();
    });
  };
  return { tree, has, press };
}

afterEach(() => jest.restoreAllMocks());

test('lock off: the Maya card shows straight away', async () => {
  await secureStore.setItem('mt.prefs.v1', JSON.stringify({ appLock: false }));
  const auth = jest.spyOn(appLock, 'authenticate');
  const c = await render();
  expect(c.has('maya-card')).toBe(true);
  expect(auth).not.toHaveBeenCalled();
});

test('lock on: fingerprint first, then the card', async () => {
  await secureStore.setItem('mt.prefs.v1', JSON.stringify({ appLock: true }));
  jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(READY);
  jest.spyOn(appLock, 'hasPin').mockResolvedValue(true);
  const auth = jest.spyOn(appLock, 'authenticate').mockResolvedValue(true);
  const c = await render();
  expect(auth).toHaveBeenCalledTimes(1);
  expect(c.has('maya-card')).toBe(true);
});

test('lock on, prompt cancelled: no payment shown; "Use PIN" opens it; Close closes', async () => {
  await secureStore.setItem('mt.prefs.v1', JSON.stringify({ appLock: true, pinLength: 4 }));
  jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(READY);
  jest.spyOn(appLock, 'hasPin').mockResolvedValue(true);
  jest.spyOn(appLock, 'authenticate').mockResolvedValue(false);
  jest
    .spyOn(appLock, 'verifyPin')
    .mockImplementation(async pin => ({ ok: pin === '2580', lockedForMs: 0, failures: 0 }));
  const c = await render();
  expect(c.has('card-lock')).toBe(true);
  expect(c.has('maya-card')).toBe(false);
  await c.press('card-lock-close');
  expect(mockClose).toHaveBeenCalled();
  await c.press('card-lock-use-pin');
  for (const k of ['2', '5', '8', '0']) {
    await c.press(`pin-${k}`);
  }
  expect(c.has('maya-card')).toBe(true);
});
