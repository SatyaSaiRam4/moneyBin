package com.moneybin.capture

import android.content.Context
import android.util.Log
import com.moneybin.notify.PaymentPrompt
import org.json.JSONObject

/** Shared end of every capture path (notification listener and SMS receiver): count, queue, prompt. */
object CaptureSink {
  private const val TAG = "MoneyTrackCapture"

  fun handle(ctx: Context, o: CaptureEngine.Outcome, count: Boolean) {
    when (o) {
      is CaptureEngine.Outcome.IgnoredPersonal -> if (count) CaptureDiagnostics.outcome(ctx, CaptureDiagnostics.OUT_PERSONAL)
      is CaptureEngine.Outcome.IgnoredOtp -> if (count) CaptureDiagnostics.outcome(ctx, CaptureDiagnostics.OUT_OTP)
      is CaptureEngine.Outcome.NotUnderstood ->
          if (count) CaptureDiagnostics.outcome(ctx, CaptureDiagnostics.OUT_NOT_UNDERSTOOD)
      is CaptureEngine.Outcome.Captured -> {
        val event = JSONObject()
        for ((k, v) in o.event.toWire()) event.put(k, v ?: JSONObject.NULL)
        // Same event key from both paths (sender + body + date), so the queue keeps only one copy.
        val added = CaptureQueue.enqueue(ctx, event, CaptureEngine.isoUtc(System.currentTimeMillis()))
        if (added) {
          CaptureDiagnostics.outcome(ctx, CaptureDiagnostics.OUT_CAPTURED)
          try {
            PaymentPrompt.onCaptured(ctx, event)
          } catch (e: Exception) {
            Log.w(TAG, "Payment prompt failed: ${e.javaClass.simpleName}")
          }
        }
      }
    }
  }
}
