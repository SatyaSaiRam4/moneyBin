import { NativeModules, Platform } from 'react-native';

/** Tracking sources the user can switch on / off individually. */
export type SourceKind = 'sms' | 'payments' | 'email';

export type SourceState = {
  /** Android permission / notification access is granted for this source. */
  permitted: boolean;
  /** The user's own switch (stored on the phone; a disabled source reads nothing). */
  enabled: boolean;
  /** ISO time of the last payment this source captured, or null. */
  lastCaptureAt: string | null;
};

export type SourcesStatus = Record<SourceKind, SourceState>;
export type CaptureSourceKind = SourceKind;
export type CaptureSourcesStatus = SourcesStatus;

type Native = {
  status(): Promise<Partial<Record<SourceKind, Partial<SourceState>>>>;
  setEnabled(kind: SourceKind, on: boolean): Promise<void>;
  openPermissionSettings(kind: SourceKind): Promise<void>;
};

/** Looked up on every call (the module can appear later, e.g. in tests). */
function getNative(): Native | undefined {
  if (Platform.OS !== 'android') {
    return undefined;
  }
  return (NativeModules?.CaptureSourcesModule ?? NativeModules?.CaptureSources) as
    | Native
    | undefined;
}

/** Defaults used when the native module is missing (iOS, tests, older builds): every source is ON until the user switches it off (email included). */
const unknown = (_kind: SourceKind): SourceState => ({
  permitted: false,
  enabled: true,
  lastCaptureAt: null,
});

const clean = (_kind: SourceKind, v: Partial<SourceState> | undefined): SourceState => ({
  permitted: v?.permitted === true,
  enabled: typeof v?.enabled === 'boolean' ? v.enabled : true,
  lastCaptureAt: typeof v?.lastCaptureAt === 'string' ? v.lastCaptureAt : null,
});

/** Per-source tracking switches and permission state (native). Never throws. */
export const captureSources = {
  /** True when the native module is there (the switches are real). */
  isSupported(): boolean {
    return !!getNative();
  },
  async status(): Promise<SourcesStatus> {
    try {
      const n = getNative();
      const r = n ? await n.status() : undefined;
      return {
        sms: r ? clean('sms', r.sms) : unknown('sms'),
        payments: r ? clean('payments', r.payments) : unknown('payments'),
        email: r ? clean('email', r.email) : unknown('email'),
      };
    } catch {
      return { sms: unknown('sms'), payments: unknown('payments'), email: unknown('email') };
    }
  },
  async setEnabled(kind: SourceKind, on: boolean): Promise<void> {
    try {
      await getNative()?.setEnabled(kind, on);
    } catch {
      /* the switch is best effort; status() shows the real state */
    }
  },
  async openPermissionSettings(kind: SourceKind): Promise<void> {
    try {
      await getNative()?.openPermissionSettings(kind);
    } catch {
      /* nothing to open on this phone */
    }
  },
};
