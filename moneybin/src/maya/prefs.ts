/** Maya's voice settings (stored inside Prefs.maya; every field optional, defaults below). */
import type { Lang } from '../i18n';

export interface MayaPrefs {
  /** Maya's mic button and spoken answers at all */
  enabled: boolean;
  /** read answers out loud */
  speak: boolean;
  /** keep listening after each answer (talk like a phone call) */
  conversation: boolean;
  /** pick the language by listening (Android 13+); otherwise the app language */
  autoLanguage: boolean;
  /** native voice name chosen per language (preview in Settings) */
  voice: Partial<Record<Lang, string>>;
  rate: number;
  pitch: number;
  /** financial text only with voices that work without internet */
  offlineVoiceOnly: boolean;
  /** if the phone has no offline speech pack, allow the online recogniser (Google) */
  onlineListening: boolean;
  /** "Hey Maya" while Maya is open */
  wakeInApp: boolean;
  /** "Say Hey Maya anytime" (foreground service); off until the user agrees */
  wakeSystem: boolean;
  /** seconds of silence before a conversation ends */
  inactivitySec: number;
}

export const DEFAULT_MAYA_PREFS: MayaPrefs = {
  enabled: true,
  speak: true,
  conversation: true,
  autoLanguage: false,
  voice: {},
  rate: 0.95,
  pitch: 1.05,
  offlineVoiceOnly: true,
  onlineListening: false,
  wakeInApp: true,
  wakeSystem: false,
  inactivitySec: 10,
};

export const mayaPrefs = (p?: Partial<MayaPrefs> | null): MayaPrefs => ({
  ...DEFAULT_MAYA_PREFS,
  ...(p ?? {}),
  voice: { ...(p?.voice ?? {}) },
});
