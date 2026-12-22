package com.moneybin.voice

import android.content.Context

/** "Say Hey Maya anytime" settings, stored natively so the service can read them without JS. */
data class WakeConfig(
    val enabled: Boolean = false,
    val quietEnabled: Boolean = false,
    val quietStart: Int = 22 * 60, // minutes after midnight
    val quietEnd: Int = 7 * 60,
    val lastError: String = "",
) {
  companion object {
    private const val P = "moneytrack_wake"

    fun read(ctx: Context): WakeConfig {
      val p = ctx.applicationContext.getSharedPreferences(P, Context.MODE_PRIVATE)
      return WakeConfig(
          enabled = p.getBoolean("enabled", false),
          quietEnabled = p.getBoolean("quietEnabled", false),
          quietStart = p.getInt("quietStart", 22 * 60),
          quietEnd = p.getInt("quietEnd", 7 * 60),
          lastError = p.getString("lastError", "") ?: "",
      )
    }

    fun write(ctx: Context, c: WakeConfig) {
      ctx.applicationContext.getSharedPreferences(P, Context.MODE_PRIVATE).edit()
          .putBoolean("enabled", c.enabled)
          .putBoolean("quietEnabled", c.quietEnabled)
          .putInt("quietStart", c.quietStart)
          .putInt("quietEnd", c.quietEnd)
          .putString("lastError", c.lastError)
          .apply()
    }

    fun parseHm(s: String?, fallback: Int): Int {
      val m = Regex("^(\\d{1,2}):(\\d{2})$").find(s ?: "") ?: return fallback
      val h = m.groupValues[1].toInt()
      val mi = m.groupValues[2].toInt()
      return if (h in 0..23 && mi in 0..59) h * 60 + mi else fallback
    }
  }
}
