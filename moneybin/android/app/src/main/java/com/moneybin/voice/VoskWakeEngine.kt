package com.moneybin.voice

import java.io.File
import org.json.JSONObject
import org.vosk.LibVosk
import org.vosk.LogLevel
import org.vosk.Model
import org.vosk.Recognizer

/**
 * Vosk (Apache-2.0) keyword spotting: the recogniser is limited to a tiny grammar
 * ["hey maya", "ok maya", ...,"[unk]"], so it is far cheaper and more accurate than free dictation,
 * and everything runs on the phone. Model: vosk-model-small-en-in-0.4 (Indian English, ~38 MB).
 */
class VoskWakeEngine(private val modelDir: File) : WakeWordEngine {
  override val name = "vosk"
  private var model: Model? = null
  private var rec: Recognizer? = null

  override fun prepare(): Boolean =
      try {
        if (!WakeModel.looksValid(modelDir)) false
        else {
          LibVosk.setLogLevel(LogLevel.WARNINGS)
          val m = Model(modelDir.absolutePath)
          model = m
          rec = Recognizer(m, 16000f, GRAMMAR)
          true
        }
      } catch (t: Throwable) {
        // no audio or text here: only which step failed, so a broken native library shows up in logcat
        android.util.Log.w("MoneyBinWake", "engine prepare failed: ${t.javaClass.simpleName}: ${t.message?.take(120)}")
        close()
        false
      }

  override fun accept(pcm: ShortArray, len: Int): String? {
    val r = rec ?: return null
    // Final results only: partial text from a constrained grammar is trigger-happy (measured, docs/MAYA.md §wake word)
    if (!r.acceptWaveForm(pcm, len)) return null
    val text = JSONObject(r.result).optString("text")
    if (text.isBlank()) return null
    return if (WakePhrase.match(text, requirePrefix = true) != null) text else null
  }

  override fun finish(): String? {
    val r = rec ?: return null
    return try {
      val text = JSONObject(r.finalResult).optString("text")
      if (text.isNotBlank() && WakePhrase.match(text, requirePrefix = true) != null) text else null
    } catch (_: Throwable) {
      null
    }
  }

  override fun reset() {
    try {
      rec?.reset()
    } catch (_: Throwable) {}
  }

  override fun close() {
    try {
      rec?.close()
      model?.close()
    } catch (_: Throwable) {}
    rec = null
    model = null
  }

  companion object {
    const val GRAMMAR =
        "[\"hey maya\", \"ok maya\", \"okay maya\", \"hi maya\", \"hello maya\", \"yo maya\", \"hey maiya\", \"[unk]\"]"
  }
}
