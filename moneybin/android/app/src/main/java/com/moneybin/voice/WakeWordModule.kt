package com.moneybin.voice

import android.Manifest
import android.content.pm.PackageManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

/** JS bridge for "Say Hey Maya anytime" (see WakeWordService). Everything here is opt-in. */
class WakeWordModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = NAME

  @ReactMethod fun addListener(@Suppress("UNUSED_PARAMETER") e: String) = Unit

  @ReactMethod fun removeListeners(@Suppress("UNUSED_PARAMETER") c: Int) = Unit

  private fun emit(event: String, data: com.facebook.react.bridge.WritableMap) {
    try {
      if (ctx.hasActiveReactInstance()) ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(event, data)
    } catch (_: Exception) {}
  }

  override fun initialize() {
    WakeBridge.deliver = { emit("WakeWord.detected", Arguments.createMap()) }
  }

  override fun invalidate() {
    WakeBridge.deliver = null
    super.invalidate()
  }

  @ReactMethod
  fun status(promise: Promise) {
    val c = WakeConfig.read(ctx)
    promise.resolve(Arguments.createMap().apply {
      putString("engine", "vosk")
      putBoolean("enabled", c.enabled)
      putBoolean("running", WakeWordService.isRunning)
      putBoolean("held", WakeWordService.isHeld)
      putBoolean("modelInstalled", WakeModel.isInstalled(ctx))
      putInt("modelMb", WakeModel.APPROX_MB)
      putBoolean("quietEnabled", c.quietEnabled)
      putString("quietStart", "%02d:%02d".format(c.quietStart / 60, c.quietStart % 60))
      putString("quietEnd", "%02d:%02d".format(c.quietEnd / 60, c.quietEnd % 60))
      putString("lastError", c.lastError)
    })
  }

  @ReactMethod
  fun downloadModel(promise: Promise) {
    Thread {
      try {
        WakeModel.download(ctx) { pct -> emit("WakeWord.progress", Arguments.createMap().apply { putInt("percent", pct) }) }
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("DOWNLOAD_FAILED", e.message ?: "download failed")
      }
    }.start()
  }

  @ReactMethod
  fun deleteModel(promise: Promise) {
    WakeWordService.stop(ctx)
    WakeModel.delete(ctx)
    promise.resolve(null)
  }

  /** Turn on (the app is visible, so Android allows the microphone service to start). */
  @ReactMethod
  fun enable(promise: Promise) {
    if (ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      promise.reject("PERMISSION_DENIED", "Microphone permission is needed")
      return
    }
    if (!WakeModel.isInstalled(ctx)) {
      promise.reject("MODEL_MISSING", "Download the wake-word model first")
      return
    }
    // turning it on means "listen now": an old saved night rule (the previous default) must not silently mute it
    WakeConfig.write(ctx, WakeConfig.read(ctx).copy(enabled = true, lastError = "", quietEnabled = false))
    try {
      WakeWordService.start(ctx)
      promise.resolve(true)
    } catch (e: Exception) {
      WakeConfig.write(ctx, WakeConfig.read(ctx).copy(enabled = false, lastError = "start-refused"))
      promise.reject("START_REFUSED", e.message ?: "Android did not allow it")
    }
  }

  @ReactMethod
  fun disable(promise: Promise) {
    WakeWordService.stop(ctx)
    promise.resolve(null)
  }

  @ReactMethod
  fun configure(o: ReadableMap, promise: Promise) {
    val c = WakeConfig.read(ctx)
    WakeConfig.write(ctx, c.copy(
        quietEnabled = if (o.hasKey("quietEnabled")) o.getBoolean("quietEnabled") else c.quietEnabled,
        quietStart = if (o.hasKey("quietStart")) WakeConfig.parseHm(o.getString("quietStart"), c.quietStart) else c.quietStart,
        quietEnd = if (o.hasKey("quietEnd")) WakeConfig.parseHm(o.getString("quietEnd"), c.quietEnd) else c.quietEnd))
    promise.resolve(null)
  }

  /** Maya screen open / conversation running: free the microphone for the recogniser. */
  @ReactMethod
  fun hold(on: Boolean, promise: Promise) {
    WakeWordService.hold(ctx, on)
    promise.resolve(null)
  }

  companion object {
    const val NAME = "WakeWordModule"
  }
}
