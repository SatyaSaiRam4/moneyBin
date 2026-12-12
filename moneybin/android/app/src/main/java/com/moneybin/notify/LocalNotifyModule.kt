package com.moneybin.notify

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import org.json.JSONObject

/**
 * Local notifications (no Firebase): channels Payments / Reminders / Budgets, POST_NOTIFICATIONS
 * permission, immediate and WorkManager-scheduled notifications with quiet hours and per-item
 * snooze/disable. Lock-screen text is always the generic public version.
 */
class LocalNotifyModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx) {

  init {
    try {
      Notifier.ensureChannels(ctx)
    } catch (_: Exception) {}
  }

  override fun getName(): String = NAME

  @ReactMethod
  fun hasPermission(promise: Promise) {
    promise.resolve(Notifier.canPost(ctx))
  }

  @ReactMethod
  fun requestPermission(promise: Promise) {
    if (Build.VERSION.SDK_INT < 33) {
      promise.resolve(Notifier.canPost(ctx))
      return
    }
    if (ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
        PackageManager.PERMISSION_GRANTED) {
      promise.resolve(Notifier.canPost(ctx))
      return
    }
    val activity = ctx.currentActivity as? PermissionAwareActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    activity.requestPermissions(
        arrayOf(Manifest.permission.POST_NOTIFICATIONS),
        REQUEST_CODE,
        PermissionListener { code, _, results ->
          if (code != REQUEST_CODE) return@PermissionListener false
          promise.resolve(
              results.isNotEmpty() && results[0] == PackageManager.PERMISSION_GRANTED)
          true
        })
  }

  @ReactMethod
  fun openSettings(promise: Promise) {
    try {
      val intent =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
              Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                  .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
          else
              Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                  .setData(android.net.Uri.parse("package:" + ctx.packageName))
      ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  /** Mirror preferences + localized templates for native-only paths (payment prompt, workers). */
  @ReactMethod
  fun configure(config: ReadableMap, promise: Promise) {
    try {
      NotifyConfig.write(ctx, JSONObject(config.toHashMap()))
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  private fun noteFrom(m: ReadableMap): LocalNote {
    val channel = m.getString("channel") ?: Notifier.CH_REMINDERS
    return LocalNote(
        id = m.getString("id") ?: throw IllegalArgumentException("id required"),
        channel = channel,
        title = m.getString("title").orEmpty(),
        body = m.getString("body").orEmpty(),
        link = if (m.hasKey("link") && !m.isNull("link")) m.getString("link") else null,
        group = if (m.hasKey("group") && !m.isNull("group")) m.getString("group")!! else channel,
        snoozable = m.hasKey("snoozable") && m.getBoolean("snoozable"),
    )
  }

  /** Show now (subject to preferences / quiet hours). Resolves true if posted or deferred. */
  @ReactMethod
  fun show(note: ReadableMap, promise: Promise) {
    try {
      promise.resolve(Notifier.postOrDefer(ctx, noteFrom(note)))
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  /** Schedule for epoch millis `at` (inexact, via WorkManager). Replaces any with the same id. */
  @ReactMethod
  fun schedule(note: ReadableMap, at: Double, promise: Promise) {
    try {
      Notifier.scheduleAt(ctx, noteFrom(note), at.toLong())
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  @ReactMethod
  fun cancel(id: String, promise: Promise) {
    try {
      Notifier.cancel(ctx, id)
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  @ReactMethod
  fun cancelGroup(group: String, promise: Promise) {
    try {
      Notifier.cancelGroup(ctx, group)
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  @ReactMethod
  fun getDisabled(promise: Promise) {
    val arr = Arguments.createArray()
    NotifyConfig.disabledIds(ctx).forEach { arr.pushString(it) }
    promise.resolve(arr)
  }

  @ReactMethod
  fun setDisabled(id: String, disabled: Boolean, promise: Promise) {
    NotifyConfig.setDisabled(ctx, id, disabled)
    if (disabled) Notifier.cancel(ctx, id)
    promise.resolve(null)
  }

  companion object {
    const val NAME = "LocalNotifyModule"
    private const val REQUEST_CODE = 0x4D56
  }
}
