package com.moneybin.media

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.Locale

/**
 * Maya's voice: Android TextToSpeech with en-IN / te-IN / hi-IN voices when the phone has them.
 *
 * - speak(text, {language, rate}) resolves {completed: true} when finished, {completed: false} when
 *   stopped (barge-in: the app calls stop() as soon as the mic is tapped).
 * - Events: TextToSpeech.state {state: "speaking" | "idle", id}.
 * - A missing voice rejects LANG_UNAVAILABLE so the app can show the text only (and tell the user how
 *   to install the voice) instead of reading Telugu with an English voice.
 * Nothing is sent anywhere: the system TTS engine runs on the phone (offline voices preferred by the engine).
 */
class TextToSpeechModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

  private val main = Handler(Looper.getMainLooper())
  private var tts: TextToSpeech? = null
  private var status: Int? = null
  private val waiting = mutableListOf<(Boolean) -> Unit>()
  private val pending = mutableMapOf<String, Promise>()
  private var counter = 0

  override fun getName(): String = NAME

  @ReactMethod fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) = Unit

  @ReactMethod fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Int) = Unit

  private fun emit(state: String, id: String?) {
    try {
      if (ctx.hasActiveReactInstance()) {
        val m: WritableMap = Arguments.createMap().apply {
          putString("state", state)
          putString("id", id)
        }
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("TextToSpeech.state", m)
      }
    } catch (_: Exception) {}
  }

  /** Initialise the engine once; [then] gets true when it is usable. Main thread only. */
  private fun withEngine(then: (Boolean) -> Unit) {
    main.post {
      when (status) {
        TextToSpeech.SUCCESS -> then(tts != null)
        null -> {
          waiting.add(then)
          if (tts == null) {
            tts =
                try {
                  TextToSpeech(ctx) { s ->
                    main.post {
                      status = s
                      if (s == TextToSpeech.SUCCESS) tts?.setOnUtteranceProgressListener(listener)
                      val ok = s == TextToSpeech.SUCCESS
                      waiting.toList().forEach { it(ok) }
                      waiting.clear()
                    }
                  }
                } catch (_: Exception) {
                  status = TextToSpeech.ERROR
                  waiting.toList().forEach { it(false) }
                  waiting.clear()
                  null
                }
          }
        }
        else -> then(false)
      }
    }
  }

  private val listener =
      object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) = emit("speaking", utteranceId)

        override fun onDone(utteranceId: String?) {
          pending.remove(utteranceId)?.resolve(done(true))
          emit("idle", utteranceId)
        }

        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) {
          pending.remove(utteranceId)?.reject("FAILED", "Could not speak")
          emit("idle", utteranceId)
        }

        override fun onError(utteranceId: String?, errorCode: Int) {
          pending.remove(utteranceId)?.reject("FAILED", "Could not speak ($errorCode)")
          emit("idle", utteranceId)
        }

        override fun onStop(utteranceId: String?, interrupted: Boolean) {
          pending.remove(utteranceId)?.resolve(done(false))
          emit("idle", utteranceId)
        }
      }

  private fun done(completed: Boolean): WritableMap = Arguments.createMap().apply { putBoolean("completed", completed) }

  @ReactMethod
  fun isAvailable(promise: Promise) = withEngine { promise.resolve(it) }

  /** Which of the given language tags have an installed voice: {"te-IN": true, ...}. */
  @ReactMethod
  fun voices(promise: Promise) = withEngine { ok ->
    val out = Arguments.createMap()
    for (tag in listOf("en-IN", "te-IN", "hi-IN")) {
      val r = if (ok) tts?.isLanguageAvailable(Locale.forLanguageTag(tag)) ?: -2 else -2
      out.putBoolean(tag, r >= TextToSpeech.LANG_AVAILABLE)
    }
    promise.resolve(out)
  }

  @ReactMethod
  fun speak(text: String, options: ReadableMap?, promise: Promise) = withEngine { ok ->
    val engine = tts
    if (!ok || engine == null) {
      promise.reject("UNAVAILABLE", "Text to speech is not available on this phone")
      return@withEngine
    }
    val tag = options?.takeIf { it.hasKey("language") && !it.isNull("language") }?.getString("language") ?: "en-IN"
    val res = engine.setLanguage(Locale.forLanguageTag(tag))
    if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
      promise.reject("LANG_UNAVAILABLE", "No $tag voice installed")
      return@withEngine
    }
    val rate = if (options?.hasKey("rate") == true) options.getDouble("rate").toFloat() else 0.95f
    engine.setSpeechRate(rate.coerceIn(0.5f, 1.5f))
    // flush: a new reply replaces anything still being spoken
    pending.values.toList().forEach { it.resolve(done(false)) }
    pending.clear()
    counter += 1
    val id = "maya-$counter"
    pending[id] = promise
    val clipped = text.take(TextToSpeech.getMaxSpeechInputLength() - 1)
    val r = engine.speak(clipped, TextToSpeech.QUEUE_FLUSH, Bundle(), id)
    if (r != TextToSpeech.SUCCESS) {
      pending.remove(id)
      promise.reject("FAILED", "Could not start speaking")
    }
  }

  /** Stop speaking now (barge-in). Pending speak() calls resolve {completed: false}. */
  @ReactMethod
  fun stop(promise: Promise) {
    main.post {
      try {
        tts?.stop()
      } catch (_: Exception) {}
      pending.values.toList().forEach { it.resolve(done(false)) }
      pending.clear()
      emit("idle", null)
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun isSpeaking(promise: Promise) {
    main.post { promise.resolve(tts?.isSpeaking == true) }
  }

  override fun invalidate() {
    main.post {
      try {
        tts?.stop()
        tts?.shutdown()
      } catch (_: Exception) {}
      tts = null
      status = null
      pending.clear()
    }
    super.invalidate()
  }

  companion object {
    const val NAME = "TextToSpeechModule"
  }
}
