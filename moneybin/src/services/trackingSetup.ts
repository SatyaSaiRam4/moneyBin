/**
 * "Set up tracking": one button turns everything on. The steps run one after another; after each
 * system screen the app waits for the user to come back, re-checks, and moves on.
 *
 *   1. alerts   — allow alerts from Money Bin (POST_NOTIFICATIONS)
 *   2. sms      — allow bank SMS (RECEIVE_SMS + READ_SMS, one dialog), then read the last 90 days
 *   3. access   — allow reading payment notifications (system notification-access page)
 *   4. battery  — don't let the phone stop Money Bin (battery exemption)
 * (The microphone for Maya is asked the first time Maya is used — not here.)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { localNotify } from '../native/localNotify';
import { notificationCapture } from '../native/notificationCapture';
import { smsInbox, type SmsCatchUp } from '../native/smsInbox';
import { kickCaptureSync } from './captureSync';

export type SetupStep = 'alerts' | 'sms' | 'access' | 'battery';
export const SETUP_STEPS: SetupStep[] = ['alerts', 'sms', 'access', 'battery'];
export type SetupStatus = Record<SetupStep, boolean>;

export const EMPTY_STATUS: SetupStatus = {
  alerts: false,
  sms: false,
  access: false,
  battery: false,
};

/** Tracking cannot work without these (battery is only a "keep running" nicety). */
export const REQUIRED_STEPS: SetupStep[] = ['alerts', 'sms', 'access'];
export const requiredOn = (s: SetupStatus): boolean =>
  REQUIRED_STEPS.every(k => s[k]);

/** Everything is on. */
export const allOn = (s: SetupStatus): boolean => SETUP_STEPS.every(k => s[k]);

/** Steps still to do, in order. */
export const stepsLeft = (s: SetupStatus): SetupStep[] =>
  SETUP_STEPS.filter(k => !s[k]);

/** The first step not yet done (what the guided run does next), or null when all is on. */
export const nextStep = (s: SetupStatus): SetupStep | null =>
  stepsLeft(s)[0] ?? null;

export interface SetupDeps {
  /** Is this step on right now? */
  check(step: SetupStep): Promise<boolean>;
  /** Ask / open the system screen; resolves once the user is back in the app. */
  perform(step: SetupStep): Promise<void>;
}

/**
 * The guided sequence. Skips steps that are already on, performs each missing one once, re-checks,
 * and carries on even if the user said no (so it can never loop). Returns the final status.
 */
export async function runSetup(
  deps: SetupDeps,
  onCurrent?: (step: SetupStep | null) => void,
  onStatus?: (s: SetupStatus) => void,
): Promise<SetupStatus> {
  const status: SetupStatus = { ...EMPTY_STATUS };
  for (const step of SETUP_STEPS) {
    status[step] = await deps.check(step);
  }
  onStatus?.({ ...status });
  for (const step of SETUP_STEPS) {
    if (status[step]) {
      continue;
    }
    onCurrent?.(step);
    try {
      await deps.perform(step);
    } catch {
      // a refused / missing system screen just leaves the line unticked
    }
    status[step] = await deps.check(step);
    onStatus?.({ ...status });
  }
  onCurrent?.(null);
  return status;
}

/** Resolves when the user comes back to the app (or straight away if no system screen opened). */
export function waitForReturn(
  openedWithinMs = 2500,
  maxMs = 10 * 60_000,
): Promise<void> {
  return new Promise(resolve => {
    let left = false;
    const done = () => {
      sub.remove();
      clearTimeout(opened);
      clearTimeout(max);
      resolve();
    };
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active') {
        left = true;
      } else if (left) {
        // give the screen a moment to settle before re-checking
        setTimeout(done, 400);
      }
    });
    const opened = setTimeout(() => {
      if (!left) {
        done();
      }
    }, openedWithinMs);
    const max = setTimeout(done, maxMs);
  });
}

/** What the last EXPLICIT 3-month bank-SMS import found ("Found N bank messages"). Never set by normal recording. */
let lastImport: SmsCatchUp | null = null;
export const setLastSmsImport = (r: SmsCatchUp | null): void => {
  lastImport = r;
};
export const getLastSmsImport = (): SmsCatchUp | null => lastImport;

export const trackingSupported = (): boolean =>
  notificationCapture.isSupported();


/** Real checks / system screens. */
export const nativeDeps: SetupDeps = {
  async check(step) {
    if (!trackingSupported()) {
      return true;
    }
    switch (step) {
      case 'alerts':
        return localNotify.isSupported() ? localNotify.hasPermission() : true;
      case 'sms':
        return smsInbox.hasPermissions();
      case 'access':
        return notificationCapture.hasPermission();
      case 'battery': {
        const d = await notificationCapture.getDiagnostics().catch(() => null);
        // unknown (old native build) counts as done: nothing we can ask
        return d?.batteryOptimizationExempt !== false;
      }
    }
  },
  async perform(step) {
    switch (step) {
      case 'alerts': {
        if (Platform.OS === 'android' && Number(Platform.Version) < 33) {
          return;
        }
        const ok = await localNotify.requestPermission();
        if (!ok) {
          // "don't ask again": the system page for this app's alerts
          await localNotify.openSettings();
          await waitForReturn();
        }
        return;
      }
      case 'sms': {
        // One system dialog for "receive" + "read". On sideloaded installs Android may block it
        // ("Restricted setting"): the wizard then shows how to allow it in the app's info page.
        const r = await smsInbox.requestPermissions();
        if (r === 'never') {
          await notificationCapture.openAppDetails();
          await waitForReturn();
        }
        if (await smsInbox.hasPermissions()) {
          // Recording starts now (a new profile) or from where the server's data ends (a returning one);
          // it never back-fills history by itself. The 3-month import is a separate, explicit choice.
          kickCaptureSync();
        }
        return;
      }
      case 'access':
        await notificationCapture.openPermissionSettings();
        await waitForReturn();
        return;
      case 'battery':
        await notificationCapture.openBatterySettings();
        await waitForReturn();
        return;
    }
  },
};

export interface TrackingSetup {
  supported: boolean;
  status: SetupStatus;
  /** True once the first check has finished. */
  ready: boolean;
  running: boolean;
  current: SetupStep | null;
  /** Steps the guided run already tried and the user left off. */
  tried: Set<SetupStep>;
  allOn: boolean;
  /** Bank payment messages found in the inbox by the last import (null = none run yet). */
  smsFound: number | null;
  /** "Turn everything on". */
  turnOn: () => Promise<void>;
  /** Do just one step again. */
  doStep: (step: SetupStep) => Promise<void>;
  refresh: () => Promise<void>;
  /** The system settings page for ONE step (for a permission that was blocked); status re-checks on return. */
  openSettings: (step: SetupStep) => Promise<void>;
  openAppSettings: () => void;
}

export function useTrackingSetup(deps: SetupDeps = nativeDeps): TrackingSetup {
  const [status, setStatus] = useState<SetupStatus>(EMPTY_STATUS);
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState(false);
  const [current, setCurrent] = useState<SetupStep | null>(null);
  const [tried, setTried] = useState<Set<SetupStep>>(new Set());
  const [smsFound, setSmsFound] = useState<number | null>(
    () => lastImport?.found ?? null,
  );
  const alive = useRef(true);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    const next = { ...EMPTY_STATUS };
    for (const s of SETUP_STEPS) {
      next[s] = await deps.check(s);
    }
    if (alive.current) {
      setStatus(next);
      setReady(true);
    }
  }, [deps]);

  useEffect(() => {
    alive.current = true;
    refresh().catch(() => undefined);
    const sub = AppState.addEventListener(
      'change',
      s => s === 'active' && !busy.current && refresh().catch(() => undefined),
    );
    return () => {
      alive.current = false;
      sub.remove();
    };
  }, [refresh]);

  const turnOn = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setRunning(true);
    try {
      const before = status;
      const final = await runSetup(
        deps,
        s => alive.current && setCurrent(s),
        s => alive.current && setStatus(s),
      );
      kickCaptureSync(); // upload what was just found, now
      if (alive.current) {
        void final;
        setSmsFound(lastImport?.found ?? null);
        setTried(t => new Set([...t, ...SETUP_STEPS.filter(k => !before[k])]));
      }
    } finally {
      busy.current = false;
      if (alive.current) {
        setRunning(false);
        setCurrent(null);
      }
    }
  }, [deps, status]);

  const doStep = useCallback(
    async (step: SetupStep) => {
      if (busy.current) {
        return;
      }
      busy.current = true;
      setRunning(true);
      setCurrent(step);
      try {
        await deps.perform(step).catch(() => undefined);
        setTried(t => new Set(t).add(step));
        kickCaptureSync();
        if (alive.current) {
          setSmsFound(lastImport?.found ?? null);
        }
      } finally {
        busy.current = false;
        await refresh();
        if (alive.current) {
          setRunning(false);
          setCurrent(null);
        }
      }
    },
    [deps, refresh],
  );

  const openSettings = useCallback(
    async (step: SetupStep) => {
      try {
        if (step === 'alerts') {
          await localNotify.openSettings();
        } else if (step === 'sms') {
          await notificationCapture.openAppDetails();
        } else if (step === 'access') {
          await notificationCapture.openPermissionSettings();
        } else {
          await notificationCapture.openBatterySettings();
        }
        await waitForReturn();
      } catch {
        // no settings page on this phone: nothing to open
      }
      await refresh();
    },
    [refresh],
  );

  return {
    supported: trackingSupported(),
    status,
    ready,
    running,
    current,
    tried,
    allOn: allOn(status),
    smsFound,
    turnOn,
    doStep,
    refresh,
    openSettings,
    openAppSettings: () => {
      notificationCapture.openAppDetails().catch(() => undefined);
    },
  };
}
