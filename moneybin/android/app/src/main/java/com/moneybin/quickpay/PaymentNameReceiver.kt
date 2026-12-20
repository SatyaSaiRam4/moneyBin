package com.moneybin.quickpay

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.app.RemoteInput
import com.facebook.react.HeadlessJsTaskService

/**
 * Inline "Name" reply on the "who was it?" notification, handled with NO screen (see [NameActions]).
 */
class PaymentNameReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != ACTION_NAME) return
    val key = intent.getStringExtra(EXTRA_KEY) ?: return
    val text =
        RemoteInput.getResultsFromIntent(intent)?.getCharSequence(RESULT_TEXT)?.toString()?.trim().orEmpty()
    if (text.isEmpty()) {
      PaymentAsk.post(context, key) // stop the reply spinner, keep the question
      return
    }
    NameActions.save(context.applicationContext, key, text, null)
  }

  companion object {
    const val ACTION_NAME = "com.moneybin.quickpay.NAME"
    const val EXTRA_KEY = "event_key"
    const val RESULT_TEXT = "name_text"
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

/**
 * A name given on the phone (typed, picked from contacts, or confirmed with Maya while offline): kept encrypted on
 * the phone at once (and put on the still-queued event, so `POST /events/batch` carries it), later sightings of
 * the same payment stay quiet, the notification becomes one confirming line, then a headless JS task sends it
 * with the app's own API client (works with the app closed).
 */
object NameActions {
  private const val TAG = "MoneyTrackQuickPay"

  fun save(app: Context, key: String, name: String, phone: String?) {
    try {
      val clean = name.replace(Regex("\\s+"), " ").trim().take(100)
      if (clean.isEmpty()) return
      QuickPayStore.putName(app, key, clean, phone)
      synchronized(QuickPayStore.lock) {
        QuickPayStore.saveSeen(app, PromptLogic.markNamed(QuickPayStore.seen(app), key))
      }
      com.moneybin.capture.CaptureQueue.setPerson(app, key, clean, phone)
      PaymentAsk.confirm(app, key, clean)
    } catch (e: Exception) {
      Log.w(TAG, "name store failed: ${e.javaClass.simpleName}")
    }
    PaymentNameReceiver.startSender(app)
  }
}
