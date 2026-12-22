package com.moneybin.capture

/**
 * Bank / payment transaction e-mails that a mail app shows as a NOTIFICATION. Nothing else is looked at:
 *  1. the notification must come from an allowlisted mail app ([CaptureSources]) and the user's "Email alerts" switch must be ON;
 *  2. the SENDER shown by the mail app must be a known bank / payment sender (names and domains below), or look like one
 *     AND carry a transaction word in the subject; any other mail is dropped before its text is read, stored or logged;
 *  3. mails that ask to click / verify / log in / claim something (phishing look), statements, offers and OTPs are dropped.
 * Only parsed fields leave this object; the mail text is never kept.
 * Pure Kotlin, no Android types, so the corpus runs as JVM unit tests.
 */
object EmailAlerts {
  private val I = RegexOption.IGNORE_CASE
  private fun r(p: String) = Regex(p, I)

  /** Sender domains of real bank alert mail (the part after @). A sender line may show the address or only a name. */
  private val DOMAINS: Map<String, BankDef> by lazy {
    mapOf(
        "hdfcbank.net" to BankPatterns.HDFC, "hdfcbank.com" to BankPatterns.HDFC,
        "icicibank.com" to BankPatterns.ICICI,
        "axisbank.com" to BankPatterns.AXIS, "axisbank.co.in" to BankPatterns.AXIS,
        "sbi.co.in" to BankPatterns.SBI, "onlinesbi.com" to BankPatterns.SBI, "sbicard.com" to BankPatterns.SBI,
        "kotak.com" to BankPatterns.KOTAK,
        "pnb.co.in" to BankPatterns.PNB, "pnbindia.in" to BankPatterns.PNB,
        "bankofbaroda.com" to BankPatterns.BOB, "bankofbaroda.co.in" to BankPatterns.BOB,
        "canarabank.com" to BankPatterns.CANARA, "canarabank.in" to BankPatterns.CANARA,
        "unionbankofindia.co.in" to BankPatterns.UNION, "unionbankofindia.bank.in" to BankPatterns.UNION,
        "idfcfirstbank.com" to BankPatterns.IDFC,
        "yesbank.in" to BankPatterns.YES, "yesbank.com" to BankPatterns.YES,
        "indusind.com" to BankPatterns.INDUSIND,
        "federalbank.co.in" to BankPatterns.FEDERAL,
        "paytm.com" to BankPatterns.PAYTM, "phonepe.com" to BankPatterns.PHONEPE,
    )
  }

  /** Names of other senders of transaction mail that are not in [BankPatterns] (kept short on purpose). */
  private val EXTRA_NAMES = r("\\b(?:instaalerts?|hdfc\\s*bank|icici\\s*bank|axis\\s*bank|kotak|sbi\\s*(?:card|alerts?)|bank\\s*of\\s*india|indian\\s*bank|indian\\s*overseas|city\\s*union|j\\s*&\\s*k\\s*bank|jammu\\s*(?:&|and)\\s*kashmir|airtel\\s*payments|au\\s*small\\s*finance|bandhan|rbl\\s*bank|idbi|south\\s*indian\\s*bank|karnataka\\s*bank)\\b")

  /** A sender that merely LOOKS like a bank: accepted only together with a strong transaction word in the subject. */
  private val GENERIC_SENDER = r("\\b(?:bank|banking|upi|payments?|credit\\s*card|alerts?)\\b")

  private val STRONG_SUBJECT =
      r("\\b(?:debited|credited|transaction\\s+alert|txn\\s+alert|debit\\s+alert|credit\\s+alert|upi\\s+(?:txn|transaction|payment)|has\\s+been\\s+(?:debited|credited)|payment\\s+(?:received|successful))\\b")

  /** Mail that asks the reader to do something, or is not an alert: never a transaction (phishing look, offers, statements). */
  private val UNSAFE =
      r("\\b(?:click|tap\\s+here|verify|kyc|password|passcode|suspend(?:ed)?|blocked|deactivat\\w*|unsubscribe|congratulations|claim|update\\s+your|confirm\\s+your\\s+(?:identity|account|details)|e-?statement|newsletter|webinar|offer|cashback\\s+offer|pre-?approved|apply\\s+now|reward\\s+points?\\s+(?:expire|offer))\\b|https?://|www\\.")

  /** "You have a new transaction alert" with no amount: worth a look, not a transaction. */
  private val ALERT_WITHOUT_DETAILS =
      r("\\b(?:new\\s+transaction|transaction\\s+alert|txn\\s+alert|transaction\\s+notification|debit\\s+alert|credit\\s+alert|instaalert|account\\s+(?:activity|alert)|(?:debit|credit)\\s+transaction)\\b")

  data class Gate(val bank: SmsSenders.Bank?, val sender: String)

  /** Sender gate. Null = not a bank / payment sender: the mail is dropped unread. */
  fun gate(sender: String?, subject: String?): Gate? {
    val s = sender?.trim().orEmpty()
    if (s.isEmpty()) return null
    val lower = s.lowercase()
    val short = s.take(50)
    // 1. known domain in the sender line
    for ((d, def) in DOMAINS) if (lower.contains("@$d") || lower.contains(".$d") || lower == d) return Gate(SmsSenders.Bank(def.code, def.name), short)
    // 2. known bank / payment name
    val def =
        BankPatterns.ALL.firstOrNull { b -> b.displayNames.any { lower.contains(it.lowercase()) } || b.bodyName.containsMatchIn(s) }
    if (def != null) return Gate(SmsSenders.Bank(def.code, def.name), short)
    if (EXTRA_NAMES.containsMatchIn(s)) return Gate(null, short)
    // 3. looks like a bank sender AND the subject says a transaction happened
    if (GENERIC_SENDER.containsMatchIn(s) && subject != null && STRONG_SUBJECT.containsMatchIn(subject)) return Gate(null, short)
    return null
  }

  /** Subject + preview text as one line for [TxnParser]. Only used in memory. */
  fun compose(subject: String?, body: String?): String {
    val sub = subject?.trim().orEmpty()
    val b = body?.trim().orEmpty()
    return when {
      b.isEmpty() -> sub
      sub.isEmpty() || b.startsWith(sub) -> b
      else -> "$sub. $b"
    }
  }

  /** True for mail that must never become a transaction. */
  fun looksUnsafe(text: String): Boolean = UNSAFE.containsMatchIn(text)

  /** A bank transaction alert whose notification text had no amount / direction: becomes a review item, not a transaction. */
  fun isAlertWithoutDetails(text: String): Boolean = ALERT_WITHOUT_DETAILS.containsMatchIn(text) && !looksUnsafe(text)
}
