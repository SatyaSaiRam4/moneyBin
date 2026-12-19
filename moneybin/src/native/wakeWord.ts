/**
 * "Say Hey Maya anytime" (Kotlin WakeWordModule + WakeWordService). Free, on the phone (Vosk), off by
 * default. The service must be started while the app is visible (Android 14/15 rule).
 */
import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

export interface WakeStatus {
  supported: boolean;
  engine: string;
  enabled: boolean;
  running: boolean;
  held: boolean;
  modelInstalled: boolean;
  modelMb: number;
  quietEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  lastError: string;
}

type NativeWake = {
  status(): Promise<Omit<WakeStatus, 'supported'>>;
  downloadModel(): Promise<boolean>;
  deleteModel(): Promise<null>;
  enable(): Promise<boolean>;
  disable(): Promise<null>;
  configure(o: {
    quietEnabled?: boolean;
    quietStart?: string;
    quietEnd?: string;
  }): Promise<null>;
  hold(on: boolean): Promise<null>;
};

const native = (): NativeWake | undefined =>
  Platform.OS === 'android'
    ? (NativeModules?.WakeWordModule as NativeWake | undefined)
    : undefined;

type Sub = { remove(): void };

export const wakeWord = {
  supported: () => !!native(),
  async status(): Promise<WakeStatus> {
    const n = native();
    const off: WakeStatus = {
      supported: false,
      engine: 'none',
      enabled: false,
      running: false,
      held: false,
      modelInstalled: false,
      modelMb: 0,
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '07:00',
      lastError: '',
    };
    if (!n) {
      return off;
    }
    try {
      return { ...(await n.status()), supported: true };
    } catch {
      return off;
    }
  },
  downloadModel: () => native()?.downloadModel() ?? Promise.reject({ code: 'UNAVAILABLE' }),
  /** Throws {code: PERMISSION_DENIED | MODEL_MISSING | START_REFUSED}. */
  enable: () => native()?.enable() ?? Promise.reject({ code: 'UNAVAILABLE' }),
  async disable() {
    await native()?.disable().catch(() => null);
  },
  async deleteModel() {
    await native()?.deleteModel().catch(() => null);
  },
  async configure(o: Parameters<NativeWake['configure']>[0]) {
    await native()?.configure(o).catch(() => null);
  },
  /** Free the microphone for the recogniser (true) or give it back to the listener (false). */
  async hold(on: boolean) {
    await native()?.hold(on).catch(() => null);
  },
  onDetected(fn: () => void): Sub {
    return DeviceEventEmitter.addListener('WakeWord.detected', fn);
  },
  onProgress(fn: (e: { percent: number }) => void): Sub {
    return DeviceEventEmitter.addListener('WakeWord.progress', fn);
  },
};

/** The open Maya screen registers here so a wake detection reaches it directly. */
let wakeHandler: (() => void) | null = null;
export const mayaBus = {
  setWakeHandler(fn: (() => void) | null) {
    wakeHandler = fn;
  },
  /** true when an open Maya screen took it */
  wake(): boolean {
    if (wakeHandler) {
      wakeHandler();
      return true;
    }
    return false;
  },
};
