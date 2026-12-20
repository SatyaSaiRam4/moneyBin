import type {
  CaptureOwnerInfo,
  Device,
  DevicesApi,
  EventsWatermark,
} from '../deviceTypes';
import type { HttpClient } from '../client';

export const devicesResource = (http: HttpClient): DevicesApi => ({
  listDevices: () => http.request<Device[]>('/v1/devices'),
  renameDevice: (id, name) =>
    http.request<Device>(`/v1/devices/${id}`, {
      method: 'PATCH',
      body: { name },
    }),
  removeDevice: id =>
    http.request<Device>(`/v1/devices/${id}`, { method: 'DELETE' }),
  setDeviceCapture: (id, enabled, confirmSwitch = false, movedWaiting) =>
    http.request<Device>(`/v1/devices/${id}/capture`, {
      method: 'POST',
      body: {
        enabled,
        confirm_switch: confirmSwitch,
        ...(movedWaiting != null ? { moved_waiting: movedWaiting } : {}),
      },
    }),
  getCaptureOwner: () =>
    http.request<CaptureOwnerInfo>('/v1/devices/capture-owner'),
  getEventsWatermark: () =>
    http.request<EventsWatermark>('/v1/events/watermark'),
});
