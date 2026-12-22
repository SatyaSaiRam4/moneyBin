/** Multi-source capture on the JS side: event mapping, per-source switches, the Email alerts screen and guide. */
import ReactTestRenderer from 'react-test-renderer';
import { renderApp } from '../testUtils/appHarness';
import { toEventIn } from '../src/services/captureSync';
import type { CapturedEvent } from '../src/native/notificationCapture';
import { PART_TABLES } from '../src/i18n/parts';

const mockSources = {
  email: { permitted: false, enabled: false, lastCaptureAt: null as string | null },
  setEnabled: jest.fn(async (kind: string, on: boolean) => {
    if (kind === 'email') {
      mockSources.email.enabled = on;
    }
  }),
  open: jest.fn(async () => undefined),
};

jest.mock('../src/native/captureSources', () => ({
  captureSources: {
    status: async () => ({
      sms: { permitted: true, enabled: true, lastCaptureAt: null },
      payments: { permitted: true, enabled: true, lastCaptureAt: null },
      email: { ...mockSources.email },
    }),
    setEnabled: (k: string, on: boolean) => mockSources.setEnabled(k, on),
    openPermissionSettings: () => mockSources.open(),
  },
}));
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const base: CapturedEvent = {
  event_key: 'k',
  source: 'email',
  app_source: 'bank',
  package_name: 'com.google.android.gm',
  amount_paise: 50050,
  direction: 'out',
  counterparty_raw: null,
  reference: '634812345678',
  occurred_at: '2026-12-12T10:00:00.000Z',
  status: 'success',
  parser_version: '2.0.0',
};

test('every source kind reaches the server as it is; no raw text field exists', () => {
  for (const s of ['sms', 'notification', 'email', 'receipt'] as const) {
    const out = toEventIn({ ...base, source: s });
    expect(out.source).toBe(s);
    expect(out.amount_paise).toBe(50050);
  }
  const keys = Object.keys(toEventIn(base));
  expect(keys.filter(k => /raw|body|text|subject|message/i.test(k.replace('counterparty_raw', '')))).toEqual([]);
});

test('a review item goes up without an amount and flagged', () => {
  const out = toEventIn({ ...base, amount_paise: null, direction: 'unknown', review_only: true });
  expect(out.amount_paise).toBeNull();
  expect(out.review_only).toBe(true);
});

test('Email alerts screen: on by default (user can switch off), honest limits, switch calls native, guide opens', async () => {
  mockSources.email = { permitted: false, enabled: false, lastCaptureAt: null };
  const h = await renderApp({ seenGuides: ['home'] });
  await h.go('settings', 'EmailTracking');
  expect(h.text()).toContain('Email alerts');
  expect(h.text()).toContain('cannot catch every payment');
  expect(h.text()).toContain('on by default');
  expect(h.text()).not.toContain('Turn on notification access first'); // switch is off: no permission nag
  await ReactTestRenderer.act(async () => {
    h.tree.root.findAll(n => n.props.testID === 'email-switch' && n.props.onValueChange)[0].props.onValueChange(true);
  });
  expect(mockSources.setEnabled).toHaveBeenCalledWith('email', true);
  await h.flush();
  expect(h.text()).toContain('Turn on notification access first'); // on, but notification access missing -> restore option
  await h.press('email-open-access');
  expect(mockSources.open).toHaveBeenCalled();
  await h.press('email-guide-row');
  expect(h.text()).toContain('Gmail');
  expect(h.text()).toContain('Outlook');
  expect(h.text()).toContain('Not every payment will be caught');
  await h.unmount();
});

test('captureSources wrapper without a native module defaults every source to ON (email included)', async () => {
  jest.resetModules();
  jest.unmock('../src/native/captureSources');
  const { captureSources } = require('../src/native/captureSources');
  const s = await captureSources.status();
  expect(s.sms.enabled).toBe(true);
  expect(s.payments.enabled).toBe(true);
  expect(s.email.enabled).toBe(true);
  expect(s.email.permitted).toBe(false);
  await expect(captureSources.setEnabled('email', true)).resolves.toBeUndefined();
});

test('the new strings exist in English, Telugu and Hindi', () => {
  const keys = Object.keys(PART_TABLES.en).filter(k => k.startsWith('cap6.'));
  expect(keys.length).toBeGreaterThan(15);
  for (const k of [...keys, 'ui.source.email', 'ui.source.receipt', 'notif.email_review.title']) {
    expect(PART_TABLES.te[k]).toBeTruthy();
    expect(PART_TABLES.hi[k]).toBeTruthy();
  }
});
