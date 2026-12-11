import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { notificationCapture } from '../../native/notificationCapture';
import { useIsFocused } from '../../navigation/focus';
import { useQuery } from '../../state/useQuery';

export const useCategories = () => useQuery(api => api.listCategories(), []);
export const useAccounts = () => useQuery(api => api.listAccounts(), []);
export const usePersons = (q?: string) =>
  useQuery(api => api.listPersons(q), [q]);

export type CaptureStatus = 'unsupported' | 'granted' | 'denied' | 'unknown';

/** Notification-capture permission status; rechecked on focus and app foreground. */
export function useCaptureStatus(): {
  status: CaptureStatus;
  lastCaptureAt: string | null;
  recheck: () => void;
} {
  const focused = useIsFocused();
  const [status, setStatus] = useState<CaptureStatus>('unknown');
  const [last, setLast] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        if (!notificationCapture.isSupported()) {
          if (alive) {
            setStatus('unsupported');
          }
          return;
        }
        const ok = await notificationCapture.hasPermission();
        const at = await notificationCapture.lastCaptureAt();
        if (alive) {
          setStatus(ok ? 'granted' : 'denied');
          setLast(at);
        }
      } catch {
        if (alive) {
          setStatus('unknown');
        }
      }
    };
    if (focused) {
      check();
    }
    const sub = AppState.addEventListener(
      'change',
      s => s === 'active' && check(),
    );
    return () => {
      alive = false;
      sub.remove();
    };
  }, [focused, tick]);
  return { status, lastCaptureAt: last, recheck: () => setTick(t => t + 1) };
}
