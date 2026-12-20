import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { notificationCapture } from '../native/notificationCapture';
import { useSession } from '../state/SessionContext';
import { describeWaiting, type Waiting } from './captureHealth';
import { getSyncHealth, subscribeSyncHealth } from './captureSync';

const NONE: Waiting = {
  mine: 0,
  others: 0,
  total: 0,
  reason: 'none',
  overflowDropped: 0,
};

/** "N payments waiting to be saved" and why (counts only), refreshed on focus, upload outcomes and every 20 s. */
export function useCaptureWaiting(active = true): {
  waiting: Waiting;
  reload: () => void;
} {
  const { user } = useSession();
  const userId = user?.id ?? null;
  const [waiting, setWaiting] = useState<Waiting>(NONE);
  const load = useCallback(async () => {
    if (!notificationCapture.isSupported()) {
      return;
    }
    const q = await notificationCapture.queueSummary();
    setWaiting(describeWaiting(q, userId, getSyncHealth().reason));
  }, [userId]);
  useEffect(() => {
    if (!active) {
      return;
    }
    load().catch(() => undefined);
    const unsub = subscribeSyncHealth(() => {
      load().catch(() => undefined);
    });
    const timer = setInterval(() => load().catch(() => undefined), 20000);
    const sub = AppState.addEventListener(
      'change',
      s => s === 'active' && load().catch(() => undefined),
    );
    return () => {
      unsub();
      clearInterval(timer);
      sub.remove();
    };
  }, [active, load]);
  return { waiting, reload: () => load().catch(() => undefined) };
}
