package com.moneybin.quickpay

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters

/** Posts a payment question that was held back during quiet hours. */
class QuickPayWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
  override fun doWork(): Result {
    val key = inputData.getString("key") ?: return Result.success()
    try {
      PaymentAsk.post(applicationContext, key)
    } catch (_: Exception) {}
    return Result.success()
  }
}
