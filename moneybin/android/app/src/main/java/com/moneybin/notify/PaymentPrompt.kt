package com.moneybin.notify

import android.content.Context
import com.moneybin.quickpay.PaymentAsk
import org.json.JSONObject

/**
 * Right after a payment is captured on its own (bank SMS, PhonePe / Paytm / GPay alert), ask "what was it for?"
 * with the compact notification in `quickpay/` (inline note + Maya voice, no app screen). All rules (once per
 * payment, nothing for old or unsure events, quiet hours, privacy) live in [PaymentAsk] / `PromptLogic`.
 */
object PaymentPrompt {
  fun onCaptured(context: Context, event: JSONObject) = PaymentAsk.onCaptured(context, event)
}
