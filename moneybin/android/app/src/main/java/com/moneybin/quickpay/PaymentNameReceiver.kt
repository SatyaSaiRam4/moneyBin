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

  /**
   * [text] is what the user typed / said: a sentence is split into the person's name and what it was for
   * ([NameParse]); a contact pick ([fromContact]) is the name as it is. Something that is not a name (too long,
   * empty) is never stored: the question stays and is asked again. With a purpose the notification becomes
   * `Got ₹500 · Munawar · books ✓` and both are saved; without one it turns into the "what for?" question
   * (same notification) when [askPurpose].
   */
  fun save(app: Context, key: String, text: String, phone: String?, askPurpose: Boolean = true,
      fromContact: Boolean = phone != null) {
    val name: String
    val purpose: String?
    if (fromContact) {
      name = text.replace(Regex("\\s+"), " ").trim().take(100)
      purpose = null
    } else {
      val p = NameParse.split(text)
      name = p.name
      purpose = p.purpose
    }
    if (name.isEmpty()) {
      PaymentAsk.post(app, key) // not a name: keep the question, nothing stored
      return
    }
    try {
      QuickPayStore.putName(app, key, name, phone)
      QuickPayStore.setEventName(app, key, name)
      synchronized(QuickPayStore.lock) {
        QuickPayStore.saveSeen(app, PromptLogic.markNamed(QuickPayStore.seen(app), key))
      }
      com.moneybin.capture.CaptureQueue.setPerson(app, key, name, phone)
      val shown = QuickPayStore.event(app, key) != null
      when (PromptLogic.afterName(purpose, askPurpose)) {
        PromptLogic.AfterName.CONFIRM_BOTH -> {
          val note = purpose!!
          QuickPayStore.putNote(app, key, note)
          com.moneybin.capture.CaptureQueue.setPurpose(app, key, note)
          PaymentAsk.confirmNote(app, key, note)
        }
        PromptLogic.AfterName.ASK_PURPOSE ->
            if (shown) {
              QuickPayStore.putAwait(app, key)
              PaymentAsk.post(app, key)
            } else PaymentAsk.confirm(app, key, name)
        PromptLogic.AfterName.CONFIRM_NAME -> PaymentAsk.confirm(app, key, name)
      }
    } catch (e: Exception) {
      Log.w(TAG, "name store failed: ${e.javaClass.simpleName}")
    }
    PaymentNameReceiver.startSender(app)
  }
}
