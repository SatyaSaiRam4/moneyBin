import type { MayaCaptureState } from '../api/mayaTypes';
import { captureSources } from '../native/captureSources';

/**
 * What the phone knows about its tracking sources, for Maya ("Is email tracking on?"). Flags and a time only: never
 * message, notification or email text. `undefined` when the phone cannot tell (no native module).
 */
export async function currentCaptureState(): Promise<MayaCaptureState | undefined> {
  if (!captureSources.isSupported()) {
    return undefined;
  }
  try {
    const s = await captureSources.status();
    const one = (x: (typeof s)['sms']) => ({
      permitted: x.permitted,
      enabled: x.enabled,
      last_capture_at: x.lastCaptureAt,
    });
    return { sms: one(s.sms), payments: one(s.payments), email: one(s.email) };
  } catch {
    return undefined;
  }
}
