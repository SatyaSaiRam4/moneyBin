package com.moneybin.quickpay

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Runs the JS task "PaymentNote" (src/quickpay/paymentNoteTask.ts) with no UI: sends the notes waiting on the phone. */
class PaymentNoteTaskService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
      HeadlessJsTaskConfig("PaymentNote", Arguments.createMap(), 45_000L, true)
}
