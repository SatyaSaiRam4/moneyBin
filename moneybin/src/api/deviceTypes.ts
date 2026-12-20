/**
 * "Your phones" (Phase 1B): authorized phones of a profile and payment-reading ownership.
 * Backend/API_CONTRACT.md → "Your phones (authorized devices) and capture ownership".
 */
import type { UUID } from './types';

export type CaptureOwner = 'this_profile' | 'other_profile' | 'none';

export interface Device {
  id: UUID;
  install_id: string | null;
  platform: string;
  model: string | null;
  name: string | null;
  token: string | null;
  first_seen_at: string | null;
  last_seen_at: string | null;
  authorized: boolean;
  capture_enabled: boolean;
  revoked_at: string | null;
  created_at: string;
  this_device: boolean;
  capture_owner: CaptureOwner;
}

export interface DeviceRegister {
  platform: string;
  install_id?: string;
  model?: string;
  name?: string;
  /** push token (pre-1B way, still accepted) */
  token?: string;
}

/** Sent with /v1/events/batch so payments are only added to the profile they were read for. */
export interface EventsMeta {
  device_install_id?: string;
  capture_owner_id?: UUID;
}

/** Who owns payment reading on THIS phone, named safely (`s***@gmail.com`, phones `***42`). */
export interface CaptureOwnerInfo {
  owner: 'self' | 'other' | 'none';
  masked: string | null;
}

/** Where a profile's captured data ends: how far back the phone should read its SMS inbox. */
export interface EventsWatermark {
  /** Newest message time among the profile's captured events; null = a brand-new profile. */
  last_event_at: string | null;
  event_count: number;
  transaction_count?: number;
}

export interface DevicesApi {
  /** `GET /v1/devices/capture-owner` (this phone's install id is sent as a header). */
  getCaptureOwner(): Promise<CaptureOwnerInfo>;
  /** `GET /v1/events/watermark`. */
  getEventsWatermark(): Promise<EventsWatermark>;
  listDevices(): Promise<Device[]>;
  renameDevice(id: UUID, name: string): Promise<Device>;
  /** Needs a recent "Confirm it's you" (handled by the client). */
  removeDevice(id: UUID): Promise<Device>;
  /** Turning on while another account owns reading on that phone: 409 capture_bound_elsewhere unless confirmSwitch. */
  setDeviceCapture(
    id: UUID,
    enabled: boolean,
    confirmSwitch?: boolean,
    /** Waiting payments moved here with the switch (audit only). */
    movedWaiting?: number,
  ): Promise<Device>;
}
