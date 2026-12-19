import type { Api } from '../api/Api';
import { isOurHost } from '../api/serverPool';
import type { Transaction } from '../api/types';
import type { MayaSource } from '../maya/trigger';
import { syncCapturedEvents } from './captureSync';

export type DeepLink =
  | { type: 'payment'; eventKey: string; amountPaise?: number; at?: number }
  | { type: 'person'; id: string }
  | { type: 'transaction'; id: string }
  | { type: 'budgets' }
  | { type: 'recurring' }
  | { type: 'review' }
  | { type: 'notifications' }
  | { type: 'needs-answer' }
  | { type: 'money' }
  | {
      type: 'maya';
      context?: string;
      listen?: boolean;
      source?: MayaSource;
      paymentKey?: string;
      amountPaise?: number;
      at?: number;
    }
  | { type: 'join'; token: string }
  | { type: 'unknown'; url: string };


function queryParams(q: string): Record<string, string> {
  const out: Record<string, string> = {};
  q.split('&').forEach(pair => {
    if (!pair) {
      return;
    }
    const [k, v = ''] = pair.split('=');
    try {
      out[decodeURIComponent(k)] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  });
  return out;
}

/** Parse moneytrack://… and https://moneybin.onrender.com/j/{token} links. */
export function parseDeepLink(url: string): DeepLink {
  const m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?/i.exec(
    url.trim(),
  );
  if (!m) {
    return { type: 'unknown', url };
  }
  const scheme = m[1].toLowerCase();
  const host = m[2].toLowerCase();
  const path = m[3].split('/').filter(Boolean);
  const q = queryParams(m[4] ?? '');
  const safe = (s: string | undefined) => {
    try {
      return decodeURIComponent(s ?? '');
    } catch {
      return s ?? '';
    }
  };
  if (scheme === 'https' || scheme === 'http') {
    if (isOurHost(host) && path[0] === 'j' && path[1]) {
      return { type: 'join', token: safe(path[1]) };
    }
    return { type: 'unknown', url };
  }
  if (scheme !== 'moneytrack') {
    return { type: 'unknown', url };
  }
  const id = safe(path[0]);
  switch (host) {
    case 'payment': {
      if (!id) {
        break;
      }
      const a = Number(q.a);
      const at = Number(q.t);
      return {
        type: 'payment',
        eventKey: id,
        amountPaise: Number.isFinite(a) && a > 0 ? a : undefined,
        at: Number.isFinite(at) && at > 0 ? at : undefined,
      };
    }
    case 'person':
      return id ? { type: 'person', id } : { type: 'unknown', url };
    case 'transaction':
    case 'tx':
      return id ? { type: 'transaction', id } : { type: 'unknown', url };
    case 'budgets':
      return { type: 'budgets' };
    case 'recurring':
      return { type: 'recurring' };
    case 'review':
      return { type: 'review' };
    case 'notifications':
      return { type: 'notifications' };
    case 'needs-answer':
      return { type: 'needs-answer' };
    case 'money':
      return { type: 'money' };
    case 'maya':
      return {
        type: 'maya',
        context: q.context || undefined,
        listen: q.listen === '1',
        source: ((): MayaSource | undefined =>
          ['assist', 'tile', 'shortcut', 'wake', 'notification'].includes(q.src)
            ? (q.src as MayaSource)
            : undefined)(),
        paymentKey: q.payment || undefined,
        amountPaise: Number(q.a) > 0 ? Number(q.a) : undefined,
        at: Number(q.t) > 0 ? Number(q.t) : undefined,
      };
    case 'join':
      return id ? { type: 'join', token: id } : { type: 'unknown', url };
  }
  return { type: 'unknown', url };
}

/** Pick the transaction closest in time to a captured payment (±15 min). */
export function closestTransaction(
  items: Transaction[],
  amountPaise: number,
  at: number,
): Transaction | null {
  let best: Transaction | null = null;
  let bestGap = 15 * 60000;
  for (const tx of items) {
    if (tx.amount_paise !== amountPaise || tx.direction !== 'out') {
      continue;
    }
    const gap = Math.abs(new Date(tx.occurred_at).getTime() - at);
    if (gap <= bestGap) {
      best = tx;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * C01: resolve a "what was it for?" notification to its transaction. Uploads any queued
 * captures first, then searches by amount around the capture time.
 */
export async function resolvePaymentLink(
  api: Api,
  link: Extract<DeepLink, { type: 'payment' }>,
): Promise<string | null> {
  const synced = await syncCapturedEvents(api).catch(() => null);
  if (!link.amountPaise || !link.at) {
    return null;
  }
  const fromSync = synced
    ? closestTransaction(synced.transactions, link.amountPaise, link.at)
    : null;
  if (fromSync) {
    return fromSync.id;
  }
  try {
    const page = await api.listTransactions({
      direction: 'out',
      min_paise: link.amountPaise,
      max_paise: link.amountPaise,
      from: new Date(link.at - 86400000).toISOString(),
      to: new Date(link.at + 86400000).toISOString(),
      limit: 20,
    });
    return (
      closestTransaction(page.items, link.amountPaise, link.at)?.id ?? null
    );
  } catch {
    return null;
  }
}
