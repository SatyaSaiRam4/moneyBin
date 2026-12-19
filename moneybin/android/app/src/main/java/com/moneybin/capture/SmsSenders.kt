package com.moneybin.capture

/**
 * Sender gate for SMS-app notifications. The notification title (the sender) is checked BEFORE the
 * body is read: only Indian commercial (TRAI DLT) headers, short codes and known bank display names
 * pass. Contacts, personal names and phone numbers are ignored without reading the message.
 *
 * Extend [BANK_HEADERS] / [BANK_DISPLAY_NAMES] to add banks; nothing else needs to change.
 */
object SmsSenders {

  data class Bank(val code: String, val name: String)

  /** Header core (the 6-character part of "AD-UNIONB-S") -> bank. */
  val BANK_HEADERS: Map<String, Bank> = buildMap {
    fun add(def: BankDef, vararg cores: String) = cores.forEach { put(it, Bank(def.code, def.name)) }
    add(BankPatterns.UNION, "UNIONB", "UBOIIN", "UBOIBK", "UNIONK", "UBINET", "UBIBNK")
    add(BankPatterns.SBI, "SBIUPI", "SBIINB", "SBIBNK", "SBIPSG", "CBSSBI", "ATMSBI", "SBYONO", "SBIOTP", "SBMSMS")
    add(BankPatterns.HDFC, "HDFCBK", "HDFCBN", "HDFCBA", "HDFCCC")
    add(BankPatterns.ICICI, "ICICIB", "ICICIT", "ICICIO", "ICICIC")
    add(BankPatterns.AXIS, "AXISBK", "AXISMR", "AXISBN", "AXISCC")
    add(BankPatterns.CANARA, "CANBNK", "CNRBNK", "CANBKS")
    add(BankPatterns.BOB, "BOBTXN", "BOBSMS", "BARODA", "BOBCRD", "BOBIBN")
    add(BankPatterns.KOTAK, "KOTAKB", "KOTAKM", "KMBANK", "KOTAKC")
    add(BankPatterns.PNB, "PNBSMS", "PUNBNK", "PNBBNK", "PNBTXN")
    add(BankPatterns.IDFC, "IDFCFB", "IDFCBK", "IDFCFS")
    add(BankPatterns.FEDERAL, "FEDBNK", "FEDBKM", "FEDFIB")
    add(BankPatterns.YES, "YESBNK", "YESBKS", "YESBAN")
    add(BankPatterns.INDUSIND, "INDUSB", "INDUSL", "IBLBNK", "INDUSI")
    add(BankPatterns.PHONEPE, "PHONPE", "PHNEPE", "PHONEP")
    add(BankPatterns.PAYTM, "PAYTMB", "PYTMBK", "IPAYTM", "PAYTMS")
    add(BankPatterns.GPAY, "GOOGPY", "GPAYIN")
    add(BankPatterns.BHIM, "BHIMUP", "NPCIUP", "BHIMPY")
  }

  /** Verified-sender / caller-ID display names (Google Messages, Truecaller), lower case. */
  val BANK_DISPLAY_NAMES: Map<String, Bank> =
      BankPatterns.ALL.flatMap { b -> b.displayNames.map { it.lowercase() to Bank(b.code, b.name) } }
          .toMap()

  private val DLT = Regex("^[A-Z]{2}-[A-Z0-9]{6}(?:-[STPG])?$")
  private val BARE = Regex("^[A-Z0-9]{6}(?:-[STPG])?$")
  private val SHORT_CODE = Regex("^\\d{5,6}$")
  private val HAS_LETTER = Regex("[A-Z]")

  /** Normalises a notification title to a header ("ad-unionb " -> "AD-UNIONB"), or null. */
  fun normalize(title: String?): String? {
    val t = title?.trim()?.replace(' ', ' ') ?: return null
    return t.ifEmpty { null }
  }

  /** True when the title looks like a commercial / bank sender. Pure; called before the body is read. */
  fun isCommercialHeader(title: String?): Boolean {
    val t = normalize(title) ?: return false
    if (BANK_DISPLAY_NAMES.containsKey(t.lowercase())) return true
    // DLT headers are upper case on every SMS app; lower-case letters mean a saved contact name.
    if (DLT.matches(t)) return true
    // A bare 6-letter title could be a contact saved in capitals ("RAMESH"): only known bank cores pass.
    if (BARE.matches(t) && HAS_LETTER.containsMatchIn(t)) return BANK_HEADERS.containsKey(t.substring(0, 6))
    if (SHORT_CODE.matches(t)) return true
    return false
  }

  /** The 6-character header core: "JD-UNIONB-T" -> "UNIONB". */
  fun core(header: String?): String? {
    val t = normalize(header) ?: return null
    DLT.find(t)?.let { return t.substring(3, 9) }
    if (BARE.matches(t)) return t.substring(0, 6)
    return null
  }

  fun bankForHeader(header: String?): Bank? {
    val t = normalize(header) ?: return null
    BANK_DISPLAY_NAMES[t.lowercase()]?.let { return it }
    val c = core(t) ?: return null
    return BANK_HEADERS[c]
  }
}
