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
  private val POSTPOS = setOf("కి", "కు", "ను", "को", "से", "ने", "ki", "ko")
  // "Shekhar sent on rupee": a verb of giving / receiving AFTER the name ends the name; the words after it are dropped
  // unless they hold a purpose marker ("for X" / కోసం / के लिए).
  private val VERBS =
      setOf(
          "sent", "send", "sends", "paid", "pays", "pay", "gave", "give", "gives", "transferred", "transfer",
          "received", "got", "పంపాడు", "పంపింది", "ఇచ్చాడు", "ఇచ్చింది", "ఇచ్చాను", "పంపాను", "చెల్లించాను",
          "भेजा", "भेजे", "दिया", "दिए", "दिये")
  private val AUX = setOf("has", "have", "had")
  private val PAY_BRANDS =
      setOf("amazon", "google", "phone", "samsung", "apple", "airtel", "jio", "whatsapp", "bhim", "mobikwik")
  // amounts are never part of a name or a purpose: 500, ₹500, rs.500, 500/-, "one rupee", "500 rs", "on rupee"
  private val AMOUNT_RE = Regex("^(?:₹|rs\\.?|inr)?[0-9][0-9,]*(?:\\.[0-9]+)?(?:/-|rs\\.?|₹)?$")
  private val AMOUNT_WORDS =
      setOf(
          "₹", "rs", "rs.", "inr", "rupee", "rupees", "rupaye", "rupaya", "rupay", "rupiya", "on", "one", "two",
          "three", "four", "five", "six", "seven", "eight", "nine", "ten", "hundred", "thousand", "lakh",
          "lakhs", "రూపాయి", "రూపాయలు", "रुपये", "रुपए", "रुपया", "रूपये")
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

  private fun key(tk: String): String = tk.lowercase().trim(',', '.', '!', '?')

  private fun isAmount(tk: String): Boolean {
    val k = key(tk)
    return k in AMOUNT_WORDS || AMOUNT_RE.matches(k)
  }

  /** (name end, index after the verb) of the first giving / receiving verb after the first word, else null. */
  private fun verbAt(t: List<String>): Pair<Int, Int>? {
    for (i in 1 until t.size) {
      val k = key(t[i])
      if (k in VERBS && !((k == "pay" || k == "pays") && key(t[i - 1]) in PAY_BRANDS)) {
        val start = if (i > 1 && key(t[i - 1]) in AUX) i - 1 else i
        return start to i + 1
      }
    }
    return null
  }

  private data class Marked(val head: List<String>, val rest: List<String>, val kind: String?)

  /** Name words, purpose words and marker kind ("en" / "indic" / null) around the first "for / about" marker. */
  private fun splitMarker(tokens: List<String>): Marked {
    val en = tokens.indexOfFirst { key(it) in EN_MARKERS }
    if (en >= 0) return Marked(tokens.subList(0, en), tokens.subList(en + 1, tokens.size), "en")
    val (m, len) = indicMarker(tokens)
    if (m < 0) return Marked(tokens, emptyList(), null)
    val after = tokens.subList(m + len, tokens.size)
    val head = tokens.subList(0, m)
    for (j in 1 until head.size) {
      if (head[j] in POSTPOS) return Marked(head.subList(0, j), head.subList(j + 1, head.size), "indic")
    }
    return Marked(head, after, "indic") // "X కోసం <purpose>": it follows the marker
  }

  private fun trimAmounts(words: List<String>): List<String> {
    var a = 0
    var b = words.size
    while (a < b && isAmount(words[a])) a++
    while (b > a && isAmount(words[b - 1])) b--
    return words.subList(a, b)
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
    val verb = verbAt(tokens)
    var head: List<String>
    var rest: List<String>
    if (verb == null) {
      val s = splitMarker(tokens)
      head = s.head
      rest = s.rest
    } else { // "Ravi sent 500 for rent": the name ends at the verb
      val pre = splitMarker(tokens.subList(0, verb.first))
      head = pre.head
      rest = pre.rest
      if (pre.kind == null) {
        val post = splitMarker(tokens.subList(verb.second, tokens.size))
        rest =
            when {
              post.kind == null -> emptyList() // "Shekhar sent on rupee": no purpose in it
              post.kind == "indic" && trimAmounts(post.rest).isEmpty() -> post.head // "రవి పంపాడు పుస్తకాల కోసం"
              else -> post.rest
            }
      }
    }
    head = trimAmounts(head) // "రవి 500 పంపాడు", "राम ने 500 भेजे"
    if (head.size > 1 && head.last() in POSTPOS) head = head.dropLast(1)
    var name = head.joinToString(" ").trimEnd(' ', '.', ',', '!', '?').trim()
    var purpose = rest.joinToString(" ").trim()
    while (true) {
      val p2 = ARTICLES.replaceFirst(purpose, "")
      if (p2 == purpose) break
      purpose = p2
    }
    purpose =
        if (purpose.isEmpty()) ""
        else trimAmounts(purpose.trim(' ', '.', ',', '!', '?').split(" ")).joinToString(" ").trim(' ', '.', ',', '!', '?')
    if (name.isEmpty()) return Parsed("", null, Error.EMPTY)
    if (name.split(" ").size > MAX_NAME_WORDS || name.length > MAX_NAME_CHARS) return Parsed("", null, Error.LONG)
    if (name == name.lowercase() && name != name.uppercase()) {
      name = name.split(" ").joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } }
    }
    return Parsed(name, purpose.take(MAX_PURPOSE).ifEmpty { null }, null)
  }
}
