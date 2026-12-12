import { NativeModules, Platform } from 'react-native';
import { externalActivity } from './externalActivity';

export type PickedContact = { name: string; phone: string };

type NativeContactPicker = { pick(): Promise<PickedContact> };

const native: NativeContactPicker | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.ContactPickerModule as NativeContactPicker | undefined)
    : undefined;

/** Normalise an Indian phone number for display/storage: "+91 98765 43210" → "9876543210". */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^0-9+]/g, '');
  const plain = digits
    .replace(/^\+?91(?=\d{10}$)/, '')
    .replace(/^0(?=\d{10}$)/, '');
  return plain.replace(/\+/g, '');
}

/**
 * One contact via the system picker. Only the chosen name + number come back; the address
 * book is never read or uploaded.
 */
export const contactPicker = {
  isSupported(): boolean {
    return !!native;
  },
  async pick(): Promise<PickedContact | null> {
    if (!native) {
      return null;
    }
    try {
      const c = await externalActivity.run(() => native.pick());
      return { name: c.name.trim(), phone: normalizePhone(c.phone) };
    } catch (e) {
      if ((e as { code?: string }).code === 'CANCELLED') {
        return null;
      }
      throw e;
    }
  },
};
