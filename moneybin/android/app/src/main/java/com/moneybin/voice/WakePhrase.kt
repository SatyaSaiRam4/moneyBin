package com.moneybin.voice

import java.text.Normalizer

/**
 * "Hey Maya" matching on text (pure, unit-tested). The same rules live in src/maya/trigger.ts for the
 * in-app path, so a phrase behaves the same in the service and in the app.
 *
 * Accepts: Maya, Hey Maya, OK Maya, Okay Maya, Hi Maya, Yo Maya, Hello Maya, and the spellings an
 * Indian accent produces in speech-to-text: maaya, mayaa, maayaa, mayya, maiya, maia, mya, మాయ, माया.
 * Only at the START of the utterance, so "my friend Maya paid me" does not trigger.
 */
object WakePhrase {
  /** [command] is what was said after the wake phrase ("" when only the phrase was heard). */
  data class Match(val command: String, val hadPrefix: Boolean)

  private val PREFIXES = setOf("hey", "hi", "ok", "okay", "o", "yo", "hello", "hai", "hay", "arey", "are", "oye", "హే", "హాయ్", "ఓకే", "హలో", "हे", "हाय", "ओके", "अरे", "हेलो")
  private val NAMES =
      setOf(
          "maya", "maaya", "mayaa", "maayaa", "mayya", "maiya", "maia", "mya", "miya", "maja",
          "మాయ", "మాయా", "माया", "मया", "मायाा")

  /** Lower-case, accents removed, punctuation → space. Keeps Telugu / Devanagari letters. */
  fun normalize(text: String): String {
    val d = Normalizer.normalize(text, Normalizer.Form.NFC).lowercase()
    val sb = StringBuilder(d.length)
    for (ch in d) sb.append(if (ch.isLetterOrDigit() || Character.getType(ch) == Character.NON_SPACING_MARK.toInt() || Character.getType(ch) == Character.COMBINING_SPACING_MARK.toInt()) ch else ' ')
    return sb.toString().trim().replace(Regex("\\s+"), " ")
  }

  /** @param requirePrefix the background service asks for "hey/ok/hi/…" so a bare "Maya" on TV is ignored. */
  fun match(text: String, requirePrefix: Boolean = false): Match? {
    val words = normalize(text).split(' ').filter { it.isNotEmpty() }
    if (words.isEmpty()) return null
    var i = 0
    var prefix = false
    if (words[0] in PREFIXES && words.size > 1) {
      prefix = true
      i = 1
    }
    // "hey my a" / "ok ma ya" (split by the recogniser)
    val nameLen =
        when {
          i < words.size && words[i] in NAMES -> 1
          i + 1 < words.size && (words[i] + words[i + 1]) in NAMES -> 2
          else -> return null
        }
    if (requirePrefix && !prefix) return null
    val cmd = words.drop(i + nameLen).joinToString(" ")
    return Match(cmd, prefix)
  }
}
