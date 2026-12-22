import type {
  CaptureSourceKind,
  CaptureSourcesStatus,
  SourceState,
} from './captureSources';

/** In-memory stand-in for `captureSources` (tests / demo): same shape, no native module. */
export function createMockCaptureSources(
  initial: Partial<CaptureSourcesStatus> = {},
) {
  const base: SourceState = {
    permitted: true,
    enabled: true,
    lastCaptureAt: null,
  };
  const state: CaptureSourcesStatus = {
    sms: { ...base, ...initial.sms },
    payments: { ...base, ...initial.payments },
    email: { ...base, ...initial.email },
  };
  const calls: { kind: CaptureSourceKind; on?: boolean; open?: boolean }[] = [];
  return {
    calls,
    state,
    isSupported: () => true,
    status: async () => ({
      sms: { ...state.sms },
      payments: { ...state.payments },
      email: { ...state.email },
    }),
    setEnabled: async (kind: CaptureSourceKind, on: boolean) => {
      calls.push({ kind, on });
      state[kind] = { ...state[kind], enabled: on };
    },
    openPermissionSettings: async (kind: CaptureSourceKind) => {
      calls.push({ kind, open: true });
    },
  };
}
