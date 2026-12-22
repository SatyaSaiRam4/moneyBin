package com.moneybin.capture

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import android.util.Log

/**
 * Receives incoming SMS directly (RECEIVE_SMS). Needed because Android 15+ hides the sender and text
 * of notifications that mention "OTP" from notification listeners, and almost every Indian bank SMS
 * ends with "Never share OTP/PIN/CVV". The sender address is checked first: only bank / commercial
 * DLT headers are parsed; personal messages are dropped unread. Nothing is stored except the parsed
 * payment fields, exactly like the notification path.
 */
class SmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val ctx = context.applicationContext
    // "Bank SMS" switched off by the user: nothing is read, counted or logged.
    if (!CaptureSwitches.isEnabled(ctx, CaptureSwitches.SMS)) return
    try {
      val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
      // A long SMS arrives in several parts from the same sender: join them in order.
      val bySender = LinkedHashMap<String, Pair<StringBuilder, Long>>()
      for (m in parts) {
        val from = m?.originatingAddress ?: continue
        val entry = bySender.getOrPut(from) { StringBuilder() to m.timestampMillis }
        entry.first.append(m.messageBody.orEmpty())
      }
      CaptureDiagnostics.seen(ctx, CaptureSources.KIND_SMS)
      for ((from, v) in bySender) {
        val outcomes =
            CaptureEngine.processSms(PSEUDO_PACKAGE, from, v.second, PaymentNotificationListener.DEVICE) {
              listOf(v.first.toString() to v.second)
            }
        outcomes.forEach { CaptureSink.handle(ctx, it, count = true) }
      }
    } catch (e: Exception) {
      // Never log message content.
      Log.w("MoneyTrackCapture", "SMS capture failed: ${e.javaClass.simpleName}")
    }
  }

  companion object {
    /** Not a real app: marks events that came straight from the SMS broadcast. */
    const val PSEUDO_PACKAGE = "android.sms.direct"
  }
}
