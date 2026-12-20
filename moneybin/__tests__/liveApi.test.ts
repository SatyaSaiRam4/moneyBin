/** Cold-start API client (notification Maya card / headless sender): session bootstrap and error mapping. */
import type { Api } from '../src/api/Api';
import { ApiError } from '../src/api/client';
import {
  createBackgroundProvider,
  isSignedOutError,
  SignedOutError,
} from '../src/quickpay/liveApi';

const KEY = 'mt.session.v2';
const NOW = 1_800_000_000_000;

const session = (over: Record<string, unknown> = {}) => ({
  mode: 'real',
  access_token: 'A1',
  refresh_token: 'R1',
  expires_at: NOW + 10 * 60_000,
  user: { id: 'u1', email: 'a@b.c', providers: [] },
  ...over,
});

const pair = (access: string, refresh: string) => ({
  access_token: access,
  refresh_token: refresh,
  token_type: 'bearer' as const,
  expires_in: 900,
  user: { id: 'u1', email: 'a@b.c', providers: [] },
});

interface Probe {
  getToken: () => Promise<string | null>;
  onUnauthorized: () => Promise<boolean>;
  userId: () => string | null;
}

function setup(stored: unknown, refresh?: (rt: string) => Promise<unknown>) {
  const mem = new Map<string, string>();
  if (stored !== null) {
    mem.set(KEY, JSON.stringify(stored));
  }
  const refreshCalls: string[] = [];
  const provider = createBackgroundProvider({
    store: {
      getItem: async k => mem.get(k) ?? null,
      setItem: async (k, v) => {
        mem.set(k, v);
      },
    },
    makeAuth: () => ({
      refresh: (async (rt: string) => {
        refreshCalls.push(rt);
        if (!refresh) {
          throw new ApiError('network', 'offline');
        }
        return refresh(rt);
      }) as never,
    }),
    makeApi: deps => ({ mode: 'real', probe: deps }) as unknown as Api,
    now: () => NOW,
  });
  const probe = async () =>
    ((await provider.getBackgroundApi()) as unknown as { probe: Probe } | null)
      ?.probe ?? null;
  return { provider, mem, refreshCalls, probe };
}

describe('getBackgroundApi (app not open)', () => {
  test('nobody signed in -> null (the card says "Sign in first")', async () => {
    expect(await setup(null).provider.getBackgroundApi()).toBeNull();
    expect(await setup({ mode: 'demo' }).provider.getBackgroundApi()).toBeNull();
    expect(await setup({ mode: 'real', access_token: 1 }).provider.getBackgroundApi()).toBeNull();
  });

  test('stored session: its access token is used, no refresh while it is fresh', async () => {
    const s = setup(session());
    const p = (await s.probe())!;
    expect(await p.getToken()).toBe('A1');
    expect(p.userId()).toBe('u1');
    expect(s.refreshCalls).toEqual([]);
  });

  test('expired access token: refreshed ONCE (parallel calls share it) and written back', async () => {
    const s = setup(session({ expires_at: NOW - 1000 }), async () => pair('A2', 'R2'));
    const p = (await s.probe())!;
    const tokens = await Promise.all([p.getToken(), p.getToken(), p.getToken()]);
    expect(tokens).toEqual(['A2', 'A2', 'A2']);
    expect(s.refreshCalls).toEqual(['R1']);
    expect(JSON.parse(s.mem.get(KEY)!)).toMatchObject({ mode: 'real', access_token: 'A2', refresh_token: 'R2' });
  });

  test('offline refresh keeps the session; the old token is still sent (server decides)', async () => {
    const s = setup(session({ expires_at: NOW - 1000 }));
    const p = (await s.probe())!;
    expect(await p.getToken()).toBe('A1');
  });

  test('the app rotated the refresh token meanwhile: retried ONCE with the stored one, not signed out', async () => {
    const s = setup(session({ expires_at: NOW - 1000 }), async rt => {
      if (rt === 'R1') {
        // rejected for good; the app has stored a newer session in the meantime
        s.mem.set(KEY, JSON.stringify(session({ access_token: 'A9', refresh_token: 'R9', expires_at: NOW - 1 })));
        throw new ApiError('unauthorized', 'bad refresh', 401);
      }
      return pair('A10', 'R10');
    });
    const p = (await s.probe())!;
    expect(await p.getToken()).toBe('A10');
    expect(s.refreshCalls).toEqual(['R1', 'R9']);
  });

  test('session gone for good: NEVER sends a request without a token (SignedOutError instead of "missing bearer token")', async () => {
    const s = setup(session({ expires_at: NOW - 1000 }), async () => {
      throw new ApiError('unauthorized', 'refresh token revoked', 401);
    });
    const p = (await s.probe())!;
    await expect(p.getToken()).rejects.toBeInstanceOf(SignedOutError);
    await expect(p.getToken()).rejects.toBeInstanceOf(SignedOutError);
  });

  test('a newer session written by the app is adopted by a cached client (no stale refresh token)', async () => {
    const s = setup(session());
    const p1 = (await s.probe())!;
    expect(await p1.getToken()).toBe('A1');
    s.mem.set(KEY, JSON.stringify(session({ access_token: 'A5', refresh_token: 'R5', expires_at: NOW + 20 * 60_000 })));
    const p2 = (await s.probe())!;
    expect(p2).toBe(p1); // same client, newer tokens
    expect(await p2.getToken()).toBe('A5');
  });

  test('the running app wins: its client is returned and the cold client is dropped (one refresher only)', async () => {
    const s = setup(session());
    const cold = await s.provider.getBackgroundApi();
    const live = { mode: 'real' } as unknown as Api;
    s.provider.setLiveApi(live);
    expect(await s.provider.getBackgroundApi()).toBe(live);
    s.provider.setLiveApi(null);
    expect(await s.provider.getBackgroundApi()).not.toBe(cold); // rebuilt from the store
    s.provider.setLiveApi({ mode: 'demo' } as unknown as Api);
    expect(await s.provider.getBackgroundApi()).not.toBeNull(); // a demo client is never "live"
  });

  test('signed out in the app meanwhile: the cached client goes away', async () => {
    const s = setup(session());
    expect(await s.provider.getBackgroundApi()).not.toBeNull();
    s.mem.delete(KEY);
    expect(await s.provider.getBackgroundApi()).toBeNull();
  });
});

describe('isSignedOutError', () => {
  test('maps our error and any 401, including the raw server text', () => {
    expect(isSignedOutError(new SignedOutError())).toBe(true);
    expect(isSignedOutError(new ApiError('unauthorized', 'missing bearer token', 401))).toBe(true);
    expect(isSignedOutError(new ApiError('network', 'offline'))).toBe(false);
    expect(isSignedOutError(new ApiError('server', 'boom', 500))).toBe(false);
    expect(isSignedOutError(new ApiError('not_found', 'x', 404))).toBe(false);
    expect(isSignedOutError(new Error('x'))).toBe(false);
  });
});
