import { NativeModules, Platform } from 'react-native';
import { externalActivity } from './externalActivity';
import { secureStore } from './secureStore';

export type BiometricStatus = {
  /** Fingerprint/face availability. */
  biometric: 'available' | 'none_enrolled' | 'unavailable';
  /** Class 3 (strong, most fingerprints) or class 2 (weak, some face unlocks). Older builds omit it. */
  biometricClass?: 'strong' | 'weak' | 'none';
  /** True if biometric OR the device screen lock can be used. */
  deviceAuth: boolean;
};

/** Outcome of one fingerprint prompt, without throwing. */
export type AuthResult =
  | 'success'
  | 'cancelled'
  | 'lockout'
  | 'unavailable'
  | 'error';

export type PinCheck = { ok: boolean; lockedForMs: number; failures: number };

export type AppLockErrorCode =
  | 'CANCELLED'
  | 'LOCKOUT'
  | 'UNAVAILABLE'
  | 'NO_ACTIVITY'
  | 'FAILED';

type NativeAppLock = {
  getBiometricStatus(): Promise<BiometricStatus>;
  authenticate(title: string, subtitle: string | null): Promise<boolean>;
  hasPin(): Promise<boolean>;
  setPin(pin: string): Promise<void>;
  clearPin(): Promise<void>;
  verifyPin(pin: string): Promise<PinCheck>;
  setSecureWindow(enabled: boolean): Promise<void>;
  openBiometricEnroll?(): Promise<boolean>;
};

const native: NativeAppLock | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.AppLockModule as NativeAppLock | undefined)
    : undefined;

// JS fallback (iOS / jest): salted hash in the secure store. Not as strong as the
// native PBKDF2 path, but keeps the feature testable.
const FALLBACK_KEY = 'mt.applock.pin';
const fallbackState = { failures: 0, until: 0 };

function fnv(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let r = 0; r < 2000; r++) {
    for (let i = 0; i < s.length; i++) {
      h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0;
      h2 = Math.imul(h2 ^ (h1 & 0xff), 2246822519) >>> 0;
    }
  }
  return h1.toString(16) + h2.toString(16);
}

export function lockoutMs(failures: number): number {
  if (failures < 5) {
    return 0;
  }
  return Math.min(30000 * 2 ** Math.min(failures - 5, 5), 15 * 60000);
}

export const isValidPin = (pin: string) => /^[0-9]{4,6}$/.test(pin);

export const appLock = {
  isNative(): boolean {
    return !!native;
  },

  async getBiometricStatus(): Promise<BiometricStatus> {
    if (!native) {
      return { biometric: 'unavailable', deviceAuth: false };
    }
    try {
      return await native.getBiometricStatus();
    } catch {
      return { biometric: 'unavailable', deviceAuth: false };
    }
  },

  /** System biometric prompt with device-credential fallback. Resolves false on cancel. */
  async authenticate(title: string, subtitle?: string): Promise<boolean> {
    if (!native) {
      return false;
    }
    try {
      return await externalActivity.run(() =>
        native.authenticate(title, subtitle ?? null),
      );
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'CANCELLED') {
        return false;
      }
      throw e;
    }
  },

  /**
   * Same prompt as authenticate(), but every outcome is a value: the lock screen switches to the PIN on
   * cancel / lockout and shows a plain message, instead of handling exceptions.
   */
  async authenticateResult(
    title: string,
    subtitle?: string,
  ): Promise<AuthResult> {
    try {
      return (await appLock.authenticate(title, subtitle))
        ? 'success'
        : 'cancelled';
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'LOCKOUT') {
        return 'lockout';
      }
      if (code === 'UNAVAILABLE') {
        return 'unavailable';
      }
      return 'error';
    }
  },

  /** Phone settings → add a fingerprint (Android 11+: the enrol screen; older: security settings). */
  async openBiometricEnroll(): Promise<boolean> {
    if (!native?.openBiometricEnroll) {
      return false;
    }
    return native.openBiometricEnroll().catch(() => false);
  },

  async hasPin(): Promise<boolean> {
    if (native) {
      return native.hasPin();
    }
    return (await secureStore.getItem(FALLBACK_KEY)) != null;
  },

  async setPin(pin: string): Promise<void> {
    if (!isValidPin(pin)) {
      throw new Error('PIN must be 4 to 6 digits');
    }
    if (native) {
      return native.setPin(pin);
    }
    const salt = Math.random().toString(36).slice(2, 12);
    fallbackState.failures = 0;
    fallbackState.until = 0;
    await secureStore.setItem(FALLBACK_KEY, `${salt}$${fnv(salt + pin)}`);
  },

  async clearPin(): Promise<void> {
    if (native) {
      return native.clearPin();
    }
    await secureStore.removeItem(FALLBACK_KEY);
  },

  async verifyPin(pin: string): Promise<PinCheck> {
    if (native) {
      return native.verifyPin(pin);
    }
    const now = Date.now();
    if (fallbackState.until > now) {
      return {
        ok: false,
        lockedForMs: fallbackState.until - now,
        failures: fallbackState.failures,
      };
    }
    const stored = await secureStore.getItem(FALLBACK_KEY);
    const [salt, hash] = (stored ?? '').split('$');
    const ok = !!stored && fnv(salt + pin) === hash;
    if (ok) {
      fallbackState.failures = 0;
      fallbackState.until = 0;
      return { ok, lockedForMs: 0, failures: 0 };
    }
    fallbackState.failures += 1;
    const wait = lockoutMs(fallbackState.failures);
    fallbackState.until = wait ? now + wait : 0;
    return { ok, lockedForMs: wait, failures: fallbackState.failures };
  },

  /** FLAG_SECURE: hide content in recents and block screenshots. */
  async setSecureWindow(enabled: boolean): Promise<void> {
    if (!native) {
      return;
    }
    await native.setSecureWindow(enabled).catch(() => undefined);
  },
};
