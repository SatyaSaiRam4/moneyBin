/** Network savings for the free servers: identical GETs share one request, opt-in short caching, a change
 * clears the cache, answers are never shared between two signed-in people, and page sizes stay ≤ 200. */
import { HttpClient, MAX_CACHED_GETS } from '../src/api/client';
import { transactionsResource } from '../src/api/resources/transactions';
import { attachmentsResource } from '../src/api/resources/attachments';
import {
  attachmentImageUri,
  clearAttachmentCache,
} from '../src/services/receiptMedia';
import type { Api } from '../src/api/Api';

const BASE = 'https://api.example.com';

function setup(token: { value: string | null } = { value: 't1' }) {
  const calls: { url: string; method: string }[] = [];
  let n = 0;
  const pending: (() => void)[] = [];
  let hold = false;
  const impl = (async (url: string, init?: { method?: string }) => {
    calls.push({ url, method: init?.method ?? 'GET' });
    n += 1;
    const body = JSON.stringify({ n });
    if (hold) {
      await new Promise<void>(r => pending.push(r));
    }
    return {
      ok: true,
      status: 200,
      text: async () => body,
    } as unknown as Response;
  }) as unknown as typeof fetch;
  const http = new HttpClient({
    baseUrl: BASE,
    getToken: () => token.value,
    getInstallId: () => null,
    fetchImpl: impl,
  });
  return {
    http,
    calls,
    holdOn: () => {
      hold = true;
    },
    release: () => {
      hold = false;
      pending.splice(0).forEach(r => r());
    },
  };
}

describe('HttpClient GET de-duplication and cache', () => {
  test('identical GETs in flight share one request', async () => {
    const s = setup();
    s.holdOn();
    const a = s.http.request<{ n: number }>('/v1/dashboard', {
      query: { month: '2026-12' },
    });
    const b = s.http.request<{ n: number }>('/v1/dashboard', {
      query: { month: '2026-12' },
    });
    const c = s.http.request<{ n: number }>('/v1/dashboard', {
      query: { month: '2026-11' },
    });
    await Promise.resolve();
    await new Promise<void>(r => setTimeout(r, 0));
    s.release();
    const [ra, rb, rc] = await Promise.all([a, b, c]);
    expect(ra).toBe(rb);
    expect(rc).not.toEqual(ra);
    expect(s.calls).toHaveLength(2);
  });

  test('without cacheMs every later GET goes to the server', async () => {
    const s = setup();
    await s.http.request('/v1/transactions');
    await s.http.request('/v1/transactions');
    expect(s.calls).toHaveLength(2);
  });

  test('cacheMs reuses the answer, a change clears it', async () => {
    const s = setup();
    const first = await s.http.request('/v1/persons', { cacheMs: 5000 });
    const second = await s.http.request('/v1/persons', { cacheMs: 5000 });
    expect(second).toBe(first);
    expect(s.calls).toHaveLength(1);
    await s.http.request('/v1/persons', {
      method: 'POST',
      body: { display_name: 'Ravi' },
    });
    const third = await s.http.request('/v1/persons', { cacheMs: 5000 });
    expect(third).not.toEqual(first);
    expect(s.calls.map(c => c.method)).toEqual(['GET', 'POST', 'GET']);
  });

  test('cache expires after cacheMs', async () => {
    const s = setup();
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(1_000_000);
    await s.http.request('/v1/accounts', { cacheMs: 1000 });
    now.mockReturnValue(1_000_500);
    await s.http.request('/v1/accounts', { cacheMs: 1000 });
    expect(s.calls).toHaveLength(1);
    now.mockReturnValue(1_001_500);
    await s.http.request('/v1/accounts', { cacheMs: 1000 });
    expect(s.calls).toHaveLength(2);
    now.mockRestore();
  });

  test('a GET that started before a change is neither cached nor joined', async () => {
    const s = setup();
    s.holdOn();
    const old = s.http.request('/v1/persons', { cacheMs: 5000 });
    await new Promise<void>(r => setTimeout(r, 0));
    s.http.clearCache(); // what any POST/PATCH/PUT/DELETE does when it finishes
    const after = s.http.request('/v1/persons', { cacheMs: 5000 }); // must not join the old request
    await new Promise<void>(r => setTimeout(r, 0));
    s.release();
    await Promise.all([old, after]);
    await s.http.request('/v1/persons', { cacheMs: 5000 }); // cached from `after`, not from `old`
    expect(s.calls).toHaveLength(2);
  });

  test('answers are never shared between two signed-in people', async () => {
    const token = { value: 'alice' as string | null };
    const s = setup(token);
    await s.http.request('/v1/persons', { cacheMs: 5000 });
    token.value = 'bob';
    await s.http.request('/v1/persons', { cacheMs: 5000 });
    expect(s.calls).toHaveLength(2);
  });

  test('the cache is bounded', async () => {
    const s = setup();
    for (let i = 0; i < MAX_CACHED_GETS + 5; i += 1) {
      await s.http.request(`/v1/persons/${i}`, { cacheMs: 60000 });
    }
    await s.http.request('/v1/persons/0', { cacheMs: 60000 }); // oldest was dropped
    expect(s.calls).toHaveLength(MAX_CACHED_GETS + 6);
  });

  test('failed GETs are not cached', async () => {
    let fail = true;
    const http = new HttpClient({
      baseUrl: BASE,
      getToken: () => null,
      getInstallId: () => null,
      fetchImpl: (async () => {
        const ok = !fail;
        fail = false;
        return {
          ok,
          status: ok ? 200 : 500,
          text: async () => (ok ? '{"ok":true}' : '{}'),
        } as unknown as Response;
      }) as unknown as typeof fetch,
    });
    await expect(
      http.request('/v1/x', { cacheMs: 5000, retries: 0 }),
    ).rejects.toBeTruthy();
    await expect(http.request('/v1/x', { cacheMs: 5000 })).resolves.toEqual({
      ok: true,
    });
  });
});

describe('page size and thumbnails', () => {
  test('transactions are never asked for more than 200 at once', async () => {
    const s = setup();
    const api = transactionsResource(s.http);
    await api.listTransactions({ limit: 500 });
    await api.listTransactions();
    expect(s.calls[0].url).toContain('limit=200');
    expect(s.calls[1].url).toContain('limit=50');
  });

  test('a thumbnail link asks the server for variant=thumb', async () => {
    const s = setup();
    const res = attachmentsResource(s.http, BASE);
    await res.getAttachmentLink('a1', 'thumb');
    await res.getAttachmentLink('a1');
    expect(s.calls[0].url).toBe(`${BASE}/v1/attachments/a1/link?variant=thumb`);
    expect(s.calls[1].url).toBe(`${BASE}/v1/attachments/a1/link`);
  });

  test('list thumbnails and the full photo are cached separately; one download per file', async () => {
    clearAttachmentCache();
    const asked: string[] = [];
    const api = {
      getAttachmentLink: async (id: string, variant?: string) => {
        asked.push(`${id}:${variant ?? 'full'}`);
        return {
          url: `data:image/jpeg;base64,${id}${variant ?? ''}`,
          expires_in: 300,
          mime_type: 'image/jpeg',
        };
      },
    } as unknown as Api;
    const [t1, t2] = await Promise.all([
      attachmentImageUri(api, 'r1', 'thumb'),
      attachmentImageUri(api, 'r1', 'thumb'),
    ]);
    expect(t1).toBe(t2);
    expect(asked).toEqual(['r1:thumb']);
    const full = await attachmentImageUri(api, 'r1');
    expect(full).not.toBe(t1);
    expect(await attachmentImageUri(api, 'r1', 'thumb')).toBe(t1);
    // a photo already open in full is reused for its thumbnail
    await attachmentImageUri(api, 'r2');
    await attachmentImageUri(api, 'r2', 'thumb');
    expect(asked).toEqual(['r1:thumb', 'r1:full', 'r2:full']);
  });
});
