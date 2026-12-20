/**
 * Sign-in, accounts and first run: no history back-fill, recording start point, safe account switching,
 * waiting-payment reasons and retry backoff, masked names.
 */
import { ApiError } from '../src/api/client';
import type { CapturedEvent } from '../src/native/notificationCapture';

const mockNative = {
  drainQueue: jest.fn(),
  setOwner: jest.fn(),
  getOwner: jest.fn(),
  ack: jest.fn(),
  retagQueue: jest.fn(),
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
      retagQueue: (...a: unknown[]) => mockNative.retagQueue(...a),
    },
  };
});
jest.mock('../src/native/deviceId', () => ({
  DEVICE_HEADER: 'X-Device-Install-Id',
  getInstallId: () => Promise.resolve('install-1'),
  deviceModel: () => 'Test phone',
}));

const mockInbox = {
  isSupported: jest.fn(() => true),
  isStarted: jest.fn(),
  start: jest.fn(),
  catchUp: jest.fn(),
};
jest.mock('../src/native/smsInbox', () => ({
  smsInbox: {
    isSupported: () => mockInbox.isSupported(),
    isStarted: () => mockInbox.isStarted(),
    start: (...a: unknown[]) => mockInbox.start(...a),
    catchUp: () => mockInbox.catchUp(),
  },
}));

import {
  backoffMs,
  classifyUploadError,
  describeWaiting,
  retryable,
} from '../src/services/captureHealth';
import {
  ensureRecordingStarted,
  FRESH_GRACE_MS,
  OVERLAP_MS,
  startPointFor,
} from '../src/services/captureStart';
import {
  catchUpThenSync,
  getSyncHealth,
  resetSyncHealth,
  syncCapturedEvents,
  uploadEvents,
} from '../src/services/captureSync';
import {
  moveTrackingHere,
  setCaptureSession,
} from '../src/services/captureBinding';
import { maskedAccount, maskEmail, maskPhone } from '../src/utils/mask';
import { parseQueueSummary } from '../src/native/notificationCapture';

const NOW = Date.parse('2026-12-20T10:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

const ev = (key: string, owner?: string): CapturedEvent => ({
  event_key: key,
  source: 'sms',
  app_source: 'bank',
  package_name: 'x',
  amount_paise: 100,
  direction: 'in',
  counterparty_raw: null,
  reference: null,
  occurred_at: '2026-12-01T10:00:00Z',
  status: 'success',
  parser_version: '2',
  ...(owner ? { owner_id: owner } : {}),
});

describe('where recording starts (no history back-fill)', () => {
  it('a brand-new profile starts at sign-in (minus a small clock grace), never 90 days back', () => {
    expect(startPointFor({ last_event_at: null }, NOW)).toBe(NOW - FRESH_GRACE_MS);
    expect(startPointFor(null, NOW)).toBe(NOW - FRESH_GRACE_MS);
  });
  it('a returning profile starts 2 days before the newest event the server has', () => {
    const last = NOW - 10 * DAY;
    expect(startPointFor({ last_event_at: new Date(last).toISOString() }, NOW)).toBe(last - OVERLAP_MS);
  });
  it('a skewed clock (server time in the future) never starts later than now', () => {
    const future = new Date(NOW + 5 * DAY).toISOString();
    expect(startPointFor({ last_event_at: future }, NOW)).toBe(NOW - FRESH_GRACE_MS);
    expect(startPointFor({ last_event_at: 'garbage' }, NOW)).toBe(NOW - FRESH_GRACE_MS);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockInbox.isSupported.mockReturnValue(true);
  });

  it('new profile: starts from now once', async () => {
    mockInbox.isStarted.mockResolvedValue(false);
    const api = { getEventsWatermark: jest.fn().mockResolvedValue({ last_event_at: null, event_count: 0 }) };
    expect(await ensureRecordingStarted(api, NOW)).toBe('fresh');
    expect(mockInbox.start).toHaveBeenCalledWith(NOW - FRESH_GRACE_MS);
  });
  it('reinstall with an existing profile: catches up from the server watermark', async () => {
    mockInbox.isStarted.mockResolvedValue(false);
    const last = NOW - 3 * DAY;
    const api = {
      getEventsWatermark: jest.fn().mockResolvedValue({ last_event_at: new Date(last).toISOString(), event_count: 80 }),
    };
    expect(await ensureRecordingStarted(api, NOW)).toBe('server');
    expect(mockInbox.start).toHaveBeenCalledWith(last - OVERLAP_MS);
  });
  it('already started: the stored starting point wins, the server is not even asked', async () => {
    mockInbox.isStarted.mockResolvedValue(true);
    const api = { getEventsWatermark: jest.fn() };
    expect(await ensureRecordingStarted(api, NOW)).toBe('already');
    expect(api.getEventsWatermark).not.toHaveBeenCalled();
    expect(mockInbox.start).not.toHaveBeenCalled();
  });
  it('offline: nothing is guessed (no empty start for a returning profile); retried next time', async () => {
    mockInbox.isStarted.mockResolvedValue(false);
    const api = { getEventsWatermark: jest.fn().mockRejectedValue(new ApiError('network', 'x')) };
    expect(await ensureRecordingStarted(api, NOW)).toBe('unknown');
    expect(mockInbox.start).not.toHaveBeenCalled();
  });
});

describe('catchUpThenSync', () => {
  const api = {
    mode: 'real',
    getEventsWatermark: jest.fn().mockResolvedValue({ last_event_at: null, event_count: 0 }),
    postEvents: jest.fn().mockResolvedValue({ accepted: 0, duplicates: 0, transactions: [] }),
  };
  beforeEach(() => {
    jest.clearAllMocks();
    mockInbox.isSupported.mockReturnValue(true);
    mockInbox.isStarted.mockResolvedValue(false);
    mockInbox.catchUp.mockResolvedValue(null);
    mockNative.drainQueue.mockResolvedValue([]);
  });
  it('only the profile that owns tracking sets the starting point', async () => {
    setCaptureSession({ userId: 'B', installId: 'i', owner: false, serverOwner: 'other_profile', deviceId: 'd' });
    await catchUpThenSync(api as never);
    expect(mockInbox.start).not.toHaveBeenCalled();
    setCaptureSession({ userId: 'A', installId: 'i', owner: true, serverOwner: 'this_profile', deviceId: 'd' });
    await catchUpThenSync(api as never);
    expect(mockInbox.start).toHaveBeenCalledTimes(1);
    expect(mockInbox.catchUp).toHaveBeenCalledTimes(2);
  });
});

describe('uploads never block each other and never drop', () => {
  beforeEach(() => resetSyncHealth());
  it('one refused event stays queued, the others are saved, reason = refused', async () => {
    const bad = ev('bad');
    const postEvents = jest.fn(async (list: { event_key: string }[]) => {
      if (list.some(e => e.event_key === 'bad')) {
        throw new ApiError('validation_error', 'bad', 422);
      }
      return { accepted: list.length, duplicates: 0, transactions: [] };
    });
    const acked: string[] = [];
    const r = await uploadEvents({ postEvents } as never, [ev('a'), bad, ev('c')], async k => {
      acked.push(...k);
    });
    expect(acked.sort()).toEqual(['a', 'c']);
    expect(r.kept).toBe(1);
    expect(r.reason).toBe('refused');
  });
  it('token refresh failure (401) mid-upload keeps everything not yet saved', async () => {
    let n = 0;
    const postEvents = jest.fn(async (list: unknown[]) => {
      n += 1;
      if (n === 2) {
        throw new ApiError('unauthorized', 'no', 401);
      }
      return { accepted: list.length, duplicates: 0, transactions: [] };
    });
    const events = Array.from({ length: 250 }, (_, i) => ev(`k${i}`));
    const acked: string[] = [];
    const r = await uploadEvents({ postEvents } as never, events, async k => {
      acked.push(...k);
    });
    expect(acked).toHaveLength(100); // first chunk saved and acked
    expect(r.kept).toBe(150);
    expect(r.reason).toBe('sign_in_again');
  });
  it('offline for days: nothing acked, reason offline, retry scheduled with backoff', async () => {
    setCaptureSession({ userId: 'A', installId: 'i', owner: true, serverOwner: 'this_profile', deviceId: 'd' });
    mockNative.drainQueue.mockResolvedValue([ev('a', 'A')]);
    const api = { mode: 'real', postEvents: jest.fn().mockRejectedValue(new ApiError('network', 'x')) };
    const r = await syncCapturedEvents(api as never);
    expect(r?.reason).toBe('offline');
    expect(mockNative.ack).not.toHaveBeenCalled();
    const h = getSyncHealth();
    expect(h.reason).toBe('offline');
    expect(h.failures).toBe(1);
    expect(h.nextRetryAt).toBeGreaterThan(Date.now());
  });
  it('failover to the second server mid-upload: a key sent twice is a duplicate, not a second payment', async () => {
    // the first server saved chunk 1 but the answer was lost; the retry sends it again and the server says duplicate
    const postEvents = jest
      .fn()
      .mockRejectedValueOnce(new ApiError('timeout', 'x'))
      .mockResolvedValueOnce({ accepted: 0, duplicates: 1, transactions: [] });
    const acked: string[] = [];
    const first = await uploadEvents({ postEvents } as never, [ev('a')], async k => void acked.push(...k));
    expect(first.kept).toBe(1);
    const second = await uploadEvents({ postEvents } as never, [ev('a')], async k => void acked.push(...k));
    expect(second.kept).toBe(0);
    expect(second.duplicates).toBe(1);
    expect(acked).toEqual(['a']);
  });
  it('a success clears the failure streak', async () => {
    setCaptureSession({ userId: 'A', installId: 'i', owner: true, serverOwner: 'this_profile', deviceId: 'd' });
    mockNative.drainQueue.mockResolvedValue([ev('a', 'A')]);
    const api = {
      mode: 'real',
      postEvents: jest
        .fn()
        .mockRejectedValueOnce(new ApiError('network', 'x'))
        .mockResolvedValue({ accepted: 1, duplicates: 0, transactions: [] }),
    };
    await syncCapturedEvents(api as never);
    await syncCapturedEvents(api as never);
    expect(getSyncHealth()).toEqual({ reason: 'none', failures: 0, nextRetryAt: null });
  });
});

describe('waiting payments: reason and backoff', () => {
  it('backoff grows and is capped at 15 minutes', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 40].map(backoffMs)).toEqual([
      30_000, 60_000, 120_000, 300_000, 600_000, 900_000, 900_000, 900_000,
    ]);
  });
  it('classifies failures', () => {
    expect(classifyUploadError(new ApiError('network', 'x'))).toBe('offline');
    expect(classifyUploadError(new ApiError('timeout', 'x'))).toBe('offline');
    expect(classifyUploadError(new ApiError('unauthorized', 'x', 401))).toBe('sign_in_again');
    expect(classifyUploadError(new ApiError('device_not_authorized', 'x', 403))).toBe('phone_not_allowed');
    expect(classifyUploadError(new ApiError('server', 'x', 503))).toBe('server');
    expect(retryable('offline')).toBe(true);
    expect(retryable('sign_in_again')).toBe(false);
  });
  it('says who the waiting payments belong to', () => {
    const q = { total: 5, byOwner: { A: 3, B: 2 }, bound: 'A', overflowDropped: 0 };
    expect(describeWaiting(q, 'A', 'offline')).toMatchObject({ mine: 3, others: 2, reason: 'offline' });
    expect(describeWaiting(q, null, 'none').reason).toBe('signed_out');
    expect(describeWaiting({ ...q, byOwner: { A: 5 } }, 'B', 'none').reason).toBe('other_account');
    expect(describeWaiting({ total: 0, byOwner: {}, bound: null, overflowDropped: 0 }, 'A', 'offline').reason).toBe('none');
  });
  it('parses the native summary and survives junk', () => {
    expect(parseQueueSummary('{"total":2,"byOwner":{"A":2},"bound":"A","overflowDropped":1}')).toEqual({
      total: 2,
      byOwner: { A: 2 },
      bound: 'A',
      overflowDropped: 1,
    });
    expect(parseQueueSummary('nope').total).toBe(0);
  });
});

describe('moving tracking to another account', () => {
  const dev = { id: 'd', install_id: 'i', capture_owner: 'this_profile' };
  beforeEach(() => {
    jest.clearAllMocks();
    mockNative.setOwner.mockResolvedValue(undefined);
    mockNative.retagQueue.mockResolvedValue(62);
    setCaptureSession({ userId: 'B', installId: 'i', owner: false, serverOwner: 'other_profile', deviceId: 'd' });
  });
  it('without consent the waiting payments stay with the old account', async () => {
    const api = {
      setDeviceCapture: jest.fn().mockResolvedValue(dev),
      getCaptureOwner: jest.fn().mockResolvedValue({ owner: 'self', masked: 'b***@x.com' }),
    };
    const n = await moveTrackingHere(api as never, 'B', 'd', { moveWaiting: false, fromOwner: 'A', waiting: 62 });
    expect(n).toBe(0);
    expect(mockNative.retagQueue).not.toHaveBeenCalled();
    expect(api.setDeviceCapture).toHaveBeenCalledWith('d', true, true, undefined);
  });
  it('with consent they are re-tagged AFTER the server agreed', async () => {
    const order: string[] = [];
    const api = {
      setDeviceCapture: jest.fn(async () => {
        order.push('server');
        return dev;
      }),
      getCaptureOwner: jest.fn().mockResolvedValue({ owner: 'self', masked: null }),
    };
    mockNative.retagQueue.mockImplementation(async () => {
      order.push('retag');
      return 62;
    });
    const n = await moveTrackingHere(api as never, 'B', 'd', { moveWaiting: true, fromOwner: 'A', waiting: 62 });
    expect(n).toBe(62);
    expect(order).toEqual(['server', 'retag']);
    expect(api.setDeviceCapture).toHaveBeenCalledWith('d', true, true, 62);
    expect(mockNative.retagQueue).toHaveBeenCalledWith('A', 'B');
  });
  it('if the server refuses (or "Confirm it\'s you" is cancelled) nothing changes on the phone', async () => {
    const api = {
      setDeviceCapture: jest.fn().mockRejectedValue(new ApiError('reauth_required', 'x', 403)),
      getCaptureOwner: jest.fn(),
    };
    await expect(
      moveTrackingHere(api as never, 'B', 'd', { moveWaiting: true, fromOwner: 'A', waiting: 62 }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(mockNative.setOwner).not.toHaveBeenCalled();
    expect(mockNative.retagQueue).not.toHaveBeenCalled();
  });
});

describe('masked names', () => {
  it('masks emails and phones', () => {
    expect(maskEmail('satya@gmail.com')).toBe('s***@gmail.com');
    expect(maskEmail('nope')).toBe('***');
    expect(maskPhone('+91 98765 43210')).toBe('***10');
    expect(maskedAccount({ email: 'a@b.co', phone: '+911234567890' })).toBe('a***@b.co');
    expect(maskedAccount({ email: null, phone: '+911234567890' })).toBe('***90');
    expect(maskedAccount(null)).toBeNull();
  });
});
