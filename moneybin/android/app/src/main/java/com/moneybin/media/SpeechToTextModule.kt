package com.moneybin.media

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener

/**
 * On-device speech-to-text for "Dictate note" (C06), via Android's SpeechRecognizer
 * (EXTRA_PREFER_OFFLINE, language en-IN / te-IN / hi-IN from the app language).
 *
 * Approach: dictation is a SEPARATE action from recording a voice note. SpeechRecognizer cannot
 * transcribe a saved file, and running it concurrently with MediaRecorder means two clients on the
 * microphone, which is unreliable across OEMs (one side usually gets silence or an ERROR_AUDIO /
 * ERROR_RECOGNIZER_BUSY). So the voice note is recorded by MediaCaptureModule, and the user can
 * separately dictate text into the transaction note, editing it before saving.
 *
 * Events: SpeechToText.partial {text}, SpeechToText.level {level 0..1},
 * SpeechToText.state {state: "ready" | "speech-start" | "speech-end" | "idle"} (Maya's "Microphone is on").
 *
 * Maya fixes (see docs/MAYA.md, diagnosis):
 * - A fresh recognizer per session (reusing one after an error gives ERROR_RECOGNIZER_BUSY on many OEMs).
 * - EXTRA_PREFER_OFFLINE fails with ERROR_LANGUAGE_UNAVAILABLE / NOT_SUPPORTED when the te-IN / hi-IN
 *   offline pack isn't downloaded: retry once online instead of failing.
 * - End-of-speech silence hints so a short command ends quickly; options {preferOffline, silenceMs}.
 * - A permanently denied mic permission rejects PERMISSION_BLOCKED (app offers "Open settings").
 */
class SpeechToTextModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

  private val main = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var pending: Promise? = null
  private var lastPartial = ""

  override fun getName(): String = NAME

  @ReactMethod fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) = Unit

  @ReactMethod fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Int) = Unit

  private fun emit(event: String, data: WritableMap) {
    try {
      if (ctx.hasActiveReactInstance()) {
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(event, data)
      }
    } catch (_: Exception) {}
  }

  @ReactMethod
  fun isAvailable(promise: Promise) {
    promise.resolve(SpeechRecognizer.isRecognitionAvailable(ctx))
  }

  @ReactMethod
  fun start(options: ReadableMap?, promise: Promise) {
    if (!SpeechRecognizer.isRecognitionAvailable(ctx)) {
      promise.reject("UNAVAILABLE", "Speech recognition is not available on this device")
      return
    }
    if (pending != null) {
      promise.reject("BUSY", "Already listening")
      return
    }
    val lang =
        options?.takeIf { it.hasKey("language") && !it.isNull("language") }?.getString("language")
            ?: "en-IN"
    val offline = options?.takeIf { it.hasKey("preferOffline") }?.getBoolean("preferOffline") ?: true
    val silence = options?.takeIf { it.hasKey("silenceMs") }?.getInt("silenceMs") ?: 1500
    val begin = { main.post { listen(lang, offline, silence, promise) } }
    if (ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
      begin()
      return
    }
    val activity = ctx.currentActivity as? PermissionAwareActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    activity.requestPermissions(
        arrayOf(Manifest.permission.RECORD_AUDIO),
        REQ_MIC,
        PermissionListener { code, _, results ->
          if (code != REQ_MIC) return@PermissionListener false
          if (results.isNotEmpty() && results[0] == PackageManager.PERMISSION_GRANTED) begin()
          else {
            val act = ctx.currentActivity
            val blocked =
                act != null && !act.shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)
            if (blocked) promise.reject("PERMISSION_BLOCKED", "Microphone permission is turned off in Settings")
            else promise.reject("PERMISSION_DENIED", "Microphone permission was not granted")
          }
          true
        })
  }

  private fun emitState(state: String) =
      emit("SpeechToText.state", Arguments.createMap().apply { putString("state", state) })

  private fun destroyRecognizer() {
    try {
      recognizer?.destroy()
    } catch (_: Exception) {}
    recognizer = null
  }

  private fun listen(lang: String, preferOffline: Boolean, silenceMs: Int, promise: Promise) {
    if (pending != null) {
      promise.reject("BUSY", "Already listening")
      return
    }
    destroyRecognizer()
    val sr =
        try {
          SpeechRecognizer.createSpeechRecognizer(ctx).also { recognizer = it }
        } catch (e: Exception) {
          promise.reject("UNAVAILABLE", e.message ?: "No speech recognizer", e)
          return
        }
    pending = promise
    lastPartial = ""
    sr.setRecognitionListener(
        object : RecognitionListener {
          override fun onReadyForSpeech(params: Bundle?) = emitState("ready")

          override fun onBeginningOfSpeech() = emitState("speech-start")

          override fun onRmsChanged(rmsdB: Float) {
            emit("SpeechToText.level", Arguments.createMap().apply { putDouble("level", MediaMath.rmsToLevel(rmsdB)) })
          }

          override fun onBufferReceived(buffer: ByteArray?) = Unit

          override fun onEndOfSpeech() = emitState("speech-end")

          override fun onError(error: Int) {
            val p = pending ?: return
            pending = null
            emitState("idle")
            // offline pack for this language missing (12 = LANGUAGE_NOT_SUPPORTED, 13 = LANGUAGE_UNAVAILABLE,
            // API 31+): try once more online instead of failing the user
            if (preferOffline && (error == 12 || error == 13)) {
              main.post { listen(lang, false, silenceMs, p) }
              return
            }
            when (error) {
              SpeechRecognizer.ERROR_NO_MATCH,
              SpeechRecognizer.ERROR_SPEECH_TIMEOUT ->
                  if (lastPartial.isNotBlank()) p.resolve(result(lastPartial))
                  else p.reject("NO_MATCH", "Didn't catch that")
              SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
                  p.reject("PERMISSION_DENIED", "Microphone permission was not granted")
              SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> p.reject("BUSY", "Speech recognizer is busy")
              12, 13 -> p.reject("LANG_UNAVAILABLE", "Speech recognition for $lang is not installed")
              SpeechRecognizer.ERROR_NETWORK,
              SpeechRecognizer.ERROR_NETWORK_TIMEOUT,
              SpeechRecognizer.ERROR_SERVER -> p.reject("NETWORK", "Speech recognition needs internet for $lang")
              else -> p.reject("FAILED", "Speech recognition error $error")
            }
          }

          override fun onResults(results: Bundle?) {
            val p = pending ?: return
            pending = null
            emitState("idle")
            val text =
                results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    ?: lastPartial
            if (text.isBlank()) p.reject("NO_MATCH", "Didn't catch that") else p.resolve(result(text))
          }

          override fun onPartialResults(partialResults: Bundle?) {
            val text =
                partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    ?: return
            if (text.isNotBlank()) {
              lastPartial = text
              emit("SpeechToText.partial", Arguments.createMap().apply { putString("text", text) })
            }
          }

          override fun onEvent(eventType: Int, params: Bundle?) = Unit
        })
    val intent =
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
          putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, preferOffline)
          putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, silenceMs.toLong())
          putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, silenceMs.toLong())
          putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
          putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
          putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.packageName)
        }
    try {
      sr.startListening(intent)
    } catch (e: Exception) {
      pending = null
      promise.reject("FAILED", e.message ?: "Could not start listening", e)
    }
  }

  private fun result(text: String): WritableMap =
      Arguments.createMap().apply { putString("transcript", text.trim()) }

  @ReactMethod
  fun stop(promise: Promise) {
    main.post {
      try {
        recognizer?.stopListening()
      } catch (_: Exception) {}
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun cancel(promise: Promise) {
    main.post {
      try {
        recognizer?.cancel()
      } catch (_: Exception) {}
      pending?.reject("CANCELLED", "Dictation cancelled")
      pending = null
      emitState("idle")
      promise.resolve(null)
    }
  }

  override fun invalidate() {
    main.post {
      destroyRecognizer()
      pending = null
    }
    super.invalidate()
  }

  companion object {
    const val NAME = "SpeechToTextModule"
    private const val REQ_MIC = 0x4D58
  }
}
