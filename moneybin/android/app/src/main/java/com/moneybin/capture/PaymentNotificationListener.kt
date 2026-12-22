package com.moneybin.capture

import android.app.Notification
import android.os.Build
import android.os.Bundle
import android.os.Parcelable
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import com.moneybin.notify.PaymentPrompt
import org.json.JSONObject

/**
 * Runs in the app process whenever notification access is granted, independent of the React UI:
 * Android binds it on boot and restarts it after the process dies. Captured events go into the
 * encrypted [CaptureQueue] and are uploaded by the app the next time it runs.
 */
class PaymentNotificationListener : NotificationListenerService() {

  override fun onListenerConnected() {
    super.onListenerConnected()
    CaptureDiagnostics.listenerConnected(applicationContext)
    // a payment question held back earlier (old quiet-hours rule) is posted now
    com.moneybin.quickpay.PaymentAsk.releaseHeld(applicationContext)
  }

  override fun onListenerDisconnected() {
    super.onListenerDisconnected()
    CaptureDiagnostics.listenerDisconnected(applicationContext)
    // Ask the system to bind us again (e.g. after an OEM battery manager unbound the service).
    try {
      NotificationListenerService.requestRebind(
          android.content.ComponentName(this, PaymentNotificationListener::class.java))
    } catch (e: Exception) {
      Log.w(TAG, "requestRebind failed: ${e.javaClass.simpleName}")
    }
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val pkg = sbn.packageName
    // Allowlist check happens before any notification content is read.
    if (!CaptureSources.isAllowed(pkg)) return
    val ctx = applicationContext
    val kind = CaptureSources.sourceKind(pkg)
    // The user's per-source switch comes before anything is read: a disabled source captures and logs nothing.
    if (!CaptureSwitches.isEnabledForKind(ctx, kind)) return
    try {
      CaptureDiagnostics.seen(ctx, kind)
      val n = sbn.notification ?: return
      if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
      val extras = n.extras ?: return
      val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
      val outcomes =
          if (kind == CaptureSources.KIND_EMAIL) {
            // Title = sender shown by the mail app. The preview text is only read after the sender passed the bank gate.
            val subject = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
            listOf(
                CaptureEngine.processEmail(pkg, title, subject, {
                  (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))
                      ?.toString()
                }, sbn.postTime, DEVICE))
          } else if (kind == CaptureSources.KIND_SMS) {
            // Sender (title) first: the message body is only read for bank / commercial senders.
            CaptureEngine.processSms(pkg, title, sbn.postTime, DEVICE) { smsBodies(extras) }
          } else {
            val body =
                (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
                        ?: extras.getCharSequence(Notification.EXTRA_TEXT))
                    ?.toString()
                    .orEmpty()
            listOf(CaptureEngine.processAppNotification(pkg, title.orEmpty(), body, sbn.key, sbn.postTime, DEVICE))
          }
      // Older messages of the same conversation dedupe in the queue; only the newest one is counted.
      outcomes.forEachIndexed { i, o -> handle(o, count = i == outcomes.lastIndex) }
    } catch (e: Exception) {
      // Never log notification content.
      Log.w(TAG, "Failed to capture notification from $pkg: ${e.javaClass.simpleName}")
    }
  }

  private fun handle(o: CaptureEngine.Outcome, count: Boolean) = CaptureSink.handle(applicationContext, o, count)

  companion object {
    private const val TAG = "MoneyTrackCapture"
    private const val MAX_MESSAGES = 5
    val DEVICE: String = "${Build.MANUFACTURER} ${Build.MODEL}".trim()

    /**
     * Message bodies of an SMS-app notification, newest last: the MessagingStyle messages
     * (Google Messages, Samsung) when present, otherwise big text / text.
     */
    fun smsBodies(extras: Bundle): List<Pair<String, Long>> {
      val out = ArrayList<Pair<String, Long>>()
      try {
        @Suppress("DEPRECATION")
        val msgs: Array<Parcelable>? = extras.getParcelableArray(Notification.EXTRA_MESSAGES)
        msgs?.takeLast(MAX_MESSAGES)?.forEach { p ->
          val b = p as? Bundle ?: return@forEach
          val text = b.getCharSequence("text")?.toString()
          if (!text.isNullOrBlank()) out.add(text to b.getLong("time", 0L))
        }
      } catch (_: Exception) {
        // fall through to plain text
      }
      if (out.isNotEmpty()) return out
      val text =
          (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))
              ?.toString()
      return if (text.isNullOrBlank()) emptyList() else listOf(text to 0L)
    }

    fun sha256(input: String): String = CaptureEngine.sha256(input)

    fun isoUtc(millis: Long): String = CaptureEngine.isoUtc(millis)
  }
}
