package com.moneybin.quickpay

import android.app.KeyguardManager
import android.content.Context
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.moneybin.capture.CaptureQueue
import com.moneybin.notify.NotifyConfig
import org.json.JSONArray
import org.json.JSONObject

/** JS side of the payment question: notes waiting on the phone, notification updates, the Maya card's request. */
class QuickPayModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName(): String = NAME

  /** The payment the Maya card was opened for: {eventKey, line, hidden}. null = no such request. */
  @ReactMethod
  fun getRequest(promise: Promise) {
    try {
      val key = ctx.currentActivity?.intent?.getStringExtra(QuickMayaActivity.EXTRA_KEY)
      if (key.isNullOrBlank()) {
        promise.resolve(null)
        return
      }
      val cfg = NotifyConfig.read(ctx)
      val e = QuickPayStore.event(ctx, key)
      val line =
          if (e != null) PromptLogic.cardLine(e, PaymentAsk.words(ctx, cfg), cfg.hideAmounts) else ""
      val km = ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
      promise.resolve(
          JSONObject().put("eventKey", key).put("line", line).put("hidden", cfg.hideAmounts)
              .put("locked", km?.isKeyguardLocked == true).toString())
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  /** Notes typed or spoken that the server has not confirmed yet: [{key, text}]. */
  @ReactMethod
  fun pendingNotes(promise: Promise) {
    try {
      val a = JSONArray()
      QuickPayStore.notes(ctx).forEach { (k, v) -> a.put(JSONObject().put("key", k).put("text", v)) }
      promise.resolve(a.toString())
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  /** Keep a note on the phone (the payment is not on the server yet); it rides with the event upload. */
  @ReactMethod
  fun queueNote(key: String, text: String, promise: Promise) {
    try {
      QuickPayStore.putNote(ctx, key, text.take(300))
      promise.resolve(CaptureQueue.setPurpose(ctx, key, text))
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  /**
   * Outcome of sending a note: "sent" (server has it: forget it, show "Noted: label ✓"), "saved" (stays on
   * the phone: "Saved on this phone").
   */
  @ReactMethod
  fun noteResult(key: String, status: String, label: String?, promise: Promise) {
    try {
      if (status == "sent") QuickPayStore.removeNote(ctx, key)
      PaymentAsk.confirm(ctx, key, if (status == "sent") label?.takeIf { it.isNotBlank() } else null)
      promise.resolve(null)
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  /** The payment got its purpose somewhere (app, centre, Maya card): take the question off the shade. */
  @ReactMethod
  fun answered(key: String, promise: Promise) {
    try {
      QuickPayStore.removeNote(ctx, key)
      PaymentAsk.cancel(ctx, key)
      promise.resolve(null)
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  @ReactMethod
  fun closeCard(promise: Promise) {
    ctx.currentActivity?.runOnUiThread { ctx.currentActivity?.finish() }
    promise.resolve(null)
  }

  companion object {
    const val NAME = "QuickPayModule"
  }
}
