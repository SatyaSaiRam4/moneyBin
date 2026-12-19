import type { Api } from '../api/Api';
import type { TFunction } from '../i18n';
import { localNotify } from '../native/localNotify';
import { secureStore } from '../native/secureStore';
import { notificationLink, notificationText } from '../screens/people/notifText';
import { formatPaise } from '../utils/money';

const SHOWN_KEY = 'mt.notify.centreShown';
const MASK = '₹ ••••';

/**
 * When the app opens: run the server's lightweight checks, then show a phone notification for each
 * NEW unread alert (once). With privacy mode on, the phone text has no names or amounts.
 * Real Firebase push is not built (needs credentials), so alerts reach the phone only while the app
 * has been opened recently.
 */
export async function syncAlerts(
  api: Api,
  t: TFunction,
  opts: { privacyMode: boolean },
): Promise<number> {
  try {
    await api.checkNotifications();
    const { items } = await api.listNotifications({ unread: true });
    if (!localNotify.isSupported() || items.length === 0) {
      return items.length;
    }
    let shown: string[] = [];
    try {
      shown = JSON.parse((await secureStore.getItem(SHOWN_KEY)) ?? '[]');
    } catch {
      shown = [];
    }
    const money = (p: number) => (opts.privacyMode ? MASK : formatPaise(p, { decimals: 'never' }));
    for (const n of items) {
      if (shown.includes(n.id)) {
        continue;
      }
      const text = opts.privacyMode
        ? { title: t('notify.public'), body: '' }
        : notificationText(n, t, money);
      await localNotify.show({
        id: `centre:${n.id}`,
        channel: 'payments',
        title: text.title,
        body: text.body,
        link: notificationLink(n),
      });
      shown.push(n.id);
    }
    await secureStore.setItem(SHOWN_KEY, JSON.stringify(shown.slice(-200)));
    return items.length;
  } catch {
    return 0;
  }
}
