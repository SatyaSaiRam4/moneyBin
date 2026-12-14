/**
 * Phase 1B: which signed-in profile may upload payment events read on this phone.
 *
 * - Payment reading on one phone belongs to ONE profile (the server decides: the first profile on the
 *   phone, or a later confirmed switch). The native queue tags events with that owner.
 * - Signing out pauses uploads (the listener keeps queueing for the owner); another profile signing in
 *   on the same phone never uploads them.
 */
import { Platform } from 'react-native';
import type { Api } from '../api/Api';
import type { CaptureOwner, Device } from '../api/deviceTypes';
import { deviceModel, getInstallId } from '../native/deviceId';
import { notificationCapture } from '../native/notificationCapture';

export interface CaptureSession {
  /** The signed-in profile. */
  userId: string;
  installId: string | null;
  /** True when this profile owns payment reading on this phone (uploads allowed). */
  owner: boolean;
  /** What the server said, once known. */
  serverOwner: CaptureOwner | null;
  /** This phone's row in "Your phones", once registered. */
  deviceId: string | null;
}

let current: CaptureSession | null = null;
const listeners = new Set<(s: CaptureSession | null) => void>();

function emit() {
  listeners.forEach(l => l(current));
}

export function getCaptureSession(): CaptureSession | null {
  return current;
}

export function setCaptureSession(s: CaptureSession | null): void {
  current = s;
  emit();
}

export function subscribeCaptureSession(
  fn: (s: CaptureSession | null) => void,
): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Decide ownership from the server's answer and bind the native queue when it is ours. */
export async function applyDevice(
  userId: string,
  installId: string | null,
  device: Device | undefined,
): Promise<CaptureSession> {
  const serverOwner = device?.capture_owner ?? null;
  let owner: boolean;
  if (serverOwner === 'this_profile') {
    await notificationCapture.setOwner(userId).catch(() => undefined);
    owner = true;
  } else if (serverOwner === 'other_profile' || serverOwner === 'none') {
    owner = false;
  } else {
    // no answer (offline / old server): trust only an existing local binding to this profile
    owner = (await notificationCapture.getOwner()) === userId;
  }
  const s: CaptureSession = {
    userId,
    installId,
    owner,
    serverOwner,
    deviceId: device?.id ?? null,
  };
  setCaptureSession(s);
  return s;
}

/** After sign-in / on start while signed in: register this phone and settle capture ownership. */
export async function registerThisPhone(
  api: Api,
  userId: string,
): Promise<CaptureSession> {
  const installId = await getInstallId().catch(() => null);
  // Until the server answers, uploads follow the local binding only.
  const local = (await notificationCapture.getOwner()) === userId;
  setCaptureSession({
    userId,
    installId,
    owner: local,
    serverOwner: null,
    deviceId: null,
  });
  let device: Device | undefined;
  try {
    device = await api.registerDevice({
      platform: Platform.OS,
      install_id: installId ?? undefined,
      model: deviceModel(),
    });
  } catch {
    device = undefined;
  }
  if (getCaptureSession()?.userId !== userId) {
    return getCaptureSession() as CaptureSession; // signed out meanwhile
  }
  return applyDevice(userId, installId, device);
}
