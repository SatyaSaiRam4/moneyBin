/**
 * Headless task "PaymentNote" (started by PaymentNoteTaskService from the notification reply, no UI).
 * Registered in index.js.
 */
import { quickPay } from '../native/quickPay';
import { syncCapturedEvents } from '../services/captureSync';
import { getBackgroundApi } from './liveApi';
import { sendPendingNames, sendPendingNotes } from './noteSender';
import { readPrefsLite } from './prefsLite';

export async function paymentNoteTask(): Promise<void> {
  const api = await getBackgroundApi();
  if (!api) {
    // signed out: names and notes stay on the phone (they ride with the next event upload / app start)
    return;
  }
  const { language } = await readPrefsLite();
  // when the app itself is running, push waiting captures first so a just-captured payment can take its note
  await syncCapturedEvents(api).catch(() => null);
  await sendPendingNames(api, quickPay);
  await sendPendingNotes(api, quickPay, language);
}

export default paymentNoteTask;
