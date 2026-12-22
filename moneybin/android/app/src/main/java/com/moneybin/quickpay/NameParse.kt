package com.moneybin.quickpay

/**
 * One sentence -> name + purpose ("I paid to Munawar for the books purchase" -> Munawar / books purchase).
 * Pure (unit-tested). KEEP IN SYNC with the server's `parse_name_purpose` and the app's `parseNamePurpose`: the three
 * run the same corpus (name_split_corpus.json). Never logs or stores anything.
 */
object NameParse {
  const val MAX_NAME_WORDS = 6
  const val MAX_NAME_CHARS = 40
  const val MAX_PURPOSE = 100

  enum class Error { EMPTY, LONG }

  data class Parsed(val name: String, val purpose: String?, val error: Error?) {
    val ok: Boolean get() = error == null
  }

  private val LEAD =
      listOf(
          "^(?:i\\s+)?(?:paid|sent|gave)(?:\\s+money)?(?:\\s+to)?\\s+",
          "^(?:i\\s+)?(?:received|got)(?:\\s+money)?(?:\\s+from)?\\s+",
          "^(?:it\\s+was|it's|its|this\\s+is|this\\s+was|that\\s+was)(?:\\s+(?:from|to|by))?\\s+",
          "^(?:from|to|by)\\s+",
      ).map { Regex(it, RegexOption.IGNORE_CASE) } +
          Regex("^(?:నేను|ఇది|మైనే|मैंने|ये|यह|वो)\\s+")
  private val TRAIL_VERB = Regex("\\s+(?:ఇచ్చాను|పంపాను|చెల్లించాను|दिया|दिए|दिये|भेजा|भेजे)$")
  private val ARTICLES = Regex("^(?:the|a|an|my|some|his|her|our|your)\\s+", RegexOption.IGNORE_CASE)
  private val EN_MARKERS = setOf("for", "about", "regarding")
  private val POSTPOS = setOf("కి", "కు", "ను", "को", "से", "ki", "ko")
  private val WS = Regex("\\s+")

  private fun indicMarker(t: List<String>): Pair<Int, Int> {
    for (i in t.indices) {
      val tk = t[i]
      if (tk == "కోసం" || tk == "గురించి" || tk == "लिए" || tk == "लिये") return i to 1
      if (tk == "के" && i + 1 < t.size) {
        if (t[i + 1] == "लिए" || t[i + 1] == "लिये") return i to 2
        if (t[i + 1] == "बारे" && t.getOrNull(i + 2) == "में") return i to 3
      }
    }
    return -1 to 0
  }

  fun split(text: String?): Parsed {
    var t = (text ?: "").replace(WS, " ").trim()
    t = t.replace(Regex("[.,!?।]+$"), "").trim()
    for (n in 0 until 4) {
      val before = t
      for (rx in LEAD) t = rx.replaceFirst(t, "")
      if (t == before) break
    }
    t = TRAIL_VERB.replaceFirst(t, "")
    val tokens = if (t.isEmpty()) emptyList() else t.split(" ")
    var head = tokens
    var rest: List<String> = emptyList()
    val en = tokens.indexOfFirst { it.lowercase().trim(',') in EN_MARKERS }
    if (en >= 0) {
      head = tokens.subList(0, en)
      rest = tokens.subList(en + 1, tokens.size)
    } else {
      val (m, len) = indicMarker(tokens)
      if (m >= 0) {
        val after = tokens.subList(m + len, tokens.size)
        head = tokens.subList(0, m)
        var split = false
        for (j in 1 until head.size) {
          if (head[j] in POSTPOS) {
            rest = head.subList(j + 1, head.size)
            head = head.subList(0, j)
            split = true
            break
          }
        }
        if (!split) rest = after // "X కోసం <purpose>": it follows the marker
      }
    }
    if (head.size > 1 && head.last() in POSTPOS) head = head.dropLast(1)
    var name = head.joinToString(" ").trimEnd(' ', '.', ',', '!', '?').trim()
    var purpose = rest.joinToString(" ").trim()
    while (true) {
      val p2 = ARTICLES.replaceFirst(purpose, "")
      if (p2 == purpose) break
      purpose = p2
    }
    purpose = purpose.trim(' ', '.', ',', '!', '?')
    if (name.isEmpty()) return Parsed("", null, Error.EMPTY)
    if (name.split(" ").size > MAX_NAME_WORDS || name.length > MAX_NAME_CHARS) return Parsed("", null, Error.LONG)
    if (name == name.lowercase() && name != name.uppercase()) {
      name = name.split(" ").joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } }
    }
    return Parsed(name, purpose.take(MAX_PURPOSE).ifEmpty { null }, null)
  }
}
