import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useSession } from '../state/SessionContext';
import { cartStore, memoryStorage, type LocalCart } from './cartStore';

const RETRY_MS = 30000;
/** Demo carts are never written to the phone's secure storage. */
const demoStorage = memoryStorage();

/** Signed-in scope for the cart store ('demo' in demo mode, the user id otherwise). */
export function cartScope(
  mode: 'demo' | 'real' | null,
  userId: string | null | undefined,
): string | null {
  return mode === 'demo' ? 'demo' : userId ?? null;
}

/** Live list of locally stored carts (re-renders on every change). */
export function useLocalCarts(): LocalCart[] {
  return useSyncExternalStore(
    fn => cartStore.subscribe(fn),
    () => cartStore.list(),
    () => cartStore.list(),
  );
}

/** One local cart (undefined until loaded / after it left the phone). */
export function useLocalCart(id: string): LocalCart | undefined {
  const all = useLocalCarts();
  return all.find(c => c.id === id);
}

/**
 * Loads the signed-in user's unfinished carts from the phone (restart recovery), pulls carts that
 * exist only on the server, and pushes local changes when online: on start, on reconnect, when the
 * app returns to the foreground and every 30 s while something is unsent. Mount once (AppNavigator).
 */
export function useCartSync(): void {
  const { api, online, session, user } = useSession();
  const mode = session?.mode ?? null;
  const scope = cartScope(mode, user?.id);
  const pulled = useRef<string | null>(null);

  useEffect(() => {
    cartStore.use(scope, mode === 'demo' ? demoStorage : undefined);
  }, [scope, mode]);

  useEffect(() => {
    if (!api || !scope) {
      return;
    }
    let alive = true;
    const run = async () => {
      await cartStore.ready();
      if (!alive || cartStore.currentScope !== scope) {
        return;
      }
      await cartStore.flush(api).catch(() => null);
      if (alive && pulled.current !== scope) {
        try {
          await cartStore.pull(api);
          pulled.current = scope;
        } catch {
          // offline: try again on the next trigger
        }
      }
    };
    if (online) {
      run();
    }
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        run();
      }
    });
    const timer = setInterval(() => {
      if (cartStore.pending > 0) {
        run();
      }
    }, RETRY_MS);
    return () => {
      alive = false;
      sub.remove();
      clearInterval(timer);
    };
  }, [api, online, scope]);
}
