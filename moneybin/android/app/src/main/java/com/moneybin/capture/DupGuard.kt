package com.moneybin.capture

import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import org.json.JSONArray
import org.json.JSONObject

/**
 * Phone-side guard against ONE message reaching the server twice under two different event keys.
 *
 * The event key hashes the message text + the India calendar day (SMS) or the notification's post time (app alerts),
 * so a message that is re-read or re-posted a moment later (SMS inbox catch-up across midnight, a payment app
 * updating its notification, a mail app re-showing a mail) can get a NEW key. The server treats "same channel twice,
 * no reference" as two payments, so the repeat must be dropped here, before it is queued.
 *
 * Two sightings are one message when their parsed FIELDS are equal (channel, package, sender, direction, amount,
 * reference, counterparty, bank, account, balance, message time) and either
 *  - the message carries an anchor that no second real payment would share (a reference, an after-payment balance or
 *    a time printed in it): any time within [KEEP_MS]; or
 *  - it carries none: within [NO_ANCHOR_WINDOW_MS] (a re-post, not a second payment).
 * Only fields are compared; message text is never stored. Pure, unit-tested.
 */
object DupGuard {
  const val NO_ANCHOR_WINDOW_MS = 2L * 60 * 1000
  const val KEEP_MS = 24L * 60 * 60 * 1000
  private const val MAX = 150

  data class Sig(val fp: String, val at: Long, val anchored: Boolean)

  private fun s(j: JSONObject, k: String): String = if (j.isNull(k)) "" else j.optString(k).trim().lowercase()

  fun signature(ev: JSONObject, occurredMs: Long): Sig {
    val ref = s(ev, "reference").filter { it.isLetterOrDigit() }
    val balance = if (ev.isNull("balance_paise")) "" else ev.optLong("balance_paise").toString()
    val txnAt = s(ev, "txn_at")
    val fp =
        listOf(
                s(ev, "source"), s(ev, "package_name"), s(ev, "sender_header"), s(ev, "direction"),
                if (ev.isNull("amount_paise")) "" else ev.optLong("amount_paise").toString(), ref, s(ev, "counterparty_raw"),
                s(ev, "upi_id"), s(ev, "bank_code"), s(ev, "account_suffix"), balance, txnAt)
            .joinToString("|")
    return Sig(fp, occurredMs, ref.length >= 6 || balance.isNotEmpty() || txnAt.isNotEmpty())
  }

  fun isRepeat(recent: List<Sig>, sig: Sig): Boolean =
      recent.any {
        it.fp == sig.fp &&
            (if (sig.anchored) Math.abs(sig.at - it.at) <= KEEP_MS else Math.abs(sig.at - it.at) <= NO_ANCHOR_WINDOW_MS)
      }

  fun remember(recent: List<Sig>, sig: Sig, nowMs: Long): List<Sig> =
      (recent.filter { nowMs - it.at <= KEEP_MS || it.at > nowMs } + sig).takeLast(MAX)

  fun parseIso(iso: String?, fallback: Long): Long =
      try {
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            .apply { timeZone = TimeZone.getTimeZone("UTC") }
            .parse(iso ?: "")?.time ?: fallback
      } catch (_: Exception) {
        fallback
      }

  fun encode(list: List<Sig>): String {
    val a = JSONArray()
    for (x in list) a.put(JSONObject().put("f", x.fp).put("t", x.at).put("a", x.anchored))
    return a.toString()
  }

  fun decode(raw: String?): List<Sig> =
      try {
        val a = JSONArray(raw ?: "[]")
        (0 until a.length()).mapNotNull {
          val o = a.optJSONObject(it) ?: return@mapNotNull null
          Sig(o.optString("f"), o.optLong("t"), o.optBoolean("a"))
        }
      } catch (_: Exception) {
        emptyList()
      }
}
