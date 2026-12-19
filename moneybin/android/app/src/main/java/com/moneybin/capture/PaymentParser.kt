package com.moneybin.capture

/**
 * Compatibility facade for UPI / bank app notification text (the original v1 API).
 *
 * Returns null for OTP / verification messages, requests, promos and whenever the amount or
 * direction cannot be determined. It never invents fields. The real work is in [TxnParser];
 * SMS goes through [CaptureEngine] which adds the sender gate and "unknown" direction.
 */
object PaymentParser {
  const val PARSER_VERSION = "2.0.0"

  enum class Direction(val wire: String) { IN("in"), OUT("out") }

  enum class Status(val wire: String) { SUCCESS("success"), PENDING("pending"), FAILED("failed") }

  data class ParsedPayment(
      val amountPaise: Long,
      val direction: Direction,
      val counterparty: String?,
      val reference: String?,
      val status: Status,
  )

  /** True for real OTP / PIN / verification messages (security footers alone do not count). */
  fun isSensitive(text: String): Boolean = OtpClassifier.isOtp(TxnParser.normalize(text))

  fun parse(rawText: String?): ParsedPayment? = parseFields(rawText)?.let { toParsed(it) }

  /** Full field set for an app notification (direction is never "unknown" here). */
  fun parseFields(rawText: String?): TxnFields? {
    val r = TxnParser.parse(rawText, TxnParser.Context(allowUnknownDirection = false))
    return (r as? TxnParser.Result.Parsed)?.fields
  }

  fun toParsed(f: TxnFields): ParsedPayment? {
    val dir =
        when (f.direction) {
          "in" -> Direction.IN
          "out" -> Direction.OUT
          else -> return null
        }
    val status =
        when (f.status) {
          "failed" -> Status.FAILED
          "pending" -> Status.PENDING
          else -> Status.SUCCESS
        }
    return ParsedPayment(f.amountPaise, dir, f.counterparty, f.reference, status)
  }

  fun parseAmount(text: String): Long? = TxnParser.parseAmount(text)

  fun parseDirection(text: String): Direction? =
      when (TxnParser.parseDirection(text)) {
        "in" -> Direction.IN
        "out" -> Direction.OUT
        else -> null
      }
}
