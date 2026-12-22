/** Banks you use (onboarding + Settings) and the Tracking coverage card. */
import { NativeModules, Platform } from 'react-native';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.useFakeTimers();

const exists = (h: { tree: { root: { findAllByProps: (p: object) => unknown[] } } }, id: string) =>
  h.tree.root.findAllByProps({ testID: id }).length > 0;

describe('Banks you use', () => {
  test('search, pick several, two limit lines, badges and start dates', async () => {
    const h = await renderApp({ seenGuides: ['tracking'] });
    await h.go('settings', 'Banks');
    let txt = h.text();
    expect(txt).toContain('Banks you use');
    // empty search: NO bank list, only the hint and the empty "Your banks" state
    expect(txt).not.toContain('Canara Bank');
    expect(txt).not.toContain('State Bank of India');
    expect(exists(h, 'bank-results')).toBe(false);
    expect(exists(h, 'bank-hint')).toBe(true);
    expect(exists(h, 'bank-empty')).toBe(true);
    expect(txt).toContain('Smaller payments may still be captured from PhonePe');
    // typing by name shows only matches
    await h.type('bank-search', 'canara');
    txt = h.text();
    expect(txt).toContain('Canara Bank');
    expect(txt).not.toContain('HDFC Bank');
    expect(txt).toContain('Out above ₹200');
    expect(txt).toContain('In above ₹500');
    expect(txt).toContain('From 1 January 2027');
    expect(txt).toContain('Verified');
    // typing by short name works too
    await h.type('bank-search', 'CNRB');
    expect(h.text()).toContain('Canara Bank');
    await h.type('bank-search', 'indus');
    txt = h.text();
    expect(txt).toContain('Not confirmed');
    expect(txt).toContain('Start date not confirmed');
    await h.type('bank-search', 'baroda');
    expect(h.text()).toContain('RBI rule');
    // a short search never lists more than eight banks
    await h.type('bank-search', 'bank');
    const ids = new Set(
      h.tree.root
        .findAll((n: any) => typeof n.props.testID === 'string' && /^bank-[A-Z]+$/.test(n.props.testID) && n.props.accessibilityRole === 'checkbox')
        .map((n: any) => n.props.testID),
    );
    expect(ids.size).toBeLessThanOrEqual(8);
    expect(ids.size).toBeGreaterThan(0);
    expect(exists(h, 'bank-more')).toBe(true);
    await h.type('bank-search', 'sbi');
    txt = h.text();
    expect(txt).toContain('State Bank of India');
    expect(txt).not.toContain('Canara Bank');
    await h.press('bank-SBI');
    await h.type('bank-search', 'hdfc');
    await h.press('bank-HDFC');
    await h.type('bank-search', '');
    // chosen banks stay in "Your banks" with their Out / In pills, even with an empty search
    expect(exists(h, 'bank-chips')).toBe(true);
    expect(exists(h, 'picked-SBI')).toBe(true);
    expect(exists(h, 'bank-results')).toBe(false);
    expect(h.text()).toContain('Your banks');
    await h.press('banks-save');
    const mine = await h.settle(h.api.getMyBanks());
    expect(mine.banks.map(b => b.id).sort()).toEqual(['HDFC', 'SBI']);
    await h.unmount();
  }, 30000);

  test('a bank limit from a newer set shows as "Since" only after its date', async () => {
    const { startLabel } = require('../src/screens/settings/BankPicker');
    const t = (k: string, v?: Record<string, string | number>) => `${k}:${v?.date ?? ''}`;
    expect(startLabel(t, { effective_date: '2027-01-01' }, '2026-12-31')).toBe('cov.from:1 ui.month.1: 2027');
    expect(startLabel(t, { effective_date: '2027-01-01' }, '2027-01-01')).toBe('cov.since:1 ui.month.1: 2027');
    expect(startLabel(t, { effective_date: null })).toBe('cov.dateUnknown:');
  });
});

describe('Tracking coverage card', () => {
  const realOS = Platform.OS;
  afterEach(() => {
    Platform.OS = realOS;
    delete (NativeModules as Record<string, unknown>).CaptureSources;
  });

  test('without native support: no switches, honest notes, smallest seen, banks row', async () => {
    const h = await renderApp({ seenGuides: ['tracking'] });
    await h.go('settings', 'SetupTracking');
    const txt = h.text();
    expect(txt).toContain('Tracking coverage');
    expect(txt).toContain('Bank SMS');
    expect(txt).toContain('Payment apps');
    expect(txt).toContain('Email alerts');
    expect(txt).toContain('Last payment saved');
    expect(txt).toContain('Last sync');
    expect(txt).toContain('Smallest seen · in');
    expect(txt).toContain('Smallest seen · out');
    expect(txt).toContain('It is not a bank limit');
    expect(txt).toContain('cannot read your whole mailbox');
    expect(h.has('cov-banks')).toBe(true);
    expect(exists(h, 'cov-switch-email')).toBe(false);
    await h.unmount();
  }, 30000);

  test('with the native module: a switch per allowed source, "Turn on" for a missing permission', async () => {
    Platform.OS = 'android';
    const calls: unknown[][] = [];
    (NativeModules as Record<string, unknown>).CaptureSources = {
      status: async () => ({
        sms: { permitted: true, enabled: true, lastCaptureAt: null },
        payments: { permitted: false, enabled: false, lastCaptureAt: null },
        email: { permitted: true, enabled: false, lastCaptureAt: null },
      }),
      setEnabled: async (...a: unknown[]) => {
        calls.push(['set', ...a]);
      },
      openPermissionSettings: async (...a: unknown[]) => {
        calls.push(['open', ...a]);
      },
    };
    const h = await renderApp({ seenGuides: ['tracking'] });
    await h.go('settings', 'SetupTracking');
    expect(exists(h, 'cov-switch-sms')).toBe(true);
    expect(exists(h, 'cov-switch-email')).toBe(true);
    expect(h.has('cov-allow-payments')).toBe(true);
    expect(exists(h, 'cov-switch-payments')).toBe(false);
    expect(h.text()).toContain('Not allowed');
    await h.press('cov-allow-payments');
    expect(calls).toContainEqual(['open', 'payments']);
    await h.unmount();
  }, 30000);

  test('chosen banks appear with both limits', async () => {
    const h = await renderApp({ seenGuides: ['tracking'] });
    await h.settle(h.api.setMyBanks(['CANARA']));
    await h.go('settings', 'SetupTracking');
    const txt = h.text();
    expect(txt).toContain('Canara Bank');
    expect(txt).toContain('Out above ₹200');
    expect(txt).toContain('In above ₹500');
    await h.unmount();
  }, 30000);
});

describe('Onboarding: Banks you use comes after tracking and can be skipped', () => {
  const React = require('react');
  const ReactTestRenderer = require('react-test-renderer');
  const { Onboarding } = require('../src/screens/onboarding/Onboarding');
  const { PrefsProvider } = require('../src/state/PrefsContext');
  const { SessionProvider } = require('../src/state/SessionContext');
  const { ToastProvider } = require('../src/state/ToastContext');
  const { ThemeProvider } = require('../src/theme');

  async function mount(onFinish: () => void) {
    let tree: { root: any; unmount: () => void };
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        React.createElement(
          PrefsProvider,
          { initial: { onboarded: false } },
          React.createElement(
            SessionProvider,
            { initialSession: { mode: 'demo' } },
            React.createElement(
              ThemeProvider,
              { name: 'light' },
              React.createElement(
                ToastProvider,
                null,
                React.createElement(Onboarding, { initialStep: 'banks', onFinish }),
              ),
            ),
          ),
        ),
      );
    });
    return tree!;
  }
  const press = async (tree: any, id: string) => {
    const n = tree.root.findAllByProps({ testID: id }).filter((x: any) => typeof x.props.onPress === 'function').pop();
    await ReactTestRenderer.act(async () => {
      n.props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(600);
    });
  };

  test('Skip finishes onboarding without choosing anything', async () => {
    const onFinish = jest.fn();
    const tree = await mount(onFinish);
    await press(tree, 'banks-continue'); // nothing chosen: the button reads Skip
    expect(onFinish).toHaveBeenCalledWith(null);
    ReactTestRenderer.act(() => tree.unmount());
  });

  test('choosing a bank turns Skip into Continue and saves the pick', async () => {
    const onFinish = jest.fn();
    const tree = await mount(onFinish);
    // nothing is listed until something is typed
    expect(tree.root.findAllByProps({ testID: 'bank-CANARA' }).length).toBe(0);
    const search = tree.root.findAllByProps({ testID: 'bank-search' }).filter((x: any) => typeof x.props.onChangeText === 'function').pop();
    await ReactTestRenderer.act(async () => {
      search.props.onChangeText('canara');
    });
    await press(tree, 'bank-CANARA');
    expect(tree.root.findAllByProps({ testID: 'picked-CANARA' }).length).toBeGreaterThan(0);
    const label = tree.root.findAll((n: any) => (n.type as unknown) === 'Text').map((n: any) => n.props.children).flat(Infinity).join(' ');
    expect(label).toContain('Continue');
    await press(tree, 'banks-continue');
    expect(onFinish).toHaveBeenCalledWith(null);
    ReactTestRenderer.act(() => tree.unmount());
  });
});
