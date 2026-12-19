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
  | 'INTERRUPTED'
  | 'FAILED';

export interface SpeechResult {
  text: string;
  confidence?: number;
  alternatives: string[];
}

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
  prepare?(): Promise<boolean>;
  start(options: {
    language: string;
    mode?: 'offline' | 'auto' | 'online';
    preferOffline?: boolean;
    silenceMs?: number;
    noSpeechMs?: number;
    autoDetect?: boolean;
  }): Promise<{
    transcript: string;
    confidence?: number;
    alternatives?: string[];
  }>;
  audioRoute(): Promise<{ headset: boolean; bluetooth: boolean }>;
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
  'INTERRUPTED',
];

/** Recognizer state for the "Microphone is on" indicator. */
export type MicState = 'ready' | 'speech-start' | 'speech-end' | 'idle';

type Sub = { remove(): void };

export const speechToText = {
  /** Create the phone's recogniser ahead of the first tap (never throws; false when not possible). */
  async prepare(): Promise<boolean> {
    return (await native?.prepare?.().catch(() => false)) ?? false;
  },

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
    return (await this.listen(lang, { silenceMs: opts.silenceMs })).text;
  },

  /** Headset / Bluetooth connected? (hands-free barge-in is only ever considered then) */
  async audioRoute(): Promise<{ headset: boolean; bluetooth: boolean }> {
    return (
      (await native?.audioRoute().catch(() => null)) ?? {
        headset: false,
        bluetooth: false,
      }
    );
  },

  /**
   * One listening turn: {text, confidence (undefined when the engine gives none), alternatives[]}.
   * mode 'offline' = on the phone only (default); 'auto' = phone first, online pack as a fallback the
   * user agreed to. Ends by itself after a short silence or ~8 s of nothing.
   */
  async listen(
    lang: Lang,
    opts: {
      mode?: 'offline' | 'auto' | 'online';
      silenceMs?: number;
      noSpeechMs?: number;
      autoDetect?: boolean;
    } = {},
  ): Promise<SpeechResult> {
    if (!native) {
      throw new SpeechError('UNAVAILABLE', 'Speech recognition unavailable');
    }
    try {
      const r = await externalActivity.run(() =>
        native.start({
          language: SPEECH_LANG[lang] ?? 'en-IN',
          mode: opts.mode ?? 'offline',
          silenceMs: opts.silenceMs ?? 1300,
          noSpeechMs: opts.noSpeechMs ?? 8000,
          autoDetect: opts.autoDetect ?? false,
        }),
      );
      return {
        text: r.transcript.trim(),
        confidence:
          typeof r.confidence === 'number' && r.confidence >= 0
            ? r.confidence
            : undefined,
        alternatives: r.alternatives ?? [],
      };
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
