package com.moneybin.voice

/**
 * End-of-speech / no-speech decisions for one listening turn (pure, unit-tested; the recogniser
 * module feeds it events and a clock tick).
 *
 * - NoSpeech: nothing was said within [noSpeechMs] after the mic became ready.
 * - EndOfSpeech: the user spoke, then was quiet for [endSilenceMs] (partial text stopped changing and
 *   the level stayed low). We ask the recogniser to stop and give us the result.
 * - TooLong: [maxMs] after ready, whatever happens.
 */
class SilenceTracker(
    private val noSpeechMs: Long = 8000,
    private val endSilenceMs: Long = 1300,
    private val maxMs: Long = 25000,
    private val voiceLevel: Double = 0.18,
) {
  enum class Decision { CONTINUE, NO_SPEECH, END_OF_SPEECH, TOO_LONG }

  private var readyAt = -1L
  private var lastVoiceAt = -1L
  private var spoke = false
  private var lastPartial = ""

  fun onReady(now: Long) {
    readyAt = now
    lastVoiceAt = -1
    spoke = false
    lastPartial = ""
  }

  fun onSpeechStart(now: Long) {
    spoke = true
    lastVoiceAt = now
  }

  /** Partial text counts as activity only when it changed. */
  fun onPartial(now: Long, text: String) {
    if (text.isNotBlank() && text != lastPartial) {
      lastPartial = text
      spoke = true
      lastVoiceAt = now
    }
  }

  /** Mic level 0..1. */
  fun onLevel(now: Long, level: Double) {
    if (spoke && level >= voiceLevel) lastVoiceAt = now
  }

  fun tick(now: Long): Decision {
    if (readyAt < 0) return Decision.CONTINUE
    if (now - readyAt >= maxMs) return Decision.TOO_LONG
    if (!spoke) return if (now - readyAt >= noSpeechMs) Decision.NO_SPEECH else Decision.CONTINUE
    return if (lastVoiceAt >= 0 && now - lastVoiceAt >= endSilenceMs) Decision.END_OF_SPEECH else Decision.CONTINUE
  }
}
