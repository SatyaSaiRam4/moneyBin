import { WakeWordBridge } from './WakeWordBridge';
import { useEffect, useRef } from 'react';
import { AppState, Linking } from 'react-native';
import { useNav } from '../navigation/NavContext';
import { localNotify } from '../native/localNotify';
import { secureStore } from '../native/secureStore';
import { useData } from '../state/DataContext';
import { usePrefs } from '../state/PrefsContext';
import { useSession } from '../state/SessionContext';
import { useToast } from '../state/ToastContext';
import { parseDeepLink, resolvePaymentLink } from './deepLinks';
import { nativeConfig, refreshReminders } from './localReminders';
import { syncAlerts } from './notificationSync';
import { warmMaya } from '../maya/warm';

const ASKED_KEY = 'mt.notify.permissionAsked';

/**
 * Invisible component mounted inside the main app: local notification scheduling, native
 * preference mirroring, the one-time notification permission prompt and deep links
 * (notification taps). Group-invite links (join) are handled elsewhere.
 */
export function NativeBridges() {
  const nav = useNav();
  const { api } = useSession();
  const { prefs, t } = usePrefs();
  const { version } = useData();
  const { show } = useToast();
  const real = api?.mode === 'real';

  // Latest values for async callbacks.
  const ref = useRef({ nav, api, prefs, t, show, real });
  ref.current = { nav, api, prefs, t, show, real };

  // Mirror prefs (and localized templates) to native whenever they change.
  useEffect(() => {
    const cfg = nativeConfig(prefs, t);
    // Only sample-data (demo) mode turns the payment question off. While the session is still loading
    // (api not ready yet) it stays ON, so a payment that arrives during a cold start is still asked about.
    localNotify.configure({
      ...cfg,
      paymentPrompts: cfg.paymentPrompts && api?.mode !== 'demo',
    });
  }, [prefs, t, api]);

  // Ask for POST_NOTIFICATIONS once (Android 13+), only if some alert is enabled.
  useEffect(() => {
    if (!localNotify.isSupported()) {
      return;
    }
    const wanted =
      prefs.notifyDueReminders ||
      prefs.notifyBudgetAlerts ||
      prefs.notifyPaymentPrompts;
    if (!wanted) {
      return;
    }
    let alive = true;
    (async () => {
      if (await localNotify.hasPermission()) {
        return;
      }
      if (await secureStore.getItem(ASKED_KEY)) {
        return;
      }
      await secureStore.setItem(ASKED_KEY, '1');
      if (alive) {
        await localNotify.requestPermission();
      }
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Get Maya ready the moment the app opens (servers awake, recogniser + voice created), so the first
  // tap on the mic does not wait for a cold start. Again each time the app comes back to the front.
  useEffect(() => {
    warmMaya(api, { voice: prefs.maya?.enabled !== false });
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        warmMaya(ref.current.api, { voice: ref.current.prefs.maya?.enabled !== false });
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  // Re-plan reminders on start, on data changes (debounced) and when returning to the app.
  useEffect(() => {
    if (!api || !real) {
      return;
    }
    const id = setTimeout(() => {
      const c = ref.current;
      refreshReminders(api, c.prefs, c.t);
      syncAlerts(api, c.t, { privacyMode: c.prefs.privacyMode });
    }, 2500);
    return () => clearTimeout(id);
  }, [
    api,
    real,
    version,
    prefs.notifyDueReminders,
    prefs.notifyBudgetAlerts,
    prefs.language,
  ]);
  useEffect(() => {
    if (!api || !real) {
      return;
    }
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        const c = ref.current;
        refreshReminders(api, c.prefs, c.t);
        syncAlerts(api, c.t, { privacyMode: c.prefs.privacyMode });
      }
    });
    return () => sub.remove();
  }, [api, real]);

  // Deep links from notification taps.
  useEffect(() => {
    const handle = async (url?: string | null) => {
      if (!url) {
        return;
      }
      const link = parseDeepLink(url);
      const c = ref.current;
      switch (link.type) {
        case 'person':
          c.nav.pushInTab('people', 'PersonDetail', { id: link.id });
          break;
        case 'transaction':
          c.nav.pushInTab('transactions', 'TransactionDetail', { id: link.id });
          break;
        case 'budgets':
          c.nav.pushInTab('plan', 'Budgets');
          break;
        case 'recurring':
          c.nav.pushInTab('plan', 'Regular');
          break;
        case 'review':
          c.nav.pushInTab('home', 'Review', { tab: 'missing' });
          break;
        case 'notifications':
          c.nav.pushInTab('home', 'Notifications');
          break;
        case 'needs-answer':
          c.nav.pushInTab('home', 'NeedsAnswer');
          break;
        case 'money':
          c.nav.pushInTab('home', 'Money');
          break;
        case 'maya':
          if (link.paymentKey && c.api) {
            // never make the screen wait for the network: open Maya at once if the payment is not found fast
            const id = await Promise.race([
              resolvePaymentLink(c.api, {
                type: 'payment',
                eventKey: link.paymentKey,
                amountPaise: link.amountPaise,
                at: link.at,
              }).catch(() => null),
              new Promise<null>(res => setTimeout(() => res(null), 1200)),
            ]);
            c.nav.pushInTab('home', 'Maya', {
              transactionId: id ?? undefined,
              listen: link.listen,
              source: link.source,
            });
            break;
          }
          c.nav.pushInTab('home', 'Maya', {
            context: link.context,
            listen: link.listen,
            source: link.source,
          });
          break;
        case 'payment': {
          if (!c.api) {
            return;
          }
          const id = await resolvePaymentLink(c.api, link);
          if (id) {
            ref.current.nav.pushInTab('transactions', 'TransactionDetail', {
              id,
            });
          } else {
            ref.current.nav.pushInTab('home', 'Review', { tab: 'missing' });
            ref.current.show({ message: ref.current.t('notify.notSynced') });
          }
          break;
        }
        default:
          break; // join links: handled by the groups feature
      }
    };
    Linking.getInitialURL()
      .then(handle)
      .catch(() => undefined);
    const sub = Linking.addEventListener('url', e => {
      handle(e.url);
    });
    return () => sub.remove();
  }, []);

  return <WakeWordBridge />;
}
