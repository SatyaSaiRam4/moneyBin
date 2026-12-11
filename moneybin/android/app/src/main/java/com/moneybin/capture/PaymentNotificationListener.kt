package com.moneybin.capture

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import org.json.JSONObject
import com.moneybin.notify.PaymentPrompt

class PaymentNotificationListener : NotificationListenerService() {

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val pkg = sbn.packageName
    // Allowlist check happens before any notification content is read.
    if (!CaptureSources.isAllowed(pkg)) return
    try {
      val n = sbn.notification ?: return
      if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
      val extras = n.extras ?: return
      val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
      val body =
          (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
                  ?: extras.getCharSequence(Notification.EXTRA_TEXT))
              ?.toString()
              .orEmpty()
      // Raw text only lives in this local scope; it is never stored or logged.
      val parsed = PaymentParser.parse("$title. $body") ?: return

      val eventKey = sha256("$pkg|${sbn.key}|${sbn.postTime}|${parsed.amountPaise}")
      val event =
          JSONObject()
              .put("event_key", eventKey)
              .put("source", "notification")
              .put("app_source", CaptureSources.appSource(pkg))
              .put("package_name", pkg)
              .put("amount_paise", parsed.amountPaise)
              .put("direction", parsed.direction.wire)
              .put("counterparty_raw", parsed.counterparty ?: JSONObject.NULL)
              .put("reference", parsed.reference ?: JSONObject.NULL)
              .put("occurred_at", isoUtc(sbn.postTime))
              .put("status", parsed.status.wire)
              .put("parser_version", PaymentParser.PARSER_VERSION)
      val added = CaptureQueue.enqueue(applicationContext, event, isoUtc(System.currentTimeMillis()))
      if (added) {
        try {
          PaymentPrompt.onCaptured(applicationContext, event)
        } catch (e: Exception) {
          Log.w(TAG, "Payment prompt failed: ${e.javaClass.simpleName}")
        }
      }
    } catch (e: Exception) {
      Log.w(TAG, "Failed to capture notification from $pkg: ${e.javaClass.simpleName}")
    }
  }

  companion object {
    private const val TAG = "MoneyTrackCapture"

    fun sha256(input: String): String =
        MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8)).joinToString(
            "") {
              "%02x".format(it)
            }

    fun isoUtc(millis: Long): String {
      val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
      f.timeZone = TimeZone.getTimeZone("UTC")
      return f.format(Date(millis))
    }
  }
}
