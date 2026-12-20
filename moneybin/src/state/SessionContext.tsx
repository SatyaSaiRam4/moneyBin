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
import { withOfflineQueue } from '../services/offlineQueue';
import { googleSignIn } from '../native/googleSignIn';
import { secureStore } from '../native/secureStore';
import { registerThisPhone, setCaptureSession } from '../services/captureBinding';
import { requestReauth } from '../services/reauthBridge';
import { setLiveApi } from '../quickpay/liveApi';
import {
  createAuthClient,
  isAuthTokens,
  SessionManager,
  toTokens,
  type AuthClient,
  type AuthTokens,
  type AuthUser,
  type CodePurpose,
  type ProofInput,
  type TokenPair,
} from './auth';

export type Session = { mode: 'demo' } | ({ mode: 'real' } & AuthTokens);

const KEY = 'mt.session.v2';
const LEGACY_KEYS = ['mt.session.v1'];

interface SessionValue {
  session: Session | null;
  hydrated: boolean;
  api: Api | null;
  online: boolean;
  /** Signed-in account (real mode only). */
  user: AuthUser | null;
  /** Raw auth client (config, resend, forgot…). */
  auth: AuthClient;
  startDemo: () => void;
  /** Throws ApiError; `email_not_verified` means a code was sent — go verify. */
  signIn: (email: string, password: string) => Promise<void>;
  /** Creates the account and sends a verification code. */
  signUp: (name: string, email: string, password: string) => Promise<void>;
  verifyEmail: (email: string, code: string) => Promise<void>;
  resendCode: (email: string, purpose: CodePurpose) => Promise<void>;
  /** Shows the Google picker, exchanges the ID token. Throws GoogleSignInError | ApiError. */
  signInWithGoogle: (webClientId: string) => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (
    email: string,
    code: string,
    newPassword: string,
  ) => Promise<void>;
  updateName: (name: string) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
  /** Signs out locally; server revocation is best-effort. */
  signOut: () => Promise<void>;
  /** Phase 1B: take a TokenPair from any sign-in flow (phone code, second factor…). */
  acceptTokens: (pair: TokenPair) => void;
  /** "Confirm it's you": re-check with a password / code / Google; keeps the new access token. */
  confirmIdentity: (proof: ProofInput) => Promise<void>;
  /** Refresh the cached account (after linking / removing a sign-in way). */
  reloadUser: () => Promise<void>;
  /** The sign-in ended by itself (refresh refused): the sign-in screen says "Please sign in again". */
  sessionEnded: boolean;
}

const Ctx = createContext<SessionValue | null>(null);

const tokensOf = (s: { mode: 'real' } & AuthTokens): AuthTokens => ({
  access_token: s.access_token,
  refresh_token: s.refresh_token,
  expires_at: s.expires_at,
  user: s.user,
});

export function SessionProvider({
  children,
  initialSession,
  authClient,
}: {
  children: React.ReactNode;
  /** Pass to skip secure-store hydration (tests, previews). */
  initialSession?: Session | null;
  /** Override the auth client (tests). */
  authClient?: AuthClient;
}) {
  const [session, setSession] = useState<Session | null>(
    initialSession ?? null,
  );
  const [hydrated, setHydrated] = useState(initialSession !== undefined);
  const [online, setOnline] = useState(true);
  const [sessionEnded, setSessionEnded] = useState(false);

  const persist = useCallback((s: Session | null) => {
    setSession(s);
    (s
      ? secureStore.setItem(KEY, JSON.stringify(s))
      : secureStore.removeItem(KEY)
    ).catch(() => undefined);
  }, []);

  // One manager + client for the provider's lifetime.
  const managerRef = useRef<SessionManager | null>(null);
  const authRef = useRef<AuthClient | null>(null);
  if (!authRef.current) {
    authRef.current =
      authClient ??
      createAuthClient({
        getToken: () => managerRef.current?.getAccessToken() ?? null,
        onUnauthorized: () =>
          managerRef.current?.refresh() ?? Promise.resolve(false),
        onReauthRequired: requestReauth,
      });
  }
  const auth = authRef.current;
  if (!managerRef.current) {
    managerRef.current = new SessionManager({
      client: auth,
      onChange: (t, reason) => {
        persist(t ? { mode: 'real', ...t } : null);
        if (!t && reason === 'expired') {
          // The phone keeps reading payments for this account (owner-tagged queue, nothing is lost);
          // uploads wait for the next sign-in. Say so instead of looking like a silent logout.
          setCaptureSession(null);
          setSessionEnded(true);
        }
      },
    });
    if (initialSession && initialSession.mode === 'real') {
      managerRef.current.set(tokensOf(initialSession));
    }
  }
  const manager = managerRef.current;

  useEffect(() => {
    if (initialSession !== undefined) {
      return;
    }
    let alive = true;
    LEGACY_KEYS.forEach(k => secureStore.removeItem(k).catch(() => undefined));
    secureStore
      .getItem(KEY)
      .then(raw => {
        if (!alive || !raw) {
          return;
        }
        const parsed = JSON.parse(raw);
        if (parsed?.mode === 'demo') {
          setSession({ mode: 'demo' });
        } else if (parsed?.mode === 'real' && isAuthTokens(parsed)) {
          const real = parsed as { mode: 'real' } & AuthTokens;
          manager.set(tokensOf(real));
          setSession(real);
        }
      })
      .catch(() => undefined)
      .finally(() => alive && setHydrated(true));
    return () => {
      alive = false;
    };
  }, [initialSession, manager]);

  const establish = useCallback(
    (pair: TokenPair) => {
      const t = toTokens(pair);
      setSessionEnded(false);
      manager.set(t);
      persist({ mode: 'real', ...t });
    },
    [manager, persist],
  );

  const setUser = useCallback(
    (user: AuthUser) => {
      manager.setUser(user);
      const t = manager.current();
      if (t) {
        persist({ mode: 'real', ...t });
      }
    },
    [manager, persist],
  );

  // Refresh the cached profile once per signed-in launch (verified flag, name…).
  const mode = session?.mode ?? null;
  useEffect(() => {
    if (mode !== 'real' || !hydrated) {
      return;
    }
    let alive = true;
    auth
      .me()
      .then(u => alive && manager.current() && setUser(u))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [mode, hydrated, auth, manager, setUser]);

  const api = useMemo<Api | null>(() => {
    if (mode === 'demo') {
      return createMockApi();
    }
    if (mode === 'real') {
      // offline manual entries are queued per signed-in user (A13)
      return withOfflineQueue(
        createRealApi({
          getToken: () => manager.getAccessToken(),
          onUnauthorized: () => manager.refresh(),
          onReauthRequired: requestReauth,
          onConnectivity: setOnline,
        }),
        () => manager.current()?.user.id ?? null,
      );
    }
    return null;
  }, [mode, manager]);

  // background pieces (notification note sender, small Maya card) reuse this client while the app runs
  useEffect(() => {
    setLiveApi(api);
    return () => setLiveApi(null);
  }, [api]);

  // Phase 1B: register this phone and settle payment-reading ownership once per signed-in launch.
  const userId = session?.mode === 'real' ? session.user.id : null;
  useEffect(() => {
    if (!api || api.mode !== 'real' || !userId) {
      return;
    }
    registerThisPhone(api, userId).catch(() => undefined);
  }, [api, userId]);

  const signOut = useCallback(async () => {
    const t = manager.current();
    manager.set(null);
    persist(null);
    // Uploads pause; the phone keeps reading payments for their owner (queued, encrypted).
    setCaptureSession(null);
    if (t) {
      // Best effort: the local sign-out already happened.
      auth.logout(t.refresh_token).catch(() => undefined);
      if (t.user.providers.includes('google')) {
        googleSignIn.signOut().catch(() => undefined);
      }
    }
  }, [auth, manager, persist]);

  const user = session?.mode === 'real' ? session.user : null;

  const value = useMemo<SessionValue>(
    () => ({
      session,
      hydrated,
      api,
      online: mode === 'demo' ? true : online,
      user,
      auth,
      startDemo: () => {
        manager.set(null);
        persist({ mode: 'demo' });
      },
      signIn: async (email, password) => {
        establish(await auth.login(email, password));
      },
      signUp: async (name, email, password) => {
        await auth.signup(email, password, name);
      },
      verifyEmail: async (email, code) => {
        establish(await auth.verifyEmail(email, code));
      },
      resendCode: async (email, purpose) => {
        await auth.resendCode(email, purpose);
      },
      signInWithGoogle: async webClientId => {
        const idToken = await googleSignIn.signIn(webClientId);
        establish(await auth.google(idToken));
      },
      forgotPassword: async email => {
        await auth.forgotPassword(email);
      },
      resetPassword: async (email, code, newPassword) => {
        establish(await auth.resetPassword(email, code, newPassword));
      },
      updateName: async name => {
        setUser(await auth.updateMe({ name: name.trim() }));
      },
      changePassword: async (current, next) => {
        await auth.changePassword(current, next);
      },
      signOut,
      acceptTokens: establish,
      confirmIdentity: async proof => {
        const r = await auth.reauth(proof);
        manager.setAccessToken(r.access_token, r.expires_in);
        const t = manager.current();
        if (t) {
          persist({ mode: 'real', ...t });
        }
      },
      reloadUser: async () => {
        setUser(await auth.me());
      },
      sessionEnded,
    }),
    [
      session,
      hydrated,
      api,
      online,
      mode,
      user,
      auth,
      manager,
      persist,
      establish,
      setUser,
      signOut,
      sessionEnded,
    ],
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
