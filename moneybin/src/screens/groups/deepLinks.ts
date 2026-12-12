import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

const TOKEN = /^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/;

/**
 * Extract an invite token from `moneytrack://join/{token}`, the HTTPS fallback
 * `https://…/j/{token}`, or a bare token. Returns null for anything else.
 */
export function parseJoinToken(
  input: string | null | undefined,
): string | null {
  if (!input) {
    return null;
  }
  const s = input.trim();
  const m =
    s.match(/^moneytrack:\/\/join\/([^/?#\s]+)/i) ??
    s.match(/^https?:\/\/[^/\s]+\/j\/([^/?#\s]+)/i);
  let token = m ? m[1] : s;
  try {
    token = decodeURIComponent(token);
  } catch {
    return null;
  }
  return TOKEN.test(token) ? token : null;
}

const handled = new Set<string>();

/**
 * Listens for invite deep links (cold start via Linking.getInitialURL and while
 * running via the 'url' event). Each token is surfaced once per app run.
 */
export function useJoinDeepLink(): [string | null, () => void] {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const take = (url: string | null | undefined) => {
      const t = parseJoinToken(url);
      if (t && !handled.has(t) && alive) {
        handled.add(t);
        setToken(t);
      }
    };
    Linking.getInitialURL()
      .then(take)
      .catch(() => undefined);
    const sub = Linking.addEventListener('url', e => take(e.url));
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return [token, () => setToken(null)];
}
