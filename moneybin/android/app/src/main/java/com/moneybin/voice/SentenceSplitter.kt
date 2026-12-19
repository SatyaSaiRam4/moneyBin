package com.moneybin.voice

/**
 * Splits a reply into sentences so the voice can pause between them and start speaking the first one
 * while the rest is queued. A full stop between two digits ("1.5 lakh", "₹1,250.50") is NOT a split.
 * Also splits on ? ! । ॥ and line breaks; very long pieces are cut at a comma / space.
 */
object SentenceSplitter {
  fun split(text: String, maxLen: Int = 220): List<String> {
    val out = mutableListOf<String>()
    val cur = StringBuilder()
    fun flush() {
      val s = cur.toString().trim()
      cur.setLength(0)
      if (s.isNotEmpty() && s.any { it.isLetterOrDigit() }) out.addAll(cut(s, maxLen))
    }
    var i = 0
    while (i < text.length) {
      val c = text[i]
      cur.append(c)
      val end =
          when (c) {
            '\n', '।', '॥', '?', '!' -> true
            '.' -> {
              val prev = text.getOrNull(i - 1)
              val next = text.getOrNull(i + 1)
              !(prev != null && prev.isDigit() && next != null && next.isDigit())
            }
            else -> false
          }
      if (end) {
        // swallow repeated terminators ("?!", "...")
        while (i + 1 < text.length && text[i + 1] in ".?!") {
          i++
          cur.append(text[i])
        }
        flush()
      }
      i++
    }
    flush()
    return out
  }

  private fun cut(s: String, maxLen: Int): List<String> {
    if (s.length <= maxLen) return listOf(s)
    val parts = mutableListOf<String>()
    var rest = s
    while (rest.length > maxLen) {
      var at = rest.lastIndexOf(',', maxLen)
      if (at < maxLen / 2) at = rest.lastIndexOf(' ', maxLen)
      if (at <= 0) at = maxLen
      parts.add(rest.substring(0, at + 1).trim())
      rest = rest.substring(at + 1).trim()
    }
    if (rest.isNotEmpty()) parts.add(rest)
    return parts
  }
}
