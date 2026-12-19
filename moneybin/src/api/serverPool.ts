import { API_BASE_URLS } from '../config';

/**
 * The backend runs as two identical servers sharing one database. The pool remembers which one
 * answered last (sticky, so a cold standby isn't woken needlessly) and puts a server that just failed
 * on a short cool-down, so every request tries the healthy one first and falls back to the other.
 */
export class ServerPool {
  private readonly bases: string[];
  private sticky: string;
  private readonly coolUntil = new Map<string, number>();
  private readonly cooldownMs: number;
  private readonly now: () => number;

  constructor(
    bases: readonly string[],
    opts: { cooldownMs?: number; now?: () => number } = {},
  ) {
    const clean = bases.map(b => b.trim().replace(/\/+$/, '')).filter(Boolean);
    this.bases = Array.from(new Set(clean));
    if (!this.bases.length) {
      throw new Error('ServerPool needs at least one base URL');
    }
    this.sticky = this.bases[0];
    this.cooldownMs = opts.cooldownMs ?? 60000;
    this.now = opts.now ?? Date.now;
  }

  get all(): readonly string[] {
    return this.bases;
  }

  private cooling(base: string): number {
    const until = this.coolUntil.get(base) ?? 0;
    return until > this.now() ? until : 0;
  }

  /** Servers to try, best first: the sticky healthy one, other healthy ones, then cooling ones (soonest back first). */
  order(): string[] {
    const healthy = this.bases.filter(b => !this.cooling(b));
    healthy.sort((a, b) => (a === this.sticky ? -1 : b === this.sticky ? 1 : 0));
    const cooling = this.bases
      .filter(b => this.cooling(b))
      .sort((a, b) => this.cooling(a) - this.cooling(b));
    return [...healthy, ...cooling];
  }

  /** The server a link or download URL should point at right now. */
  active(): string {
    return this.order()[0];
  }

  /** This server answered: stay on it. */
  ok(base: string): void {
    this.coolUntil.delete(base);
    this.sticky = base;
  }

  /** This server is down or unreachable: try the other first for a while. */
  fail(base: string): void {
    this.coolUntil.set(base, this.now() + this.cooldownMs);
  }
}

/** One pool shared by every HttpClient, so all screens agree on which server is up. */
export const serverPool = new ServerPool(API_BASE_URLS);

/** Resolves to a base URL string, whether a fixed string (tests) or the live pool. */
export type BaseUrlSource = string | (() => string);

export function resolveBase(src: BaseUrlSource | undefined): string {
  if (typeof src === 'string') {
    return src;
  }
  return (src ?? (() => serverPool.active()))();
}

/** Hosts the app treats as "our server" (invite links, etc.). (No `URL`: React Native's is incomplete.) */
export function isOurHost(host: string): boolean {
  const h = host.toLowerCase();
  return API_BASE_URLS.some(b => {
    const m = /^https?:\/\/([^/]+)/i.exec(b);
    return !!m && m[1].toLowerCase() === h;
  });
}

/**
 * Wake every server once when the app opens (Render's free servers sleep when idle), so the standby is
 * warm if the main one fails. Fire and forget; failures are ignored and never change the pool.
 */
export function warmServers(fetchImpl: typeof fetch = fetch): void {
  for (const base of API_BASE_URLS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    fetchImpl(`${base}/health`, { signal: controller.signal })
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
  }
}
