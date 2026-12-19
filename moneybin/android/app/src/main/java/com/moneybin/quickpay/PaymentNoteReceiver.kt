package com.moneybin.quickpay

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.app.RemoteInput
import com.facebook.react.HeadlessJsTaskService
import com.moneybin.capture.CaptureQueue

/**
 * Inline reply on the "what was it for?" notification, handled with NO screen:
 * the words are kept on the phone at once (and ride along with the event if it is still queued), the
 * notification says "Saved on this phone", then a headless JS task sends them with the app's own API client
 * (tokens, server failover) and the notification becomes "Noted: Food ✓".
 */
class PaymentNoteReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != ACTION_NOTE) return
    val key = intent.getStringExtra(EXTRA_KEY) ?: return
    val text =
        RemoteInput.getResultsFromIntent(intent)?.getCharSequence(RESULT_TEXT)?.toString()?.trim().orEmpty()
    if (text.isEmpty()) {
      PaymentAsk.post(context, key) // stop the reply spinner, keep the question
      return
    }
    val app = context.applicationContext
    try {
      QuickPayStore.putNote(app, key, text.take(300))
      CaptureQueue.setPurpose(app, key, text)
      PaymentAsk.confirm(app, key, label = null)
    } catch (e: Exception) {
      Log.w(TAG, "note store failed: ${e.javaClass.simpleName}")
    }
    startSender(app)
  }

  companion object {
    const val ACTION_NOTE = "com.moneybin.quickpay.NOTE"
    const val EXTRA_KEY = "event_key"
    const val RESULT_TEXT = "note_text"
    private const val TAG = "MoneyTrackQuickPay"

    /** Short allow-window from the notification tap: start the headless sender; otherwise the next app open sends. */
    fun startSender(app: Context) {
      try {
        HeadlessJsTaskService.acquireWakeLockNow(app)
        app.startService(Intent(app, PaymentNoteTaskService::class.java))
      } catch (e: Exception) {
        Log.w(TAG, "headless start blocked: ${e.javaClass.simpleName}")
      }
    }
  }
}
