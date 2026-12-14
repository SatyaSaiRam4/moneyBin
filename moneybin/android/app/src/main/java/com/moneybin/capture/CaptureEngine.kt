package com.moneybin.capture

import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Pure (Android-free) capture pipeline used by [PaymentNotificationListener] and by the JVM tests:
 * sender gate -> OTP classifier -> parser -> wire event (see the Phase 1A event contract).
 * Raw text only lives in local variables here; it is never stored, logged or put in the event.
 */
object CaptureEngine {

  sealed class Outcome {
    data class Captured(val event: CapturedEvent) : Outcome()

    /** SMS from a person / contact / phone number: ignored before the body is read. */
    object IgnoredPersonal : Outcome()

    object IgnoredOtp : Outcome()

    /** Not a completed transaction, or nothing we could read. */
    object NotUnderstood : Outcome()
  }

  data class CapturedEvent(
      val eventKey: String,
      val source: String,
      val appSource: String,
      val packageName: String,
      val senderHeader: String?,
      val fields: TxnFields,
      val txnAtMillis: Long?,
      val occurredAtMillis: Long,
      val device: String?,
  ) {
    /** Wire map, keys exactly as in the event contract. */
    fun toWire(): Map<String, Any?> =
        linkedMapOf(
            "event_key" to eventKey,
            "source" to source,
            "app_source" to appSource,
            "package_name" to packageName,
            "sender_header" to senderHeader,
            "amount_paise" to fields.amountPaise,
            "direction" to fields.direction,
            "counterparty_raw" to fields.counterparty,
            "upi_id" to fields.upiId,
            "reference" to fields.reference,
            "bank_code" to fields.bankCode,
            "bank_name" to fields.bankName,
            "account_suffix" to fields.accountSuffix,
            "balance_paise" to fields.balancePaise,
            "txn_at" to txnAtMillis?.let { isoUtc(it) },
            "occurred_at" to isoUtc(occurredAtMillis),
            "status" to fields.status,
            "channel" to fields.channel,
            "kind_hint" to fields.kindHint,
            "device" to device,
            "parser_version" to PaymentParser.PARSER_VERSION,
        )
  }

  /** A sender header that passed the gate, with the bank it belongs to (if known). */
  data class Sender(val header: String, val bank: SmsSenders.Bank?)

  /** Sender gate. Null means personal / unknown: do not read the body. */
  fun gateSender(title: String?): Sender? {
    if (!SmsSenders.isCommercialHeader(title)) return null
    val header = SmsSenders.normalize(title) ?: return null
    return Sender(header, SmsSenders.bankForHeader(header))
  }

  /**
   * SMS-app notification. [messages] (body, message time millis or 0) is only invoked after the
   * sender passed the gate, so personal conversations are never read.
   */
  fun processSms(
      packageName: String,
      title: String?,
      postTimeMillis: Long,
      device: String?,
      messages: () -> List<Pair<String, Long>>,
  ): List<Outcome> {
    val sender = gateSender(title) ?: return listOf(Outcome.IgnoredPersonal)
    val list = messages()
    if (list.isEmpty()) return listOf(Outcome.NotUnderstood)
    return list.map { (body, time) ->
      parseSms(packageName, sender, body, if (time > 0) time else postTimeMillis, device)
    }
  }

  fun parseSms(packageName: String, sender: Sender, body: String, timeMillis: Long, device: String?): Outcome {
    val ctx = TxnParser.Context(headerBank = sender.bank, allowUnknownDirection = true, isSms = true)
    return when (val r = TxnParser.parse(body, ctx)) {
      is TxnParser.Result.Otp -> Outcome.IgnoredOtp
      is TxnParser.Result.NotTransaction -> Outcome.NotUnderstood
      is TxnParser.Result.Parsed -> {
        val normalizedBody = TxnParser.normalize(body).lowercase()
        val key = sha256("sms|${sender.header.uppercase()}|$normalizedBody|${istDate(timeMillis)}")
        Outcome.Captured(build(key, "sms", CaptureSources.appSource(packageName), packageName, sender.header, r.fields, timeMillis, device))
      }
    }
  }

  /** UPI / bank / wallet app notification (the v1 path, now with the richer field set). */
  fun processAppNotification(
      packageName: String,
      title: String,
      body: String,
      notificationKey: String,
      postTimeMillis: Long,
      device: String?,
  ): Outcome {
    return when (val r = TxnParser.parse("$title. $body", TxnParser.Context(allowUnknownDirection = false))) {
      is TxnParser.Result.Otp -> Outcome.IgnoredOtp
      is TxnParser.Result.NotTransaction -> Outcome.NotUnderstood
      is TxnParser.Result.Parsed -> {
        val key = sha256("$packageName|$notificationKey|$postTimeMillis|${r.fields.amountPaise}")
        Outcome.Captured(
            build(key, "notification", CaptureSources.appSource(packageName), packageName, null, r.fields, postTimeMillis, device))
      }
    }
  }

  private fun build(
      key: String,
      source: String,
      appSource: String,
      pkg: String,
      header: String?,
      f: TxnFields,
      postTimeMillis: Long,
      device: String?,
  ): CapturedEvent {
    val txnAt = txnAtMillis(f.txnDate, postTimeMillis)
    return CapturedEvent(key, source, appSource, pkg, header, f, txnAt, txnAt ?: postTimeMillis, device)
  }

  private const val DAY = 24L * 60 * 60 * 1000

  /**
   * The date/time written in the message, when it is usable:
   * with a time -> that instant; date only -> start of that India day, unless it is the same day the
   * message arrived (then the arrival time is more precise and null is returned). Values far in the
   * future or more than a year old are treated as a misread and dropped.
   */
  fun txnAtMillis(d: TxnDate?, postTimeMillis: Long): Long? {
    if (d == null) return null
    val millis = d.toUtcMillis()
    if (millis > postTimeMillis + DAY || millis < postTimeMillis - 366 * DAY) return null
    if (!d.hasTime && istDate(millis) == istDate(postTimeMillis)) return null
    return millis
  }

  fun istDate(millis: Long): String {
    val f = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    f.timeZone = TimeZone.getTimeZone("Asia/Kolkata")
    return f.format(Date(millis))
  }

  fun isoUtc(millis: Long): String {
    val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
    f.timeZone = TimeZone.getTimeZone("UTC")
    return f.format(Date(millis))
  }

  fun sha256(input: String): String =
      MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8)).joinToString("") {
        "%02x".format(it)
      }
}
