import { ApiError, HttpClient, parseErrorBody } from '../src/api/client';
import {
  authErrorMessage,
  createAuthClient,
  isAuthTokens,
  SessionManager,
  toTokens,
  type AuthTokens,
  type AuthUser,
  type TokenPair,
} from '../src/state/auth';

const user: AuthUser = {
  id: 'u1',
  email: 'a@b.co',
  name: 'Asha',
  email_verified: true,
  providers: ['password'],
  avatar_url: null,
};

const pair = (n: number): TokenPair => ({
  access_token: `access-${n}`,
  refresh_token: `refresh-${n}`,
  token_type: 'bearer',
  expires_in: 900,
  user,
});

const tokens = (expiresAt: number, n = 0): AuthTokens => ({
  access_token: `access-${n}`,
  refresh_token: `refresh-${n}`,
  expires_at: expiresAt,
  user,
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('SessionManager', () => {
  const NOW = 1_000_000;

  test('concurrent refreshes share one request (single-flight)', async () => {
    const d = deferred<TokenPair>();
    const refresh = jest.fn(() => d.promise);
    const onChange = jest.fn();
    const m = new SessionManager({
      client: { refresh },
      onChange,
      now: () => NOW,
    });
    m.set(tokens(NOW - 1));
    const a = m.refresh();
    const b = m.refresh();
    const c = m.getAccessToken();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith('refresh-0');
    d.resolve(pair(1));
    await expect(a).resolves.toBe(true);
    await expect(b).resolves.toBe(true);
    await expect(c).resolves.toBe('access-1');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].refresh_token).toBe('refresh-1');
    expect(onChange.mock.calls[0][0].expires_at).toBe(NOW + 900_000);
    // a later refresh is a new request with the rotated token
    refresh.mockImplementationOnce(() => Promise.resolve(pair(2)));
    await m.refresh();
    expect(refresh).toHaveBeenLastCalledWith('refresh-1');
  });

  test('proactively refreshes only when the token is about to expire', async () => {
    const refresh = jest.fn(async () => pair(1));
    const m = new SessionManager({
      client: { refresh },
      onChange: jest.fn(),
      now: () => NOW,
    });
    m.set(tokens(NOW + 10 * 60_000));
    await expect(m.getAccessToken()).resolves.toBe('access-0');
    expect(refresh).not.toHaveBeenCalled();
    m.set(tokens(NOW + 30_000));
    await expect(m.getAccessToken()).resolves.toBe('access-1');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test('a rejected refresh token signs out; a network failure does not', async () => {
    const onChange = jest.fn();
    const refresh = jest
      .fn()
      .mockRejectedValueOnce(new ApiError('network', 'offline'))
      .mockRejectedValueOnce(new ApiError('unauthorized', 'nope', 401));
    const m = new SessionManager({ client: { refresh }, onChange });
    m.set(tokens(0));
    await expect(m.refresh()).resolves.toBe(false);
    expect(m.current()).not.toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    await expect(m.refresh()).resolves.toBe(false);
    expect(m.current()).toBeNull();
    expect(onChange).toHaveBeenCalledWith(null, 'expired');
  });

  test('signing out mid-refresh discards the refresh result', async () => {
    const d = deferred<TokenPair>();
    const onChange = jest.fn();
    const m = new SessionManager({
      client: { refresh: () => d.promise },
      onChange,
    });
    m.set(tokens(0));
    const p = m.refresh();
    m.set(null);
    d.resolve(pair(1));
    await expect(p).resolves.toBe(false);
    expect(m.current()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('HttpClient + SessionManager', () => {
  test('401s trigger one refresh and each request retries once', async () => {
    const d = deferred<TokenPair>();
    const refresh = jest.fn(() => d.promise);
    const m = new SessionManager({ client: { refresh }, onChange: jest.fn() });
    m.set(tokens(Date.now() + 10 * 60_000));
    const seen: string[] = [];
    const fetchImpl = jest.fn(async (_url: string, init: RequestInit) => {
      const auth = (init.headers as Record<string, string>).Authorization;
      seen.push(auth);
      return auth === 'Bearer access-1'
        ? jsonResponse(200, { ok: true })
        : jsonResponse(401, {
            error: { code: 'unauthorized', message: 'expired' },
          });
    }) as unknown as typeof fetch;
    const http = new HttpClient({
      baseUrl: 'https://x',
      fetchImpl,
      getToken: () => m.getAccessToken(),
      onUnauthorized: () => m.refresh(),
    });
    const r1 = http.request('/v1/a');
    const r2 = http.request('/v1/b');
    await new Promise<void>(r => setTimeout(r, 0));
    expect(refresh).toHaveBeenCalledTimes(1);
    d.resolve(pair(1));
    await expect(r1).resolves.toEqual({ ok: true });
    await expect(r2).resolves.toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(seen.filter(s => s === 'Bearer access-1')).toHaveLength(2);
  });

  test('when refresh fails the 401 surfaces and is not retried again', async () => {
    const m = new SessionManager({
      client: {
        refresh: () => Promise.reject(new ApiError('unauthorized', 'x', 401)),
      },
      onChange: jest.fn(),
    });
    m.set(tokens(Date.now() + 10 * 60_000));
    const fetchImpl = jest.fn(async () =>
      jsonResponse(401, { error: { code: 'unauthorized', message: 'no' } }),
    ) as unknown as typeof fetch;
    const http = new HttpClient({
      baseUrl: 'https://x',
      fetchImpl,
      getToken: () => m.getAccessToken(),
      onUnauthorized: () => m.refresh(),
    });
    await expect(http.request('/v1/a')).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(m.current()).toBeNull();
  });
});

describe('auth client', () => {
  test('login posts a normalized email without a bearer token', async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse(200, pair(1)),
    ) as unknown as jest.Mock;
    const client = createAuthClient({
      baseUrl: 'https://x',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      getToken: () => 'should-not-be-sent',
    });
    await expect(client.login('  Asha@Example.COM ', 'pw')).resolves.toEqual(
      pair(1),
    );
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://x/v1/auth/login');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({
      email: 'asha@example.com',
      password: 'pw',
    });
  });

  test('/me sends the bearer token', async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse(200, user),
    ) as unknown as jest.Mock;
    const client = createAuthClient({
      baseUrl: 'https://x',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      getToken: async () => 'tok',
    });
    await client.me();
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
  });

  test('contract errors keep their auth codes', async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse(403, {
        error: { code: 'email_not_verified', message: 'Verify first' },
      }),
    ) as unknown as typeof fetch;
    const client = createAuthClient({ baseUrl: 'https://x', fetchImpl });
    await expect(client.login('a@b.co', 'pw')).rejects.toMatchObject({
      code: 'email_not_verified',
      status: 403,
    });
  });
});

describe('error mapping', () => {
  test('auth codes and statuses map to client codes', () => {
    const cases: [number, string, string][] = [
      [401, 'invalid_credentials', 'invalid_credentials'],
      [409, 'email_taken', 'email_taken'],
      [400, 'invalid_code', 'invalid_code'],
      [429, 'rate_limited', 'rate_limited'],
      [502, 'email_send_failed', 'email_send_failed'],
      [429, 'something_new', 'rate_limited'],
    ];
    for (const [status, code, expected] of cases) {
      const e = parseErrorBody(
        status,
        JSON.stringify({ error: { code, message: 'm' } }),
      );
      expect(e.code).toBe(expected);
    }
    expect(parseErrorBody(429, 'not json').code).toBe('rate_limited');
  });

  test('friendly messages', () => {
    expect(
      authErrorMessage(new ApiError('invalid_credentials', 'x', 401)),
    ).toMatch(/don't match/);
    expect(authErrorMessage(new ApiError('network', 'x'))).toMatch(/offline/);
    expect(authErrorMessage(new ApiError('timeout', 'x'))).toMatch(/too long/);
    expect(authErrorMessage(new ApiError('invalid_code', 'x', 400))).toMatch(
      /code/,
    );
    expect(
      authErrorMessage(new ApiError('rate_limited', 'Wait 42 s', 429)),
    ).toBe('Wait 42 s');
  });

  test('stored-session shape check rejects legacy Supabase sessions', () => {
    expect(isAuthTokens(toTokens(pair(1)))).toBe(true);
    expect(
      isAuthTokens({
        access_token: 'a',
        refresh_token: 'b',
        expires_at: 1,
        email: 'x',
      }),
    ).toBe(false);
  });
});
