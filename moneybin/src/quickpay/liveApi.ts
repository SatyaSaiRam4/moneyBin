/**
 * The API client for code that runs without the app screen: the headless note sender and the small Maya card.
 *
 * - App process already running (any screen): reuse ITS client (`setLiveApi`, set by the session provider),
 *   so tokens are refreshed in one place only: refresh tokens rotate, a second refresher would sign the app out.
 * - Cold start (nothing else running): build one from the stored session, same server failover and tokens,
 *   and write refreshed tokens back so the app finds them on its next start.
 */
import type { Api } from '../api/Api';
import { createRealApi } from '../api/realApi';
import { secureStore } from '../native/secureStore';
import {
  createAuthClient,
  isAuthTokens,
  SessionManager,
  type AuthTokens,
} from '../state/auth';
import { withOfflineQueue } from '../services/offlineQueue';

const SESSION_KEY = 'mt.session.v2';

let live: Api | null = null;
let standalone: Api | null = null;

/** Called by the session provider whenever the signed-in client changes. */
export function setLiveApi(api: Api | null): void {
  live = api && api.mode === 'real' ? api : null;
}

export async function getBackgroundApi(): Promise<Api | null> {
  if (live) {
    return live;
  }
  if (standalone) {
    return standalone;
  }
  try {
    const raw = await secureStore.getItem(SESSION_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed?.mode !== 'real' || !isAuthTokens(parsed)) {
      return null;
    }
    const manager: SessionManager = new SessionManager({
      client: { refresh: rt => auth.refresh(rt) },
      onChange: (t: AuthTokens | null) => {
        if (t) {
          secureStore
            .setItem(SESSION_KEY, JSON.stringify({ mode: 'real', ...t }))
            .catch(() => undefined);
        }
        // a definitive sign-out is left to the app itself: never silently end a session from here
      },
    });
    const auth = createAuthClient({
      getToken: () => manager.getAccessToken(),
      onUnauthorized: () => manager.refresh(),
    });
    manager.set({
      access_token: parsed.access_token,
      refresh_token: parsed.refresh_token,
      expires_at: parsed.expires_at,
      user: parsed.user,
    });
    standalone = withOfflineQueue(
      createRealApi({
        getToken: () => manager.getAccessToken(),
        onUnauthorized: () => manager.refresh(),
      }),
      () => manager.current()?.user.id ?? null,
    );
    return standalone;
  } catch {
    return null;
  }
}

/** Tests: forget cached clients. */
export function resetBackgroundApi(): void {
  live = null;
  standalone = null;
}

