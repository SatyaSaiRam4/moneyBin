package com.moneybin

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.moneybin.capture.CaptureEngine
import com.moneybin.capture.CaptureSwitches
import com.moneybin.capture.PaymentNotificationListener
import com.moneybin.capture.SmsInboxReader

/**
 * Per-source tracking switches for the "Tracking" screens: Bank SMS, Payment apps, Email alerts.
 * `enabled` is the user's switch (stored natively, honoured before anything is read); `permitted` is the Android
 * permission / notification-access state; `lastCaptureAt` is the last time that source queued an event (ISO) or null.
 */
class CaptureSourcesModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName(): String = NAME

  private fun listenerGranted(): Boolean {
    val enabled = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners").orEmpty()
    val me = ComponentName(ctx, PaymentNotificationListener::class.java)
    return enabled.split(':').any { ComponentName.unflattenFromString(it) == me }
  }

  private fun permitted(group: String): Boolean =
      when (group) {
        CaptureSwitches.SMS -> SmsInboxReader.hasReceivePermission(ctx) || SmsInboxReader.hasReadPermission(ctx)
        else -> listenerGranted()
      }

  @ReactMethod
  fun status(promise: Promise) {
    try {
      val out = Arguments.createMap()
      for (g in CaptureSwitches.ALL) {
        val m = Arguments.createMap()
        m.putBoolean("permitted", permitted(g))
        m.putBoolean("enabled", CaptureSwitches.isEnabled(ctx, g))
        val last = CaptureSwitches.lastCapturedAt(ctx, g)
        if (last == null) m.putNull("lastCaptureAt") else m.putString("lastCaptureAt", CaptureEngine.isoUtc(last))
        out.putMap(g, m)
      }
      promise.resolve(out)
    } catch (e: Exception) {
      promise.reject("E_SOURCES", e.javaClass.simpleName)
    }
  }

  @ReactMethod
  fun setEnabled(kind: String, on: Boolean, promise: Promise) {
    try {
      CaptureSwitches.setEnabled(ctx, kind, on)
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("E_SOURCES", e.javaClass.simpleName)
    }
  }

  @ReactMethod
  fun openPermissionSettings(kind: String, promise: Promise) {
    try {
      val intent =
          if (kind == CaptureSwitches.SMS) {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}"))
          } else {
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
          }
      ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("E_SOURCES", e.javaClass.simpleName)
    }
  }

  companion object {
    const val NAME = "CaptureSourcesModule"
  }
}
