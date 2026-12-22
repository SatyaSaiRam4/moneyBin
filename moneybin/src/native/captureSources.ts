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

type Native = {
  status(): Promise<Partial<Record<SourceKind, Partial<SourceState>>>>;
  setEnabled(kind: SourceKind, on: boolean): Promise<void>;
  openPermissionSettings(kind: SourceKind): Promise<void>;
};

const native: Native | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.CaptureSourcesModule as Native | undefined)
    : undefined;

/** Defaults used when the native module is missing (iOS, tests, older builds): today's behaviour. */
const unknown = (kind: SourceKind): SourceState => ({
  permitted: false,
  enabled: kind !== 'email',
  lastCaptureAt: null,
});

const clean = (kind: SourceKind, v: Partial<SourceState> | undefined): SourceState => ({
  permitted: v?.permitted === true,
  enabled: typeof v?.enabled === 'boolean' ? v.enabled : kind !== 'email',
  lastCaptureAt: typeof v?.lastCaptureAt === 'string' ? v.lastCaptureAt : null,
});

/** Per-source tracking switches and permission state (native). Never throws. */
export const captureSources = {
  async status(): Promise<SourcesStatus> {
    try {
      const r = native ? await native.status() : undefined;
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
      await native?.setEnabled(kind, on);
    } catch {
      /* the switch is best effort; status() shows the real state */
    }
  },
  async openPermissionSettings(kind: SourceKind): Promise<void> {
    try {
      await native?.openPermissionSettings(kind);
    } catch {
      /* nothing to open on this phone */
    }
  },
};
