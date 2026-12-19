package com.moneybin

import android.content.ComponentName
import android.content.Intent
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Telephony
import com.moneybin.capture.BootReceiver
import com.moneybin.capture.CaptureDiagnostics
import com.moneybin.capture.CaptureEngine
import com.moneybin.capture.CaptureQueue
import com.moneybin.capture.CaptureSources
import com.moneybin.capture.PaymentNotificationListener
import com.moneybin.capture.SmsInboxReader
import org.json.JSONObject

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

  /** "Is tracking working?" facts as a JSON string (timestamps/counts only, never message text). */
  @ReactMethod
  fun getDiagnostics(promise: Promise) {
    try {
      val iso = { t: Long? -> t?.let { CaptureEngine.isoUtc(it) } ?: JSONObject.NULL }
      val lastSeen = JSONObject()
      for (k in CaptureDiagnostics.KINDS) lastSeen.put(k, iso(CaptureDiagnostics.lastSeen(ctx, k)))
      val counts = JSONObject()
      for (k in CaptureDiagnostics.OUTCOMES) counts.put(k, CaptureDiagnostics.count(ctx, k))
      val defaultSms = defaultSmsPackage()
      val pm = ctx.getSystemService(android.content.Context.POWER_SERVICE) as? PowerManager
      val exempt =
          try {
            pm?.isIgnoringBatteryOptimizations(ctx.packageName) ?: false
          } catch (_: Exception) {
            false
          }
      val access = BootReceiver.hasAccess(ctx)
      val out =
          JSONObject()
              .put("notificationAccess", access)
              .put("listenerConnected", access && CaptureDiagnostics.isConnected(ctx))
              .put("listenerConnectedAt", iso(CaptureDiagnostics.connectedAt(ctx)))
              .put("listenerDisconnectedAt", iso(CaptureDiagnostics.disconnectedAt(ctx)))
              .put("lastSeen", lastSeen)
              .put("lastCaptureAt", CaptureQueue.lastCaptureAt(ctx) ?: JSONObject.NULL)
              .put("counts", counts)
              .put("queued", CaptureQueue.size(ctx))
              .put("batteryOptimizationExempt", exempt)
              .put("defaultSmsPackage", defaultSms ?: JSONObject.NULL)
              .put("defaultSmsAppSupported", defaultSms != null && CaptureSources.isSmsApp(defaultSms))
              .put("smsReceivePermission", SmsInboxReader.hasReceivePermission(ctx))
              .put("smsReadPermission", SmsInboxReader.hasReadPermission(ctx))
              .put("lastInboxReadAt", iso(SmsInboxReader.lastReadAt(ctx)))
              .put("lastInboxFound", SmsInboxReader.lastFound(ctx))
              .put("manufacturer", Build.MANUFACTURER)
              .put("model", Build.MODEL)
              .put("sdkInt", Build.VERSION.SDK_INT)
      promise.resolve(out.toString())
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  /** The phone's SMS app: system default first, then the role holder, then whoever handles smsto:. */
  private fun defaultSmsPackage(): String? {
    try {
      Telephony.Sms.getDefaultSmsPackage(ctx)?.let { return it }
    } catch (_: Exception) {}
    try {
      val i = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:"))
      return ctx.packageManager.queryIntentActivities(i, 0).firstOrNull()?.activityInfo?.packageName
    } catch (_: Exception) {}
    return null
  }

  /**
   * Imports bank SMS from the inbox (needs READ_SMS): the last 90 days the first time, then only newer
   * ones. Resolves JSON {permission, firstRun, bank, found, queued, scanned}. Runs off the UI thread.
   */
  @ReactMethod
  fun catchUpSms(promise: Promise) {
    Thread {
          try {
            promise.resolve(SmsInboxReader.catchUp(ctx).toString())
          } catch (e: Exception) {
            promise.reject("E_CAPTURE", e)
          }
        }
        .start()
  }

  /** Ask Android to reconnect the listener (only when access is granted). Resolves true if asked. */
  @ReactMethod
  fun requestRebind(promise: Promise) {
    try {
      promise.resolve(BootReceiver.requestRebindIfGranted(ctx))
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  /** Offer the system "don't optimise battery" dialog; falls back to the list, then app details. */
  @ReactMethod
  fun openBatterySettings(promise: Promise) {
    val attempts =
        listOf(
            {
              Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
                  .setData(Uri.parse("package:" + ctx.packageName))
            },
            { Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS) },
            { Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).setData(Uri.parse("package:" + ctx.packageName)) },
        )
    for (make in attempts) {
      try {
        ctx.startActivity(make().addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        promise.resolve(null)
        return
      } catch (_: Exception) {
        // try the next screen
      }
    }
    promise.reject("E_CAPTURE", "No battery settings screen available")
  }

  @ReactMethod
  fun openAppDetails(promise: Promise) {
    try {
      ctx.startActivity(
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
              .setData(Uri.parse("package:" + ctx.packageName))
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("E_CAPTURE", e)
    }
  }

  companion object {
    const val NAME = "NotificationCaptureModule"
  }
}
