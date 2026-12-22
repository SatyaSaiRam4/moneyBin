package com.moneybin.capture

import android.content.Context
import android.content.SharedPreferences

/**
 * The user's per-source tracking switches ("Bank SMS", "Payment apps", "Email alerts"), stored in encrypted prefs.
 * A disabled source is checked BEFORE anything is read: it captures nothing and logs nothing.
 * Every source is ON by default, email included (it uses the same notification access the payment apps already have).
 * A stored value exists ONLY after the user touched the switch, so an install that never touched it flips to ON on update,
 * and one where the user turned it off keeps it off ([isUserSet]).
 */
object CaptureSwitches {
  const val SMS = "sms"
  const val PAYMENTS = "payments"
  const val EMAIL = "email"
  val ALL = listOf(SMS, PAYMENTS, EMAIL)

  private const val PREFS = "moneytrack_capture_sources"

  /** Default of each switch when the user has never touched it. */
  fun defaultOn(@Suppress("UNUSED_PARAMETER") group: String): Boolean = true

  /** The switch that governs a [CaptureSources] kind; null = not switchable (user-initiated receipts). */
  fun groupOfKind(kind: String): String? =
      when (kind) {
        CaptureSources.KIND_SMS -> SMS
        CaptureSources.KIND_EMAIL -> EMAIL
        CaptureSources.KIND_UPI_APP, CaptureSources.KIND_BANK_APP, CaptureSources.KIND_OTHER -> PAYMENTS
        else -> null
      }

  /** Pure decision used by [isEnabledForKind] and the tests: [stored] = value the user saved (null = never set). */
  fun resolve(group: String, stored: Boolean?): Boolean = stored ?: defaultOn(group)

  @Volatile private var cache: MutableMap<String, Boolean>? = null
  private val lock = Any()

  private fun prefs(ctx: Context): SharedPreferences = SecurePrefs.open(ctx, PREFS)

  private fun load(ctx: Context): MutableMap<String, Boolean> =
      cache ?: synchronized(lock) {
        cache ?: run {
          val p = prefs(ctx)
          ALL.associateWithTo(HashMap()) { g -> resolve(g, if (p.contains("on_$g")) p.getBoolean("on_$g", false) else null) }
              .also { cache = it }
        }
      }

  /** True once the user explicitly set this switch (on or off); false = still the default. */
  fun isUserSet(ctx: Context, group: String): Boolean = prefs(ctx.applicationContext).contains("on_$group")

  fun isEnabled(ctx: Context, group: String): Boolean = load(ctx.applicationContext)[group] ?: defaultOn(group)

  fun isEnabledForKind(ctx: Context, kind: String): Boolean {
    val g = groupOfKind(kind) ?: return true
    return isEnabled(ctx, g)
  }

  fun setEnabled(ctx: Context, group: String, on: Boolean) {
    require(group in ALL) { "unknown source" }
    val app = ctx.applicationContext
    synchronized(lock) {
      prefs(app).edit().putBoolean("on_$group", on).apply()
      load(app)[group] = on
    }
  }

  /** Time (millis) of the last event this source queued, for the status line. */
  fun markCaptured(ctx: Context, group: String, nowMs: Long = System.currentTimeMillis()) {
    try {
      prefs(ctx.applicationContext).edit().putLong("last_$group", nowMs).apply()
    } catch (_: Exception) {
      // a status timestamp must never break capture
    }
  }

  fun lastCapturedAt(ctx: Context, group: String): Long? {
    val p = prefs(ctx.applicationContext)
    return if (p.contains("last_$group")) p.getLong("last_$group", 0L) else null
  }
}
