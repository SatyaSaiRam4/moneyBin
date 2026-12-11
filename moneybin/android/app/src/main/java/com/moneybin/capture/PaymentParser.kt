package com.moneybin.capture

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Pure parser for Indian UPI / bank payment notification text.
 *
 * Returns null whenever the text is sensitive (OTP, PIN, ...) or when the amount or
 * direction cannot be determined. It never invents fields.
 */
object PaymentParser {
  const val PARSER_VERSION = "1.0.0"

  enum class Direction(val wire: String) { IN("in"), OUT("out") }

  enum class Status(val wire: String) { SUCCESS("success"), PENDING("pending"), FAILED("failed") }

  data class ParsedPayment(
      val amountPaise: Long,
      val direction: Direction,
      val counterparty: String?,
      val reference: String?,
      val status: Status,
  )

  private val IGNORE = RegexOption.IGNORE_CASE

  private val SENSITIVE =
      Regex(
          "\\botp\\b|one[\\s-]*time[\\s-]*password|\\bm?pin\\b|\\bcvv\\b|password|passcode|verification\\s+code",
          IGNORE,
      )

  /** Payment requests / reminders are not transactions. */
  private val NON_TRANSACTION =
      Regex("\\brequest(?:ed|ing|s)?\\b|\\bremind(?:er)?\\b|\\bdue\\b|\\bwill be debited\\b", IGNORE)

  private val AMOUNT =
      Regex("(?:₹|\\bRs\\.?|\\bINR)\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)", IGNORE)

  // Incoming phrasing where the actor precedes the verb, e.g. "Rahul paid you ₹500".
  private val ACTOR_PAID_YOU =
      Regex("(?:^|[.!:\\n]\\s+)([^.!:\\n]+?)\\s+(?:has\\s+)?(?:paid|sent)\\s+you\\b", IGNORE)

  private val OUT_STRONG =
      Regex(
          "\\bpaid\\b|\\bsent\\b|\\bdebited\\b|\\btransferred\\s+to\\b|\\bpayment\\s+of\\b.*?\\bto\\b|\\bwithdrawn\\b|\\bspent\\b",
          IGNORE,
      )
  private val IN_STRONG =
      Regex("\\breceived\\b|\\bcredited\\b|\\badded\\s+to\\s+your\\b|\\bpaid\\s+you\\b|\\bsent\\s+you\\b", IGNORE)
  private val IN_WEAK = Regex("\\bfrom\\b", IGNORE)

  private const val STOP =
      "(?=\\s+(?:on|via|using|ref|reference|upi|utr|for|at|is|has|was|and|successful|successfully|failed|pending|avl|avail|bal|balance|txn)\\b|\\s+-\\s|[,;:!()\\[\\]\\n|]|\\.(?:\\s|$)|\\s*$)"
  private val TO_PARTY = Regex("\\bto\\s+(.+?)$STOP", IGNORE)
  private val FROM_PARTY = Regex("\\bfrom\\s+(.+?)$STOP", IGNORE)
  private val AT_PARTY = Regex("\\bat\\s+(.+?)$STOP", IGNORE)

  private val NOT_A_PARTY =
      Regex("^(?:(?:your|you|ur|acct|account|ac|wallet)\\b|a/c|xx|\\*)", IGNORE)

  private val REFERENCES =
      listOf(
          Regex("UPI\\s*Ref(?:erence)?(?:\\s*No)?[.:]?\\s*(\\d{6,})", IGNORE),
          Regex("Ref(?:erence)?\\s*(?:No|ID|#)[.:]?\\s*([A-Za-z0-9]{6,})", IGNORE),
          Regex("UTR(?:\\s*No)?[.:\\s]*([A-Za-z0-9]{6,})", IGNORE),
      )

  private val FAILED = Regex("\\bfail(?:ed|ure)?\\b|\\bdeclined\\b|\\bunsuccessful\\b", IGNORE)
  private val PENDING = Regex("\\bpending\\b|\\bprocessing\\b|\\bin\\s+progress\\b", IGNORE)

  fun isSensitive(text: String): Boolean = SENSITIVE.containsMatchIn(text)

  fun parse(rawText: String?): ParsedPayment? {
    if (rawText.isNullOrBlank()) return null
    val text = rawText.replace(' ', ' ').replace(Regex("[ \\t]+"), " ").trim()
    if (isSensitive(text)) return null
    if (NON_TRANSACTION.containsMatchIn(text)) return null

    val amountPaise = parseAmount(text) ?: return null
    val direction = parseDirection(text) ?: return null
    val counterparty = parseCounterparty(text, direction)
    val reference = REFERENCES.firstNotNullOfOrNull { it.find(text)?.groupValues?.get(1) }
    val status =
        when {
          FAILED.containsMatchIn(text) -> Status.FAILED
          PENDING.containsMatchIn(text) -> Status.PENDING
          else -> Status.SUCCESS
        }
    return ParsedPayment(amountPaise, direction, counterparty, reference, status)
  }

  /** Converts the first currency amount to paise. Supports Indian digit grouping. */
  fun parseAmount(text: String): Long? {
    val m = AMOUNT.find(text) ?: return null
    val digits = m.groupValues[1].replace(",", "").trimEnd('.')
    if (digits.isEmpty()) return null
    val value =
        try {
          BigDecimal(digits)
        } catch (_: NumberFormatException) {
          return null
        }
    if (value.signum() <= 0 || value.scale() > 2) return null
    return try {
      value.movePointRight(2).setScale(0, RoundingMode.UNNECESSARY).longValueExact()
    } catch (_: ArithmeticException) {
      null
    }
  }

  fun parseDirection(text: String): Direction? {
    val outPos = OUT_STRONG.find(text)?.range?.first
    val inPos = IN_STRONG.find(text)?.range?.first
    // "paid you"/"sent you" also match OUT_STRONG at the same position; IN wins there.
    if (inPos != null && (outPos == null || inPos <= outPos)) return Direction.IN
    if (outPos != null) return Direction.OUT
    if (IN_WEAK.containsMatchIn(text)) return Direction.IN
    return null
  }

  fun parseCounterparty(text: String, direction: Direction): String? {
    if (direction == Direction.IN) {
      ACTOR_PAID_YOU.find(text)?.let { m -> clean(m.groupValues[1])?.let { return it } }
    }
    val regexes = if (direction == Direction.OUT) listOf(TO_PARTY, AT_PARTY) else listOf(FROM_PARTY)
    for (regex in regexes) {
      for (m in regex.findAll(text)) {
        clean(m.groupValues[1])?.let { return it }
      }
    }
    return null
  }

  private fun clean(candidate: String): String? {
    val s = candidate.trim().trim('.', '-', ' ', '\'', '"')
    if (s.isEmpty() || s.length > 80) return null
    if (NOT_A_PARTY.containsMatchIn(s)) return null
    if (AMOUNT.containsMatchIn(s)) return null
    return s
  }
}
