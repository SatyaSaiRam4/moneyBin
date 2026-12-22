package com.moneybin.quickpay

import com.moneybin.notify.NotifyLogic
import org.json.JSONArray
import org.json.JSONObject

/**
 * Pure rules for the "who was it?" notification (unit-tested, no Android types):
 * - a payment that already has a NAME (printed on the alert, or given by the user) gets NO notification;
 * - a nameless payment gets ONE one-line notification, even when the same payment is seen through several
 *   channels (bank SMS + PhonePe / Paytm alert + inbox re-read), in any order, across restarts (the ledger);
 * - a later source that brings the name cancels the nameless notification.
 */
object PromptLogic {
  const val MAX_AGE_MS = 60L * 60 * 1000
  const val DUP_WINDOW_MS = 15L * 60 * 1000
  const val EMAIL_LATE_MS = 6L * 60 * 60 * 1000
  const val LEDGER_KEEP_MS = 24L * 60 * 60 * 1000
  private const val MAX_LEDGER = 80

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
      val personName: String? = null,
      val sourceKind: String? = null,
  ) {
    /** The payment already says who it was with: printed on the alert, or given by the user on the phone. */
    val named: Boolean get() = !counterparty.isNullOrBlank() || !personName.isNullOrBlank()

    /** Where this sighting came from: "sms:bank", "notification:paytm"... Two sightings of one channel are two payments. */
    val channel: String get() = "${sourceKind.orEmpty()}:${appSource.orEmpty()}"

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
              personName = str(j, "person_name"),
              sourceKind = str(j, "source"),
          )

      private fun str(j: JSONObject, k: String): String? =
          if (j.isNull(k)) null else j.optString(k).trim().ifEmpty { null }
    }
  }

  enum class Skip { NONE, DIRECTION, STATUS, NO_KEY, STALE, HAS_PURPOSE, HAS_NAME, DISABLED }

  /**
   * Should this payment be asked about ("who was it?")? Only confirmed money in/out (never `unknown`/unsure, failed or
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
      val askIn: String = "who sent it?",
      val askOut: String = "who was it?",
      val askPurpose: String = "what for?",
      val nameIn: String = "{name} paid {amount}",
      val nameOut: String = "Paid {amount} to {name}",
      val publicTitle: String = "Payment noted",
      val hidden: String = "₹•••",
      val askPerson: String = "Is it {name}?",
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

  /** ONE line, no body: `Got ₹500 · who sent it?` / `Paid ₹200 · who was it?` (amount hidden by the privacy switch). */
  fun title(e: Evt, w: Words, hideAmounts: Boolean): String {
    val verb = if (e.direction == "in") w.got else w.paid
    val amount = if (hideAmounts) w.hidden else NotifyLogic.formatRupees(e.amountPaise)
    return "$verb $amount · ${if (e.direction == "in") w.askIn else w.askOut}"
  }

  /** A payment that already has a name: `Munawar paid ₹1 · what for?` / `Paid ₹200 to Ravi · what for?`. */
  fun purposeTitle(e: Evt, w: Words, hideAmounts: Boolean): String {
    val amount = if (hideAmounts) w.hidden else NotifyLogic.formatRupees(e.amountPaise)
    val who = cleanName(e.personName ?: e.counterparty) ?: ""
    val head = (if (e.direction == "in") w.nameIn else w.nameOut).replace("{name}", who).replace("{amount}", amount)
    return "$head · ${w.askPurpose}"
  }

  /**
   * The alert printed a name that is only SIMILAR to one of the user's people ("BOSETTI GANGADHAR" vs "Gangadhar"):
   * `Is it Gangadhar? · Got ₹1` (one line; the Maya card asks the same with Yes / No).
   */
  fun askPersonTitle(e: Evt, w: Words, hideAmounts: Boolean, candidate: String): String {
    val verb = if (e.direction == "in") w.got else w.paid
    val amount = if (hideAmounts) w.hidden else NotifyLogic.formatRupees(e.amountPaise)
    return "${w.askPerson.replace("{name}", cleanName(candidate) ?: candidate)} · $verb $amount"
  }

  /** The confirmation line after a name: `Got ₹500 · Munawar ✓` (also one line). */
  fun namedTitle(e: Evt, w: Words, hideAmounts: Boolean, name: String): String {
    val verb = if (e.direction == "in") w.got else w.paid
    val amount = if (hideAmounts) w.hidden else NotifyLogic.formatRupees(e.amountPaise)
    return "$verb $amount · ${cleanName(name) ?: name} ✓"
  }

  /** What the notification does once a name is saved (pure, unit-tested). */
  enum class AfterName { CONFIRM_BOTH, ASK_PURPOSE, CONFIRM_NAME }

  /** Name + purpose said together: one confirmation line; name only: the SAME notification asks "what for?". */
  fun afterName(purpose: String?, askPurpose: Boolean): AfterName =
      when {
        !purpose.isNullOrBlank() -> AfterName.CONFIRM_BOTH
        askPurpose -> AfterName.ASK_PURPOSE
        else -> AfterName.CONFIRM_NAME
      }

  /** The same payment, now with the name the user gave (so [purposeTitle] / [Evt.named] see it). */
  fun withName(e: Evt, name: String?): Evt =
      if (name.isNullOrBlank() || e.named) e else e.copy(personName = name)

  /** `Got ₹500 · Munawar · books ✓` */
  fun namedNoteTitle(e: Evt, w: Words, hideAmounts: Boolean, name: String, purpose: String): String =
      namedTitle(e, w, hideAmounts, (cleanName(name) ?: name) + " · " + (cleanName(purpose) ?: purpose))

  /** Lock-screen version: no names, no amounts. */
  fun publicTitle(w: Words): String = w.publicTitle

  /** "Paid ₹1" line on the Maya card (the name is what is being asked for, so it is never shown here). */
  fun cardLine(e: Evt, w: Words, hideAmounts: Boolean): String {
    val verb = if (e.direction == "in") w.got else w.paid
    val amount = if (hideAmounts) w.hidden else NotifyLogic.formatRupees(e.amountPaise)
    return "$verb $amount"
  }

  fun summaryText(count: Int, template: String): String = template.replace("{n}", count.toString())

  // ---- dedupe: one payment seen through several channels --------------------------------------

  /**
   * One PAYMENT the phone has seen (maybe through several sightings). [keys] = every event key seen for it,
   * [refs] = its UPI / bank reference(s), [account] = "bank:suffix" when known, [channels] = where it was seen,
   * [named] = a name is known (printed or given), [notified] = a nameless notification was posted for [key].
   */
  data class Seen(
      val key: String,
      val keys: Set<String>,
      val refs: Set<String>,
      val direction: String,
      val amountPaise: Long,
      val occurredAtMs: Long,
      val account: String?,
      val channels: Set<String>,
      val named: Boolean,
      val notified: Boolean,
      val at: Long,
      /** Bank codes seen for this payment (any source); two different banks are never one payment. */
      val banks: Set<String> = emptySet(),
  )

  fun normRef(ref: String?): String? {
    val r = ref?.filter { it.isLetterOrDigit() }?.lowercase().orEmpty()
    return if (r.length >= 6) r else null
  }

  private fun bankOf(e: Evt): String? = e.bankCode?.trim()?.lowercase()?.ifEmpty { null }

  private fun accountOf(e: Evt): String? {
    val last4 = e.accountSuffix?.filter { it.isDigit() }?.takeLast(4)?.ifEmpty { null } ?: return null
    return "${e.bankCode?.trim()?.lowercase().orEmpty()}:$last4"
  }

  /**
   * Is [e] another sighting of [s]? Same direction and amount, and
   *  - the same event key: yes (re-read / re-posted);
   *  - references on both sides: equal = yes, different = NEVER (two payments, e.g. a Rs 1 test sent twice);
   *  - otherwise (a side has no reference): within [DUP_WINDOW_MS], not two bank accounts that differ, and
   *    seen through a channel this payment has not been seen through yet (two SMS from one bank with no
   *    reference are two payments).
   */
  fun matches(s: Seen, e: Evt): Boolean {
    if (e.eventKey in s.keys) return true
    if (s.direction != e.direction || s.amountPaise != e.amountPaise) return false
    val ref = normRef(e.reference)
    if (ref != null && s.refs.isNotEmpty()) return ref in s.refs
    val acc = accountOf(e)
    if (acc != null && s.account != null && acc != s.account) return false
    // an e-mail / receipt may name the bank without an account number: different banks are never one payment
    val bank = bankOf(e)
    if (bank != null && s.banks.isNotEmpty() && bank !in s.banks) return false
    if (e.channel in s.channels) return false
    val gap = Math.abs(e.occurredAtMs - s.occurredAtMs)
    return gap <= DUP_WINDOW_MS || emailLate(s, e)
  }

  /**
   * The one longer window: a bank e-mail alert up to [EMAIL_LATE_MS] AFTER the bank SMS of the same payment, only with
   * positive bank / account evidence, and only when no e-mail has been seen for it yet.
   */
  fun emailLate(s: Seen, e: Evt): Boolean {
    if (e.sourceKind != "email") return false
    if (s.channels.none { it.startsWith("sms:") } || s.channels.any { it.startsWith("email:") }) return false
    val after = e.occurredAtMs - s.occurredAtMs
    if (after < 0 || after > EMAIL_LATE_MS) return false
    val acc = accountOf(e)
    val bank = bankOf(e)
    return (acc != null && acc == s.account) || (bank != null && bank in s.banks)
  }

  /** REPLACE = a later source brought the name: swap the "who was it?" question for the "what for?" one. */
  enum class Do { NOTIFY, NOTHING, REPLACE }

  /** What to do with one captured event, and the new ledger. [cancelKey] = the notification to withdraw. */
  data class Decision(val action: Do, val seen: List<Seen>, val cancelKey: String? = null)

  /**
   * The single entry point for the notification layer. Records every sighting (also those that never notify:
   * named payments, old catch-up ones) so a LATER sighting of the same payment is recognised in any order.
   */
  fun decide(seen: List<Seen>, e: Evt, nowMs: Long, enabled: Boolean, rule: Boolean = false): Decision {
    val kept = seen.filter { nowMs - it.at <= LEDGER_KEEP_MS }
    val hits = kept.filter { matches(it, e) }
    val hit = hits.minByOrNull { Math.abs(e.occurredAtMs - it.occurredAtMs) }
    if (hit != null) {
      val nowNamed = hit.named || e.named
      val merged =
          hit.copy(
              keys = hit.keys + e.eventKey,
              refs = hit.refs + listOfNotNull(normRef(e.reference)),
              account = hit.account ?: accountOf(e),
              channels = hit.channels + e.channel,
              banks = hit.banks + listOfNotNull(bankOf(e)),
              named = nowNamed,
              notified = hit.notified)
      val list = kept.map { if (it.key == hit.key) merged else it }
      val replace = hit.notified && !hit.named && e.named
      return Decision(if (replace) Do.REPLACE else Do.NOTHING, list.takeLast(MAX_LEDGER), if (replace) hit.key else null)
    }
    val reason = skipReason(e, nowMs, enabled, rule)
    val notify = reason == Skip.NONE
    val entry =
        Seen(
            key = e.eventKey,
            keys = setOf(e.eventKey),
            refs = listOfNotNull(normRef(e.reference)).toSet(),
            direction = e.direction,
            amountPaise = e.amountPaise,
            occurredAtMs = e.occurredAtMs,
            account = accountOf(e),
            channels = setOf(e.channel),
            banks = listOfNotNull(bankOf(e)).toSet(),
            named = e.named,
            notified = notify,
            at = nowMs)
    // only real money in/out is worth remembering (unsure / failed events never notify and never match)
    val remember = e.eventKey.isNotBlank() && (e.direction == "in" || e.direction == "out") && e.status == "success"
    val list = if (remember) (kept + entry).takeLast(MAX_LEDGER) else kept
    return Decision(if (notify) Do.NOTIFY else Do.NOTHING, list)
  }

  /** The user (or Maya) gave the payment a name: later sightings of it must stay quiet. */
  fun markNamed(seen: List<Seen>, key: String): List<Seen> =
      seen.map { if (key in it.keys) it.copy(named = true, notified = false) else it }

  fun encode(seen: List<Seen>): String {
    val a = JSONArray()
    for (s in seen)
        a.put(
            JSONObject()
                .put("k", s.key)
                .put("ks", JSONArray(s.keys.toList()))
                .put("rs", JSONArray(s.refs.toList()))
                .put("d", s.direction)
                .put("a", s.amountPaise)
                .put("o", s.occurredAtMs)
                .put("ac", s.account ?: JSONObject.NULL)
                .put("ch", JSONArray(s.channels.toList()))
                .put("bk", JSONArray(s.banks.toList()))
                .put("n", s.named)
                .put("nt", s.notified)
                .put("t", s.at))
    return a.toString()
  }

  private fun strings(a: JSONArray?): Set<String> =
      if (a == null) emptySet() else (0 until a.length()).map { a.optString(it) }.toSet()

  fun decode(raw: String?): List<Seen> =
      try {
        val a = JSONArray(raw ?: "[]")
        (0 until a.length()).mapNotNull { i ->
          val o = a.optJSONObject(i) ?: return@mapNotNull null
          // an entry written by an older build (no "ks") is ignored: it is at most a day old
          if (!o.has("ks")) return@mapNotNull null
          Seen(
              key = o.optString("k"),
              keys = strings(o.optJSONArray("ks")),
              refs = strings(o.optJSONArray("rs")),
              direction = o.optString("d"),
              amountPaise = o.optLong("a"),
              occurredAtMs = o.optLong("o"),
              account = if (o.isNull("ac")) null else o.optString("ac"),
              channels = strings(o.optJSONArray("ch")),
              banks = strings(o.optJSONArray("bk")),
              named = o.optBoolean("n"),
              notified = o.optBoolean("nt"),
              at = o.optLong("t"))
        }
      } catch (_: Exception) {
        emptyList()
      }

  /** The notification's ID: one per payment, stable, so an update replaces it. */
  fun notificationId(eventKey: String): Int = NotifyLogic.intId("qp:$eventKey")
}
