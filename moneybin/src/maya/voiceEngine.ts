/**
 * The voice Maya speaks with, behind one interface so screens never know the engine. Only the local
 * engine exists (Android TextToSpeech, free, on the phone). Any other engine would implement the same
 * interface and be chosen in `getVoiceEngine()`; nothing paid is wired in.
 */
import type { Lang } from '../i18n';
import { textToSpeech, type SpeakResult, type VoiceOption } from '../native/textToSpeech';

export interface SpeakOptions {
  /** per-language voice picked in Settings (a native voice name) */
  voice?: string;
  rate?: number;
  pitch?: number;
  /** allow a network voice (off: financial text never leaves the phone) */
  allowNetwork?: boolean;
  /** append instead of replacing what is being said */
  append?: boolean;
}

export interface VoiceEngine {
  readonly id: string;
  isAvailable(): Promise<boolean>;
  speak(text: string, lang: Lang, opts?: SpeakOptions): Promise<SpeakResult>;
  /** Stop now and drop everything queued. */
  stop(): Promise<void>;
  voices(lang: Lang): Promise<VoiceOption[]>;
  /** Which languages have a usable voice installed. */
  installed(): Promise<Record<Lang, boolean>>;
  /** Open the phone's "install voice data" screen. */
  installVoiceData(): Promise<boolean>;
  onSpeaking(fn: (speaking: boolean) => void): { remove(): void };
  onInterrupted(fn: () => void): { remove(): void };
}

export const localVoiceEngine: VoiceEngine = {
  id: 'android-tts',
  isAvailable: () => textToSpeech.isAvailable(),
  speak: (text, lang, o = {}) =>
    textToSpeech.speak(text, lang, {
      rate: o.rate,
      pitch: o.pitch,
      voice: o.voice,
      allowNetwork: o.allowNetwork,
      flush: !o.append,
    }),
  stop: () => textToSpeech.stop(),
  voices: lang => textToSpeech.voiceList(lang),
  installed: () => textToSpeech.voices(),
  installVoiceData: () => textToSpeech.installVoices(),
  onSpeaking: fn => textToSpeech.onState(e => fn(e.state === 'speaking')),
  onInterrupted: fn => textToSpeech.onInterrupted(fn),
};

let current: VoiceEngine = localVoiceEngine;
export const getVoiceEngine = (): VoiceEngine => current;
/** Tests (and a future engine) swap it here. */
export const setVoiceEngine = (e: VoiceEngine) => {
  current = e;
};
