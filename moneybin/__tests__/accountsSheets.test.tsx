/** Sign-out sheet, "payments on this phone are tracked for…" sheet and the waiting line. */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { en } from '../src/i18n/en';
import { PART_TABLES } from '../src/i18n/parts';
import { PrefsProvider } from '../src/state/PrefsContext';
import { ToastProvider } from '../src/state/ToastContext';
import { ThemeProvider } from '../src/theme';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

const mockState: {
  waiting: { mine: number; others: number; total: number; reason: string; overflowDropped: number };
  session: Record<string, unknown> | null;
  summary: { total: number; byOwner: Record<string, number>; bound: string | null; overflowDropped: number };
} = {
  waiting: { mine: 0, others: 0, total: 0, reason: 'none', overflowDropped: 0 },
  session: null,
  summary: { total: 0, byOwner: {}, bound: null, overflowDropped: 0 },
};

jest.mock('../src/state/SessionContext', () => ({
  useSession: () => ({
    user: { id: 'B', email: 'satya@gmail.com', phone: null, providers: ['google'] },
    api: { mode: 'real' },
  }),
}));
jest.mock('../src/services/useCaptureWaiting', () => ({
  useCaptureWaiting: () => ({ waiting: mockState.waiting, reload: () => undefined }),
}));
jest.mock('../src/services/useCaptureSession', () => ({
  useCaptureSession: () => mockState.session,
}));
jest.mock('../src/native/notificationCapture', () => {
  const actual = jest.requireActual('../src/native/notificationCapture');
  return {
    ...actual,
    notificationCapture: {
      ...actual.notificationCapture,
      isSupported: () => true,
      getOwner: async () => mockState.summary.bound,
      queueSummary: async () => mockState.summary,
    },
  };
});

import { SignOutSheet } from '../src/screens/settings/SignOutSheet';
import {
  TrackingOwnerSheet,
  WaitingLine,
} from '../src/screens/settings/TrackingOwnerSheet';

const all = { ...(en as Record<string, string>), ...PART_TABLES.en };
const say = (k: string, v: Record<string, string | number> = {}) =>
  Object.entries(v).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), all[k]);

const textOf = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
    .join(' | ');

async function render(el: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ onboarded: true } as never}>
        <ThemeProvider name="light">
          <ToastProvider>{el}</ToastProvider>
        </ThemeProvider>
      </PrefsProvider>,
    );
  });
  return tree;
}

beforeEach(() => {
  mockState.waiting = { mine: 0, others: 0, total: 0, reason: 'none', overflowDropped: 0 };
  mockState.session = null;
  mockState.summary = { total: 0, byOwner: {}, bound: null, overflowDropped: 0 };
});

describe('SignOutSheet', () => {
  it('is never a silent logout: names the account and says what happens to tracking', async () => {
    mockState.session = { userId: 'B', owner: true, serverOwner: 'this_profile', ownerMasked: 's***@gmail.com' };
    const tree = await render(<SignOutSheet visible onClose={() => undefined} onConfirm={() => undefined} />);
    const t = textOf(tree);
    expect(t).toContain('Sign out of s***@gmail.com?');
    expect(t).toContain(say('acc.out1'));
    expect(t).toContain(say('acc.out2'));
    expect(t).toContain(say('acc.out3', { who: 's***@gmail.com' }));
    expect(t).not.toContain('waiting on this phone');
    expect(tree.root.findAllByProps({ testID: 'signout-confirm' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'signout-cancel' }).length).toBeGreaterThan(0);
  });
  it('shows the waiting count when payments are waiting', async () => {
    mockState.session = { userId: 'B', owner: true };
    mockState.waiting = { mine: 4, others: 0, total: 4, reason: 'none', overflowDropped: 0 };
    const tree = await render(<SignOutSheet visible onClose={() => undefined} onConfirm={() => undefined} />);
    expect(textOf(tree)).toContain('4 payments are waiting on this phone.');
  });
  it('an account that does not own tracking is told tracking stays with the other account', async () => {
    mockState.session = { userId: 'B', owner: false, serverOwner: 'other_profile', ownerMasked: 'm***@gmail.com' };
    const tree = await render(<SignOutSheet visible onClose={() => undefined} onConfirm={() => undefined} />);
    const t = textOf(tree);
    expect(t).toContain('Payment tracking on this phone stays with m***@gmail.com.');
    expect(t).not.toContain(say('acc.out2'));
  });
  it('confirm and cancel call their handlers', async () => {
    mockState.session = { userId: 'B', owner: true };
    const onConfirm = jest.fn();
    const onClose = jest.fn();
    const tree = await render(<SignOutSheet visible onClose={onClose} onConfirm={onConfirm} />);
    const press = async (id: string) =>
      ReactTestRenderer.act(async () => {
        tree.root.findAllByProps({ testID: id }).find(n => typeof n.props.onPress === 'function')!.props.onPress();
      });
    await press('signout-cancel');
    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    await press('signout-confirm');
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('TrackingOwnerSheet', () => {
  it('names the other account; "Keep it there" is first; no checkbox when nothing waits', async () => {
    mockState.session = { userId: 'B', owner: false, serverOwner: 'other_profile', ownerMasked: 's***@gmail.com', deviceId: 'd' };
    mockState.summary = { total: 0, byOwner: {}, bound: 'A', overflowDropped: 0 };
    const tree = await render(<TrackingOwnerSheet visible onClose={() => undefined} />);
    const t = textOf(tree);
    expect(t).toContain('Payments on this phone are tracked for s***@gmail.com.');
    expect(t).toContain('Keep it there');
    expect(t).toContain('Track for this account');
    expect(tree.root.findAllByProps({ testID: 'tracking-move-waiting' })).toHaveLength(0);
  });
  it('offers to move waiting payments (ON by default) with a plain warning', async () => {
    mockState.session = { userId: 'B', owner: false, serverOwner: 'other_profile', ownerMasked: 's***@gmail.com', deviceId: 'd' };
    mockState.summary = { total: 62, byOwner: { A: 62 }, bound: 'A', overflowDropped: 0 };
    const tree = await render(<TrackingOwnerSheet visible onClose={() => undefined} />);
    const t = textOf(tree);
    expect(t).toContain('Also move 62 waiting payments here');
    expect(t).toContain('They will leave the other account.');
    const box = tree.root.findAllByProps({ testID: 'tracking-move-waiting' })[0];
    expect(box.props.accessibilityState.checked).toBe(true);
  });
  it('"Keep it there" changes nothing and just closes', async () => {
    mockState.session = { userId: 'B', owner: false, serverOwner: 'other_profile', ownerMasked: 's***@gmail.com', deviceId: 'd' };
    const onClose = jest.fn();
    const tree = await render(<TrackingOwnerSheet visible onClose={onClose} />);
    await ReactTestRenderer.act(async () => {
      tree.root.findAllByProps({ testID: 'tracking-keep' }).find(n => typeof n.props.onPress === 'function')!.props.onPress();
    });
    expect(onClose).toHaveBeenCalledWith(false);
  });
});

describe('WaitingLine', () => {
  it('is hidden when nothing waits', async () => {
    const tree = await render(<WaitingLine />);
    expect(tree.root.findAllByProps({ testID: 'waiting-line' })).toHaveLength(0);
  });
  it('says how many and why in one line each', async () => {
    mockState.waiting = { mine: 3, others: 0, total: 3, reason: 'offline', overflowDropped: 0 };
    const tree = await render(<WaitingLine />);
    const t = textOf(tree);
    expect(t).toContain('3 payments waiting to be saved');
    expect(t).toContain('No connection. Trying again soon.');
  });
  it('uses the singular for one', async () => {
    mockState.waiting = { mine: 1, others: 0, total: 1, reason: 'sign_in_again', overflowDropped: 0 };
    const tree = await render(<WaitingLine />);
    expect(textOf(tree)).toContain('1 payment waiting to be saved');
  });
});
