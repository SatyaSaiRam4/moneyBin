/**
 * Phase 1B capture ownership: queued events are tagged with their owner profile and never uploaded
 * under another account; signing out pauses uploads.
 */
import {
  eventsForOwner,
  type CapturedEvent,
} from '../src/native/notificationCapture';

const mockNative = {
  drainQueue: jest.fn(),
  setOwner: jest.fn(),
  getOwner: jest.fn(),
  ack: jest.fn(),
};

jest.mock('../src/native/notificationCapture', () => {
  const actual = jest.requireActual('../src/native/notificationCapture');
  return {
    ...actual,
    notificationCapture: {
      isSupported: () => true,
      drainQueue: (...a: unknown[]) => mockNative.drainQueue(...a),
      setOwner: (...a: unknown[]) => mockNative.setOwner(...a),
      getOwner: (...a: unknown[]) => mockNative.getOwner(...a),
      ack: (...a: unknown[]) => mockNative.ack(...a),
    },
  };
});

jest.mock('../src/native/deviceId', () => ({
  DEVICE_HEADER: 'X-Device-Install-Id',
  getInstallId: () => Promise.resolve('install-1234'),
  deviceModel: () => 'Test phone',
}));

import { syncCapturedEvents } from '../src/services/captureSync';
import {
  applyDevice,
  getCaptureSession,
  setCaptureSession,
} from '../src/services/captureBinding';

const ev = (key: string, owner?: string): CapturedEvent => ({
  event_key: key,
  source: 'notification',
  app_source: 'gpay',
  package_name: 'x',
  amount_paise: 100,
  direction: 'out',
  counterparty_raw: null,
  reference: null,
  occurred_at: '2026-12-01T10:00:00Z',
  status: 'success',
  parser_version: '1',
  ...(owner ? { owner_id: owner } : {}),
});

describe('eventsForOwner', () => {
  const q = [ev('a', 'A'), ev('b', 'B'), ev('legacy')];
  it('gives each profile only its own events', () => {
    expect(eventsForOwner(q, 'A', 'A').map(e => e.event_key)).toEqual([
      'a',
      'legacy',
    ]);
    expect(eventsForOwner(q, 'B', 'A').map(e => e.event_key)).toEqual(['b']);
  });
  it('gives nothing when signed out', () => {
    expect(eventsForOwner(q, null, 'A')).toEqual([]);
  });
  it('untagged events belong to the bound owner only', () => {
    expect(eventsForOwner([ev('x')], 'B', 'A')).toEqual([]);
    expect(eventsForOwner([ev('x')], 'B', null)).toEqual([]);
  });
});

describe('syncCapturedEvents', () => {
  const api = {
    mode: 'real',
    postEvents: jest.fn(() =>
      Promise.resolve({ accepted: 1, duplicates: 0, transactions: [] }),
    ),
  };
  beforeEach(() => {
    jest.clearAllMocks();
    setCaptureSession(null);
  });

  it('uploads nothing when signed out (capture keeps queueing)', async () => {
    mockNative.drainQueue.mockResolvedValue([ev('a', 'A')]);
    expect(await syncCapturedEvents(api as never)).toBeNull();
    expect(api.postEvents).not.toHaveBeenCalled();
    expect(mockNative.ack).not.toHaveBeenCalled();
  });

  it('uploads nothing for a profile that does not own capture here', async () => {
    setCaptureSession({
      userId: 'B',
      installId: 'install-1234',
      owner: false,
      serverOwner: 'other_profile',
      deviceId: 'd',
    });
    mockNative.drainQueue.mockResolvedValue([ev('a', 'A')]);
    expect(await syncCapturedEvents(api as never)).toBeNull();
    expect(api.postEvents).not.toHaveBeenCalled();
  });

  it('a profile that lost tracking still uploads the payments tagged for IT (the 62-payments incident)', async () => {
    setCaptureSession({
      userId: 'B',
      installId: 'install-1234',
      owner: false,
      serverOwner: 'other_profile',
      deviceId: 'd',
    });
    mockNative.drainQueue.mockResolvedValue([ev('b1', 'B'), ev('untagged'), ev('a', 'A')]);
    const r = await syncCapturedEvents(api as never);
    expect(r?.sent).toBe(1);
    expect(mockNative.ack).toHaveBeenCalledWith(['b1']);
  });

  it('owner uploads its events tagged with owner + phone, then acks', async () => {
    setCaptureSession({
      userId: 'A',
      installId: 'install-1234',
      owner: true,
      serverOwner: 'this_profile',
      deviceId: 'd',
    });
    mockNative.drainQueue.mockResolvedValue([ev('a', 'A')]);
    const r = await syncCapturedEvents(api as never);
    expect(r).not.toBeNull();
    expect(mockNative.drainQueue).toHaveBeenCalledWith('A');
    expect(api.postEvents).toHaveBeenCalledWith(expect.any(Array), {
      capture_owner_id: 'A',
      device_install_id: 'install-1234',
    });
    expect(mockNative.ack).toHaveBeenCalledWith(['a']);
  });
});

describe('applyDevice', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNative.setOwner.mockResolvedValue(undefined);
  });
  it('binds the native queue only when the server says this profile owns capture', async () => {
    await applyDevice('A', 'i', { id: 'd', capture_owner: 'this_profile' } as never);
    expect(mockNative.setOwner).toHaveBeenCalledWith('A');
    expect(getCaptureSession()?.owner).toBe(true);
    await applyDevice('B', 'i', { id: 'd2', capture_owner: 'other_profile' } as never);
    expect(mockNative.setOwner).toHaveBeenCalledTimes(1);
    expect(getCaptureSession()?.owner).toBe(false);
  });
  it('offline: trusts only an existing local binding', async () => {
    mockNative.getOwner.mockResolvedValue('A');
    expect((await applyDevice('A', null, undefined)).owner).toBe(true);
    expect((await applyDevice('B', null, undefined)).owner).toBe(false);
  });
});
