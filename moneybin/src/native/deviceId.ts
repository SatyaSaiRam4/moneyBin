import { Platform } from 'react-native';
import { uuid } from '../utils/id';
import { secureStore } from './secureStore';

/**
 * This phone's install id (Phase 1B "Your phones"): a random UUID made once and kept in the
 * encrypted secure store. Sent as `X-Device-Install-Id` on every API request so the server
 * knows which signed-in phone is talking (and can sign one phone out without the others).
 */
const KEY = 'mt.device.install_id.v1';
export const DEVICE_HEADER = 'X-Device-Install-Id';

let cached: string | null = null;
let loading: Promise<string> | null = null;

const VALID = /^[A-Za-z0-9-]{8,64}$/;

export function getInstallId(): Promise<string> {
  if (cached) {
    return Promise.resolve(cached);
  }
  if (!loading) {
    loading = (async () => {
      let id: string | null = null;
      try {
        id = await secureStore.getItem(KEY);
      } catch {
        id = null;
      }
      if (!id || !VALID.test(id)) {
        id = uuid();
        await secureStore.setItem(KEY, id).catch(() => undefined);
      }
      cached = id;
      return id;
    })().finally(() => {
      loading = null;
    });
  }
  return loading;
}

/** The id if already loaded (sync), else null. */
export function installIdSync(): string | null {
  return cached;
}

/** A readable phone model for "Your phones" (e.g. "samsung SM-A515F"). */
export function deviceModel(): string {
  const c = (Platform as unknown as { constants?: Record<string, unknown> })
    .constants;
  const brand = typeof c?.Brand === 'string' ? c.Brand : '';
  const model = typeof c?.Model === 'string' ? c.Model : '';
  const name = `${brand} ${model}`.trim();
  return (name || Platform.OS).slice(0, 120);
}

/** Test hook. */
export function resetInstallIdCache(): void {
  cached = null;
  loading = null;
}
