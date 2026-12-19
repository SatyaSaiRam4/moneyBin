package com.moneybin.voice

/** One installed TextToSpeech voice, reduced to what ranking needs (pure, unit-tested). */
data class VoiceInfo(
    val name: String,
    val localeTag: String, // BCP-47, e.g. "te-IN"
    val quality: Int, // android.speech.tts.Voice.QUALITY_* (100..500)
    val latency: Int, // Voice.LATENCY_* (10 very low .. 500 very high)
    val requiresNetwork: Boolean,
    val notInstalled: Boolean,
    val female: Boolean? = null,
)

/** Chooses Maya's voice. Higher quality first; network voices only when online. */
object VoiceRank {
  fun langOf(tag: String): String = tag.substringBefore('-').substringBefore('_').lowercase()

  fun score(v: VoiceInfo, wantTag: String, online: Boolean): Int {
    if (v.notInstalled) return Int.MIN_VALUE
    if (v.requiresNetwork && !online) return Int.MIN_VALUE
    if (langOf(v.localeTag) != langOf(wantTag)) return Int.MIN_VALUE
    var s = v.quality * 10
    if (v.localeTag.replace('_', '-').equals(wantTag, true)) s += 1200 // exact region (en-IN) beats en-US
    s -= v.latency / 10
    if (v.requiresNetwork) s += 150 // neural / network voices sound the most natural
    if (v.name.contains("-network", true)) s += 50
    if (v.female == true) s += 20 // "Maya" is a woman's name; a tie-breaker only
    return s
  }

  /** Best voice for [wantTag], or null when none is installed / usable. */
  fun best(all: List<VoiceInfo>, wantTag: String, online: Boolean): VoiceInfo? =
      all.map { it to score(it, wantTag, online) }
          .filter { it.second > Int.MIN_VALUE }
          .maxByOrNull { it.second }
          ?.first
}
