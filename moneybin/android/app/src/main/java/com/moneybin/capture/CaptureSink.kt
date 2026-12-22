package com.moneybin.capture

import android.content.Context
import android.util.Log
import com.moneybin.notify.PaymentPrompt
import org.json.JSONObject

/** Shared end of every capture path (notification listener, SMS receiver, share target): count, queue, prompt. */
object CaptureSink {
  private const val TAG = "MoneyTrackCapture"

  /** Switch group of a wire `source` (receipts are user-initiated and have no switch). */
  fun groupOfSource(source: String): String? =
      when (source) {
        "sms" -> CaptureSwitches.SMS
        "notification" -> CaptureSwitches.PAYMENTS
        "email" -> CaptureSwitches.EMAIL
        else -> null
      }

  /** Returns true when a new event was queued. [prompt] = may show the "what was it for?" alert. */
  fun handle(ctx: Context, o: CaptureEngine.Outcome, count: Boolean, prompt: Boolean = true): Boolean {
    return when (o) {
      is CaptureEngine.Outcome.IgnoredPersonal -> { if (count) CaptureDiagnostics.outcome(ctx, CaptureDiagnostics.OUT_PERSONAL); false }
      is CaptureEngine.Outcome.IgnoredOtp -> { if (count) CaptureDiagnostics.outcome(ctx, CaptureDiagnostics.OUT_OTP); false }
      is CaptureEngine.Outcome.NotUnderstood ->
          { if (count) CaptureDiagnostics.outcome(ctx, CaptureDiagnostics.OUT_NOT_UNDERSTOOD); false }
      // a review item is never a transaction and never asks "who was it?"
      is CaptureEngine.Outcome.NeedsReview -> enqueue(ctx, o.event, count = false, prompt = false)
      is CaptureEngine.Outcome.Captured -> enqueue(ctx, o.event, count, prompt)
    }
  }

  private fun enqueue(ctx: Context, e: CaptureEngine.CapturedEvent, count: Boolean, prompt: Boolean): Boolean {
    val event = JSONObject()
    for ((k, v) in e.toWire()) event.put(k, v ?: JSONObject.NULL)
    // Same event key from every path (sender + body + date), so the queue keeps only one copy.
    val added = CaptureQueue.enqueue(ctx, event, CaptureEngine.isoUtc(System.currentTimeMillis()))
    if (added) {
      groupOfSource(e.source)?.let { CaptureSwitches.markCaptured(ctx, it) }
      if (count) CaptureDiagnostics.outcome(ctx, CaptureDiagnostics.OUT_CAPTURED)
      if (prompt && !e.reviewOnly) {
        try {
          PaymentPrompt.onCaptured(ctx, event)
        } catch (ex: Exception) {
          Log.w(TAG, "Payment prompt failed: ${ex.javaClass.simpleName}")
        }
      }
    }
    return added
  }
}
