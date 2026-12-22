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

    /**
     * A bank alert / shared receipt that is clearly about a transaction but too thin to read (no amount or no
     * direction). Kept as a minimal review item: source, bank (if known), time and the amount only when it was
     * printed. No text, never a transaction.
     */
    data class NeedsReview(val event: CapturedEvent) : Outcome()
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
      /** A review item (see [Outcome.NeedsReview]): amount may be absent (fields.amountPaise == 0) and direction is unknown. */
      val reviewOnly: Boolean = false,
  ) {
    /** Wire map, keys exactly as in the event contract. */
    fun toWire(): Map<String, Any?> {
      val m = baseWire()
      if (reviewOnly) {
        if (fields.amountPaise <= 0) m["amount_paise"] = null
        m["review_only"] = true
      }
      return m
    }

    private fun baseWire(): LinkedHashMap<String, Any?> =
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
  private val GENERIC_TITLE =
      Regex(
          "(?i)\\b(?:phonepe|google\\s*pay|gpay|paytm|bhim|upi|amazon|cred|mobikwik|freecharge|bank|wallet|payment|payments|paid|" +
              "received|receive|money|transaction|transfer|successful|success|failed|pending|credited|debited|alert|alerts|" +
              "cashback|reward|rewards|offer|offers|you|your|reminder|request|requested|bill|recharge|balance|account|" +
              "a/c|statement|update|security|otp|verify|kyc|new|message|messages|notification|app)\\b")

  /** The notification title as the other person's name, when it plainly is one ("Gangadhar", "Ravi Kumar"). */
  fun titleName(title: String?): String? {
    val t = title?.replace(Regex("\\s+"), " ")?.trim().orEmpty()
    if (t.length < 2 || t.length > 40) return null
    if (!Regex("^[\\p{L}][\\p{L} .'&-]*$").matches(t)) return null // letters only: no digits, ₹ or symbols
    if (t.split(" ").size > 5) return null
    if (GENERIC_TITLE.containsMatchIn(t)) return null
    return t
  }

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
        // PhonePe / GPay / Paytm often put the other person's name ONLY in the title ("Gangadhar" + "₹1 received").
        val fields =
            if (r.fields.counterparty == null) titleName(title)?.let { r.fields.copy(counterparty = it) } ?: r.fields
            else r.fields
        Outcome.Captured(
            build(key, "notification", CaptureSources.appSource(packageName), packageName, null, fields, postTimeMillis, device))
      }
    }
  }

  /**
   * A bank transaction e-mail shown as a notification. [sender] / [subject] are checked FIRST ([EmailAlerts.gate]);
   * the preview [body] is only read after the sender passed. Mail that asks to click / verify, OTPs, offers and
   * statements are dropped. Too thin to read (no amount) -> [Outcome.NeedsReview], never a transaction.
   */
  fun processEmail(
      packageName: String,
      sender: String?,
      subject: String?,
      body: () -> String?,
      postTimeMillis: Long,
      device: String?,
  ): Outcome {
    val gate = EmailAlerts.gate(sender, subject) ?: return Outcome.IgnoredPersonal
    val text = EmailAlerts.compose(subject, body())
    if (text.isBlank()) return Outcome.NotUnderstood
    if (EmailAlerts.looksUnsafe(text)) return Outcome.NotUnderstood
    val ctx = TxnParser.Context(headerBank = gate.bank, allowUnknownDirection = true, isSms = false)
    return when (val r = TxnParser.parse(text, ctx)) {
      is TxnParser.Result.Otp -> Outcome.IgnoredOtp
      is TxnParser.Result.NotTransaction ->
          if (EmailAlerts.isAlertWithoutDetails(text)) reviewItem("email", platformOf(gate.bank?.code), packageName, gate.sender, gate.bank, null, postTimeMillis, device, text)
          else Outcome.NotUnderstood
      is TxnParser.Result.Parsed -> {
        val key = sha256("email|${gate.sender.uppercase()}|${TxnParser.normalize(text).lowercase()}|${istDate(postTimeMillis)}")
        Outcome.Captured(build(key, "email", platformOf(r.fields.bankCode), packageName, gate.sender, r.fields, postTimeMillis, device))
      }
    }
  }

  /**
   * Text the user shared to Money Bin ("Share" from a payment app / receipt). A deliberate act, so no sender gate, but the
   * same OTP / request / promo rules. Readable -> a normal event with source "receipt"; not readable -> a review item.
   */
  fun processReceipt(packageName: String, text: String?, postTimeMillis: Long, device: String?): Outcome {
    if (text.isNullOrBlank()) return Outcome.NotUnderstood
    val n = TxnParser.normalize(text)
    return when (val r = TxnParser.parse(n, TxnParser.Context(allowUnknownDirection = false))) {
      is TxnParser.Result.Otp -> Outcome.IgnoredOtp
      is TxnParser.Result.NotTransaction -> {
        if (TxnParser.isNonTransaction(n) || EmailAlerts.looksUnsafe(n)) Outcome.NotUnderstood
        else reviewItem("receipt", platformOfText(n), packageName, null, null, TxnParser.parseAmount(n), postTimeMillis, device, n)
      }
      is TxnParser.Result.Parsed -> {
        val key = sha256("receipt|${n.lowercase()}|${istDate(postTimeMillis)}")
        Outcome.Captured(build(key, "receipt", platformOf(r.fields.bankCode).let { if (it == "bank") platformOfText(n) else it }, packageName, null, r.fields, postTimeMillis, device))
      }
    }
  }

  /** "phonepe" | "gpay" | "paytm" when the bank code names that app, else "bank". */
  private fun platformOf(bankCode: String?): String =
      when (bankCode) {
        "PHONEPE" -> "phonepe"
        "GPAY" -> "gpay"
        "PAYTM" -> "paytm"
        else -> "bank"
      }

  private fun platformOfText(t: String): String =
      when {
        Regex("phonepe", RegexOption.IGNORE_CASE).containsMatchIn(t) -> "phonepe"
        Regex("google\\s*pay|gpay", RegexOption.IGNORE_CASE).containsMatchIn(t) -> "gpay"
        Regex("paytm", RegexOption.IGNORE_CASE).containsMatchIn(t) -> "paytm"
        else -> "other"
      }

  private fun reviewItem(
      source: String,
      appSource: String,
      pkg: String,
      header: String?,
      bank: SmsSenders.Bank?,
      amountPaise: Long?,
      postTimeMillis: Long,
      device: String?,
      text: String,
  ): Outcome {
    val fields =
        TxnFields(amountPaise ?: 0L, "unknown", null, null, null, bank?.code, bank?.name, null, null, null, "success", null, null)
    // The key hashes the text so the same alert is one review item, but the text itself is never kept.
    val key = sha256("review|$source|$pkg|${TxnParser.normalize(text).lowercase()}|${istDate(postTimeMillis)}")
    return Outcome.NeedsReview(CapturedEvent(key, source, appSource, pkg, header, fields, null, postTimeMillis, device, reviewOnly = true))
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
