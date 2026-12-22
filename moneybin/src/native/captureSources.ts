import { NativeModules, Platform } from 'react-native';

/** Which automatic tracking sources exist. `payments` = payment / banking app notifications. */
export type CaptureSourceKind = 'sms' | 'payments' | 'email';

export type SourceState = {
  /** The phone's permission (SMS / notification access) is granted. */
  permitted: boolean;
  /** The user has this source switched on in Money Bin. */
  enabled: boolean;
  /** ISO time of the last payment captured from this source (null = none yet). */
  lastCaptureAt: string | null;
};

export type CaptureSourcesStatus = Record<CaptureSourceKind, SourceState>;

type NativeCaptureSources = {
  status(): Promise<Partial<CaptureSourcesStatus>>;
  setEnabled(kind: CaptureSourceKind, on: boolean): Promise<void>;
  openPermissionSettings(kind: CaptureSourceKind): Promise<void>;
};

export const OFF_STATE: SourceState = {
  permitted: false,
  enabled: false,
  lastCaptureAt: null,
};

const native = (): NativeCaptureSources | undefined =>
  NativeModules?.CaptureSources as NativeCaptureSources | undefined;

const norm = (s: Partial<SourceState> | undefined): SourceState => ({
  permitted: !!s?.permitted,
  enabled: !!s?.enabled,
  lastCaptureAt: s?.lastCaptureAt ?? null,
});

/**
 * Per-source tracking switches, implemented natively (`CaptureSourcesModule`). Safe everywhere: when the native
 * module is missing (jest, iOS, an older build) every source reads as "not permitted, off" and writes do nothing.
 */
export const captureSources = {
  isSupported(): boolean {
    return Platform.OS === 'android' && !!native();
  },
  async status(): Promise<CaptureSourcesStatus> {
    const n = native();
    if (!n) {
      return { sms: OFF_STATE, payments: OFF_STATE, email: OFF_STATE };
    }
    try {
      const s = await n.status();
      return {
        sms: norm(s?.sms),
        payments: norm(s?.payments),
        email: norm(s?.email),
      };
    } catch {
      return { sms: OFF_STATE, payments: OFF_STATE, email: OFF_STATE };
    }
  },
  async setEnabled(kind: CaptureSourceKind, on: boolean): Promise<void> {
    await native()?.setEnabled(kind, on);
  },
  async openPermissionSettings(kind: CaptureSourceKind): Promise<void> {
    await native()?.openPermissionSettings(kind);
  },
};
