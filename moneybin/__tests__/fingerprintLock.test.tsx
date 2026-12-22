/**
 * Fingerprint unlock: the Settings row for each phone (no sensor / no finger saved / ready), turning it on
 * needs a good scan, the lock screen opens on the fingerprint (success / cancel / lockout → PIN), and the
 * Maya card's "show it's you" rule.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { appLock, type BiometricStatus } from '../src/native/appLock';
import {
  cardNeedsUnlock,
  type CardLockPrefs,
} from '../src/screens/lock/CardLock';
import { fingerprintRowKind } from '../src/screens/settings/FingerprintSetting';
import {
  markUnlocked,
  noteBackground,
  resetLockStateForTests,
  setAppLocked,
  unlockStillValid,
} from '../src/state/lockState';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const READY: BiometricStatus = {
  biometric: 'available',
  biometricClass: 'strong',
  deviceAuth: true,
};
const NO_FINGER: BiometricStatus = {
  biometric: 'none_enrolled',
  biometricClass: 'none',
  deviceAuth: true,
};
const NO_SENSOR: BiometricStatus = {
  biometric: 'unavailable',
  deviceAuth: false,
};

/** A fake system prompt: resolves true, false (cancel) or throws a coded error. */
function promptGives(outcome: 'success' | 'cancel' | 'LOCKOUT' | 'UNAVAILABLE') {
  return jest.spyOn(appLock, 'authenticate').mockImplementation(async () => {
    if (outcome === 'success') {
      return true;
    }
    if (outcome === 'cancel') {
      return false;
    }
    throw Object.assign(new Error(outcome), { code: outcome });
  });
}

afterEach(() => {
  jest.restoreAllMocks();
  resetLockStateForTests();
});

describe('Settings → Privacy & security: fingerprint row', () => {
  test('which row each phone gets', () => {
    expect(fingerprintRowKind(null)).toBe('none');
    expect(fingerprintRowKind(NO_SENSOR)).toBe('none');
    expect(fingerprintRowKind(NO_FINGER)).toBe('setup');
    expect(fingerprintRowKind(READY)).toBe('switch');
  });

  test('no sensor: no fingerprint row at all', async () => {
    jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(NO_SENSOR);
    const h = await renderApp();
    await h.go('settings', 'PrivacyLock');
    expect(h.has('fp-switch')).toBe(false);
    expect(h.has('fp-setup')).toBe(false);
    await h.unmount();
  }, 30000);

  test('no finger saved: a plain row that opens the phone’s fingerprint set-up', async () => {
    jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(NO_FINGER);
    const enrol = jest
      .spyOn(appLock, 'openBiometricEnroll')
      .mockResolvedValue(true);
    const h = await renderApp();
    await h.go('settings', 'PrivacyLock');
    expect(h.text()).toContain('Set up fingerprint in phone settings');
    expect(h.has('fp-switch')).toBe(false);
    await h.press('fp-setup');
    expect(enrol).toHaveBeenCalledTimes(1);
    await h.unmount();
  }, 30000);

  test('turning it on needs a good scan; a cancelled scan leaves it off', async () => {
    jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(READY);
    promptGives('cancel');
    const h = await renderApp({ appLock: false });
    await h.go('settings', 'PrivacyLock');
    expect(h.text()).toContain('Fingerprint unlock');
    const sw = () =>
      h.tree.root.findAll(
        n => n.props.testID === 'fp-switch' && 'value' in n.props,
      )[0];
    expect(sw().props.value).toBe(false);
    await ReactTestRenderer.act(async () => {
      await sw().props.onValueChange(true);
    });
    await h.flush();
    expect(sw().props.value).toBe(false);
    expect(h.text()).toContain('Fingerprint was not checked, so it stays off');

    jest.restoreAllMocks();
    jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(READY);
    promptGives('success');
    await ReactTestRenderer.act(async () => {
      await sw().props.onValueChange(true);
    });
    await h.flush();
    // on, and the app lock with it (phone screen lock is the fallback until a PIN is made)
    expect(sw().props.value).toBe(true);
    expect(h.text()).toContain('Fingerprint unlock is on');
    await h.unmount();
  }, 30000);
});

describe('Lock screen with fingerprint', () => {
  async function coldStart(prefs: Record<string, unknown>) {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <App
          initialSession={{ mode: 'demo' }}
          initialPrefs={{ onboarded: true, appLock: true, pinLength: 4, ...prefs }}
        />,
      );
    });
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(1000);
    });
    const has = (id: string) =>
      tree.root.findAll(n => n.props.testID === id).length > 0;
    const press = async (id: string) => {
      await ReactTestRenderer.act(async () => {
        tree.root.findAll(n => n.props.testID === id && n.props.onPress)[0].props.onPress();
      });
    };
    const text = () =>
      tree.root
        .findAll(n => (n.type as unknown) === 'Text')
        .map(n => n.props.children)
        .flat(Infinity)
        .filter((c: unknown) => typeof c === 'string')
        .join(' | ');
    return { tree, has, press, text };
  }

  test('a good scan opens the app at once', async () => {
    await appLock.setPin('2580');
    jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(READY);
    const auth = promptGives('success');
    const a = await coldStart({ lockBiometric: true });
    expect(auth).toHaveBeenCalledTimes(1);
    expect(a.has('lock-screen')).toBe(false);
    await ReactTestRenderer.act(async () => a.tree.unmount());
  }, 30000);

  test('cancel → the PIN pad; the fingerprint key tries again', async () => {
    await appLock.setPin('2580');
    jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(READY);
    const auth = promptGives('cancel');
    const a = await coldStart({ lockBiometric: true });
    expect(a.has('lock-screen')).toBe(true);
    expect(a.has('pin-5')).toBe(true);
    expect(a.has('pin-bio')).toBe(true);
    await a.press('pin-bio');
    expect(auth).toHaveBeenCalledTimes(2);
    for (const k of ['2', '5', '8', '0']) {
      await a.press(`pin-${k}`);
    }
    expect(a.has('lock-screen')).toBe(false);
    await ReactTestRenderer.act(async () => a.tree.unmount());
  }, 30000);

  test('lockout → the PIN pad with a plain message', async () => {
    await appLock.setPin('2580');
    jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(READY);
    promptGives('LOCKOUT');
    const a = await coldStart({ lockBiometric: true });
    expect(a.has('pin-5')).toBe(true);
    expect(a.text()).toContain('Fingerprint is paused for a while. Type your PIN.');
    await ReactTestRenderer.act(async () => a.tree.unmount());
  }, 30000);

  test('the fingerprint screen has a "Use PIN" link', async () => {
    await appLock.setPin('2580');
    jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(READY);
    // the system prompt stays open (never settles) while the user taps "Use PIN"
    jest.spyOn(appLock, 'authenticate').mockReturnValue(new Promise(() => undefined));
    const a = await coldStart({ lockBiometric: true });
    expect(a.has('lock-fingerprint')).toBe(true);
    expect(a.text()).toContain('Touch the fingerprint sensor');
    expect(a.has('pin-5')).toBe(false);
    await a.press('lock-use-pin');
    expect(a.has('pin-5')).toBe(true);
    await ReactTestRenderer.act(async () => a.tree.unmount());
  }, 30000);

  test('fingerprint-only lock (no PIN): cancel stays on the fingerprint, "Can’t open?" is offered', async () => {
    await appLock.clearPin();
    jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(READY);
    promptGives('cancel');
    const a = await coldStart({ lockBiometric: true });
    expect(a.has('lock-fingerprint')).toBe(true);
    expect(a.has('lock-use-pin')).toBe(false);
    expect(a.text()).toContain('Can’t open?');
    expect(a.text()).toContain('Not opened. Touch the sensor to try again.');
    await ReactTestRenderer.act(async () => a.tree.unmount());
  }, 30000);

  test('fingerprint off in Settings: the PIN pad only, no prompt', async () => {
    await appLock.setPin('2580');
    jest.spyOn(appLock, 'getBiometricStatus').mockResolvedValue(READY);
    const auth = promptGives('success');
    const a = await coldStart({ lockBiometric: false });
    expect(auth).not.toHaveBeenCalled();
    expect(a.has('pin-5')).toBe(true);
    expect(a.has('pin-bio')).toBe(false);
    await ReactTestRenderer.act(async () => a.tree.unmount());
  }, 30000);
});

describe('Maya card respects the app lock', () => {
  const prefs = (p: Partial<CardLockPrefs> = {}): CardLockPrefs => ({
    appLock: true,
    lockBiometric: true,
    lockTimeoutMin: 1,
    pinLength: 4,
    language: 'en',
    ...p,
  });

  test('lock off → never asks', () => {
    expect(cardNeedsUnlock(prefs({ appLock: false }))).toBe(false);
  });

  test('lock on, app never opened in this run → asks', () => {
    expect(cardNeedsUnlock(prefs())).toBe(true);
  });

  test('app open and unlocked → no second check; after the "lock again" time → asks', () => {
    markUnlocked();
    expect(cardNeedsUnlock(prefs())).toBe(false);
    noteBackground(1_000_000);
    expect(unlockStillValid(1, 1_000_000 + 30_000)).toBe(true);
    expect(cardNeedsUnlock(prefs(), 1_000_000 + 30_000)).toBe(false);
    expect(cardNeedsUnlock(prefs(), 1_000_000 + 61_000)).toBe(true);
    // "Right away" always asks once the app is in the background
    expect(cardNeedsUnlock(prefs({ lockTimeoutMin: 0 }), 1_000_000 + 1)).toBe(true);
  });

  test('app lock screen showing → asks', () => {
    markUnlocked();
    setAppLocked(true);
    expect(cardNeedsUnlock(prefs())).toBe(true);
  });
});
