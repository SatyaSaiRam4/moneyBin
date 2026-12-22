import { REQUEST_TIMEOUT_MS } from '../config';
import { serverPool, type ServerPool } from './serverPool';
import { DEVICE_HEADER, getInstallId } from '../native/deviceId';
import type { ErrorCode } from './types';

export type ClientErrorCode =
  | ErrorCode
  | 'network'
  | 'timeout'
  | 'server'
  | 'unknown';

export class ApiError extends Error {
  code: ClientErrorCode;
  status: number;
  details: unknown;

  constructor(
    code: ClientErrorCode,
    message: string,
    status = 0,
    details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }

  /** True when the failure looks like no connectivity (or the server never answered). */
  get isOffline(): boolean {
    return this.code === 'network' || this.code === 'timeout';
  }
}

export type QueryValue = string | number | boolean | undefined | null;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  query?: Record<string, QueryValue>;
  body?: unknown;
  form?: FormData;
  /** Pre-encoded body with explicit content type (e.g. hand-built multipart). */
  rawBody?: { contentType: string; body: string };
  /** Return response text instead of parsing JSON (e.g. CSV exports). */
  rawText?: boolean;
  timeoutMs?: number;
  /** Retries on network failure (not on HTTP errors). Defaults: 2 for GET, 0 otherwise. */
  retries?: number;
  /**
   * GET only: reuse a successful answer for this many ms (lists that many screens load at once, e.g.
   * dashboard, people, accounts, categories). Any change sent through this client (POST/PATCH/PUT/DELETE)
   * clears every cached answer, so the app never shows data older than its own last change.
   */
  cacheMs?: number;
}

/** At most this many cached GET answers are kept (oldest dropped first). */
export const MAX_CACHED_GETS = 50;

export interface ClientDeps {
  /** One fixed server (tests / dev). Without it the app uses the shared two-server pool and fails over. */
  baseUrl?: string;
  /** Override the server pool (tests). */
  pool?: ServerPool;
  /** Bearer token for the request. May be async (e.g. proactively refreshing a token about to expire). */
  getToken: () => string | null | Promise<string | null>;
  /** Called on 401; return true if the token was refreshed and the request should retry once. */
  onUnauthorized?: () => Promise<boolean>;
  /**
   * Called on 403 `reauth_required` (a sensitive action needs a fresh "Confirm it's you").
   * Return true once the person re-checked (a new access token is in place): the request is retried once.
   */
  onReauthRequired?: () => Promise<boolean>;
  /** This phone's install id for `X-Device-Install-Id` (defaults to the secure-store id; null = none). */
  getInstallId?: () => Promise<string | null> | string | null;
  /** Connectivity observer — called with false when a request fails at network level, true on success. */
  onConnectivity?: (online: boolean) => void;
  fetchImpl?: typeof fetch;
}

export function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) {
    return '';
  }
  const parts: string[] = [];
  Object.keys(query).forEach(k => {
    const v = query[k];
    if (v === undefined || v === null || v === '') {
      return;
    }
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  });
  return parts.length ? `?${parts.join('&')}` : '';
}

const KNOWN_CODES: ErrorCode[] = [
  'not_found',
  'validation_error',
  'unauthorized',
  'forbidden',
  'conflict',
  'bad_request',
  'email_taken',
  'email_not_verified',
  'invalid_credentials',
  'invalid_code',
  'rate_limited',
  'email_send_failed',
  'reauth_required',
  'identity_in_use',
  'last_identity',
  'not_verified',
  'invalid_phone',
  'phone_not_configured',
  'sms_send_failed',
  'second_factor_required',
  'challenge_expired',
  'no_email',
  'no_code_target',
  'device_revoked',
  'device_not_authorized',
  'capture_bound_elsewhere',
  'capture_owner_mismatch',
  'pdf_password_required',
  'payload_too_large',
  'gone',
  'quota_exceeded',
  'needs_tap',
  'file_too_large',
  'unsupported_media_type',
];

function codeFromStatus(status: number): ClientErrorCode {
  switch (status) {
    case 400:
      return 'bad_request';
    case 401:
      return 'unauthorized';
    case 403:
      return 'forbidden';
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    case 422:
      return 'validation_error';
    case 429:
      return 'rate_limited';
    default:
      return status >= 500 ? 'server' : 'unknown';
  }
}

/** Parse a contract error body `{error:{code,message,details}}` (tolerates FastAPI `{detail}`). */
export function parseErrorBody(status: number, text: string): ApiError {
  try {
    const json = JSON.parse(text);
    if (json && json.error && typeof json.error.message === 'string') {
      const code: ClientErrorCode = KNOWN_CODES.includes(json.error.code)
        ? json.error.code
        : codeFromStatus(status);
      return new ApiError(code, json.error.message, status, json.error.details);
    }
    if (json && json.detail) {
      const msg =
        typeof json.detail === 'string' ? json.detail : 'Request was not valid';
      return new ApiError(codeFromStatus(status), msg, status, json.detail);
    }
  } catch {
    // not JSON
  }
  return new ApiError(
    codeFromStatus(status),
    status >= 500
      ? 'The server had a problem. Please try again.'
      : `Request failed (${status})`,
    status,
    // Not in our error format: the hosting layer answered (server stopped / waking up / bad gateway, or
    // Cloudflare's "challenge" page, HTTP 429 with HTML, in front of a switched-off service). Our own API
    // errors always use the JSON format, so an HTML 429 can only be the hosting layer.
    status === 429 || status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 530)
      ? { infra: true }
      : undefined,
  );
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/**
 * Can this failure be retried on the other server without risking a double action?
 * Only for "the server could not be reached or is stopped": the connection failed, or the hosting layer
 * (not our API, whose errors always use the `{error:{code}}` format) answered 502/503/504. Reads (GET)
 * also fail over on a timeout. The API's own 503s (e.g. "AI not available") are real answers, never retried.
 */
export function canFailOver(method: string, err: ApiError): boolean {
  if (err.code === 'network') {
    return true;
  }
  const infra = (err.details as { infra?: boolean } | undefined)?.infra === true;
  // The hosting layer refused before our API saw the request (stopped service, Cloudflare challenge
  // 429, "waking up" 503): safe to send it to the other server, whatever the method.
  if (infra && (err.status === 503 || err.status === 429)) {
    return true;
  }
  if (method === 'GET') {
    return (
      err.code === 'timeout' ||
      (infra && (err.status === 502 || err.status === 504 || (err.status ?? 0) >= 520))
    );
  }
  return false;
}

export class HttpClient {
  private deps: ClientDeps;
  /** identical GETs in flight share one network request */
  private inflight = new Map<string, Promise<unknown>>();
  /** short-lived GET answers (opt-in per request with `cacheMs`) */
  private cache = new Map<string, { at: number; value: unknown }>();
  /** bumped by every change: an in-flight GET that started before a change is not cached */
  private generation = 0;

  constructor(deps: ClientDeps) {
    this.deps = deps;
  }

  /** Forget every cached GET answer (also done automatically after any change). */
  clearCache(): void {
    this.cache.clear();
    this.inflight.clear(); // a GET started before the change must not be joined by later readers
    this.generation += 1;
  }

  async request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const method = opts.method ?? 'GET';
    if (method !== 'GET' || opts.body !== undefined || opts.form || opts.rawBody) {
      try {
        return await this.send<T>(path, method, opts);
      } finally {
        if (method !== 'GET') {
          this.clearCache(); // a change (even one that failed half-way) makes cached lists stale
        }
      }
    }
    let token: string | null = null;
    try {
      token = await this.deps.getToken();
    } catch {
      token = null;
    }
    // the token is part of the key: answers are never shared between two signed-in people
    const key = `${token ?? ''}|${opts.rawText ? 't' : 'j'}|${path}${buildQuery(opts.query)}`;
    const ttl = opts.cacheMs ?? 0;
    if (ttl > 0) {
      const hit = this.cache.get(key);
      if (hit && Date.now() - hit.at < ttl) {
        return hit.value as T;
      }
    }
    const pending = this.inflight.get(key);
    if (pending) {
      return pending as Promise<T>;
    }
    const gen = this.generation;
    const p = this.send<T>(path, method, opts)
      .then(value => {
        if (ttl > 0 && gen === this.generation) {
          this.cache.delete(key);
          this.cache.set(key, { at: Date.now(), value });
          while (this.cache.size > MAX_CACHED_GETS) {
            const oldest = this.cache.keys().next().value;
            if (oldest === undefined) {
              break;
            }
            this.cache.delete(oldest);
          }
        }
        return value;
      })
      .finally(() => {
        if (this.inflight.get(key) === p) {
          this.inflight.delete(key);
        }
      });
    this.inflight.set(key, p);
    return p;
  }

  private async send<T>(
    path: string,
    method: NonNullable<RequestOptions['method']>,
    opts: RequestOptions,
  ): Promise<T> {
    const retries = opts.retries ?? (method === 'GET' ? 2 : 0);
    let attempt = 0;
    let refreshed = false;
    let reauthed = false;
    for (;;) {
      try {
        return await this.once<T>(path, method, opts);
      } catch (e) {
        const err =
          e instanceof ApiError ? e : new ApiError('unknown', String(e));
        if (
          err.status === 401 &&
          err.code !== 'invalid_credentials' &&
          !refreshed &&
          this.deps.onUnauthorized
        ) {
          refreshed = true;
          if (await this.deps.onUnauthorized()) {
            continue;
          }
        }
        if (
          err.status === 403 &&
          err.code === 'reauth_required' &&
          !reauthed &&
          this.deps.onReauthRequired
        ) {
          reauthed = true;
          if (await this.deps.onReauthRequired()) {
            continue;
          }
        }
        if (err.isOffline && attempt < retries) {
          attempt += 1;
          await sleep(400 * attempt);
          continue;
        }
        throw err;
      }
    }
  }

  /**
   * Tries the server that worked last, then the other one. Fails over only when the request cannot
   * have been handled: the connection failed, or the server answered 502/503/504 (stopped / waking up).
   * Reads (GET) also fail over on a timeout. Real answers (2xx, 4xx, 500, 429) never fail over.
   */
  private async once<T>(
    path: string,
    method: string,
    opts: RequestOptions,
  ): Promise<T> {
    const pool = this.deps.pool ?? serverPool;
    const bases = this.deps.baseUrl ? [this.deps.baseUrl] : pool.order();
    let last: unknown;
    for (let i = 0; i < bases.length; i += 1) {
      const base = bases[i];
      try {
        const out = await this.onceAt<T>(base, path, method, opts);
        if (!this.deps.baseUrl) {
          pool.ok(base);
        }
        return out;
      } catch (e) {
        last = e;
        const err = e instanceof ApiError ? e : null;
        if (!this.deps.baseUrl && err && canFailOver(method, err)) {
          pool.fail(base);
          continue;
        }
        if (!this.deps.baseUrl && err && !err.isOffline) {
          pool.ok(base); // it answered (an application error): it is up
        }
        this.reportIfOffline(e);
        throw e;
      }
    }
    this.reportIfOffline(last);
    throw last;
  }

  /** "Offline" is reported only when no server could be reached (not on a single failed server). */
  private reportIfOffline(e: unknown): void {
    if (e instanceof ApiError && e.isOffline) {
      this.deps.onConnectivity?.(false);
    }
  }

  private async onceAt<T>(
    base: string,
    path: string,
    method: string,
    opts: RequestOptions,
  ): Promise<T> {
    const url = `${base}${path}${buildQuery(opts.query)}`;
    const headers: Record<string, string> = {
      Accept: opts.rawText ? 'text/csv' : 'application/json',
    };
    const token = await this.deps.getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    let install: string | null = null;
    try {
      install = await (this.deps.getInstallId ?? getInstallId)();
    } catch {
      install = null;
    }
    if (install) {
      headers[DEVICE_HEADER] = install;
    }
    let body: string | FormData | undefined;
    if (opts.rawBody) {
      headers['Content-Type'] = opts.rawBody.contentType;
      body = opts.rawBody.body;
    } else if (opts.form) {
      body = opts.form;
    } else if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, opts.timeoutMs ?? REQUEST_TIMEOUT_MS);

    const fetchImpl = this.deps.fetchImpl ?? fetch;
    let res: Response;
    try {
      res = await fetchImpl(url, {
        method,
        headers,
        body,
        signal: controller.signal,
      });
    } catch {
      clearTimeout(timer);
      if (timedOut) {
        throw new ApiError(
          'timeout',
          'The request timed out. Check your connection.',
        );
      }
      throw new ApiError('network', 'You appear to be offline.');
    }
    clearTimeout(timer);
    this.deps.onConnectivity?.(true);

    const text = await res.text();
    if (!res.ok) {
      throw parseErrorBody(res.status, text);
    }
    if (opts.rawText) {
      return text as unknown as T;
    }
    if (!text) {
      return undefined as unknown as T;
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ApiError(
        'server',
        'Unexpected response from server',
        res.status,
      );
    }
  }
}

/** Unwrap `{items:[...]}` list responses (tolerates bare arrays). */
export function unwrapList<T>(res: { items: T[] } | T[]): T[] {
  return Array.isArray(res) ? res : res.items ?? [];
}
