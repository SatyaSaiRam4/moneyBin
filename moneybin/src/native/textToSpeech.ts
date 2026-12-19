/**
 * Maya's voice (Kotlin TextToSpeechModule, Android TextToSpeech, en-IN / te-IN / hi-IN).
 *
 * Fallback: when the module is missing (iOS, tests, an old build) or the phone has no voice for the
 * language, `speak` resolves `{ spoken: false, reason }` immediately and the app just shows the text.
 * It never throws, so a missing voice can never break a Maya turn.
 */
import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import type { Lang } from '../i18n';
import { toSpeakable } from '../maya/numbers';

type NativeTts = {
  isAvailable(): Promise<boolean>;
  init?(): Promise<boolean>;
  voices(): Promise<Record<string, boolean>>;
  speak(
    text: string,
    options: {
      language: string;
      rate?: number;
      pitch?: number;
      voice?: string;
      allowNetwork?: boolean;
      flush?: boolean;
    },
  ): Promise<{ completed: boolean }>;
  voiceList(language: string): Promise<VoiceOption[]>;
  installVoices(): Promise<boolean>;
  stop(): Promise<null>;
  isSpeaking(): Promise<boolean>;
};

export interface VoiceOption {
  name: string;
  quality: 'best' | 'good' | 'basic';
  network: boolean;
  locale: string;
  rank: number;
}

export const TTS_LANG: Record<Lang, string> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
};

export type SpeakResult =
  | { spoken: true; completed: boolean }
  | {
      spoken: false;
      reason: 'unavailable' | 'no-voice' | 'failed' | 'empty';
    };

type Sub = { remove(): void };

function getNative(): NativeTts | undefined {
  return Platform.OS === 'android'
    ? (NativeModules?.TextToSpeechModule as NativeTts | undefined)
    : undefined;
}

export const textToSpeech = {
  /** Start the engine early so the first reply is spoken without delay (never throws). */
  async init(): Promise<boolean> {
    const n = getNative();
    return (await n?.init?.().catch(() => false)) ?? false;
  },

  async isAvailable(): Promise<boolean> {
    const n = getNative();
    return n ? n.isAvailable().catch(() => false) : false;
  },

  /** Which voices are installed: { en: true, te: false, hi: true }. */
  async voices(): Promise<Record<Lang, boolean>> {
    const n = getNative();
    const none = { en: false, te: false, hi: false };
    if (!n) {
      return none;
    }
    try {
      const v = await n.voices();
      return {
        en: !!v['en-IN'],
        te: !!v['te-IN'],
        hi: !!v['hi-IN'],
      };
    } catch {
      return none;
    }
  },

  /** Speak a reply (₹ amounts read as words). Resolves when finished or stopped. Never throws. */
  /** Installed voices for a language, best first (empty when none / no engine). */
  async voiceList(lang: Lang): Promise<VoiceOption[]> {
    const n = getNative();
    try {
      return n ? await n.voiceList(TTS_LANG[lang]) : [];
    } catch {
      return [];
    }
  },

  /** Opens the phone's "install voice data" screen. */
  async installVoices(): Promise<boolean> {
    const n = getNative();
    try {
      return n ? await n.installVoices() : false;
    } catch {
      return false;
    }
  },

  onInterrupted(fn: () => void): Sub {
    return DeviceEventEmitter.addListener('TextToSpeech.state', (e: { state?: string }) => {
      if (e?.state === 'interrupted') {
        fn();
      }
    });
  },

  async speak(
    text: string,
    lang: Lang,
    opts: {
      rate?: number;
      pitch?: number;
      voice?: string;
      allowNetwork?: boolean;
      flush?: boolean;
    } = {},
  ): Promise<SpeakResult> {
    const n = getNative();
    if (!n) {
      return { spoken: false, reason: 'unavailable' };
    }
    const spoken = toSpeakable(text, lang);
    if (!spoken) {
      return { spoken: false, reason: 'empty' };
    }
    try {
      const r = await n.speak(spoken, {
        language: TTS_LANG[lang] ?? 'en-IN',
        rate: opts.rate ?? 0.95,
        pitch: opts.pitch ?? 1.05,
        voice: opts.voice,
        allowNetwork: opts.allowNetwork ?? false,
        flush: opts.flush ?? true,
      });
      return { spoken: true, completed: !!r?.completed };
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'LANG_UNAVAILABLE') {
        return { spoken: false, reason: 'no-voice' };
      }
      if (code === 'UNAVAILABLE') {
        return { spoken: false, reason: 'unavailable' };
      }
      return { spoken: false, reason: 'failed' };
    }
  },

  /** Stop speaking now (barge-in when the mic is tapped). */
  async stop(): Promise<void> {
    await getNative()
      ?.stop()
      .catch(() => null);
  },

  onState(
    fn: (e: { state: 'speaking' | 'idle' | 'interrupted'; id?: string }) => void,
  ): Sub {
    return DeviceEventEmitter.addListener('TextToSpeech.state', fn);
  },
};
