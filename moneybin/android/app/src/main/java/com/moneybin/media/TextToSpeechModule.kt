package com.moneybin.media

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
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
import com.facebook.react.bridge.WritableArray
import com.moneybin.voice.SentenceSplitter
import com.moneybin.voice.VoiceInfo
import com.moneybin.voice.VoiceRank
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
  /** Every utterance (speech + silence) still queued; "idle" is emitted only when this empties. */
  private val queued = mutableSetOf<String>()
  private var focus: AudioFocusRequest? = null

  private fun online(): Boolean =
      try {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        cm.getNetworkCapabilities(cm.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
      } catch (_: Exception) {
        false
      }

  private fun takeFocus() {
    val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    if (Build.VERSION.SDK_INT >= 26) {
      if (focus != null) return
      val req =
          AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
              .setAudioAttributes(attrs())
              .setOnAudioFocusChangeListener { change ->
                // a call or another app took over: stop talking (Maya never talks over a phone call)
                if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                  main.post { stopNow(); emit("interrupted", null) }
                }
              }
              .build()
      focus = req
      am.requestAudioFocus(req)
    } else {
      @Suppress("DEPRECATION")
      am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
    }
  }

  private fun dropFocus() {
    val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    if (Build.VERSION.SDK_INT >= 26) {
      focus?.let { am.abandonAudioFocusRequest(it) }
    } else {
      @Suppress("DEPRECATION") am.abandonAudioFocus(null)
    }
    focus = null
  }

  private fun attrs(): AudioAttributes =
      AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ASSISTANT)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()

  private fun stopNow() {
    try {
      tts?.stop()
    } catch (_: Exception) {}
    pending.values.toList().forEach { it.resolve(done(false)) }
    pending.clear()
    queued.clear()
    dropFocus()
    emit("idle", null)
  }

  private fun finished(id: String?) {
    queued.remove(id)
    if (queued.isEmpty()) {
      dropFocus()
      emit("idle", id)
    }
  }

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
                      if (s == TextToSpeech.SUCCESS) {
                        tts?.setOnUtteranceProgressListener(listener)
                        tts?.setAudioAttributes(attrs())
                      }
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

  /** Start the TTS engine early (app start) so Maya's first spoken reply is not late or silent. */
  @ReactMethod
  fun init(promise: Promise) {
    withEngine { ok -> promise.resolve(ok) }
  }

  private val listener =
      object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) {
          if (utteranceId?.startsWith("maya-") == true) emit("speaking", utteranceId)
        }

        override fun onDone(utteranceId: String?) {
          main.post {
            pending.remove(utteranceId)?.resolve(done(true))
            finished(utteranceId)
          }
        }

        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) {
          main.post {
            pending.remove(utteranceId)?.reject("FAILED", "Could not speak")
            finished(utteranceId)
          }
        }

        override fun onError(utteranceId: String?, errorCode: Int) {
          main.post {
            pending.remove(utteranceId)?.reject("FAILED", "Could not speak ($errorCode)")
            finished(utteranceId)
          }
        }

        override fun onStop(utteranceId: String?, interrupted: Boolean) {
          main.post {
            pending.remove(utteranceId)?.resolve(done(false))
            finished(utteranceId)
          }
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

  private fun infos(engine: TextToSpeech): List<VoiceInfo> =
      try {
        engine.voices.orEmpty().map {
          VoiceInfo(
              name = it.name,
              localeTag = it.locale.toLanguageTag(),
              quality = it.quality,
              latency = it.latency,
              requiresNetwork = it.isNetworkConnectionRequired,
              notInstalled = it.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) == true,
          )
        }
      } catch (_: Exception) {
        emptyList()
      }

  /**
   * Voices for one language, best first: [{name, quality: "best"|"good"|"basic", network, label}].
   * Used by Settings → Maya → Voice. Network voices are listed only while the phone is online.
   */
  @ReactMethod
  fun voiceList(language: String, promise: Promise) = withEngine { ok ->
    val out: WritableArray = Arguments.createArray()
    val engine = tts
    if (ok && engine != null) {
      val on = online()
      val all = infos(engine).filter { VoiceRank.langOf(it.localeTag) == VoiceRank.langOf(language) }
      val ranked = all.map { it to VoiceRank.score(it, language, on) }.filter { it.second > Int.MIN_VALUE }.sortedByDescending { it.second }
      ranked.forEachIndexed { i, (v, _) ->
        out.pushMap(Arguments.createMap().apply {
          putString("name", v.name)
          putString("quality", if (v.quality >= 400) "best" else if (v.quality >= 300) "good" else "basic")
          putBoolean("network", v.requiresNetwork)
          putString("locale", v.localeTag)
          putInt("rank", i)
        })
      }
    }
    promise.resolve(out)
  }

  /** Opens the phone's "install voice data" screen (Telugu / Hindi voice missing). */
  @ReactMethod
  fun installVoices(promise: Promise) {
    val tries =
        listOf(
            Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA),
            Intent("com.android.settings.TTS_SETTINGS"),
            Intent(android.provider.Settings.ACTION_SETTINGS))
    for (i in tries) {
      try {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(i)
        promise.resolve(true)
        return
      } catch (_: Exception) {}
    }
    promise.resolve(false)
  }

  /**
   * speak(text, {language, rate, pitch, voice, flush, pauseMs})
   * - the text is split into sentences; each is queued with a short silence between (pauseMs, 220)
   *   so it sounds like a person, and the first one starts at once
   * - flush (default true) replaces what is being said; flush:false appends (reply arriving in pieces)
   * - resolves {completed:true} when the LAST sentence is done, {completed:false} when stopped
   */
  @ReactMethod
  fun speak(text: String, options: ReadableMap?, promise: Promise) = withEngine { ok ->
    val engine = tts
    if (!ok || engine == null) {
      promise.reject("UNAVAILABLE", "Text to speech is not available on this phone")
      return@withEngine
    }
    fun str(k: String) = options?.takeIf { it.hasKey(k) && !it.isNull(k) }?.getString(k)
    fun num(k: String, d: Double) = if (options?.hasKey(k) == true && !options.isNull(k)) options.getDouble(k) else d
    val tag = str("language") ?: "en-IN"
    val locale = Locale.forLanguageTag(tag)
    val res = engine.setLanguage(locale)
    if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
      promise.reject("LANG_UNAVAILABLE", "No $tag voice installed")
      return@withEngine
    }
    // the best installed voice for this language (or the one the user picked in Settings)
    val all = infos(engine)
    // financial text is never sent to a network voice unless the user allowed it (allowNetwork)
    val allowNet = options?.takeIf { it.hasKey("allowNetwork") }?.getBoolean("allowNetwork") ?: false
    val wanted = str("voice")?.let { n -> engine.voices?.firstOrNull { it.name == n && (allowNet || !it.isNetworkConnectionRequired) } }
    val chosen = wanted ?: VoiceRank.best(all, tag, online() && allowNet)?.let { b -> engine.voices?.firstOrNull { it.name == b.name } }
    if (chosen != null) {
      try {
        engine.voice = chosen
      } catch (_: Exception) {}
    }
    engine.setSpeechRate(num("rate", 0.95).toFloat().coerceIn(0.5f, 1.5f))
    engine.setPitch(num("pitch", 1.05).toFloat().coerceIn(0.7f, 1.3f))
    val flush = if (options?.hasKey("flush") == true) options.getBoolean("flush") else true
    val pauseMs = num("pauseMs", 220.0).toLong().coerceIn(0, 1000)
    if (flush) {
      pending.values.toList().forEach { it.resolve(done(false)) }
      pending.clear()
      queued.clear()
      try {
        engine.stop()
      } catch (_: Exception) {}
    }
    val parts = SentenceSplitter.split(text.take(8000))
    if (parts.isEmpty()) {
      promise.resolve(done(true))
      return@withEngine
    }
    takeFocus()
    var lastId = ""
    parts.forEachIndexed { i, sentence ->
      counter += 1
      val id = "maya-$counter"
      lastId = id
      queued.add(id)
      val mode = if (i == 0 && flush) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
      val clipped = sentence.take(TextToSpeech.getMaxSpeechInputLength() - 1)
      if (i == parts.size - 1) pending[id] = promise
      val r = engine.speak(clipped, mode, Bundle(), id)
      if (r != TextToSpeech.SUCCESS) {
        queued.remove(id)
        if (i == parts.size - 1) {
          pending.remove(id)
          promise.reject("FAILED", "Could not start speaking")
        }
        return@forEachIndexed
      }
      if (pauseMs > 0 && i < parts.size - 1) {
        counter += 1
        val sid = "pause-$counter"
        queued.add(sid)
        engine.playSilentUtterance(pauseMs, TextToSpeech.QUEUE_ADD, sid)
      }
    }
  }

  /** Stop speaking now (barge-in). Pending speak() calls resolve {completed: false}. */
  @ReactMethod
  fun stop(promise: Promise) {
    main.post {
      stopNow()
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
      queued.clear()
      dropFocus()
    }
    super.invalidate()
  }

  companion object {
    const val NAME = "TextToSpeechModule"
  }
}
