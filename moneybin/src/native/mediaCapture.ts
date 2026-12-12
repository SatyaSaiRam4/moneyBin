/**
 * Receipt photos and voice notes (Kotlin MediaCaptureModule). Every call degrades gracefully when the
 * native module is missing (iOS, jest): `isSupported()` is false and calls reject with UNSUPPORTED.
 *
 * Files live in the app cache (`cache/media/`) and are deleted with `deleteTemp` after upload.
 */
import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import { externalActivity } from './externalActivity';

export type CapturedImage = {
  /** file:// JPEG in app cache: EXIF-rotated, ≤ 1600 px, location stripped */
  uri: string;
  width: number;
  height: number;
  size: number;
};

export type Recording = {
  uri: string;
  durationMs: number;
  size: number;
  mimeType: string;
};

export type MediaErrorCode =
  | 'CANCELLED'
  | 'NO_ACTIVITY'
  | 'NO_CAMERA'
  | 'BUSY'
  | 'PERMISSION_DENIED'
  | 'NOT_RECORDING'
  | 'TOO_SHORT'
  | 'UNSUPPORTED'
  | 'FAILED';

export class MediaError extends Error {
  code: MediaErrorCode;
  constructor(code: MediaErrorCode, message: string) {
    super(message);
    this.name = 'MediaError';
    this.code = code;
  }
}

type NativeMedia = {
  captureReceiptPhoto(): Promise<CapturedImage>;
  pickReceiptImage(): Promise<CapturedImage>;
  startRecording(options: { maxMs: number }): Promise<{ uri: string }>;
  stopRecording(): Promise<Recording>;
  cancelRecording(): Promise<null>;
  playAudio(uri: string): Promise<{ durationMs: number }>;
  stopAudio(): Promise<null>;
  deleteTemp(uri: string): Promise<boolean>;
};

const native: NativeMedia | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.MediaCaptureModule as NativeMedia | undefined)
    : undefined;

const KNOWN: MediaErrorCode[] = [
  'CANCELLED',
  'NO_ACTIVITY',
  'NO_CAMERA',
  'BUSY',
  'PERMISSION_DENIED',
  'NOT_RECORDING',
  'TOO_SHORT',
];

function wrap(e: unknown): MediaError {
  const code = (e as { code?: string })?.code as MediaErrorCode;
  return new MediaError(
    KNOWN.includes(code) ? code : 'FAILED',
    (e as Error)?.message || 'Something went wrong',
  );
}

function need(): NativeMedia {
  if (!native) {
    throw new MediaError('UNSUPPORTED', 'Not available on this device');
  }
  return native;
}

export const EVENTS = {
  amplitude: 'MediaCapture.amplitude',
  autoStopped: 'MediaCapture.autoStopped',
  progress: 'MediaCapture.playbackProgress',
  ended: 'MediaCapture.playbackEnded',
} as const;

type Sub = { remove(): void };

// ---- simulated playback for demo voice notes (demo://) ----
let demoTimer: ReturnType<typeof setInterval> | null = null;
function stopDemo(emitEnd: boolean) {
  if (demoTimer) {
    clearInterval(demoTimer);
    demoTimer = null;
    if (emitEnd) {
      DeviceEventEmitter.emit(EVENTS.ended, {});
    }
  }
}

export const mediaCapture = {
  isSupported(): boolean {
    return !!native;
  },

  /** Opens the camera app. Resolves null if the user backs out. */
  async captureReceiptPhoto(): Promise<CapturedImage | null> {
    const n = need();
    try {
      return await externalActivity.run(() => n.captureReceiptPhoto());
    } catch (e) {
      const err = wrap(e);
      if (err.code === 'CANCELLED') {
        return null;
      }
      throw err;
    }
  },

  /** Opens the Android photo picker. Resolves null if cancelled. */
  async pickReceiptImage(): Promise<CapturedImage | null> {
    const n = need();
    try {
      return await externalActivity.run(() => n.pickReceiptImage());
    } catch (e) {
      const err = wrap(e);
      if (err.code === 'CANCELLED') {
        return null;
      }
      throw err;
    }
  },

  async startRecording(maxMs = 60_000): Promise<void> {
    const n = need();
    try {
      // the permission dialog may background the app briefly
      await externalActivity.run(() => n.startRecording({ maxMs }));
    } catch (e) {
      throw wrap(e);
    }
  },

  async stopRecording(): Promise<Recording> {
    try {
      return await need().stopRecording();
    } catch (e) {
      throw wrap(e);
    }
  },

  async cancelRecording(): Promise<void> {
    if (native) {
      await native.cancelRecording().catch(() => null);
    }
  },

  /** Plays a file:// or https:// URI; demo:// URIs simulate progress over `demoDurationMs`. */
  async playAudio(uri: string, demoDurationMs = 5000): Promise<number> {
    stopDemo(false);
    if (uri.startsWith('demo:') || !native) {
      if (!uri.startsWith('demo:')) {
        throw new MediaError('UNSUPPORTED', 'Not available on this device');
      }
      const started = Date.now();
      demoTimer = setInterval(() => {
        const pos = Math.min(Date.now() - started, demoDurationMs);
        DeviceEventEmitter.emit(EVENTS.progress, {
          positionMs: pos,
          durationMs: demoDurationMs,
        });
        if (pos >= demoDurationMs) {
          stopDemo(true);
        }
      }, 100);
      return demoDurationMs;
    }
    try {
      return (await native.playAudio(uri)).durationMs;
    } catch (e) {
      throw wrap(e);
    }
  },

  async stopAudio(): Promise<void> {
    stopDemo(true);
    if (native) {
      await native.stopAudio().catch(() => null);
    }
  },

  /** Delete a temp file we created (only inside the app's media cache). */
  async deleteTemp(uri: string | null | undefined): Promise<void> {
    if (native && uri && uri.startsWith('file:')) {
      await native.deleteTemp(uri).catch(() => false);
    }
  },

  onAmplitude(fn: (e: { level: number; elapsedMs: number }) => void): Sub {
    return DeviceEventEmitter.addListener(EVENTS.amplitude, fn);
  },
  onAutoStopped(fn: (r: Recording) => void): Sub {
    return DeviceEventEmitter.addListener(EVENTS.autoStopped, fn);
  },
  onProgress(fn: (e: { positionMs: number; durationMs: number }) => void): Sub {
    return DeviceEventEmitter.addListener(EVENTS.progress, fn);
  },
  onEnded(fn: () => void): Sub {
    return DeviceEventEmitter.addListener(EVENTS.ended, fn);
  },
};

/** mm:ss for a duration in ms. */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
