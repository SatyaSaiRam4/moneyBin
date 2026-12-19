import { ApiError, HttpClient, canFailOver } from '../src/api/client';
import { ServerPool, isOurHost, resolveBase } from '../src/api/serverPool';
import { parseDeepLink } from '../src/services/deepLinks';

const A = 'https://a.example.com';
const B = 'https://b.example.com';

type Reply = { status: number; body?: string } | 'network';

/** A fake fetch that answers per host from a script; records every URL it was called with. */
function fakeFetch(script: Record<string, Reply[]>) {
  const calls: string[] = [];
  const impl = (async (url: string) => {
    calls.push(url);
    const host = url.slice(0, url.indexOf('/', 8));
    const reply = (script[host] ?? []).shift() ?? { status: 200, body: '{}' };
    if (reply === 'network') {
      throw new TypeError('Network request failed');
    }
    return {
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      text: async () => reply.body ?? '{}',
    } as unknown as Response;
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const OUR_ERROR = JSON.stringify({
  error: { code: 'ai_unavailable', message: 'the assistant is unavailable' },
});
const HOSTING_503 = 'Service Suspended'; // Render's page for a stopped service (not our JSON format)
const CLOUDFLARE_429 = '<!DOCTYPE html><html><title>Just a moment...</title></html>'; // challenge page in front of a switched-off service
const OUR_429 = JSON.stringify({ error: { code: 'rate_limited', message: 'slow down' } });

function setup(script: Record<string, Reply[]>, opts: { now?: () => number } = {}) {
  const pool = new ServerPool([A, B], { cooldownMs: 60000, now: opts.now });
  const f = fakeFetch(script);
  const events: boolean[] = [];
  const http = new HttpClient({
    getToken: () => null,
    getInstallId: () => null,
    fetchImpl: f.impl,
    pool,
    onConnectivity: o => events.push(o),
  });
  return { pool, http, calls: f.calls, events };
}

describe('ServerPool', () => {
  test('starts on the first server', () => {
    const p = new ServerPool([A, B]);
    expect(p.order()).toEqual([A, B]);
    expect(p.active()).toBe(A);
  });

  test('a failed server goes last; the other is tried first', () => {
    const p = new ServerPool([A, B]);
    p.fail(A);
    expect(p.order()).toEqual([B, A]);
  });

  test('sticks to the server that last worked', () => {
    let t = 1000;
    const p = new ServerPool([A, B], { cooldownMs: 1000, now: () => t });
    p.fail(A);
    p.ok(B);
    t += 5000; // A's cool-down is over, but B keeps the traffic
    expect(p.order()).toEqual([B, A]);
  });

  test('a cooled-down server is tried again; both down still returns both', () => {
    let t = 0;
    const p = new ServerPool([A, B], { cooldownMs: 1000, now: () => t });
    p.fail(A);
    p.fail(B);
    expect(p.order().sort()).toEqual([A, B]);
    t = 2000;
    expect(p.order()).toEqual([A, B]);
  });

  test('ignores trailing slashes and duplicates; needs one server', () => {
    expect(new ServerPool([`${A}/`, A]).all).toEqual([A]);
    expect(() => new ServerPool([])).toThrow();
  });

  test('resolveBase accepts a fixed string or a live getter', () => {
    expect(resolveBase('https://x')).toBe('https://x');
    expect(resolveBase(() => 'https://y')).toBe('https://y');
  });
});

describe('failover rules', () => {
  const e = (code: ApiError['code'], status?: number, infra = false) =>
    new ApiError(code, 'x', status, infra ? { infra: true } : undefined);

  test('connection failure fails over for any method', () => {
    expect(canFailOver('GET', e('network'))).toBe(true);
    expect(canFailOver('POST', e('network'))).toBe(true);
  });

  test('hosting-layer 503 fails over for any method', () => {
    expect(canFailOver('POST', e('server', 503, true))).toBe(true);
    expect(canFailOver('GET', e('server', 503, true))).toBe(true);
  });

  test("the API's own 503 (AI / SMS / email not available) is a real answer", () => {
    expect(canFailOver('GET', e('server', 503))).toBe(false);
    expect(canFailOver('POST', e('server', 503))).toBe(false);
  });

  test('timeouts and 502/504 fail over only for reads', () => {
    expect(canFailOver('GET', e('timeout'))).toBe(true);
    expect(canFailOver('POST', e('timeout'))).toBe(false);
    expect(canFailOver('GET', e('server', 502, true))).toBe(true);
    expect(canFailOver('GET', e('server', 504, true))).toBe(true);
    expect(canFailOver('POST', e('server', 502, true))).toBe(false);
  });

  test('real answers never fail over', () => {
    [400, 401, 403, 404, 409, 422, 429, 500].forEach(s =>
      expect(canFailOver('GET', e('server', s))).toBe(false),
    );
  });
});

describe('HttpClient with two servers', () => {
  test('uses the first server when it is up', async () => {
    const { http, calls } = setup({ [A]: [{ status: 200, body: '{"ok":1}' }] });
    await expect(http.request('/v1/x')).resolves.toEqual({ ok: 1 });
    expect(calls).toEqual([`${A}/v1/x`]);
  });

  test('first server stopped (hosting 503) → the second answers, and stays preferred', async () => {
    const { http, calls, pool } = setup({
      [A]: [{ status: 503, body: HOSTING_503 }],
      [B]: [{ status: 200, body: '{"n":1}' }, { status: 200, body: '{"n":2}' }],
    });
    await expect(http.request('/v1/x')).resolves.toEqual({ n: 1 });
    await expect(http.request('/v1/y')).resolves.toEqual({ n: 2 });
    expect(calls).toEqual([`${A}/v1/x`, `${B}/v1/x`, `${B}/v1/y`]);
    expect(pool.active()).toBe(B);
  });

  test('first server unreachable → second, for a POST too', async () => {
    const { http, calls } = setup({
      [A]: ['network'],
      [B]: [{ status: 200, body: '{"saved":true}' }],
    });
    await expect(http.request('/v1/t', { method: 'POST', body: { a: 1 } })).resolves.toEqual({ saved: true });
    expect(calls).toEqual([`${A}/v1/t`, `${B}/v1/t`]);
  });

  test('the API\'s own 503 is shown, not retried on the other server', async () => {
    const { http, calls } = setup({ [A]: [{ status: 503, body: OUR_ERROR }] });
    await expect(http.request('/v1/maya/chat', { method: 'POST', body: {} })).rejects.toMatchObject({
      status: 503,
      message: 'the assistant is unavailable',
    });
    expect(calls).toEqual([`${A}/v1/maya/chat`]);
  });

  test('401 / 404 / 500 answers are returned as they are (no second call)', async () => {
    for (const status of [401, 404, 500]) {
      const { http, calls } = setup({ [A]: [{ status, body: '{}' }] });
      await expect(http.request('/v1/z', { retries: 0 })).rejects.toBeInstanceOf(ApiError);
      expect(calls).toHaveLength(1);
    }
  });

  test('both servers down → one clear error; offline is reported once', async () => {
    const { http, calls, events } = setup({ [A]: ['network'], [B]: ['network'] });
    await expect(http.request('/v1/x', { retries: 0 })).rejects.toMatchObject({ code: 'network' });
    expect(calls).toEqual([`${A}/v1/x`, `${B}/v1/x`]);
    expect(events).toEqual([false]);
  });

  test('one server failing does not flash "offline" when the other answers', async () => {
    const { http, events } = setup({ [A]: ['network'], [B]: [{ status: 200 }] });
    await http.request('/v1/x');
    expect(events).toEqual([true]);
  });

  test('a recovered first server is used again once the sticky one fails', async () => {
    let t = 0;
    const { http, calls } = setup(
      {
        [A]: [{ status: 503, body: HOSTING_503 }, { status: 200, body: '{"from":"a"}' }],
        [B]: [{ status: 200, body: '{"from":"b"}' }, 'network'],
      },
      { now: () => t },
    );
    await http.request('/v1/1'); // A down → B
    t = 120000; // A's cool-down is over
    await http.request('/v1/2'); // sticks to B, which now drops the connection → A
    expect(calls).toEqual([`${A}/v1/1`, `${B}/v1/1`, `${B}/v1/2`, `${A}/v1/2`]);
  });

  test('a fixed baseUrl (dev / tests) never fails over', async () => {
    const f = fakeFetch({ [A]: ['network'] });
    const http = new HttpClient({
      baseUrl: A,
      getToken: () => null,
      getInstallId: () => null,
      fetchImpl: f.impl,
    });
    await expect(http.request('/v1/x', { retries: 0 })).rejects.toMatchObject({ code: 'network' });
    expect(f.calls).toEqual([`${A}/v1/x`]);
  });
});

describe('a switched-off server behind Cloudflare (HTML 429)', () => {
  test('the HTML 429 fails over to the other server, even for a POST', async () => {
    const { http, calls, pool } = setup({
      [A]: [{ status: 429, body: CLOUDFLARE_429 }],
      [B]: [{ status: 200, body: '{"accepted":3}' }],
    });
    await expect(
      http.request('/v1/events/batch', { method: 'POST', body: { events: [] } }),
    ).resolves.toEqual({ accepted: 3 });
    expect(calls).toEqual([`${A}/v1/events/batch`, `${B}/v1/events/batch`]);
    expect(pool.active()).toBe(B);
  });

  test("the API's own JSON rate-limit answer is a real answer (no failover)", async () => {
    const { http, calls } = setup({ [A]: [{ status: 429, body: OUR_429 }] });
    await expect(http.request('/v1/x', { retries: 0 })).rejects.toMatchObject({ status: 429, code: 'rate_limited' });
    expect(calls).toEqual([`${A}/v1/x`]);
  });

  test('Cloudflare 52x errors fail over for reads only', () => {
    const e = new ApiError('server', 'x', 522, { infra: true });
    expect(canFailOver('GET', e)).toBe(true);
    expect(canFailOver('POST', e)).toBe(false);
  });
});

describe('invite links on either server', () => {
  test('group invite links from both hosts open the same way', () => {
    expect(parseDeepLink('https://moneybin.onrender.com/j/tok')).toEqual({ type: 'join', token: 'tok' });
    expect(parseDeepLink('https://moneybin-d56a.onrender.com/j/tok')).toEqual({ type: 'join', token: 'tok' });
  });

  test('other hosts are not ours', () => {
    expect(isOurHost('moneybin-d56a.onrender.com')).toBe(true);
    expect(isOurHost('evil.example.com')).toBe(false);
    expect(parseDeepLink('https://evil.example.com/j/tok').type).toBe('unknown');
  });
});
