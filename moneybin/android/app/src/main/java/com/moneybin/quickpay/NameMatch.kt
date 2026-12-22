package com.moneybin.quickpay

import java.text.Normalizer

/**
 * "Is it Gangadhar?": the same person under a slightly different name. A 1:1 port of the server's
 * `person_identity.compare_names` / `rank_people` (Backend/app/services/person_identity.py); both run the shared
 * corpus person_match_corpus.json (byte-identical copies). Keep the two in sync. Pure, no Android types, never logs.
 *
 *   exact   = the same words after normalising (case, spaces, dots, honorifics, any order).
 *   similar = every word of the shorter name matches a word of the longer one (same sound, an initial, a small
 *             spelling slip, a longer form). Only ever a QUESTION, never attached without the user's yes.
 */
object NameMatch {
  val HONORIFICS =
      setOf(
          "mr", "mrs", "ms", "miss", "dr", "sri", "shri", "shree", "sree", "smt", "kumari", "bhai", "bhaiya",
          "bhayya", "anna", "garu", "gaaru", "ji", "sir", "madam", "uncle", "aunty", "akka",
          "గారు", "అన్న", "శ్రీ", "భాయ్", "जी", "भाई", "श्री")

  private val PHONETIC =
      listOf(
          "ksh" to "ks", "x" to "ks", "sh" to "s", "th" to "t", "dh" to "d", "kh" to "k", "gh" to "g",
          "bh" to "b", "ph" to "p", "jh" to "j", "w" to "v", "z" to "j", "q" to "k", "ee" to "i", "oo" to "u",
          "aa" to "a", "y" to "i")

  private fun isMark(cp: Int): Boolean {
    val t = Character.getType(cp)
    return t == Character.NON_SPACING_MARK.toInt() || t == Character.COMBINING_SPACING_MARK.toInt() ||
        t == Character.ENCLOSING_MARK.toInt()
  }

  /** Lower-case words of a name, honorifics dropped (unless the name is nothing else). */
  fun tokens(name: String?): List<String> {
    val s = Normalizer.normalize(name ?: "", Normalizer.Form.NFC).lowercase()
    val words = ArrayList<String>()
    val cur = StringBuilder()
    var i = 0
    while (i < s.length) {
      val cp = s.codePointAt(i)
      if (Character.isLetter(cp) || isMark(cp)) {
        cur.appendCodePoint(cp)
      } else if (cur.isNotEmpty()) {
        words.add(cur.toString())
        cur.setLength(0)
      }
      i += Character.charCount(cp)
    }
    if (cur.isNotEmpty()) words.add(cur.toString())
    val kept = words.filter { it !in HONORIFICS }
    return kept.ifEmpty { words }
  }

  fun phonetic(token: String): String {
    if (token.any { it.code >= 128 }) return token
    var t = token
    for ((a, b) in PHONETIC) t = t.replace(a, b)
    val out = StringBuilder()
    for (ch in t) if (out.isEmpty() || out[out.length - 1] != ch) out.append(ch)
    return out.toString()
  }

  private fun lev(a: String, b: String): Int {
    var prev = IntArray(b.length + 1) { it }
    for (i in 1..a.length) {
      val cur = IntArray(b.length + 1)
      cur[0] = i
      for (j in 1..b.length) {
        cur[j] = minOf(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + if (a[i - 1] == b[j - 1]) 0 else 1)
      }
      prev = cur
    }
    return prev[b.length]
  }

  private fun cpLen(s: String): Int = s.codePointCount(0, s.length)

  /** "same" | "initial" | "fuzzy" | null for two words. */
  private fun tokenMatch(x: String, y: String): String? {
    if (cpLen(x) == 1 || cpLen(y) == 1) return if (x.codePointAt(0) == y.codePointAt(0)) "initial" else null
    val px = phonetic(x)
    val py = phonetic(y)
    if (px == py) return "same"
    val (short, long) = if (cpLen(px) <= cpLen(py)) px to py else py to px
    if (cpLen(short) >= 5 && long.startsWith(short)) return "fuzzy"
    val n = cpLen(short)
    val allowed = if (n >= 8) 2 else if (n >= 6) 1 else 0
    if (allowed > 0 && lev(px, py) <= allowed) return "fuzzy"
    return null
  }

  data class Result(val kind: String, val score: Int)

  private val RANK = mapOf("same" to 0, "fuzzy" to 1, "initial" to 2)

  /** ("exact" | "similar" | "none", score 0..100). Symmetric. */
  fun compare(a: String?, b: String?): Result {
    val ta = tokens(a)
    val tb = tokens(b)
    if (ta.isEmpty() || tb.isEmpty()) return Result("none", 0)
    if (ta.sorted() == tb.sorted()) return Result("exact", 100)
    val (short, long) = if (ta.size <= tb.size) ta to tb else tb to ta
    val used = BooleanArray(long.size)
    var nFuzzy = 0
    var nInit = 0
    var nWord = 0
    val order =
        short.sortedWith(
            compareBy<String>({ cpLen(it) == 1 }, { -cpLen(it) }, { it }))
    for (tok in order) {
      var best: String? = null
      var bestI = -1
      for (i in long.indices) {
        if (used[i]) continue
        val m = tokenMatch(tok, long[i]) ?: continue
        if (best == null || RANK.getValue(m) < RANK.getValue(best)) {
          best = m
          bestI = i
        }
      }
      if (best == null) return Result("none", 0)
      used[bestI] = true
      if (best == "fuzzy") nFuzzy++
      if (best == "initial") nInit++ else nWord++
    }
    if (nWord == 0) return Result("none", 0)
    val score = 95 - 10 * nFuzzy - 5 * nInit - 10 * minOf(long.size - short.size, 2)
    return Result("similar", maxOf(score, 50))
  }

  data class Person(val id: String, val name: String, val aliases: List<String> = emptyList())

  data class Candidate(val id: String, val name: String, val kind: String, val score: Int)

  /** Ranked people for [name], best first; when someone matches exactly, only the exact ones. */
  fun rank(name: String?, people: List<Person>, limit: Int = 3): List<Candidate> {
    val rows = ArrayList<Candidate>()
    for (p in people) {
      var best = Result("none", 0)
      for (n in listOf(p.name) + p.aliases) {
        val r = compare(name, n)
        val better =
            (r.kind == "exact" && best.kind != "exact") ||
                ((r.kind == "exact") == (best.kind == "exact") && r.score > best.score)
        if (better) best = r
      }
      if (best.kind != "none") rows.add(Candidate(p.id, p.name, best.kind, best.score))
    }
    val kept = if (rows.any { it.kind == "exact" }) rows.filter { it.kind == "exact" } else rows
    return kept.sortedWith(compareBy<Candidate>({ -it.score }, { it.name.lowercase() }, { it.id })).take(limit)
  }

  /**
   * The ONE person to ask about for a name printed on a payment alert: null when someone has exactly this name
   * (nothing to ask), or nobody is similar. With several similar people the best one is asked first.
   */
  fun askAbout(printed: String?, people: List<Person>): Candidate? {
    val r = rank(printed, people, 3)
    if (r.isEmpty() || r[0].kind == "exact") return null
    return r[0]
  }
}
