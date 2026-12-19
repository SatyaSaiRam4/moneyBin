package com.moneybin.capture

/**
 * Per-bank pattern tables. The generic parser ([TxnParser]) handles most messages; a bank entry only
 * adds what is specific to that bank's SMS wording (amounts without a currency sign, counterparty
 * placement, reference labels). To support a new bank add a [BankDef] here and its header cores in
 * [SmsSenders.BANK_HEADERS].
 *
 * Every regex here runs on footer-stripped text and must capture exactly one group.
 */
data class BankDef(
    val code: String,
    val name: String,
    /** Names that appear in the body / as a verified-sender display name. */
    val displayNames: List<String>,
    /** Body mention of the bank (used when the sender header is unknown, e.g. a bank app notification). */
    val bodyName: Regex,
    /** Amounts written without a currency sign ("debited by 500.0"). */
    val amounts: List<Regex> = emptyList(),
    /** Bank-specific counterparty placement, tried before the generic to/from rules. */
    val counterparties: List<Regex> = emptyList(),
    /** Bank-specific reference labels, tried before the generic ones. */
    val references: List<Regex> = emptyList(),
)

object BankPatterns {
  private val I = RegexOption.IGNORE_CASE
  private fun r(p: String) = Regex(p, I)

  // "UPI/P2A/634812345678/SURESH K" (Canara, BoB, PNB, Union narrations)
  private val UPI_NARRATION_PARTY = r("\\bUPI/(?:P2A|P2M|CR|DR|MOB)/\\d{6,}/([A-Za-z][A-Za-z .&]{1,40}?)(?=/|\\s*[.,;\\n]|\\s+-|\\s+(?:on|ref|avl|bal)\\b|$)")
  private val UPI_NARRATION_REF = r("\\bUPI/(?:P2A|P2M|CR|DR|MOB)/(\\d{6,})")

  val UNION =
      BankDef(
          "UNION", "Union Bank of India", listOf("Union Bank of India", "Union Bank"),
          r("union\\s+bank"),
          references = listOf(
              UPI_NARRATION_REF,
              // "... Dr Rs1.00 on 19-12-26 22:30 by MB 211300396280 Fv.NAME, Bal Rs..." (MB = mobile banking)
              r("\\bby\\s+(?:MB|UPI|IMPS|NEFT|RTGS)\\s+(\\d{9,14})\\b"),
          ),
          counterparties = listOf(
              UPI_NARRATION_PARTY,
              // "Fv.NAME" = favouring (the payee; Union cuts the name short)
              r("\\bFv\\.?\\s*([A-Za-z][A-Za-z .&]{1,40}?)\\s*(?=,|\\bBal\\b|\\bNot\\b|$)"),
              // "debited with Rs.4.00 on 19/12/2026 towards Google UPI AutoPay"
              r("\\btowards\\s+([A-Za-z][A-Za-z0-9 &]{1,30}?)(?=\\s+UPI\\b|\\s+AutoPay\\b|\\s*-|\\s*[.,]|$)"),
          ),
      )
  val SBI =
      BankDef(
          "SBI", "State Bank of India", listOf("SBI", "State Bank of India", "SBI Bank"),
          r("\\bSBI\\b|state\\s+bank\\s+of\\s+india"),
          // "A/C X1234 debited by 500.0 on date 12Dec26 trf to SURESH Refno 634812345678"
          amounts = listOf(r("\\b(?:debited|credited)\\s+by\\s+(?:Rs\\.?\\s*)?([0-9][0-9,]*(?:\\.[0-9]+)?)\\b")),
          counterparties =
              listOf(
                  r("\\btrf\\s+to\\s+(.+?)(?=\\s+ref\\s*no|\\s+refno|\\s+ref\\b|\\.\\s|\\s+if\\b|$)"),
                  r("\\btransfer\\s+from\\s+(.+?)(?=\\s+ref\\s*no|\\s+refno|\\s+ref\\b|\\.\\s|\\s+if\\b|$)"),
              ),
          references = listOf(r("\\bref\\s*no\\.?\\s*[:.]?\\s*(\\d{6,})")),
      )
  val HDFC =
      BankDef(
          "HDFC", "HDFC Bank", listOf("HDFC Bank", "HDFC"),
          r("\\bHDFC\\b"),
          counterparties =
              listOf(r("\\bTo\\s+(?:VPA\\s+)?(.+?)\\s*\\n?\\s*On\\s+\\d")),
      )
  val ICICI =
      BankDef(
          "ICICI", "ICICI Bank", listOf("ICICI Bank", "ICICI"),
          r("\\bICICI\\b"),
          // "Acct XX123 debited for Rs 500.00 on 12-Dec-26; SURESH K credited. UPI:634812345678"
          counterparties =
              listOf(
                  r(";\\s*([A-Za-z][A-Za-z0-9 .&@_-]{1,60}?)\\s+credited\\b"),
                  r(";\\s*([A-Za-z][A-Za-z0-9 .&@_-]{1,60}?)\\s+debited\\b"),
              ),
          references = listOf(r("\\bUPI\\s*:\\s*(\\d{9,14})")),
      )
  val AXIS =
      BankDef(
          "AXIS", "Axis Bank", listOf("Axis Bank", "Axis"),
          r("\\baxis\\s+bank\\b"),
          // "INR 500.00 debited A/c no. XX1234 12-12-26 10:21:33 UPI/P2A/634812345678/SURESH"
          counterparties = listOf(UPI_NARRATION_PARTY),
          references = listOf(UPI_NARRATION_REF),
      )
  val CANARA =
      BankDef(
          "CANARA", "Canara Bank", listOf("Canara Bank"),
          r("canara\\s+bank"),
          counterparties = listOf(UPI_NARRATION_PARTY),
          references = listOf(UPI_NARRATION_REF),
      )
  val BOB =
      BankDef(
          "BOB", "Bank of Baroda", listOf("Bank of Baroda", "BOB"),
          r("bank\\s+of\\s+baroda|\\bBOB\\b"),
          // "Rs.500 Dr. from A/C XXXXXX1234 and Cr. to suresh@okaxis. Ref:634812345678"
          counterparties = listOf(r("\\bCr\\.?\\s+to\\s+(.+?)(?=\\.\\s|\\.?\\s*ref\\b|$)"), UPI_NARRATION_PARTY),
          references = listOf(UPI_NARRATION_REF),
      )
  val KOTAK =
      BankDef(
          "KOTAK", "Kotak Mahindra Bank", listOf("Kotak Bank", "Kotak Mahindra Bank", "Kotak"),
          r("\\bkotak\\b"),
      )
  val PNB =
      BankDef(
          "PNB", "Punjab National Bank", listOf("PNB", "Punjab National Bank"),
          r("\\bPNB\\b|punjab\\s+national\\s+bank"),
          counterparties = listOf(UPI_NARRATION_PARTY),
          references = listOf(UPI_NARRATION_REF),
      )
  val IDFC =
      BankDef(
          "IDFC", "IDFC FIRST Bank", listOf("IDFC FIRST Bank", "IDFC First Bank", "IDFC"),
          r("\\bIDFC\\b"),
      )
  val FEDERAL =
      BankDef(
          "FEDERAL", "Federal Bank", listOf("Federal Bank"),
          r("federal\\s+bank"),
      )
  val YES =
      BankDef(
          "YES", "Yes Bank", listOf("YES BANK", "Yes Bank"),
          r("\\byes\\s*bank\\b"),
      )
  val INDUSIND =
      BankDef(
          "INDUSIND", "IndusInd Bank", listOf("IndusInd Bank", "IndusInd"),
          r("\\bindusind\\b"),
      )
  val PHONEPE = BankDef("PHONEPE", "PhonePe", listOf("PhonePe"), r("\\bphonepe\\b"))
  val PAYTM = BankDef("PAYTM", "Paytm Payments Bank", listOf("Paytm", "Paytm Payments Bank"), r("\\bpaytm\\b"))
  val GPAY = BankDef("GPAY", "Google Pay", listOf("Google Pay", "GPay"), r("\\bgoogle\\s*pay\\b|\\bgpay\\b"))
  val BHIM = BankDef("BHIM", "BHIM UPI", listOf("BHIM", "BHIM UPI"), r("\\bBHIM\\b"))

  /** Banks first, UPI apps last (a bank SMS often mentions "PhonePe" as the channel). */
  val ALL: List<BankDef> =
      listOf(UNION, SBI, HDFC, ICICI, AXIS, CANARA, BOB, KOTAK, PNB, IDFC, FEDERAL, YES, INDUSIND, PHONEPE, PAYTM, GPAY, BHIM)

  private val BY_CODE = ALL.associateBy { it.code }

  fun byCode(code: String?): BankDef? = code?.let { BY_CODE[it] }

  /** Bank named in the body (banks before UPI apps), or null. */
  fun fromBody(text: String): BankDef? = ALL.firstOrNull { it.bodyName.containsMatchIn(text) }
}
