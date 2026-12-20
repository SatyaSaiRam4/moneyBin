import { ApiError } from '../client';
import type { Device, DeviceRegister, DevicesApi } from '../deviceTypes';
import { uuid } from '../../utils/id';

/** Demo-mode "Your phones": this phone plus one older phone, kept in memory. */
export function createMockDevices(
  now: () => Date,
  respond: <T>(fn: () => T) => Promise<T>,
): DevicesApi & {
  registerDevice(body: DeviceRegister): Promise<Device | undefined>;
} {
  const iso = () => now().toISOString();
  const devices: Device[] = [
    {
      id: uuid(),
      install_id: 'demo-old-phone-0001',
      platform: 'android',
      model: 'Old phone',
      name: null,
      token: null,
      first_seen_at: iso(),
      last_seen_at: iso(),
      authorized: true,
      capture_enabled: false,
      revoked_at: null,
      created_at: iso(),
      this_device: false,
      capture_owner: 'none',
    },
  ];
  const find = (id: string) => {
    const d = devices.find(x => x.id === id);
    if (!d) {
      throw new ApiError('not_found', 'phone not found', 404);
    }
    return d;
  };
  return {
    registerDevice: body =>
      respond(() => {
        let d = devices.find(x => x.install_id && x.install_id === body.install_id);
        if (!d) {
          d = {
            id: uuid(),
            install_id: body.install_id ?? null,
            platform: body.platform,
            model: body.model ?? null,
            name: body.name ?? null,
            token: body.token ?? null,
            first_seen_at: iso(),
            last_seen_at: iso(),
            authorized: true,
            capture_enabled: true,
            revoked_at: null,
            created_at: iso(),
            this_device: true,
            capture_owner: 'this_profile',
          };
          devices.unshift(d);
        }
        d.last_seen_at = iso();
        return d;
      }),
    getCaptureOwner: () => respond(() => ({ owner: 'self' as const, masked: null })),
    getEventsWatermark: () =>
      respond(() => ({ last_event_at: null, event_count: 0, transaction_count: 0 })),
    listDevices: () => respond(() => devices),
    renameDevice: (id, name) =>
      respond(() => {
        const d = find(id);
        d.name = name.trim() || null;
        return d;
      }),
    removeDevice: id =>
      respond(() => {
        const d = find(id);
        d.revoked_at = iso();
        d.authorized = false;
        d.capture_enabled = false;
        d.capture_owner = 'none';
        return d;
      }),
    setDeviceCapture: (id, enabled) =>
      respond(() => {
        const d = find(id);
        if (d.revoked_at) {
          throw new ApiError(
            'device_not_authorized',
            'this phone is not signed in to your account',
            409,
          );
        }
        d.capture_enabled = enabled;
        d.capture_owner = enabled ? 'this_profile' : 'none';
        return d;
      }),
  };
}
