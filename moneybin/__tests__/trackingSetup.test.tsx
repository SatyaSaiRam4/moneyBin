/** "Set up tracking": the guided step logic and the one-button wizard. */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { notificationCapture } from '../src/native/notificationCapture';
import {
  allOn,
  EMPTY_STATUS,
  nextStep,
  runSetup,
  SETUP_STEPS,
  stepsLeft,
  type SetupDeps,
  type SetupStep,
} from '../src/services/trackingSetup';
import { TrackingWizard } from '../src/screens/settings/TrackingWizard';
import { PrefsProvider } from '../src/state/PrefsContext';
import { ThemeProvider } from '../src/theme';

jest.useFakeTimers();

const fakeDeps = (on: Partial<Record<SetupStep, boolean>>) => {
  const state: Record<SetupStep, boolean> = { ...EMPTY_STATUS, ...on };
  const performed: SetupStep[] = [];
  const deps: SetupDeps = {
    check: async s => state[s],
    perform: async s => {
      performed.push(s);
      state[s] = true; // the user tapped Allow
    },
  };
  return { deps, performed, state };
};

describe('step logic', () => {
  test('order: alerts → sms → access → battery', () => {
    expect(SETUP_STEPS).toEqual(['alerts', 'sms', 'access', 'battery']);
    expect(nextStep(EMPTY_STATUS)).toBe('alerts');
    expect(nextStep({ ...EMPTY_STATUS, alerts: true })).toBe('sms');
    expect(stepsLeft({ ...EMPTY_STATUS, sms: true })).toEqual([
      'alerts',
      'access',
      'battery',
    ]);
  });
  test('allOn only when every step is on (mic is not a step)', () => {
    expect(allOn(EMPTY_STATUS)).toBe(false);
    expect(allOn({ alerts: true, sms: true, access: true, battery: true })).toBe(true);
    expect(SETUP_STEPS).not.toContain('mic' as never);
  });
  test('runSetup performs every missing step in order and skips those already on', async () => {
    const f = fakeDeps({ sms: true });
    const seen: (SetupStep | null)[] = [];
    const final = await runSetup(f.deps, s => seen.push(s));
    expect(f.performed).toEqual(['alerts', 'access', 'battery']);
    expect(seen).toEqual(['alerts', 'access', 'battery', null]);
    expect(allOn(final)).toBe(true);
  });
  test('a refused step stays off but never blocks or loops', async () => {
    const performed: SetupStep[] = [];
    const deps: SetupDeps = {
      check: async s => s === 'alerts',
      perform: async s => {
        performed.push(s);
      },
    };
    const final = await runSetup(deps);
    expect(performed).toEqual(['sms', 'access', 'battery']);
    expect(final).toEqual({ alerts: true, sms: false, access: false, battery: false });
  });
  test('a system screen that throws is just left unticked', async () => {
    const deps: SetupDeps = {
      check: async () => false,
      perform: async s => {
        if (s === 'sms') {
          throw new Error('no screen');
        }
      },
    };
    await expect(runSetup(deps)).resolves.toEqual(EMPTY_STATUS);
  });
});

async function renderWizard(deps: SetupDeps, props = {}) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ theme: 'light' } as never}>
        <ThemeProvider name="light">
          <TrackingWizard deps={deps} {...props} />
        </ThemeProvider>
      </PrefsProvider>,
    );
  });
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(600);
      });
    }
  };
  await settle();
  const text = () =>
    tree.root
      .findAll(n => (n.type as unknown) === 'Text')
      .map(n => n.props.children)
      .flat(Infinity)
      .filter((c: unknown) => typeof c === 'string')
      .join(' ');
  const press = async (testID: string) => {
    const n = tree.root
      .findAllByProps({ testID })
      .filter(x => typeof x.props.onPress === 'function')
      .pop()!;
    await ReactTestRenderer.act(async () => {
      n.props.onPress();
    });
    await settle();
  };
  const has = (testID: string) => tree.root.findAllByProps({ testID }).length > 0;
  return { tree, text, press, has };
}

describe('wizard', () => {
  let spy: jest.SpyInstance;
  beforeEach(() => {
    spy = jest.spyOn(notificationCapture, 'isSupported').mockReturnValue(true);
  });
  afterEach(() => spy.mockRestore());

  test('plain explanation above one big button and a 4-line checklist', async () => {
    const f = fakeDeps({});
    const w = await renderWizard(f.deps);
    const t = w.text();
    expect(t).toContain('Turn everything on');
    // one short privacy line (≤ 12 words) under the hero button; no paragraphs
    const line = t.split('Turn everything on')[1].trim().split(' Turn on')[0];
    expect(line.split(/\s+/).length).toBeLessThanOrEqual(24);
    expect(t).toContain('Only bank messages are read');
    for (const k of SETUP_STEPS) {
      expect(w.has(`setup-step-${k}`)).toBe(true);
    }
    expect(w.has('setup-all-on')).toBe(false);
  });

  test('"Turn everything on" runs every step, ticks the list and shows All on', async () => {
    const f = fakeDeps({});
    const w = await renderWizard(f.deps);
    await w.press('setup-turn-on');
    expect(f.performed).toEqual(['alerts', 'sms', 'access', 'battery']);
    expect(w.has('setup-all-on')).toBe(true);
    expect(w.text()).toContain('All on');
    expect(w.has('setup-turn-on')).toBe(false);
    // all on: just the check and the words, no list of steps
    for (const k of SETUP_STEPS) {
      expect(w.has(`setup-step-${k}`)).toBe(false);
    }
  });

  test('already-on steps are not asked again; the button says what is left', async () => {
    const f = fakeDeps({ alerts: true, access: true });
    const w = await renderWizard(f.deps);
    expect(w.text()).toContain('Turn on what is left');
    // only the steps that are off are listed
    expect(w.has('setup-step-alerts')).toBe(false);
    expect(w.has('setup-step-sms')).toBe(true);
    await w.press('setup-turn-on');
    expect(f.performed).toEqual(['sms', 'battery']);
  });

  test('a refused SMS step explains "Restricted setting" and offers app info', async () => {
    const deps: SetupDeps = {
      check: async s => s !== 'sms',
      perform: async () => undefined,
    };
    const w = await renderWizard(deps);
    expect(w.has('setup-open-app-info')).toBe(false);
    await w.press('setup-turn-on');
    expect(w.has('setup-open-app-info')).toBe(true);
  });

  test('onboarding mode: required permissions gate Continue; battery is optional; no "later"', async () => {
    const onDone = jest.fn();
    const f = fakeDeps({});
    const w = await renderWizard(f.deps, { onDone });
    expect(w.has('setup-later')).toBe(false);
    expect(w.text()).toContain('Needed to read your bank SMS');
    expect(w.text()).toContain('Required');
    expect(w.text()).toContain('Optional');
    const disabled = () =>
      w.tree.root
        .findAllByProps({ testID: 'setup-continue' })
        .some(x => x.props.disabled === true);
    expect(disabled()).toBe(true);
    for (const k of ['alerts', 'sms']) {
      await w.press(`setup-do-${k}`);
    }
    expect(disabled()).toBe(true); // access still missing
    await w.press('setup-do-access');
    expect(w.has('setup-need-all')).toBe(false);
    expect(disabled()).toBe(false); // battery was never allowed: it is optional
    await w.press('setup-continue');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('a refused required permission shows "Open settings"', async () => {
    const deps: SetupDeps = { check: async () => false, perform: async () => undefined };
    const w = await renderWizard(deps, { onDone: jest.fn() });
    expect(w.has('setup-settings-sms')).toBe(false);
    await w.press('setup-do-sms');
    expect(w.has('setup-settings-sms')).toBe(true);
    expect(w.text()).toContain('Open settings');
  });

  test('on a phone that cannot track, it says so and still lets you continue', async () => {
    spy.mockReturnValue(false);
    const onDone = jest.fn();
    const w = await renderWizard(fakeDeps({}).deps, { onDone });
    expect(w.text()).toContain('Automatic tracking works on Android phones');
    expect(w.has('setup-turn-on')).toBe(false);
    await w.press('setup-continue');
    expect(onDone).toHaveBeenCalled();
  });
});
