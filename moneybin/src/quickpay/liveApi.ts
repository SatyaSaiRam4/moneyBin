/**
 * The API client for code that runs without the app screen: the headless note sender and the small Maya card.
 *
 * - App UI running (any screen): reuse ITS client (`setLiveApi`, set by the session provider), so tokens are
 *   refreshed in one place only: refresh tokens rotate, a second refresher would sign the app out.
 * - Cold start (the listener service woke the process, or the process was killed and restarted): build one from
 *   the stored session, with the same server failover, and write refreshed tokens back.
 *
 * Why "missing bearer token" used to show on the card: when this client had no usable token it still SENT the
 * request, so the server answered 401 "missing bearer token" and the card printed that raw text. Causes:
 *  1. the stored refresh token had been rotated by the app in the meantime (a cached client kept the old one),
 *     the refresh failed for good, the tokens were dropped and the next request went out with no token;
 *  2. a refresh that failed definitively left the manager empty, same result.
 * Now: the stored session is re-read on every start (a newer one is adopted), a refresh that fails for good is
 * retried ONCE with whatever the app stored meanwhile, and a client with no token never sends a request: it
 * throws `SignedOutError`, which the card turns into "Sign in to MoneyTrack first" + an Open MoneyTrack button.
 */
import type { Api } from '../api/Api';
import { ApiError } from '../api/client';
import { createRealApi } from '../api/realApi';
import { secureStore } from '../native/secureStore';
import {
  createAuthClient,
  isAuthTokens,
  isDefinitiveAuthFailure,
  SessionManager,
  type AuthTokens,
} from '../state/auth';
import { withOfflineQueue } from '../services/offlineQueue';

const SESSION_KEY = 'mt.session.v2';

/** The phone has no usable sign-in (never signed in, signed out, or the session expired for good). */
export class SignedOutError extends Error {
  constructor() {
    super('signed_out');
    this.name = 'SignedOutError';
  }
}

/** True for "please sign in": our own error, or any 401 (e.g. the server's raw "missing bearer token"). */
export function isSignedOutError(e: unknown): boolean {
  return (
    e instanceof SignedOutError || (e instanceof ApiError && e.status === 401)
  );
}

interface StoreLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

interface AuthLike {
  refresh(rt: string): ReturnType<ReturnType<typeof createAuthClient>['refresh']>;
}

export interface BackgroundDeps {
  store: StoreLike;
  makeAuth: (getToken: () => Promise<string | null>, onUnauthorized: () => Promise<boolean>) => AuthLike;
  makeApi: (deps: {
    getToken: () => Promise<string | null>;
    onUnauthorized: () => Promise<boolean>;
    userId: () => string | null;
  }) => Api;
  now?: () => number;
}

async function readStored(store: StoreLike): Promise<AuthTokens | null> {
  try {
    const raw = await store.getItem(SESSION_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed?.mode !== 'real' || !isAuthTokens(parsed)) {
      return null;
    }
    return {
      access_token: parsed.access_token,
      refresh_token: parsed.refresh_token,
      expires_at: parsed.expires_at,
      user: parsed.user,
    };
  } catch {
    return null;
  }
}

export function createBackgroundProvider(deps: BackgroundDeps) {
  let live: Api | null = null;
  let standalone: { api: Api; manager: SessionManager } | null = null;

  function build(initial: AuthTokens) {
    const manager: SessionManager = new SessionManager({
      client: {
        refresh: async rt => {
          try {
            return await auth.refresh(rt);
          } catch (e) {
            // The app may have refreshed (and rotated the token) since we read the store: use ITS tokens once.
            if (isDefinitiveAuthFailure(e)) {
              const stored = await readStored(deps.store);
              if (stored && stored.refresh_token !== rt) {
                manager.set(stored);
                return await auth.refresh(stored.refresh_token);
              }
            }
            throw e;
          }
        },
      },
      onChange: t => {
        if (t) {
          deps.store
            .setItem(SESSION_KEY, JSON.stringify({ mode: 'real', ...t }))
            .catch(() => undefined);
        }
        // a definitive sign-out is left to the app itself: never silently end a session from here
      },
      now: deps.now,
    });
    const getToken = async () => {
      const t = await manager.getAccessToken();
      if (!t) {
        throw new SignedOutError(); // never send a request without a token
      }
      return t;
    };
    const onUnauthorized = () => manager.refresh();
    const auth = deps.makeAuth(getToken, onUnauthorized);
    manager.set(initial);
    return {
      manager,
      api: deps.makeApi({
        getToken,
        onUnauthorized,
        userId: () => manager.current()?.user.id ?? null,
      }),
    };
  }

  return {
    /** Called by the session provider whenever the signed-in client changes. */
    setLiveApi(api: Api | null): void {
      live = api && api.mode === 'real' ? api : null;
      if (live) {
        standalone = null; // the running app refreshes tokens; never two refreshers
      }
    },

    /** null = nobody is signed in on this phone. */
    async getBackgroundApi(): Promise<Api | null> {
      if (live) {
        return live;
      }
      const stored = await readStored(deps.store);
      if (!stored) {
        standalone = null;
        return null;
      }
      if (standalone) {
        // adopt a newer session the app wrote since (rotated refresh token / later expiry)
        const mine = standalone.manager.current();
        if (
          !mine ||
          (stored.refresh_token !== mine.refresh_token &&
            stored.expires_at >= mine.expires_at)
        ) {
          standalone.manager.set(stored);
        }
        return standalone.api;
      }
      standalone = build(stored);
      return standalone.api;
    },

    reset(): void {
      live = null;
      standalone = null;
    },
  };
}

const provider = createBackgroundProvider({
  store: secureStore,
  makeAuth: (getToken, onUnauthorized) =>
    createAuthClient({ getToken, onUnauthorized }),
  makeApi: ({ getToken, onUnauthorized, userId }) =>
    withOfflineQueue(createRealApi({ getToken, onUnauthorized }), userId),
});

export const setLiveApi = provider.setLiveApi;
export const getBackgroundApi = provider.getBackgroundApi;

/** Tests: forget cached clients. */
export function resetBackgroundApi(): void {
  provider.reset();
}
