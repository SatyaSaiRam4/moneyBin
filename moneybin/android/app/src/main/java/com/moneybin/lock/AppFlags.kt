package com.moneybin.lock

import android.app.Activity
import android.content.Context
import android.view.WindowManager

/** Non-secret UI flags that must be applied natively before JS starts (e.g. FLAG_SECURE). */
object AppFlags {
  private const val PREFS = "moneytrack_flags"
  private const val KEY_SECURE = "secure_window"

  fun isSecureWindow(context: Context): Boolean =
      context.applicationContext
          .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
          .getBoolean(KEY_SECURE, false)

  fun setSecureWindow(context: Context, enabled: Boolean) {
    context.applicationContext
        .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        .edit()
        .putBoolean(KEY_SECURE, enabled)
        .apply()
  }

  fun applySecureWindow(activity: Activity, enabled: Boolean) {
    if (enabled) {
      activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    } else {
      activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
  }
}
