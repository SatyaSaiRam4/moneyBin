package com.moneybin

import android.content.ComponentName
import android.content.Intent
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.moneybin.capture.CaptureQueue
import com.moneybin.capture.PaymentNotificationListener

class NotificationCaptureModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx) {

  override fun getName(): String = NAME

  @ReactMethod
  fun isEnabled(promise: Promise) {
    try {
      val enabled =
          Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners")
              .orEmpty()
      val me = ComponentName(ctx, PaymentNotificationListener::class.java)
      val ok =
          enabled.split(':').any {
            val c = ComponentName.unflattenFromString(it)
            c != null && c == me
          }
      promise.resolve(ok)
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  @ReactMethod
  fun openSettings(promise: Promise) {
    try {
      val intent =
          Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(intent)
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  @ReactMethod
  fun drainQueue(promise: Promise) {
    try {
      promise.resolve(CaptureQueue.drain(ctx))
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  /** Phase 1B: only the events captured for [ownerId] (the signed-in profile). */
  @ReactMethod
  fun drainQueueFor(ownerId: String?, promise: Promise) {
    try {
      promise.resolve(CaptureQueue.drainFor(ctx, ownerId))
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  @ReactMethod
  fun setCaptureOwner(ownerId: String?, promise: Promise) {
    try {
      CaptureQueue.setOwner(ctx, ownerId)
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  @ReactMethod
  fun getCaptureOwner(promise: Promise) {
    try {
      promise.resolve(CaptureQueue.owner(ctx))
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  @ReactMethod
  fun ack(keys: ReadableArray, promise: Promise) {
    try {
      val set = HashSet<String>()
      for (i in 0 until keys.size()) keys.getString(i)?.let { set.add(it) }
      CaptureQueue.ack(ctx, set)
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  @ReactMethod
  fun lastCaptureAt(promise: Promise) {
    try {
      promise.resolve(CaptureQueue.lastCaptureAt(ctx))
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  companion object {
    const val NAME = "NotificationCaptureModule"
  }
}
