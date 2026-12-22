package com.moneybin.capture

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import com.moneybin.R

/**
 * "Share to Money Bin": text shared from a payment app or receipt becomes a captured event with source "receipt"
 * (same parser, same encrypted queue, same duplicate rules). A tiny transparent activity: no screen, shows one toast and
 * closes. The shared text is parsed in memory and never stored or logged; unreadable text becomes a review item.
 */
class ShareReceiverActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    var message = R.string.share_not_understood
    try {
      if (intent?.action == Intent.ACTION_SEND && intent.type?.startsWith("text/") == true) {
        val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
        val from = referrer?.host ?: "android.share"
        val o = CaptureEngine.processReceipt(from, text, System.currentTimeMillis(), PaymentNotificationListener.DEVICE)
        val queued = CaptureSink.handle(applicationContext, o, count = false, prompt = false)
        message =
            when {
              o is CaptureEngine.Outcome.Captured -> if (queued) R.string.share_added else R.string.share_already
              o is CaptureEngine.Outcome.NeedsReview -> if (queued) R.string.share_review else R.string.share_already
              else -> R.string.share_not_understood
            }
      }
    } catch (e: Exception) {
      android.util.Log.w("MoneyTrackCapture", "Shared receipt failed: ${e.javaClass.simpleName}")
    }
    Toast.makeText(this, message, Toast.LENGTH_LONG).show()
    finish()
  }
}
