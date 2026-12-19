import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { secureStore } from '../native/secureStore';
import { translate, type Lang, type StringKey, type Vars } from '../i18n';
import type { MayaPrefs } from '../maya/prefs';
import type { ThemeName } from '../theme';

export interface Prefs {
  language: Lang;
  /** 'system' follows the phone's light / dark setting. */
  theme: ThemeName | 'system';
  privacyMode: boolean;
  onboarded: boolean;
  appLock: boolean;
  /** Lock again after this many minutes in the background (0 = immediately). */
  lockTimeoutMin: 0 | 1 | 5 | 15;
  /** Offer fingerprint / face unlock on the lock screen. */
  lockBiometric: boolean;
  /** Length of the app PIN (4–6), so the lock screen knows when to check it. */
  pinLength: number;
  /** FLAG_SECURE: hide content in recents and block screenshots. */
  hideInRecents: boolean;
  /** C01: "what was it for?" notification right after a captured payment. */
  notifyPaymentPrompts: boolean;
  notifyBudgetAlerts: boolean;
  notifyDueReminders: boolean;
  notifyReviewDigest: boolean;
  quietHours: { enabled: boolean; start: string; end: string };
  /** Remembered safe-to-spend inputs (paise). */
  safeToSpend: {
    available: number;
    essentials: number;
    savings: number;
    buffer: number;
  } | null;
  /** Simple UI: "How does this work?" guides the user has already seen (auto-shown once). */
  seenGuides: string[];
  /** Maya's voice settings (see src/maya/prefs.ts; merged with defaults by mayaPrefs()). */
  maya?: Partial<MayaPrefs>;
}

export const DEFAULT_PREFS: Prefs = {
  language: 'en',
  theme: 'light',
  privacyMode: false,
  onboarded: false,
  appLock: false,
  lockTimeoutMin: 1,
  lockBiometric: true,
  pinLength: 4,
  hideInRecents: false,
  notifyPaymentPrompts: true,
  notifyBudgetAlerts: true,
  notifyDueReminders: true,
  notifyReviewDigest: false,
  quietHours: { enabled: false, start: '22:00', end: '07:00' },
  safeToSpend: null,
  seenGuides: [],
};

const KEY = 'mt.prefs.v1';

interface PrefsValue {
  prefs: Prefs;
  hydrated: boolean;
  update: (patch: Partial<Prefs>) => void;
  t: (key: StringKey, vars?: Vars) => string;
}

const Ctx = createContext<PrefsValue | null>(null);

export function PrefsProvider({
  children,
  initial,
}: {
  children: React.ReactNode;
  initial?: Partial<Prefs>;
}) {
  const [prefs, setPrefs] = useState<Prefs>({ ...DEFAULT_PREFS, ...initial });
  const [hydrated, setHydrated] = useState(!!initial);

  useEffect(() => {
    if (initial) {
      return;
    }
    let alive = true;
    secureStore
      .getItem(KEY)
      .then(raw => {
        if (alive && raw) {
          setPrefs(p => ({ ...p, ...JSON.parse(raw) }));
        }
      })
      .catch(() => undefined)
      .finally(() => alive && setHydrated(true));
    return () => {
      alive = false;
    };
  }, [initial]);

  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs(p => {
      const next = { ...p, ...patch };
      secureStore.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);

  const value = useMemo<PrefsValue>(
    () => ({
      prefs,
      hydrated,
      update,
      t: (k: StringKey, vars?: Vars) => translate(prefs.language, k, vars),
    }),
    [prefs, hydrated, update],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * Translator for components that may render outside PrefsProvider (falls back to English).
 * Screens can keep using `usePrefs().t`.
 */
export function useT(): (key: StringKey, vars?: Vars) => string {
  const v = useContext(Ctx);
  return v ? v.t : (k: StringKey, vars?: Vars) => translate('en', k, vars);
}

export function usePrefs(): PrefsValue {
  const v = useContext(Ctx);
  if (!v) {
    throw new Error('usePrefs outside PrefsProvider');
  }
  return v;
}
