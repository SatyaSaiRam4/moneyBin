import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { secureStore } from '../native/secureStore';
import { translate, type Lang, type StringKey } from '../i18n';
import type { ThemeName } from '../theme';

export interface Prefs {
  language: Lang;
  theme: ThemeName;
  privacyMode: boolean;
  onboarded: boolean;
  appLock: boolean;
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
}

export const DEFAULT_PREFS: Prefs = {
  language: 'en',
  theme: 'dark',
  privacyMode: false,
  onboarded: false,
  appLock: false,
  notifyBudgetAlerts: true,
  notifyDueReminders: true,
  notifyReviewDigest: false,
  quietHours: { enabled: true, start: '22:00', end: '07:00' },
  safeToSpend: null,
};

const KEY = 'mt.prefs.v1';

interface PrefsValue {
  prefs: Prefs;
  hydrated: boolean;
  update: (patch: Partial<Prefs>) => void;
  t: (key: StringKey) => string;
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
      t: (k: StringKey) => translate(prefs.language, k),
    }),
    [prefs, hydrated, update],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): PrefsValue {
  const v = useContext(Ctx);
  if (!v) {
    throw new Error('usePrefs outside PrefsProvider');
  }
  return v;
}
