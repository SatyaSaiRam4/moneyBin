/**
 * Headless task "PaymentNote" (started by PaymentNoteTaskService from the notification reply, no UI).
 * Registered in index.js.
 */
import { quickPay } from '../native/quickPay';
import { syncCapturedEvents } from '../services/captureSync';
import { getBackgroundApi } from './liveApi';
import { sendPendingNotes } from './noteSender';
import { readPrefsLite } from './prefsLite';

export async function paymentNoteTask(): Promise<void> {
  const api = await getBackgroundApi();
  if (!api) {
    // signed out: the notes stay on the phone; the notification already says "Saved on this phone"
    return;
  }
  const { language } = await readPrefsLite();
  // when the app itself is running, push waiting captures first so a just-captured payment can take its note
  await syncCapturedEvents(api).catch(() => null);
  await sendPendingNotes(api, quickPay, language);
}

export default paymentNoteTask;
