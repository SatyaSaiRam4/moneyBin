/**
 * Phase 1A — "Is tracking working?": plain checklist from the phone's diagnostics,
 * fix-it buttons, and "Messages we could not fully read".
 */
import { renderApp } from '../testUtils/appHarness';

const mockNative = {
  getDiagnostics: jest.fn(),
  requestRebind: jest.fn(async () => true),
  openBatterySettings: jest.fn(async () => undefined),
  openPermissionSettings: jest.fn(async () => undefined),
};

jest.mock('../src/native/notificationCapture', () => {
  const actual = jest.requireActual('../src/native/notificationCapture');
  return {
    ...actual,
    notificationCapture: {
      ...actual.notificationCapture,
      isSupported: () => true,
      hasPermission: async () => true,
      lastCaptureAt: async () => null,
      drainQueue: async () => [],
      ack: async () => undefined,
      getDiagnostics: () => mockNative.getDiagnostics(),
      requestRebind: () => mockNative.requestRebind(),
      openBatterySettings: () => mockNative.openBatterySettings(),
      openPermissionSettings: () => mockNative.openPermissionSettings(),
      openAppDetails: async () => undefined,
    },
  };
});

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const { parseDiagnostics } = jest.requireActual(
  '../src/native/notificationCapture',
);

test('shows each check in plain words with fix-it buttons', async () => {
  const recent = new Date(Date.now() - 5 * 60000).toISOString();
  mockNative.getDiagnostics.mockResolvedValue(
    parseDiagnostics(
      JSON.stringify({
        notificationAccess: true,
        listenerConnected: false,
        lastSeen: { sms: recent },
        lastCaptureAt: null,
        counts: { ignored_personal: 4, ignored_otp: 2, not_understood: 1 },
        queued: 3,
        batteryOptimizationExempt: false,
        defaultSmsPackage: 'com.google.android.apps.messaging',
        defaultSmsAppSupported: true,
      }),
    ),
  );
  const h = await renderApp({ seenGuides: ['trackingCheck'] });
  await h.go('settings', 'TrackingCheck');
  const txt = h.text();
  expect(txt).toContain('Is tracking working?');
  expect(txt).toContain('Allowed. MoneyTrack can see payment and bank messages.');
  expect(txt).toContain('Not running. Tap “Restart tracking”.');
  expect(txt).toContain('Seen 5 min ago.');
  expect(txt).toContain('3 payments waiting to be saved to your account.');
  expect(txt).toContain('Skipped for your safety: 4 personal messages, 2 OTP messages.');
  expect(txt).toContain('Your phone may stop MoneyTrack to save battery');
  expect(txt).toContain('Your SMS app is Google Messages.');
  expect(txt).toContain('Messages we could not fully read');
  // access is fine, so no "open access" button; battery and restart are offered
  expect(h.has('track-open-access')).toBe(false);
  await h.press('track-battery-btn');
  expect(mockNative.openBatterySettings).toHaveBeenCalled();
  await h.press('track-restart');
  expect(mockNative.requestRebind).toHaveBeenCalled();
  expect(h.text()).toContain('Asked the phone to restart tracking.');
  // the demo has one SBI message without in/out
  const unsure = await h.settle(h.api.listUnsureEvents());
  expect(unsure.length).toBeGreaterThan(0);
  await h.press(`unsure-in-${unsure[0].id}`);
  expect(await h.settle(h.api.listUnsureEvents())).toHaveLength(unsure.length - 1);
  await h.unmount();
}, 30000);

test('missing permission shows the big "open notification access" button', async () => {
  mockNative.getDiagnostics.mockResolvedValue(
    parseDiagnostics(JSON.stringify({ notificationAccess: false })),
  );
  const h = await renderApp({ seenGuides: ['trackingCheck'] });
  await h.go('settings', 'TrackingCheck');
  expect(h.text()).toContain('Not allowed yet.');
  await h.press('track-open-access');
  expect(mockNative.openPermissionSettings).toHaveBeenCalled();
  await h.unmount();
}, 30000);
