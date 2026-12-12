import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useData } from '../state/DataContext';
import { useSession } from '../state/SessionContext';
import { useToast } from '../state/ToastContext';
import { flushOffline, queueOf } from './offlineQueue';
import { pendingAttachments } from './pendingAttachments';

const RETRY_MS = 30000;

/** Number of offline changes still waiting to reach the server (0 in demo mode). */
export function usePendingSyncCount(): number {
  const { api } = useSession();
  const queue = queueOf(api);
  const [n, setN] = useState(queue?.pending ?? 0);
  useEffect(() => {
    if (!queue) {
      setN(0);
      return;
    }
    setN(queue.pending);
    return queue.subscribe(setN);
  }, [queue]);
  return n;
}

/**
 * Replays the offline queue on start, when connectivity returns, when the app comes
 * to the foreground and every 30 s while something is pending. Mount once (AppNavigator).
 */
export function useOfflineSync(): number {
  const { api, online } = useSession();
  const { invalidate } = useData();
  const { show } = useToast();
  const pending = usePendingSyncCount();
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  useEffect(() => {
    if (!api || !queueOf(api)) {
      return;
    }
    let alive = true;
    const run = async () => {
      const r = await flushOffline(api)?.catch(() => null);
      if (!alive || !r) {
        return;
      }
      if (r.synced > 0 || r.failed.length) {
        invalidate();
      }
      if (r.synced > 0) {
        show({
          message: `${r.synced} offline change${
            r.synced === 1 ? '' : 's'
          } synced`,
        });
      }
      if (r.failed.length) {
        show({
          message: `${r.failed.length} offline change${
            r.failed.length === 1 ? ' was' : 's were'
          } rejected: ${r.failed[0].message}`,
          tone: 'error',
        });
      }
      // receipts / voice notes queued with offline (or just-synced) payments
      await pendingAttachments.use(queueOf(api)?.currentScope ?? null);
      if (!alive || !pendingAttachments.count) {
        return;
      }
      const u = await pendingAttachments.flush(api).catch(() => null);
      if (alive && u && (u.uploaded || u.failed.length)) {
        invalidate();
        if (u.failed.length) {
          show({ message: u.failed[0].message, tone: 'error' });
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
      if (pendingRef.current > 0 || pendingAttachments.count > 0) {
        run();
      }
    }, RETRY_MS);
    return () => {
      alive = false;
      sub.remove();
      clearInterval(timer);
    };
  }, [api, online, invalidate, show]);

  return pending;
}
