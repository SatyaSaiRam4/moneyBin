package com.moneybin.notify

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject

/**
 * Notification preferences mirrored from JS (Settings → Notifications) so native code can honour
 * them while the JS runtime is not running. Contains no financial data.
 */
object NotifyConfig {
  private const val PREFS = "moneytrack_notify"
  private const val KEY_CONFIG = "config"
  private const val KEY_DISABLED = "disabled_ids"

  data class Config(
      val paymentPrompts: Boolean = true,
      val reminders: Boolean = true,
      val budgets: Boolean = true,
      val quietEnabled: Boolean = true,
      val quietStart: String = "22:00",
      val quietEnd: String = "07:00",
      val paymentTitle: String = "{amount} to {name} — what was it for?",
      val paymentTitleNoName: String = "{amount} paid — what was it for?",
      val paymentBody: String = "Tap to add a purpose so you can find it later.",
      val publicText: String = "MoneyTrack: you have an update",
      val snoozeLabel: String = "Snooze 1 day",
      val disableLabel: String = "Don't remind",
      /** App's "Hide amounts" setting: amounts never appear in a notification while on. */
      val hideAmounts: Boolean = false,
      /** Localised strings for the quick payment notification, mirrored from the app (key -> text). */
      val qp: Map<String, String> = emptyMap(),
  )

  private fun prefs(context: Context): SharedPreferences =
      context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun read(context: Context): Config {
    val raw = prefs(context).getString(KEY_CONFIG, null) ?: return Config()
    return try {
      val j = JSONObject(raw)
      val d = Config()
      Config(
          paymentPrompts = j.optBoolean("paymentPrompts", d.paymentPrompts),
          reminders = j.optBoolean("reminders", d.reminders),
          budgets = j.optBoolean("budgets", d.budgets),
          quietEnabled = j.optBoolean("quietEnabled", d.quietEnabled),
          quietStart = j.optString("quietStart", d.quietStart),
          quietEnd = j.optString("quietEnd", d.quietEnd),
          paymentTitle = j.optString("paymentTitle", d.paymentTitle),
          paymentTitleNoName = j.optString("paymentTitleNoName", d.paymentTitleNoName),
          paymentBody = j.optString("paymentBody", d.paymentBody),
          publicText = j.optString("publicText", d.publicText),
          snoozeLabel = j.optString("snoozeLabel", d.snoozeLabel),
          disableLabel = j.optString("disableLabel", d.disableLabel),
          hideAmounts = j.optBoolean("hideAmounts", d.hideAmounts),
          qp = j.optJSONObject("qp")?.let { o -> o.keys().asSequence().associateWith { k -> o.optString(k) } }
              ?: emptyMap(),
      )
    } catch (_: Exception) {
      Config()
    }
  }

  fun write(context: Context, json: JSONObject) {
    prefs(context).edit().putString(KEY_CONFIG, json.toString()).apply()
  }

  fun disabledIds(context: Context): Set<String> =
      prefs(context).getStringSet(KEY_DISABLED, emptySet())?.toSet() ?: emptySet()

  fun setDisabled(context: Context, id: String, disabled: Boolean) {
    val next = disabledIds(context).toMutableSet()
    if (disabled) next.add(id) else next.remove(id)
    prefs(context).edit().putStringSet(KEY_DISABLED, next).apply()
  }
}
