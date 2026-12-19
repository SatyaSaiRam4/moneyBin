/**
 * "Dictate note" (C06) via Android SpeechRecognizer (Kotlin SpeechToTextModule), offline preferred.
 *
 * Dictation is separate from recording a voice note: Android can't transcribe a saved file, and
 * running SpeechRecognizer alongside MediaRecorder (two mic clients) is unreliable across phones.
 */
import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import type { Lang } from '../i18n';
import { externalActivity } from './externalActivity';

export type SpeechErrorCode =
  | 'UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'NO_MATCH'
  | 'BUSY'
  | 'CANCELLED'
  | 'NO_ACTIVITY'
  | 'PERMISSION_BLOCKED'
  | 'LANG_UNAVAILABLE'
  | 'NETWORK'
  | 'FAILED';

export class SpeechError extends Error {
  code: SpeechErrorCode;
  constructor(code: SpeechErrorCode, message: string) {
    super(message);
    this.name = 'SpeechError';
    this.code = code;
  }
}

type NativeSpeech = {
  isAvailable(): Promise<boolean>;
  start(options: {
    language: string;
    preferOffline?: boolean;
    silenceMs?: number;
  }): Promise<{ transcript: string }>;
  stop(): Promise<null>;
  cancel(): Promise<null>;
};

const native: NativeSpeech | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.SpeechToTextModule as NativeSpeech | undefined)
    : undefined;

export const SPEECH_LANG: Record<Lang, string> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
};

const KNOWN: SpeechErrorCode[] = [
  'UNAVAILABLE',
  'PERMISSION_DENIED',
  'NO_MATCH',
  'BUSY',
  'CANCELLED',
  'NO_ACTIVITY',
  'PERMISSION_BLOCKED',
  'LANG_UNAVAILABLE',
  'NETWORK',
];

/** Recognizer state for the "Microphone is on" indicator. */
export type MicState = 'ready' | 'speech-start' | 'speech-end' | 'idle';

type Sub = { remove(): void };

export const speechToText = {
  async isAvailable(): Promise<boolean> {
    if (!native) {
      return false;
    }
    return native.isAvailable().catch(() => false);
  },

  /**
   * Listen once and resolve the final transcript. Ends by itself after a short silence.
   * Offline is preferred; the native side retries online when the offline language pack is missing.
   */
  async dictate(
    lang: Lang,
    opts: { preferOffline?: boolean; silenceMs?: number } = {},
  ): Promise<string> {
    if (!native) {
      throw new SpeechError('UNAVAILABLE', 'Speech recognition unavailable');
    }
    try {
      const r = await externalActivity.run(() =>
        native.start({
          language: SPEECH_LANG[lang] ?? 'en-IN',
          preferOffline: opts.preferOffline ?? true,
          silenceMs: opts.silenceMs ?? 1500,
        }),
      );
      return r.transcript.trim();
    } catch (e) {
      const code = (e as { code?: string })?.code as SpeechErrorCode;
      throw new SpeechError(
        KNOWN.includes(code) ? code : 'FAILED',
        (e as Error)?.message || 'Speech recognition failed',
      );
    }
  },

  async stop(): Promise<void> {
    await native?.stop().catch(() => null);
  },

  async cancel(): Promise<void> {
    await native?.cancel().catch(() => null);
  },

  onPartial(fn: (e: { text: string }) => void): Sub {
    return DeviceEventEmitter.addListener('SpeechToText.partial', fn);
  },
  onLevel(fn: (e: { level: number }) => void): Sub {
    return DeviceEventEmitter.addListener('SpeechToText.level', fn);
  },
  onState(fn: (e: { state: MicState }) => void): Sub {
    return DeviceEventEmitter.addListener('SpeechToText.state', fn);
  },
};
