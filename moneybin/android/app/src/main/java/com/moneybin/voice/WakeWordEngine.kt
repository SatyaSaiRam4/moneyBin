package com.moneybin.voice

/**
 * The thing that hears "Hey Maya" in a stream of 16 kHz mono PCM. Swappable: Vosk today
 * ([VoskWakeEngine]); Picovoice Porcupine (paid key) or openWakeWord could implement the same
 * interface without touching the service. Audio is processed on the phone and never stored or sent.
 */
interface WakeWordEngine {
  val name: String

  /** Load the model. False when it cannot run (model not downloaded yet, native library missing). */
  fun prepare(): Boolean

  /** Feed audio; returns the recognised text when the wake phrase was heard, else null. */
  fun accept(pcm: ShortArray, len: Int): String?

  /** The speaker stopped: flush the recogniser and return the text if it was the wake phrase, else null. */
  fun finish(): String? = null

  /** Forget the audio heard so far (called when the energy gate closes). */
  fun reset()

  fun close()
}
