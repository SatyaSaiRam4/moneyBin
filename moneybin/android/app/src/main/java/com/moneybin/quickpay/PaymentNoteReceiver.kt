package com.moneybin.quickpay

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.app.RemoteInput
import com.moneybin.capture.CaptureQueue

/**
 * Inline "what was it for?" reply on the one-line notification of a payment that already has a name. Handled with
 * NO screen: the words are kept on the phone at once (and ride along with the event if it is still queued), the
 * notification becomes one confirming line, then the headless sender uploads them (app closed is fine).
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
      val clean = text.replace(Regex("\\s+"), " ").take(300)
      QuickPayStore.putNote(app, key, clean)
      CaptureQueue.setPurpose(app, key, clean)
      PaymentAsk.confirmNote(app, key, clean)
    } catch (e: Exception) {
      Log.w(TAG, "note store failed: ${e.javaClass.simpleName}")
    }
    PaymentNameReceiver.startSender(app)
  }

  companion object {
    const val ACTION_NOTE = "com.moneybin.quickpay.NOTE"
    const val EXTRA_KEY = "event_key"
    const val RESULT_TEXT = "note_text"
    private const val TAG = "MoneyTrackQuickPay"
  }
}
