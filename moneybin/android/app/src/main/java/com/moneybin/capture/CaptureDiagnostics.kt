package com.moneybin.capture

import android.content.Context
import android.content.SharedPreferences

/**
 * "Is tracking working?" counters. Only timestamps and counts are stored here (plain prefs):
 * never message text, senders, amounts or packages of personal chats.
 */
object CaptureDiagnostics {
  private const val PREFS = "moneytrack_capture_diag"
  const val OUT_CAPTURED = "captured"
  const val OUT_PERSONAL = "ignored_personal"
  const val OUT_OTP = "ignored_otp"
  const val OUT_NOT_UNDERSTOOD = "not_understood"
  val OUTCOMES = listOf(OUT_CAPTURED, OUT_PERSONAL, OUT_OTP, OUT_NOT_UNDERSTOOD)
  val KINDS =
      listOf(CaptureSources.KIND_SMS, CaptureSources.KIND_UPI_APP, CaptureSources.KIND_BANK_APP, CaptureSources.KIND_OTHER)

  private fun prefs(c: Context): SharedPreferences =
      c.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun listenerConnected(c: Context, now: Long = System.currentTimeMillis()) {
    prefs(c).edit().putBoolean("connected", true).putLong("connected_at", now).apply()
  }

  fun listenerDisconnected(c: Context, now: Long = System.currentTimeMillis()) {
    prefs(c).edit().putBoolean("connected", false).putLong("disconnected_at", now).apply()
  }

  fun seen(c: Context, kind: String, now: Long = System.currentTimeMillis()) {
    prefs(c).edit().putLong("seen_$kind", now).apply()
  }

  fun outcome(c: Context, outcome: String) {
    val p = prefs(c)
    p.edit().putLong("count_$outcome", p.getLong("count_$outcome", 0) + 1).apply()
  }

  fun isConnected(c: Context): Boolean = prefs(c).getBoolean("connected", false)

  fun connectedAt(c: Context): Long? = prefs(c).getLong("connected_at", 0).takeIf { it > 0 }

  fun disconnectedAt(c: Context): Long? = prefs(c).getLong("disconnected_at", 0).takeIf { it > 0 }

  fun lastSeen(c: Context, kind: String): Long? = prefs(c).getLong("seen_$kind", 0).takeIf { it > 0 }

  fun count(c: Context, outcome: String): Long = prefs(c).getLong("count_$outcome", 0)
}
