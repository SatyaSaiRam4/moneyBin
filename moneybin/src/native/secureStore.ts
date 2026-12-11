import { NativeModules } from 'react-native';

type NativeSecureStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const native: NativeSecureStore | undefined =
  NativeModules?.SecureStoreModule as NativeSecureStore | undefined;

// Fallback for platforms without the native module (iOS for now, jest).
// Not persistent and not encrypted.
const memory = new Map<string, string>();

export const secureStore = {
  async getItem(key: string): Promise<string | null> {
    if (!native) return memory.get(key) ?? null;
    return (await native.getItem(key)) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    if (!native) {
      memory.set(key, value);
      return;
    }
    await native.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    if (!native) {
      memory.delete(key);
      return;
    }
    await native.removeItem(key);
  },
};
