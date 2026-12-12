package com.moneybin.notify

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters

/** Posts a scheduled local notification (re-checking preferences and quiet hours). */
class NotifyWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    val note = LocalNote.fromData(inputData) ?: return Result.success()
    Notifier.postOrDefer(applicationContext, note)
    return Result.success()
  }
}
