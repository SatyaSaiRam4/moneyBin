package com.moneybin.capture

import java.math.BigDecimal
import java.math.RoundingMode
import java.util.Calendar
import java.util.TimeZone

/** A date (and maybe time) written in the message, in India time. */
data class TxnDate(
    val year: Int,
    val month: Int,
    val day: Int,
    val hour: Int? = null,
    val minute: Int? = null,
    val second: Int? = null,
) {
  val hasTime: Boolean
    get() = hour != null

  fun toUtcMillis(): Long {
    val c = Calendar.getInstance(TimeZone.getTimeZone("Asia/Kolkata"))
    c.clear()
    c.set(year, month - 1, day, hour ?: 0, minute ?: 0, second ?: 0)
    return c.timeInMillis
  }
}

/** Everything a payment message can tell us. Null means "not in the text"; nothing is invented. */
data class TxnFields(
    val amountPaise: Long,
    /** "in" | "out" | "unknown" */
    val direction: String,
    val counterparty: String?,
    val upiId: String?,
    val reference: String?,
    val bankCode: String?,
    val bankName: String?,
    val accountSuffix: String?,
    val balancePaise: Long?,
    val txnDate: TxnDate?,
    /** "success" | "pending" | "failed" */
    val status: String,
    val channel: String?,
    val kindHint: String?,
)

/**
 * Generic parser for Indian bank SMS and UPI / bank app notifications, with per-bank additions
 * from [BankPatterns]. Pure Kotlin (no Android types) so the whole corpus runs as JVM unit tests.
 */
object TxnParser {
  sealed class Result {
    data class Parsed(val fields: TxnFields) : Result()

    /** OTP / verification / PIN message. */
    object Otp : Result()

    /** Not a completed transaction (promo, request, reminder, balance only, not understood). */
    object NotTransaction : Result()
  }

  data class Context(
      /** Bank known from the SMS sender header, if any. */
      val headerBank: SmsSenders.Bank? = null,
      /** Allow direction "unknown" (only for SMS from a commercial sender). */
      val allowUnknownDirection: Boolean = false,
      /**
       * SMS: when neither the header nor the body names a bank, an account number is required
       * (merchant / biller SMS like "Payment of Rs 599 received for your bill" are not ours).
       */
      val isSms: Boolean = false,
  )

  private val I = RegexOption.IGNORE_CASE
  private fun r(p: String) = Regex(p, I)

  private const val NUM = "([0-9][0-9,]*(?:\\.[0-9]+)?)"
  private const val CUR = "(?:₹|(?<![A-Za-z])Rs\\.?|(?<![A-Za-z])INR|(?<![A-Za-z])Rupees)"

  val AMOUNT = Regex("$CUR\\s*[:.]?\\s*$NUM", I)
  private val GENERIC_BARE_AMOUNT = r("\\b(?:debited|credited)\\s+(?:by|for|with)\\s+$NUM(?![0-9,])")

  private val BALANCE =
      r(
          "(?<![A-Za-z])(?:(?:avl|avbl|avail|aval|available|clear|clr|total|net|ledger|a/c)\\.?\\s*)?bal(?:ance)?\\b\\.?" +
              "\\s*(?:in\\s+(?:your\\s+)?(?:[A-Za-z]+\\s+){0,3}a/?c\\s*[Xx*]*\\d*\\s*)?" +
              // "balance as on 14-12-26 is INR 500" / "balance on 14-DEC-26 is INR 500"
              "(?:(?:as\\s+)?(?:on|of)\\s+\\S+\\s+(?:at\\s+\\S+\\s+)?)?" +
              "(?:is|:|-|of|=)?\\s*[:.-]?\\s*" +
              "(?:$CUR\\s*[:.]?\\s*)?(-?[0-9][0-9,]*(?:\\.[0-9]+)?)(?:\\s*(Dr|Cr)\\b)?")
  private val LIMIT =
      r("(?:avl|avbl|available|avail)\\.?\\s*(?:cr(?:edit)?\\.?\\s*)?(?:lmt|limit)\\b\\.?\\s*(?:is|:|-)?\\s*(?:$CUR\\s*[:.]?\\s*)?$NUM")

  /** Requests, reminders, mandates and other "not happened yet" messages. */
  private val NON_TRANSACTION =
      r(
          "\\brequest(?:ed|ing|s)?\\b|\\bwill\\s+(?:receive|get|be\\s+received)\\b|\\bonce\\s+(?:approved|accepted)\\b|\\bremind(?:er)?\\b|\\bdue\\b(?!\\s+to\\b)|\\bwill\\s+be\\s+(?:debited|credited|deducted)\\b" +
              "|\\bis\\s+scheduled\\b|\\bgenerated\\b|\\bstatement\\b|\\bcollect\\s+request\\b" +
              // UPI AutoPay mandate notices ("mandate ... created / revoked for Rs.59") are not payments;
              // the actual charge arrives as its own "debited" message.
              "|\\bmandate\\b" +
              // a cheque that is only "under clearing" has not moved money yet; the real credit SMS follows
              "|\\bunder\\s+clearing\\b|\\bsubject\\s+to\\s+(?:clearing|realisation|realization)\\b")
  private val PROMO =
      r(
          "\\b(?:offer|apply\\s+now|click|t&c|tnc|win|upto|up\\s+to|pre-?approved|eligible|limited\\s+period|hurry|avail\\s+now|get\\s+flat|voucher|coupon)\\b")

  private val OUT_STRONG =
      r(
          "\\bpaid\\b|\\bsent\\b|\\bdebited\\b|\\bdebit(?:ed)?\\s+(?:for|by|with)\\b|\\btransferred\\s+to\\b|\\btransferred\\s+from\\s+(?:your\\s+)?a/?c\\b|\\btrf\\s+to\\b" +
              "|\\bpayment\\s+of\\b.*?\\bto\\b|\\b(?:txn|transaction|transfer)\\s+of\\b.*?\\bto\\b|\\bwithdrawn\\b|\\bwithdrawal\\b|\\bwdl\\b" +
              "|\\bspent\\b|\\bdr\\b\\.?|\\bpurchase\\b|\\bdeducted\\b|\\bhas\\s+been\\s+used\\b|\\bused\\s+(?:for|at)\\b")
  // "... from A/c XX1234" / "from ICICI Bank Acct XX123" without a stronger verb: money left the account.
  private val OUT_WEAK = r("\\bfrom\\s+(?:your\\s+)?(?:[A-Za-z]+\\s+){0,3}(?:a/c|acct|account|ac\\b)")
  private val IN_STRONG =
      r(
          "\\breceived\\b|\\bcredited\\b|\\badded\\s+to\\s+your\\b|\\bpaid\\s+you\\b|\\bsent\\s+you\\b|\\b(?:paid|sent|transferred)\\s+(?:(?:rs\\.?|inr|₹)\\s*)?[\\d,]+(?:\\.\\d+)?\\s+to\\s+your?\\b|\\bdeposited\\b|\\bcr\\b\\.?" +
              "|\\brefund(?:ed)?\\b|\\brevers(?:ed|al)\\b")
  private val IN_WEAK = r("\\bfrom\\b")
  // Words that say money moved, without saying which way ("transaction of Rs 500", "txn", "UPI", "A/c ... card").
  private val MONEY_MOVED =
      r("\\b(?:txn|transaction|transacted|transfer(?:red)?|trf|neft|imps|rtgs|upi|payment|debit|credit|card\\s+(?:txn|purchase|payment)|a/c|acct|account)\\b")
  private val TXN_WORD = r("\\b(?:txn|transaction|transfer(?:red)?|trf|neft|imps|rtgs|upi)\\b")

  // Incoming phrasing where the actor precedes the verb, e.g. "Rahul paid you ₹500".
  // App alerts joined as "<title>. <text>": title = who, text = "sent ₹10 to you."
  private val ACTOR_TITLE_SENT_TO_YOU =
      r("(?:^|\\n)([^.!:\\n]{2,40}?)\\s*[.:]\\s+(?:has\\s+)?(?:paid|sent)\\s+(?:(?:rs\\.?|inr|₹)\\s*)?[\\d,]+(?:\\.\\d+)?\\s+to\\s+you\\b")
  // "You paid Ravi Kumar ₹500" and "Money sent to Ravi Kumar ₹500" (the amount comes AFTER the name)
  private val YOU_PAID_NAME =
      r("\\byou\\s+(?:paid|sent)\\s+([^.!:\\n₹\\d]{2,40}?)\\s+(?:(?:rs\\.?|inr|₹)\\s*)?[\\d,]+")
  private val SENT_TO_NAME_AMOUNT =
      r("\\b(?:sent|paid|transferred)\\s+to\\s+([^.!:\\n₹\\d]{2,40}?)\\s+(?:rs\\.?|inr|₹)\\s*[\\d,]+")
  private val ACTOR_PAID_YOU = r("(?:^|[.!:\\n]\\s+)([^.!:\\n]+?)\\s+(?:has\\s+)?(?:paid|sent|transferred)\\s+(?:(?:(?:rs\\.?|inr|₹)\\s*)?[\\d,]+(?:\\.\\d+)?\\s+to\\s+)?your?\\b")

  private const val STOP =
      "(?=\\s+(?:on|via|using|ref|refno|reference|upi|utr|for|at|is|has|was|and|successful|successfully|failed|pending|avl|avbl|avail|bal|balance|txn|by|info|imps|neft|rtgs|if|not|dated|credited|debited|received|sent|from|to|in|into)\\b|\\s+-\\s|[,;:!()\\[\\]\\n|]|\\.(?:\\s|$)|\\.(?=[A-Z][a-z])|-(?=[A-Z][a-z]|[A-Z]{2,}\\b)|\\s*$)"
  private val TO_PARTY = r("\\bto\\s+(?:vpa\\s+)?(.+?)$STOP")
  private val FROM_PARTY = r("\\bfrom\\s+(?:vpa\\s+)?(.+?)$STOP")
  private val AT_PARTY = r("\\bat\\s+(.+?)$STOP")
  private val NOT_A_PARTY =
      r("^(?:(?:your|you|ur|acct|account|ac|wallet|the|a|an)\\b|a/c|xx|\\*)|\\ba/c\\b|\\bacct\\b|\\baccount\\b|^\\d[\\d\\s-]*$")

  private val REFERENCES =
      listOf(
          // Canara / PNB style "UPI/P2P/634812360004/NAME"
          r("\\bupi/[A-Za-z0-9]{2,6}/(\\d{9,14})\\b"),
          r("\\bupi\\s*(?:ref(?:erence)?|txn|transaction)?\\.?\\s*(?:no|num(?:ber)?|id)?\\.?\\s*[:.#/\\-]?\\s*(\\d{9,14})\\b"),
          r("\\butr\\s*(?:no|number)?\\.?\\s*[:.#\\-]?\\s*([A-Za-z0-9]{8,30})"),
          r("\\b(?:imps|neft|rtgs)\\s*(?:ref(?:erence)?)?\\.?\\s*(?:no|number|id)?\\.?\\s*[:.#/\\-]?\\s*([A-Za-z0-9]{6,30})"),
          r("\\bref(?:erence)?\\s*(?:no|num(?:ber)?|id|#)?\\.?\\s*(?:is\\s+)?[:.#\\-]?\\s*([A-Za-z0-9]{6,30})"),
          r("\\b(?:txn|transaction)\\s*(?:id|no|number|ref)\\.?\\s*[:.#\\-]?\\s*([A-Za-z0-9]{4,30})"),
          r("\\brrn\\s*[:.\\-]?\\s*(\\d{6,})"),
      )

  private val UPI_ID = Regex("(?<![\\w.@-])([A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z][A-Za-z0-9]{1,30})(?![\\w@]|\\.[A-Za-z])")

  private val ACCOUNT =
      r("(?<![A-Za-z])(?:a/c|acct|account|ac(?=[\\s.:]))\\.?\\s*(?:no\\.?|number|num)?\\s*[:.]?\\s*(?:ending(?:\\s+(?:in|with))?\\s*)?(?:\\d{0,6}[Xx*#]+[-.]?|[*.#-]*)\\s?(\\d{3,18})(?!\\d)")
  // "to your bank account Union Bank Of India-8266" (PhonePe "Money received")
  private val NAMED_ACCOUNT = r("\\b(?:bank\\s+)?account\\s+[A-Za-z][A-Za-z .&]{2,40}?\\s*-\\s*[Xx*]*(\\d{4})(?!\\d)")
  private val CARD =
      r("(?<![A-Za-z])card\\s*(?:no\\.?|number)?\\s*(?:ending(?:\\s+(?:in|with))?)?\\s*[Xx*.#-]*\\s?(\\d{4})(?!\\d)")

  private val FAILED = r("\\bfail(?:ed|ure)?\\b|\\bdeclined\\b|\\bunsuccessful\\b|\\brejected\\b|\\bcould\\s+not\\s+be\\s+processed\\b")
  private val PENDING = r("\\bpending\\b|\\bprocessing\\b|\\bin\\s+progress\\b|\\bunder\\s+process\\b|\\binitiated\\b|\\bawaiting\\b")

  private val CHANNELS =
      listOf(
          "atm" to r("\\batm\\b"),
          "imps" to r("\\bimps\\b"),
          "neft" to r("\\bneft\\b"),
          "rtgs" to r("\\brtgs\\b"),
          "upi" to r("\\bupi\\b|\\bvpa\\b"),
          "card" to r("\\bcard\\b|\\bpos\\b"),
          "netbanking" to r("net\\s*banking|\\binb\\b|\\bmob(?:ile)?\\s*b(?:an)?k(?:ing)?\\b"),
          "cheque" to r("\\bch(?:e)?q(?:ue)?\\b|\\bclg\\b|\\bclearing\\b"),
      )

  private val MONTHS = listOf("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
  private val DATE_NUM = Regex("(?<![\\d/.-])(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{4}|\\d{2})(?![\\d/.-]\\d|\\d)")
  private val DATE_ISO = Regex("(?<![\\d/.-])(20\\d{2})-(\\d{1,2})-(\\d{1,2})(?!\\d)")
  private val DATE_MON = r("(?<![\\dA-Za-z])(\\d{1,2})[-\\s]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-\\s,]*'?(\\d{4}|\\d{2})(?![\\d])")
  private val TIME_AFTER = r("^[\\s,T:]*(?:at\\s+)?(\\d{1,2}):(\\d{2})(?::(\\d{2}))?(?:\\s*([ap])\\.?m\\.?\\b)?")
  private val TIME_ANY = r("(?<![\\d:])(\\d{1,2}):(\\d{2})(?::(\\d{2}))?(?:\\s*([ap])\\.?m\\.?\\b)?(?![\\d:])")

  fun normalize(raw: String): String =
      raw.replace(' ', ' ').replace('\r', '\n').replace(Regex("[ \\t]+"), " ").replace(Regex(" ?\\n ?"), "\n").trim()

  /** True for requests, reminders, mandates, statements: text that says a payment has NOT happened (yet). */
  fun isNonTransaction(rawText: String?): Boolean =
      !rawText.isNullOrBlank() && NON_TRANSACTION.containsMatchIn(OtpClassifier.stripFooters(normalize(rawText)))

  fun parse(rawText: String?, ctx: Context = Context()): Result {
    if (rawText.isNullOrBlank()) return Result.NotTransaction
    val text = normalize(rawText)
    if (OtpClassifier.isOtp(text)) return Result.Otp

    val bankDef: BankDef? = ctx.headerBank?.let { BankPatterns.byCode(it.code) } ?: BankPatterns.fromBody(text)
    val bankCode = ctx.headerBank?.code ?: bankDef?.code
    val bankName = ctx.headerBank?.name ?: bankDef?.name

    val s = OtpClassifier.stripFooters(text)
    if (NON_TRANSACTION.containsMatchIn(s)) return Result.NotTransaction

    val excluded = ArrayList<IntRange>()
    var balancePaise: Long? = null
    for (m in BALANCE.findAll(s)) {
      val g = m.groups[1] ?: continue
      excluded.add(g.range)
      if (balancePaise == null) {
        val v = toPaise(g.value.removePrefix("-"), allowZero = true)
        if (v != null) {
          val negative = g.value.startsWith("-") || m.groups[2]?.value.equals("Dr", ignoreCase = true)
          balancePaise = if (negative) -v else v
        }
      }
    }
    for (m in LIMIT.findAll(s)) m.groups[1]?.let { excluded.add(it.range) }

    val amountPaise = findAmount(s, excluded, bankDef) ?: return Result.NotTransaction

    // Balance / limit phrases are removed before reading direction words ("Bal Rs 500 Cr").
    val core = removeRanges(s, BALANCE.findAll(s).map { it.range } + LIMIT.findAll(s).map { it.range })

    val accountSuffix = findAccountSuffix(core)
    val reference = findReference(core, bankDef)
    if (accountSuffix == null && reference == null && PROMO.containsMatchIn(core)) return Result.NotTransaction
    if (ctx.isSms && bankDef == null && accountSuffix == null) return Result.NotTransaction

    val reversalOrRefund = r("\\brevers(?:ed|al)\\b|\\brefund(?:ed)?\\b").containsMatchIn(core)
    var direction = parseDirection(core, sms = ctx.isSms)
    if (direction == null && reversalOrRefund) direction = "in"
    if (direction == null) {
      if (ctx.allowUnknownDirection && accountSuffix != null && TXN_WORD.containsMatchIn(core)) direction = "unknown"
      // A bank SMS that clearly moves money (amount + a money word) but whose direction we could not read is
      // KEPT for the user to resolve in the unsure list, never dropped. Requests, reminders, mandates, promos
      // and balance-only messages were already ruled out above.
      else if (ctx.allowUnknownDirection && ctx.isSms && MONEY_MOVED.containsMatchIn(core)) direction = "unknown"
      else return Result.NotTransaction
    }

    val status =
        when {
          // A reversal / refund credit succeeded even though it mentions the "failed" original.
          reversalOrRefund && direction == "in" -> if (PENDING.containsMatchIn(core)) "pending" else "success"
          FAILED.containsMatchIn(core) -> "failed"
          PENDING.containsMatchIn(core) -> "pending"
          else -> "success"
        }
    val upiId = UPI_ID.find(core)?.groupValues?.get(1)
    val channel = CHANNELS.firstOrNull { it.second.containsMatchIn(core) }?.first ?: if (upiId != null) "upi" else null
    val kindHint = kindHint(core, direction, channel)
    val counterparty = if (direction == "unknown") null else parseCounterparty(core, direction, bankDef)

    return Result.Parsed(
        TxnFields(
            amountPaise = amountPaise,
            direction = direction,
            counterparty = counterparty,
            upiId = upiId,
            reference = reference,
            bankCode = bankCode,
            bankName = bankName,
            accountSuffix = accountSuffix,
            balancePaise = balancePaise,
            txnDate = parseDate(core),
            status = status,
            channel = channel,
            kindHint = kindHint,
        ))
  }

  private fun removeRanges(s: String, ranges: Sequence<IntRange>): String {
    val sorted = ranges.sortedBy { it.first }.toList()
    if (sorted.isEmpty()) return s
    val sb = StringBuilder()
    var pos = 0
    for (rg in sorted) {
      if (rg.first < pos) continue
      sb.append(s, pos, rg.first).append(' ')
      pos = rg.last + 1
    }
    sb.append(s.substring(pos))
    return sb.toString().replace(Regex("[ \\t]+"), " ").trim()
  }

  private fun findAmount(s: String, excluded: List<IntRange>, bank: BankDef?): Long? {
    for (m in AMOUNT.findAll(s)) {
      val g = m.groups[1] ?: continue
      if (excluded.any { it.first <= g.range.last && g.range.first <= it.last }) continue
      return toPaise(g.value, allowZero = false) ?: return null
    }
    for (rx in (bank?.amounts.orEmpty() + GENERIC_BARE_AMOUNT)) {
      val g = rx.find(s)?.groups?.get(1) ?: continue
      if (excluded.any { it.first <= g.range.last && g.range.first <= it.last }) continue
      return toPaise(g.value, allowZero = false)
    }
    return null
  }

  /** "1,23,456.78" -> 12345678. Null when not a valid positive rupee amount with at most 2 decimals. */
  fun toPaise(digitsRaw: String, allowZero: Boolean = false): Long? {
    val digits = digitsRaw.replace(",", "").trimEnd('.')
    if (digits.isEmpty()) return null
    val value =
        try {
          BigDecimal(digits)
        } catch (_: NumberFormatException) {
          return null
        }
    if (value.signum() < 0 || (!allowZero && value.signum() == 0) || value.scale() > 2) return null
    return try {
      value.movePointRight(2).setScale(0, RoundingMode.UNNECESSARY).longValueExact()
    } catch (_: ArithmeticException) {
      null
    }
  }

  fun parseAmount(text: String): Long? {
    val s = normalize(text)
    val excluded = BALANCE.findAll(s).mapNotNull { it.groups[1]?.range }.toList() +
        LIMIT.findAll(s).mapNotNull { it.groups[1]?.range }
    return findAmount(s, excluded, null)
  }

  fun parseDirection(text: String, sms: Boolean = false): String? {
    val outPos = OUT_STRONG.find(text)?.range?.first
    val inPos = IN_STRONG.find(text)?.range?.first
    // "paid you"/"sent you" also match OUT_STRONG at the same position; IN wins there.
    if (inPos != null && (outPos == null || inPos <= outPos)) return "in"
    if (outPos != null) return "out"
    if (OUT_WEAK.containsMatchIn(text)) return "out"
    if (IN_WEAK.containsMatchIn(text)) return "in"
    return null
  }

  fun findAccountSuffix(text: String): String? {
    val m = ACCOUNT.find(text) ?: CARD.find(text) ?: NAMED_ACCOUNT.find(text) ?: return null
    val d = m.groupValues[1]
    // banks pad the number differently ("8266", "08266", "XXXXXXX8266"): the last 4 digits are the key
    return if (d.length > 4) d.takeLast(4) else d
  }

  private fun findReference(text: String, bank: BankDef?): String? {
    for (rx in bank?.references.orEmpty() + REFERENCES) {
      for (m in rx.findAll(text)) {
        val v = m.groupValues[1]
        if (v.any { it.isDigit() }) return v
      }
    }
    return null
  }

  fun parseCounterparty(text: String, direction: String, bank: BankDef? = null): String? {
    for (rx in bank?.counterparties.orEmpty()) {
      for (m in rx.findAll(text)) clean(m.groupValues[1])?.let { return it }
    }
    if (direction == "in") {
      ACTOR_PAID_YOU.find(text)?.let { m -> clean(m.groupValues[1])?.let { return it } }
      ACTOR_TITLE_SENT_TO_YOU.find(text)?.let { m -> clean(m.groupValues[1])?.let { return it } }
    }
    if (direction == "out") {
      YOU_PAID_NAME.find(text)?.let { m -> clean(m.groupValues[1])?.let { return it } }
      SENT_TO_NAME_AMOUNT.find(text)?.let { m -> clean(m.groupValues[1])?.let { return it } }
    }
    val regexes = if (direction == "out") listOf(TO_PARTY, AT_PARTY) else listOf(FROM_PARTY)
    for (regex in regexes) {
      for (m in regex.findAll(text)) clean(m.groupValues[1])?.let { return it }
    }
    return null
  }

  private fun clean(candidate: String): String? {
    val s = candidate.trim().removePrefix("VPA ").removePrefix("vpa ").trim().trim('.', '-', ' ', '\'', '"', '/')
    if (s.length < 2 || s.length > 80) return null
    if (s.lowercase() in setOf("has", "have", "had", "you", "your", "who", "just", "amount")) return null
    if (NOT_A_PARTY.containsMatchIn(s)) return null
    if (AMOUNT.containsMatchIn(s)) return null
    return s
  }

  private fun kindHint(text: String, direction: String, channel: String?): String? {
    if (direction == "in" && r("\\brevers(?:ed|al)\\b").containsMatchIn(text)) return "reversal"
    if (direction == "in" && r("\\brefund(?:ed)?\\b").containsMatchIn(text)) return "refund"
    if (direction == "out" && channel == "atm" && r("\\bwithdrawn\\b|\\bwithdrawal\\b|\\bwdl\\b|\\bcash\\b").containsMatchIn(text))
        return "atm_withdrawal"
    if (direction == "in" && r("\\bsal(?:ary)?\\b").containsMatchIn(text)) return "salary"
    if (direction == "in" && r("\\binterest\\b").containsMatchIn(text)) return "interest"
    if (direction == "out" && channel == "card") return "card_purchase"
    return null
  }

  fun parseDate(text: String): TxnDate? {
    data class Hit(val start: Int, val end: Int, val y: Int, val m: Int, val d: Int)
    val hits = ArrayList<Hit>()
    DATE_ISO.findAll(text).forEach {
      hits.add(Hit(it.range.first, it.range.last + 1, it.groupValues[1].toInt(), it.groupValues[2].toInt(), it.groupValues[3].toInt()))
    }
    DATE_NUM.findAll(text).forEach {
      hits.add(Hit(it.range.first, it.range.last + 1, year(it.groupValues[3]), it.groupValues[2].toInt(), it.groupValues[1].toInt()))
    }
    DATE_MON.findAll(text).forEach {
      val mon = MONTHS.indexOf(it.groupValues[2].lowercase()) + 1
      hits.add(Hit(it.range.first, it.range.last + 1, year(it.groupValues[3]), mon, it.groupValues[1].toInt()))
    }
    val hit =
        hits.filter { it.y in 2000..2099 && it.m in 1..12 && it.d in 1..daysIn(it.y, it.m) }.minByOrNull { it.start }
            ?: return null
    val t = TIME_AFTER.find(text.substring(hit.end)) ?: TIME_ANY.findAll(text).toList().singleOrNull()
    if (t != null) {
      var h = t.groupValues[1].toInt()
      val min = t.groupValues[2].toInt()
      val sec = t.groupValues[3].takeIf { it.isNotEmpty() }?.toInt() ?: 0
      val ap = t.groupValues[4].lowercase()
      if (ap == "p" && h in 1..11) h += 12
      if (ap == "a" && h == 12) h = 0
      if (h in 0..23 && min in 0..59 && sec in 0..59) return TxnDate(hit.y, hit.m, hit.d, h, min, sec)
    }
    return TxnDate(hit.y, hit.m, hit.d)
  }

  private fun year(s: String): Int = if (s.length == 2) 2000 + s.toInt() else s.toInt()

  private fun daysIn(y: Int, m: Int): Int =
      when (m) {
        2 -> if ((y % 4 == 0 && y % 100 != 0) || y % 400 == 0) 29 else 28
        4, 6, 9, 11 -> 30
        else -> 31
      }
}
