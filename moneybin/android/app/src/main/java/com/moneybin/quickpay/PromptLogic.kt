package com.moneybin.quickpay

import com.moneybin.notify.NotifyLogic
import org.json.JSONArray
import org.json.JSONObject

/**
 * Pure rules for the "what was it for?" notification (unit-tested, no Android types):
 * who gets asked, how the lines read, what the lock screen shows, and how one payment seen through two
 * channels (bank SMS + PhonePe alert, or an inbox re-read) is asked about only once.
 */
object PromptLogic {
  const val MAX_AGE_MS = 60L * 60 * 1000
  const val DUP_WINDOW_MS = 3L * 60 * 1000
  private const val MAX_LEDGER = 60

  /** The fields of a captured event the prompt needs. Never raw message text. */
  data class Evt(
      val eventKey: String,
      val direction: String,
      val status: String,
      val amountPaise: Long,
      val counterparty: String?,
      val reference: String?,
      val bankCode: String?,
      val bankName: String?,
      val accountSuffix: String?,
      val appSource: String?,
      val occurredAtMs: Long,
      val purpose: String?,
  ) {
    companion object {
      fun from(j: JSONObject, occurredAtMs: Long): Evt =
          Evt(
              eventKey = j.optString("event_key"),
              direction = j.optString("direction"),
              status = j.optString("status"),
              amountPaise = j.optLong("amount_paise"),
              counterparty = str(j, "counterparty_raw"),
              reference = str(j, "reference"),
              bankCode = str(j, "bank_code"),
              bankName = str(j, "bank_name"),
              accountSuffix = str(j, "account_suffix"),
              appSource = str(j, "app_source"),
              occurredAtMs = occurredAtMs,
              purpose = str(j, "purpose"),
          )

      private fun str(j: JSONObject, k: String): String? =
          if (j.isNull(k)) null else j.optString(k).trim().ifEmpty { null }
    }
  }

  enum class Skip { NONE, DIRECTION, STATUS, NO_KEY, STALE, HAS_PURPOSE, DISABLED }

  /**
   * Should this payment be asked about? Only confirmed money in/out (never `unknown`/unsure, failed or
   * pending), not older than an hour (catch-up of old SMS stays silent), and not already explained.
   * [rule] = the user has a rule that already names this payment's purpose.
   */
  fun skipReason(e: Evt, nowMs: Long, enabled: Boolean, rule: Boolean = false): Skip =
      when {
        !enabled -> Skip.DISABLED
        e.eventKey.isBlank() -> Skip.NO_KEY
        e.direction != "out" && e.direction != "in" -> Skip.DIRECTION
        e.status != "success" -> Skip.STATUS
        e.amountPaise <= 0 -> Skip.STATUS
        nowMs - e.occurredAtMs > MAX_AGE_MS -> Skip.STALE
        !e.purpose.isNullOrBlank() || rule -> Skip.HAS_PURPOSE
        else -> Skip.NONE
      }

  // ---- lines ----------------------------------------------------------------------------------

  /** Localised words, read from strings.xml by the Android side. */
  data class Words(
      val paid: String = "Paid",
      val got: String = "Got",
      val to: String = "To",
      val from: String = "From",
      val ask: String = "What was it for?",
      val publicTitle: String = "Payment noted",
      val hidden: String = "₹•••",
  )

  private val SHORT_BANKS =
      mapOf(
          "UNION" to "Union", "SBI" to "SBI", "HDFC" to "HDFC", "ICICI" to "ICICI", "AXIS" to "Axis",
          "KOTAK" to "Kotak", "PNB" to "PNB", "BOB" to "Baroda", "CANARA" to "Canara", "IDFC" to "IDFC",
          "YES" to "Yes", "INDUSIND" to "IndusInd", "BOI" to "BOI", "IOB" to "IOB", "FEDERAL" to "Federal",
          "PAYTM" to "Paytm", "AIRTEL" to "Airtel")

  private val APPS =
      mapOf("phonepe" to "PhonePe", "gpay" to "Google Pay", "paytm" to "Paytm")

  /** "Union ••8266", or the payment app's name when there is no bank on the alert. */
  fun source(e: Evt): String? {
    val bank = shortBank(e.bankCode, e.bankName)
    val last4 = e.accountSuffix?.filter { it.isDigit() }?.takeLast(4)?.ifEmpty { null }
    if (bank != null) return if (last4 != null) "$bank ••$last4" else bank
    return APPS[e.appSource]
  }

  fun shortBank(code: String?, name: String?): String? {
    val c = code?.trim()?.uppercase().orEmpty()
    SHORT_BANKS[c]?.let { return it }
    val n = name?.trim().orEmpty()
    if (n.isNotEmpty()) {
      val cut =
          n.replace(Regex("(?i)\\s+(bank|of india|limited|ltd\\.?)\\b"), "").trim().ifEmpty { n }
      return cut.split(" ").first().take(14)
    }
    return if (c.isNotEmpty()) c.lowercase().replaceFirstChar { it.uppercase() }.take(14) else null
  }

  fun cleanName(raw: String?): String? {
    val n = raw?.replace(Regex("\\s+"), " ")?.trim().orEmpty()
    if (n.isEmpty()) return null
    return if (n.length > 28) n.take(27).trimEnd() + "…" else n
  }

  /** `Paid ₹1 · Union ••8266` / `Got ₹500 · Union ••8266`. */
  fun title(e: Evt, w: Words, hideAmounts: Boolean): String {
    val verb = if (e.direction == "in") w.got else w.paid
    val amount = if (hideAmounts) w.hidden else NotifyLogic.formatRupees(e.amountPaise)
    val src = source(e)
    return if (src != null) "$verb $amount · $src" else "$verb $amount"
  }

  /** `To BOSET · What was it for?` / `From … · …` / `What was it for?` */
  fun text(e: Evt, w: Words): String {
    val name = cleanName(e.counterparty)
    val prefix = if (name == null) "" else (if (e.direction == "in") w.from else w.to) + " " + name + " · "
    return prefix + w.ask
  }

  /** Lock-screen version: no names, no amounts. */
  fun publicTitle(w: Words): String = w.publicTitle

  /** "Paid ₹1 · BOSET" line on the Maya card. */
  fun cardLine(e: Evt, w: Words, hideAmounts: Boolean): String {
    val verb = if (e.direction == "in") w.got else w.paid
    val amount = if (hideAmounts) w.hidden else NotifyLogic.formatRupees(e.amountPaise)
    val name = cleanName(e.counterparty)
    return if (name != null) "$verb $amount · $name" else "$verb $amount"
  }

  fun summaryText(count: Int, template: String): String = template.replace("{n}", count.toString())

  // ---- dedupe ---------------------------------------------------------------------------------

  /** One thing we already asked about. [at] = when we asked (phone clock). */
  data class Seen(
      val eventKey: String,
      val ref: String?,
      val direction: String,
      val amountPaise: Long,
      val at: Long,
  )

  fun normRef(ref: String?): String? {
    val r = ref?.filter { it.isLetterOrDigit() }?.lowercase().orEmpty()
    return if (r.length >= 6) r else null
  }

  /**
   * The same payment seen again: same event key, or same reference, or (when a side has no reference)
   * same direction + amount within 3 minutes. Two payments with DIFFERENT references are never one.
   */
  fun isDuplicate(seen: List<Seen>, e: Evt, nowMs: Long): Boolean {
    val ref = normRef(e.reference)
    return seen.any { s ->
      when {
        s.eventKey == e.eventKey -> true
        ref != null && s.ref != null -> ref == s.ref
        else ->
            s.direction == e.direction &&
                s.amountPaise == e.amountPaise &&
                Math.abs(nowMs - s.at) <= DUP_WINDOW_MS
      }
    }
  }

  fun remember(seen: List<Seen>, e: Evt, nowMs: Long): List<Seen> {
    val kept = seen.filter { nowMs - it.at <= MAX_AGE_MS * 24 }
    return (kept + Seen(e.eventKey, normRef(e.reference), e.direction, e.amountPaise, nowMs)).takeLast(MAX_LEDGER)
  }

  fun encode(seen: List<Seen>): String {
    val a = JSONArray()
    for (s in seen)
        a.put(
            JSONObject()
                .put("k", s.eventKey)
                .put("r", s.ref ?: JSONObject.NULL)
                .put("d", s.direction)
                .put("a", s.amountPaise)
                .put("t", s.at))
    return a.toString()
  }

  fun decode(raw: String?): List<Seen> =
      try {
        val a = JSONArray(raw ?: "[]")
        (0 until a.length()).mapNotNull { i ->
          val o = a.optJSONObject(i) ?: return@mapNotNull null
          Seen(o.optString("k"), if (o.isNull("r")) null else o.optString("r"), o.optString("d"),
              o.optLong("a"), o.optLong("t"))
        }
      } catch (_: Exception) {
        emptyList()
      }

  /** The notification's ID: one per payment, stable, so an update replaces it. */
  fun notificationId(eventKey: String): Int = NotifyLogic.intId("qp:$eventKey")
}
