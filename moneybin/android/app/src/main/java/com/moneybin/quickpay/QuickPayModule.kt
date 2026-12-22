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
      // "Is it Gangadhar?": the alert's name is only similar to one of the user's people
      val ask = if (e != null && e.named) PaymentAsk.candidate(ctx, key, e) else null
      promise.resolve(
          JSONObject().put("eventKey", key).put("line", line).put("hidden", cfg.hideAmounts)
              .put("locked", km?.isKeyguardLocked == true)
              .put("named", e?.named == true)
              .put("who", PromptLogic.cleanName(e?.personName ?: e?.counterparty) ?: JSONObject.NULL)
              .put("printed", e?.counterparty ?: JSONObject.NULL)
              .put("candidate",
                  if (ask == null) JSONObject.NULL else JSONObject().put("id", ask.id).put("name", ask.name))
              .toString())
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  /** Names given on the phone that the server has not confirmed yet: [{key, name, phone}]. */
  @ReactMethod
  fun pendingNames(promise: Promise) {
    try {
      val a = JSONArray()
      QuickPayStore.names(ctx).forEach { (k, v) ->
        a.put(JSONObject().put("key", k).put("name", v.name).put("phone", v.phone ?: JSONObject.NULL))
      }
      promise.resolve(a.toString())
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  /** Keep a name on the phone (the payment is not on the server yet); it rides with the event upload. */
  @ReactMethod
  fun queueName(key: String, name: String, phone: String?, promise: Promise) {
    try {
      NameActions.save(ctx.applicationContext, key, name, phone)
      promise.resolve(true)
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  /**
   * Outcome of sending a name: "sent" (the server has it: forget it, show `Got ₹500 · Munawar ✓`), "saved"
   * (stays on the phone, retried later).
   */
  @ReactMethod
  fun nameResult(key: String, status: String, label: String?, next: String?, promise: Promise) {
    try {
      if (status == "sent") QuickPayStore.removeName(ctx, key)
      val text = label?.takeIf { it.isNotBlank() }
      when {
        // the Maya card asks "what for?" next: the SAME notification asks it too (no "✓ saved" line yet)
        next == "purpose" -> {
          QuickPayStore.putAwait(ctx, key)
          if (text != null && status == "sent") QuickPayStore.setEventName(ctx, key, text)
          PaymentAsk.post(ctx, key)
        }
        next == "none" -> {
          QuickPayStore.clearAwait(ctx, key)
          PaymentAsk.confirm(ctx, key, text)
        }
        // headless sender: keep the purpose question if one is waiting, and a "name · purpose ✓" line as it is
        QuickPayStore.awaiting(ctx, key) -> PaymentAsk.post(ctx, key)
        QuickPayStore.notes(ctx).containsKey(key) -> {}
        else -> PaymentAsk.confirm(ctx, key, text)
      }
      promise.resolve(null)
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  /** The card could not continue (signed out): open the app itself, then close the card. */
  @ReactMethod
  fun openApp(promise: Promise) {
    try {
      ctx.startActivity(
          android.content.Intent(ctx, com.moneybin.MainActivity::class.java)
              .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP))
      ctx.currentActivity?.runOnUiThread { ctx.currentActivity?.finish() }
      promise.resolve(null)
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
      val text = if (status == "sent") label?.takeIf { it.isNotBlank() } else null
      if (text != null) PaymentAsk.confirmNote(ctx, key, text) else PaymentAsk.confirm(ctx, key, null)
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
      QuickPayStore.removeName(ctx, key)
      QuickPayStore.clearAwait(ctx, key)
      PaymentAsk.cancel(ctx, key)
      promise.resolve(null)
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  /** The user's people, names only, for "Is it Gangadhar?" (the app sends them when it opens). */
  @ReactMethod
  fun setPeople(json: String, promise: Promise) {
    try {
      QuickPayStore.setPeople(ctx, json)
      promise.resolve(null)
    } catch (ex: Exception) {
      promise.reject("FAILED", ex)
    }
  }

  /** "Yes, it is Gangadhar": remember the printed name for that person on the phone too. */
  @ReactMethod
  fun addPersonAlias(id: String, alias: String, promise: Promise) {
    try {
      QuickPayStore.addPersonAlias(ctx, id, alias)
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
