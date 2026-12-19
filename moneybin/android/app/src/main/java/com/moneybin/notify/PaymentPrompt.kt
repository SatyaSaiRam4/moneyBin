package com.moneybin.notify

import android.content.Context
import android.net.Uri
import org.json.JSONObject

/**
 * C01: right after a new outgoing payment is captured, ask "what was it for?". Tapping opens
 * moneytrack://payment/<event_key>; the app syncs and resolves it to the transaction.
 */
object PaymentPrompt {
  private fun occurredMillis(iso: String): Long =
      try {
        java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US)
            .apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }
            .parse(iso)
            ?.time ?: System.currentTimeMillis()
      } catch (_: Exception) {
        System.currentTimeMillis()
      }

  fun onCaptured(context: Context, event: JSONObject) {
    // Only confirmed money-out; "in" and "unknown" (needs review) never prompt.
    if (event.optString("direction") != "out") return
    if (event.optString("status") != "success") return
    val key = event.optString("event_key").ifBlank { return }
    val cfg = NotifyConfig.read(context)
    if (!cfg.paymentPrompts) return
    val amount = NotifyLogic.formatRupees(event.optLong("amount_paise"))
    val name = if (event.isNull("counterparty_raw")) "" else event.optString("counterparty_raw").trim()
    val title =
        if (name.isNotEmpty())
            NotifyLogic.fill(cfg.paymentTitle, mapOf("amount" to amount, "name" to name))
        else NotifyLogic.fill(cfg.paymentTitleNoName, mapOf("amount" to amount))
    Notifier.postOrDefer(
        context,
        LocalNote(
            id = "pay:$key",
            channel = Notifier.CH_PAYMENTS,
            title = title,
            body = cfg.paymentBody,
            link =
                "moneytrack://payment/" + Uri.encode(key) +
                    "?a=" + event.optLong("amount_paise") +
                    "&t=" + occurredMillis(event.optString("occurred_at")),
            group = Notifier.CH_PAYMENTS,
        ))
  }
}
