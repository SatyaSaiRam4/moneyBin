package com.moneybin.media

import android.Manifest
import android.content.Intent
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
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
import com.moneybin.voice.SilenceTracker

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
  /** A recogniser created ahead of the first tap (its first creation binds the speech service: slow on many phones). */
  private var warm: SpeechRecognizer? = null
  private val dropWarm = Runnable { destroyWarm() }
  private var pending: Promise? = null
  private var lastPartial = ""
  private var tracker: SilenceTracker? = null
  private var focus: AudioFocusRequest? = null
  private var busyRetried = false
  private var fellBack = false
  /** false = the user did not agree to online recognition: never retry online, report LANG_UNAVAILABLE instead. */
  private var allowOnline = true

  private val tick =
      object : Runnable {
        override fun run() {
          val tr = tracker ?: return
          when (tr.tick(System.currentTimeMillis())) {
            SilenceTracker.Decision.END_OF_SPEECH -> {
              // the user finished talking: ask for the final result now instead of waiting for the engine
              try {
                recognizer?.stopListening()
              } catch (_: Exception) {}
              tracker = null
              return
            }
            SilenceTracker.Decision.NO_SPEECH,
            SilenceTracker.Decision.TOO_LONG -> {
              val p = pending
              pending = null
              tracker = null
              try {
                recognizer?.cancel()
              } catch (_: Exception) {}
              releaseFocus()
              emitState("idle")
              if (p != null) {
                if (lastPartial.isNotBlank()) p.resolve(result(lastPartial))
                else p.reject("NO_MATCH", "Didn't hear anything")
              }
              return
            }
            else -> main.postDelayed(this, 150)
          }
        }
      }

  private fun isOnline(): Boolean =
      try {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val caps = cm.getNetworkCapabilities(cm.activeNetwork)
        caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
      } catch (_: Exception) {
        false
      }

  private fun requestFocus(): Boolean {
    val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    if (am.mode == AudioManager.MODE_IN_CALL || am.mode == AudioManager.MODE_RINGTONE || am.mode == AudioManager.MODE_IN_COMMUNICATION) return false
    if (Build.VERSION.SDK_INT >= 26) {
      val req =
          AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
              .setAudioAttributes(
                  AudioAttributes.Builder()
                      .setUsage(AudioAttributes.USAGE_ASSISTANT)
                      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                      .build())
              .setOnAudioFocusChangeListener { change ->
                // Only a PERMANENT loss (another app took the audio for good) stops listening. A TRANSIENT loss
                // is what Google's own speech service causes by asking for audio focus the moment recognition
                // starts: treating that as an interruption cancelled every listen instantly (Maya's mic "did
                // nothing"). A real call is refused up front (see above) and ends recognition by itself.
                if (interruptsListening(change)) {
                  main.post { interrupt() }
                }
              }
              .build()
      focus = req
      am.requestAudioFocus(req)
    } else {
      @Suppress("DEPRECATION")
      am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
    }
    return true
  }

  private fun releaseFocus() {
    val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    if (Build.VERSION.SDK_INT >= 26) {
      focus?.let { am.abandonAudioFocusRequest(it) }
    } else {
      @Suppress("DEPRECATION") am.abandonAudioFocus(null)
    }
    focus = null
  }

  private fun interrupt() {
    tracker = null
    main.removeCallbacks(tick)
    try {
      recognizer?.cancel()
    } catch (_: Exception) {}
    val p = pending
    pending = null
    releaseFocus()
    emitState("idle")
    p?.reject("INTERRUPTED", "Another app (a call?) is using the microphone")
  }

  /** Headset / Bluetooth connected? Then Maya can listen while she speaks (no echo from the speaker). */
  @ReactMethod
  fun audioRoute(promise: Promise) {
    val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    var headset = false
    var bluetooth = false
    for (d in am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
      when (d.type) {
        AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_USB_HEADSET -> headset = true
        AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> bluetooth = true
        else -> Unit
      }
    }
    promise.resolve(Arguments.createMap().apply {
      putBoolean("headset", headset)
      putBoolean("bluetooth", bluetooth)
    })
  }

  @ReactMethod
  fun isOnline(promise: Promise) = promise.resolve(isOnline())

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

  /**
   * Create the recogniser now so the first "listen" does not pay for binding the speech service.
   * One instance is kept (dropped after 90 s unused, and consumed by the next session, which then uses
   * a fresh one as before). Never throws; resolves whether a recogniser is ready.
   */
  @ReactMethod
  fun prepare(promise: Promise) {
    main.post {
      try {
        if (pending == null && warm == null && SpeechRecognizer.isRecognitionAvailable(ctx)) {
          warm = SpeechRecognizer.createSpeechRecognizer(ctx)
        }
        main.removeCallbacks(dropWarm)
        if (warm != null) main.postDelayed(dropWarm, 90_000)
        promise.resolve(warm != null)
      } catch (_: Exception) {
        warm = null
        promise.resolve(false)
      }
    }
  }

  private fun destroyWarm() {
    main.removeCallbacks(dropWarm)
    try {
      warm?.destroy()
    } catch (_: Exception) {}
    warm = null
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
    // "offline": on-device only (default, no consent needed). "auto": on-device first, online fallback
    // when the offline pack is missing (the user agreed in Settings → Maya). "online": force online.
    val mode = options?.takeIf { it.hasKey("mode") && !it.isNull("mode") }?.getString("mode") ?: "offline"
    val offline =
        when {
          options?.hasKey("preferOffline") == true && mode == "auto" -> options.getBoolean("preferOffline")
          mode == "offline" -> true
          mode == "online" -> false
          else -> lang.startsWith("en") // English: phone first. Telugu / Hindi: the offline pack is rarely there and then hears nothing, so go online straight away
        }
    val silence = options?.takeIf { it.hasKey("silenceMs") }?.getInt("silenceMs") ?: 1300
    val noSpeech = options?.takeIf { it.hasKey("noSpeechMs") }?.getInt("noSpeechMs") ?: 8000
    autoDetect = options?.takeIf { it.hasKey("autoDetect") }?.getBoolean("autoDetect") ?: false
    allowOnline = mode != "offline"
    busyRetried = false
    fellBack = false
    val begin = { main.post { listen(lang, offline, silence, noSpeech, promise) } }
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

  private var autoDetect = false

  private fun listen(lang: String, preferOffline: Boolean, silenceMs: Int, noSpeechMs: Int, promise: Promise) {
    if (pending != null) {
      promise.reject("BUSY", "Already listening")
      return
    }
    destroyRecognizer()
    if (!requestFocus()) {
      promise.reject("INTERRUPTED", "A phone call is in progress")
      return
    }
    val ready = warm
    warm = null
    main.removeCallbacks(dropWarm)
    val sr =
        try {
          (ready ?: SpeechRecognizer.createSpeechRecognizer(ctx)).also { recognizer = it }
        } catch (e: Exception) {
          releaseFocus()
          promise.reject("UNAVAILABLE", e.message ?: "No speech recognizer", e)
          return
        }
    pending = promise
    lastPartial = ""
    val tr = SilenceTracker(noSpeechMs = noSpeechMs.toLong(), endSilenceMs = silenceMs.toLong())
    tracker = tr
    sr.setRecognitionListener(
        object : RecognitionListener {
          override fun onReadyForSpeech(params: Bundle?) {
            tr.onReady(System.currentTimeMillis())
            main.removeCallbacks(tick)
            main.postDelayed(tick, 150)
            emitState("ready")
          }

          override fun onBeginningOfSpeech() {
            tr.onSpeechStart(System.currentTimeMillis())
            emitState("speech-start")
          }

          override fun onRmsChanged(rmsdB: Float) {
            val level = MediaMath.rmsToLevel(rmsdB)
            tr.onLevel(System.currentTimeMillis(), level)
            emit("SpeechToText.level", Arguments.createMap().apply { putDouble("level", level) })
          }

          override fun onBufferReceived(buffer: ByteArray?) = Unit

          override fun onEndOfSpeech() = emitState("speech-end")

          override fun onError(error: Int) {
            val p = pending ?: return
            pending = null
            tracker = null
            main.removeCallbacks(tick)
            releaseFocus()
            emitState("idle")
            // recognizer busy / client error: throw the recognizer away and try once more with a new one
            if (!busyRetried && (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_CLIENT)) {
              busyRetried = true
              destroyRecognizer()
              main.postDelayed({ listen(lang, preferOffline, silenceMs, noSpeechMs, p) }, 350)
              return
            }
            // the online recogniser could not reach its server: use the offline pack instead
            if (!preferOffline && !fellBack &&
                (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT || error == SpeechRecognizer.ERROR_SERVER)) {
              fellBack = true
              main.post { listen(lang, true, silenceMs, noSpeechMs, p) }
              return
            }
            // offline pack for this language missing (12 = LANGUAGE_NOT_SUPPORTED, 13 = LANGUAGE_UNAVAILABLE,
            // API 31+): try once more online instead of failing the user
            if (preferOffline && allowOnline && (error == 12 || error == 13)) {
              main.post { listen(lang, false, silenceMs, noSpeechMs, p) }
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
            tracker = null
            main.removeCallbacks(tick)
            releaseFocus()
            emitState("idle")
            val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            val text = list?.firstOrNull() ?: lastPartial
            if (text.isBlank()) p.reject("NO_MATCH", "Didn't catch that")
            else p.resolve(result(text, results?.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES), list))
          }

          override fun onPartialResults(partialResults: Bundle?) {
            val text =
                partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    ?: return
            if (text.isNotBlank()) {
              tr.onPartial(System.currentTimeMillis(), text)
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
          putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
          if (autoDetect && Build.VERSION.SDK_INT >= 33) {
            putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, true)
            putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES, arrayListOf("en-IN", "hi-IN", "te-IN"))
          }
          putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.packageName)
        }
    try {
      sr.startListening(intent)
    } catch (e: Exception) {
      pending = null
      tracker = null
      releaseFocus()
      promise.reject("FAILED", e.message ?: "Could not start listening", e)
    }
  }

  /** {transcript, confidence (-1 = engine gave none), alternatives[]} for the brain (alternatives help names / amounts). */
  private fun result(text: String, scores: FloatArray? = null, all: List<String>? = null): WritableMap =
      Arguments.createMap().apply {
        putString("transcript", text.trim())
        putDouble("confidence", scores?.firstOrNull()?.toDouble() ?: -1.0)
        val alts = Arguments.createArray()
        all?.drop(1)?.filter { it.isNotBlank() }?.take(4)?.forEach { alts.pushString(it.trim()) }
        putArray("alternatives", alts)
      }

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
      tracker = null
      main.removeCallbacks(tick)
      releaseFocus()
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
      tracker = null
      main.removeCallbacks(tick)
      releaseFocus()
      destroyRecognizer()
      destroyWarm()
      pending = null
    }
    super.invalidate()
  }

  companion object {
    /** Which audio-focus changes really end a listening session (see the listener in [requestFocus]). */
    fun interruptsListening(change: Int): Boolean = change == AudioManager.AUDIOFOCUS_LOSS

    const val NAME = "SpeechToTextModule"
    private const val REQ_MIC = 0x4D58
  }
}
