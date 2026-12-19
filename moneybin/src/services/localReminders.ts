import type { Api } from '../api/Api';
import type { TFunction } from '../i18n';
import { localNotify, type NotifyNativeConfig } from '../native/localNotify';
import { quickPayWords } from '../quickpay/words';
import { secureStore } from '../native/secureStore';
import type { Prefs } from '../state/PrefsContext';
import {
  planBillReminders,
  planBudgetAlerts,
  planObligationReminders,
} from './reminderPlan';

const BUDGET_SENT_KEY = 'mt.notify.budgetSent';

/** Mirror notification prefs + localized templates to native (payment prompt runs without JS). */
export function nativeConfig(prefs: Prefs, t: TFunction): NotifyNativeConfig {
  return {
    paymentPrompts: prefs.notifyPaymentPrompts,
    reminders: prefs.notifyDueReminders,
    budgets: prefs.notifyBudgetAlerts,
    quietEnabled: prefs.quietHours.enabled,
    quietStart: prefs.quietHours.start,
    quietEnd: prefs.quietHours.end,
    paymentTitle: t('notify.paymentTitle'),
    paymentTitleNoName: t('notify.paymentTitleNoName'),
    paymentBody: t('notify.paymentBody'),
    publicText: t('notify.public'),
    snoozeLabel: t('notify.snooze'),
    disableLabel: t('notify.disable'),
    hideAmounts: prefs.privacyMode,
    qp: quickPayWords(t),
  };
}

let running: Promise<void> | null = null;

/**
 * Re-plan all reminders from current data. Cheap and idempotent: unique ids replace earlier
 * schedules; groups are cleared first so settled loans / paused bills stop reminding.
 */
export function refreshReminders(
  api: Api,
  prefs: Prefs,
  t: TFunction,
  now: Date = new Date(),
): Promise<void> {
  if (!localNotify.isSupported()) {
    return Promise.resolve();
  }
  if (running) {
    return running;
  }
  running = (async () => {
    try {
      await localNotify.configure(nativeConfig(prefs, t));
      await localNotify.cancelGroup('due');
      await localNotify.cancelGroup('bills');
      if (prefs.notifyDueReminders) {
        const [obligations, recurring] = await Promise.all([
          api.listObligations({ state: 'open' }).catch(() => []),
          api.listRecurring().catch(() => []),
        ]);
        const plans = [
          ...planObligationReminders(obligations, now, t),
          ...planBillReminders(recurring, now, t),
        ];
        for (const p of plans) {
          await localNotify.schedule(p.note, p.at);
        }
      }
      if (prefs.notifyBudgetAlerts) {
        const budgets = await api.listBudgets().catch(() => []);
        let sent: Record<string, string> = {};
        try {
          sent = JSON.parse(
            (await secureStore.getItem(BUDGET_SENT_KEY)) ?? '{}',
          );
        } catch {
          sent = {};
        }
        const plan = planBudgetAlerts(budgets, sent, now, t);
        for (const n of plan.notes) {
          await localNotify.show(n);
        }
        if (plan.notes.length) {
          await secureStore.setItem(BUDGET_SENT_KEY, JSON.stringify(plan.sent));
        }
      }
    } catch {
      // best effort; retried on next foreground
    } finally {
      running = null;
    }
  })();
  return running;
}
