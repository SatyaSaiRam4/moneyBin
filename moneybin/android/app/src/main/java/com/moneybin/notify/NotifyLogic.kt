package com.moneybin.notify

import java.util.Calendar

/** Pure helpers (unit-tested): quiet hours, rupee formatting, templating, stable ids. */
object NotifyLogic {

  /** "HH:mm" → minutes after midnight, or null. */
  fun parseHm(s: String?): Int? {
    if (s == null) return null
    val m = Regex("^(\\d{1,2}):(\\d{2})$").find(s.trim()) ?: return null
    val h = m.groupValues[1].toInt()
    val min = m.groupValues[2].toInt()
    if (h > 23 || min > 59) return null
    return h * 60 + min
  }

  /** True if [minute] (0..1439) falls in [start, end), wrapping past midnight when start > end. */
  fun isQuiet(minute: Int, start: Int, end: Int): Boolean =
      when {
        start == end -> false
        start < end -> minute in start until end
        else -> minute >= start || minute < end
      }

  /** Epoch millis of the next moment quiet hours end, strictly after [now]. */
  fun quietEndAfter(now: Calendar, end: Int): Long {
    val c = now.clone() as Calendar
    c.set(Calendar.HOUR_OF_DAY, end / 60)
    c.set(Calendar.MINUTE, end % 60)
    c.set(Calendar.SECOND, 0)
    c.set(Calendar.MILLISECOND, 0)
    if (!c.after(now)) c.add(Calendar.DAY_OF_YEAR, 1)
    return c.timeInMillis
  }

  /** Indian-grouped rupees: 45000 paise → "₹450", 12345678 → "₹1,23,456.78". */
  fun formatRupees(paise: Long): String {
    val neg = paise < 0
    val abs = Math.abs(paise)
    val rupees = abs / 100
    val p = abs % 100
    val digits = rupees.toString()
    val grouped =
        if (digits.length <= 3) digits
        else {
          val last3 = digits.takeLast(3)
          var rest = digits.dropLast(3)
          val parts = ArrayList<String>()
          while (rest.length > 2) {
            parts.add(0, rest.takeLast(2))
            rest = rest.dropLast(2)
          }
          if (rest.isNotEmpty()) parts.add(0, rest)
          parts.joinToString(",") + "," + last3
        }
    val frac = if (p != 0L) "." + p.toString().padStart(2, '0') else ""
    return (if (neg) "-" else "") + "₹" + grouped + frac
  }

  fun fill(template: String, values: Map<String, String>): String {
    var out = template
    for ((k, v) in values) out = out.replace("{$k}", v)
    return out
  }

  /** Stable positive notification id for a string key. */
  fun intId(key: String): Int = key.hashCode() and 0x7fffffff
}
