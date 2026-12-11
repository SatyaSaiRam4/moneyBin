import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Api } from '../api/Api';
import { createMockApi } from '../api/mock/mockApi';
import { createRealApi } from '../api/realApi';
import { secureStore } from '../native/secureStore';
import {
  refreshSession,
  signInWithPassword,
  signUp as authSignUp,
  type AuthSession,
} from './auth';

export type Session = { mode: 'demo' } | ({ mode: 'real' } & AuthSession);

const KEY = 'mt.session.v1';

interface SessionValue {
  session: Session | null;
  hydrated: boolean;
  api: Api | null;
  online: boolean;
  startDemo: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  /** Resolves true when signed in, false when email confirmation is required. */
  signUp: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<SessionValue | null>(null);

export function SessionProvider({
  children,
  initialSession,
}: {
  children: React.ReactNode;
  /** Pass to skip secure-store hydration (tests, previews). */
  initialSession?: Session | null;
}) {
  const [session, setSession] = useState<Session | null>(
    initialSession ?? null,
  );
  const [hydrated, setHydrated] = useState(initialSession !== undefined);
  const [online, setOnline] = useState(true);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  useEffect(() => {
    if (initialSession !== undefined) {
      return;
    }
    let alive = true;
    secureStore
      .getItem(KEY)
      .then(raw => {
        if (alive && raw) {
          setSession(JSON.parse(raw));
        }
      })
      .catch(() => undefined)
      .finally(() => alive && setHydrated(true));
    return () => {
      alive = false;
    };
  }, [initialSession]);

  const persist = useCallback((s: Session | null) => {
    setSession(s);
    (s
      ? secureStore.setItem(KEY, JSON.stringify(s))
      : secureStore.removeItem(KEY)
    ).catch(() => undefined);
  }, []);

  const refreshing = useRef<Promise<boolean> | null>(null);
  const tryRefresh = useCallback(async (): Promise<boolean> => {
    const s = sessionRef.current;
    if (!s || s.mode !== 'real') {
      return false;
    }
    if (!refreshing.current) {
      refreshing.current = refreshSession(s.refresh_token)
        .then(next => {
          const merged: Session = {
            mode: 'real',
            ...next,
            email: next.email ?? s.email,
          };
          sessionRef.current = merged;
          persist(merged);
          return true;
        })
        .catch(() => false)
        .finally(() => {
          refreshing.current = null;
        });
    }
    return refreshing.current;
  }, [persist]);

  const mode = session?.mode ?? null;
  const api = useMemo<Api | null>(() => {
    if (mode === 'demo') {
      return createMockApi();
    }
    if (mode === 'real') {
      return createRealApi({
        getToken: () => {
          const s = sessionRef.current;
          return s && s.mode === 'real' ? s.access_token : null;
        },
        onUnauthorized: tryRefresh,
        onConnectivity: setOnline,
      });
    }
    return null;
  }, [mode, tryRefresh]);

  const value = useMemo<SessionValue>(
    () => ({
      session,
      hydrated,
      api,
      online: mode === 'demo' ? true : online,
      startDemo: () => persist({ mode: 'demo' }),
      signIn: async (email, password) => {
        const s = await signInWithPassword(email.trim(), password);
        persist({ mode: 'real', ...s });
      },
      signUp: async (email, password) => {
        const s = await authSignUp(email.trim(), password);
        if (s) {
          persist({ mode: 'real', ...s });
          return true;
        }
        return false;
      },
      signOut: async () => {
        persist(null);
      },
    }),
    [session, hydrated, api, online, mode, persist],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) {
    throw new Error('useSession outside SessionProvider');
  }
  return v;
}

export function useApi(): Api {
  const { api } = useSession();
  if (!api) {
    throw new Error('No API — not signed in');
  }
  return api;
}
