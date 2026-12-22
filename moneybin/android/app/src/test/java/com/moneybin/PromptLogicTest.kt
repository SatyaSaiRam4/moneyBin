package com.moneybin

import com.moneybin.quickpay.PromptLogic
import com.moneybin.quickpay.PromptLogic.Evt
import com.moneybin.quickpay.PromptLogic.Skip
import com.moneybin.quickpay.PromptLogic.Words
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PromptLogicTest {
  private val now = 1_800_000_000_000L
  private val w = Words()

  private fun evt(
      key: String = "k1", dir: String = "in", status: String = "success", paise: Long = 100,
      name: String? = null, ref: String? = "603412345678", at: Long = now - 60_000, purpose: String? = null,
      bank: String? = "UNION", suffix: String? = "8266", app: String? = "bank", kind: String = "sms",
      person: String? = null,
  ) = Evt(key, dir, status, paise, name, ref, bank, bank?.let { "Union Bank of India" }, suffix, app, at, purpose,
      person, kind)

  // the three real formats of one Rs 1 credit (sanitised): Union SMS (reference, no name), Paytm and PhonePe alerts (name)
  private fun sms(key: String = "sms", at: Long = now - 60_000) = evt(key = key, at = at)
  private fun paytm(key: String = "paytm", at: Long = now - 60_000) =
      evt(key = key, ref = null, name = "Test Person Alpha", app = "paytm", kind = "notification", at = at)
  private fun phonepe(key: String = "pp", at: Long = now - 60_000) =
      evt(key = key, ref = null, name = "Test Person Alpha", bank = null, suffix = null, app = "phonepe",
          kind = "notification", at = at)

  @Test fun titleIsOneLineWithNoBody() {
    assertEquals("Got ₹1 · who sent it?", PromptLogic.title(evt(), w, false))
    assertEquals("Paid ₹200 · who was it?", PromptLogic.title(evt(dir = "out", paise = 20000), w, false))
    assertEquals("Got ₹500 · Munawar ✓", PromptLogic.namedTitle(evt(paise = 50000), w, false, "Munawar"))
  }

  @Test fun hiddenAmountsAreNeverShown() {
    assertEquals("Got ₹••• · who sent it?", PromptLogic.title(evt(paise = 50000), w, true))
  }

  @Test fun hiddenAmountsNeverShowTheNumber() {
    val t = PromptLogic.title(evt(paise = 123456), w, true)
    assertFalse(t.contains("1,234"))
    assertTrue(t.contains("₹•••"))
    assertFalse(PromptLogic.cardLine(evt(paise = 123456), w, true).contains("1,234"))
  }

  @Test fun lockScreenVersionHasNoNamesOrAmounts() {
    val p = PromptLogic.publicTitle(w)
    assertEquals("Payment noted", p)
    assertFalse(p.contains("₹"))
  }

  @Test fun namedPaymentsAskWhatItWasFor() {
    val w = PromptLogic.Words()
    assertEquals("Munawar paid ₹1 · what for?", PromptLogic.purposeTitle(evt(paise = 100, person = "Munawar"), w, false))
    assertEquals("Paid ₹200 to Ravi · what for?", PromptLogic.purposeTitle(evt(dir = "out", paise = 20000, name = "Ravi"), w, false))
  }

  @Test fun longNamesAreShortened() {
    assertTrue(PromptLogic.cleanName("A".repeat(60))!!.length <= 28)
    assertEquals("Sagar K", PromptLogic.cleanName("  Sagar   K "))
  }

  @Test fun onlyNamelessConfirmedPaymentsAreAsked() {
    val on = { e: Evt -> PromptLogic.skipReason(e, now, true) }
    assertEquals(Skip.NONE, on(evt()))
    assertEquals(Skip.NONE, on(evt(dir = "out")))
    assertEquals(Skip.NONE, on(evt(name = "BOSET"))) // a name came with the alert: still asked, "what for?"
    assertEquals(Skip.NONE, on(evt(person = "Munawar"))) // a name the user gave: asked what it was for
    assertEquals(Skip.DIRECTION, on(evt(dir = "unknown")))
    assertEquals(Skip.STATUS, on(evt(status = "failed")))
    assertEquals(Skip.STATUS, on(evt(status = "pending")))
    assertEquals(Skip.NO_KEY, on(evt(key = "")))
    assertEquals(Skip.HAS_PURPOSE, on(evt(purpose = "Food")))
    assertEquals(Skip.DISABLED, PromptLogic.skipReason(evt(), now, false))
  }

  @Test fun oldCatchUpEventsAreSilent() {
    assertEquals(Skip.STALE, PromptLogic.skipReason(evt(at = now - 61 * 60_000), now, true))
    assertEquals(Skip.NONE, PromptLogic.skipReason(evt(at = now - 59 * 60_000), now, true))
  }

  // ---- duplicates --------------------------------------------------------------------------------

  /** Feeds events in order through the ledger (round-tripping it like a process restart). Returns (posted, cancelled). */
  private fun run(vararg events: Evt, spacingMs: Long = 20_000): Pair<List<String>, List<String>> {
    var ledger = emptyList<PromptLogic.Seen>()
    val posted = mutableListOf<String>()
    val cancelled = mutableListOf<String>()
    var t = now
    for (e in events) {
      t += spacingMs
      val d = PromptLogic.decide(PromptLogic.decode(PromptLogic.encode(ledger)), e, t, true)
      ledger = d.seen
      when (d.action) {
        PromptLogic.Do.NOTIFY -> posted += e.eventKey
        PromptLogic.Do.REPLACE -> { cancelled += d.cancelKey!!; posted += e.eventKey }
        PromptLogic.Do.NOTHING -> {}
      }
    }
    return posted to cancelled
  }

  private fun orders(): List<List<Evt>> {
    val all = listOf(sms(), paytm(), phonepe())
    fun perms(l: List<Evt>): List<List<Evt>> =
        if (l.size <= 1) listOf(l) else l.flatMap { x -> perms(l - x).map { listOf(x) + it } }
    return perms(all)
  }

  @Test fun sameRupeeThreeWaysInEveryOrderLeavesNoNotificationBehind() {
    val os = orders()
    assertEquals(6, os.size)
    for (o in os) {
      val (posted, cancelled) = run(*o.toTypedArray())
      // exactly ONE notification is left standing: a nameless SMS first is swapped for the "what for?" line
      val live = posted - cancelled.toSet()
      assertEquals("${o.map { it.eventKey }}: $posted / $cancelled", 1, live.size)
      assertEquals(if (o.first().eventKey == "sms") 1 else 0, cancelled.size)
    }
  }

  @Test fun smsAndAlertMinutesApartStillOnePayment() {
    // the SMS comes 9 minutes after the Paytm alert (alert first: named, asked "what for?"; the SMS adds nothing)
    val (posted, cancelled) = run(paytm(at = now), sms(at = now + 9 * 60_000), spacingMs = 9 * 60_000)
    assertEquals(listOf("paytm"), posted)
    assertTrue(cancelled.isEmpty())
  }

  @Test fun lateNamelessSmsThenNamedPaytmAlertCancelsTheQuestion() {
    val (posted, cancelled) = run(sms(at = now), paytm(at = now + 4 * 60_000), spacingMs = 4 * 60_000)
    assertEquals(listOf("sms", "paytm"), posted) // "who was it?", then swapped for "what for?"
    assertEquals(listOf("sms"), cancelled)
  }

  @Test fun inboxCatchUpRereadOfTheSameSmsNeverNotifiesAgain() {
    val (posted, cancelled) = run(sms(), sms(), sms("sms", at = now - 60_000), spacingMs = 60_000)
    assertEquals(listOf("sms"), posted)
    assertTrue(cancelled.isEmpty())
  }

  @Test fun sameSmsUnderAnotherEventKeyWithTheSameReferenceIsTheSamePayment() {
    // another SMS app showed the same message: reference equal, any time apart
    val (posted, _) = run(sms("a"), evt(key = "b", app = "bank", kind = "notification"), spacingMs = 11 * 60_000)
    assertEquals(listOf("a"), posted)
  }

  @Test fun sameAmountTwiceWithDifferentReferencesIsTwoPayments() {
    val (posted, _) = run(sms("a"), evt(key = "b", ref = "603400000002"), spacingMs = 30_000)
    assertEquals(listOf("a", "b"), posted)
    // and their nameless app alerts, no reference, do not collapse them
    val (p2, _) = run(sms("a"), evt(key = "b", ref = "603400000002"),
        evt(key = "x", ref = null, app = "paytm", kind = "notification"),
        evt(key = "y", ref = null, app = "paytm", kind = "notification"), spacingMs = 30_000)
    assertEquals(listOf("a", "b"), p2) // x joins a, y joins b: nothing new
  }

  @Test fun twoSmsWithoutReferencesFromOneBankAreTwoPayments() {
    val (posted, _) = run(evt(key = "a", ref = null), evt(key = "b", ref = null), spacingMs = 30_000)
    assertEquals(listOf("a", "b"), posted)
  }

  @Test fun sameAmountOutsideTheWindowOrOnAnotherAccountIsAnotherPayment() {
    val (p1, _) = run(sms("a", at = now),
        evt(key = "b", ref = null, app = "paytm", kind = "notification", at = now + 16 * 60_000))
    assertEquals(listOf("a", "b"), p1)
    val (p2, _) = run(sms("a"), evt(key = "b", ref = null, suffix = "1111", app = "paytm", kind = "notification"))
    assertEquals(listOf("a", "b"), p2)
  }

  @Test fun aNameGivenOnThePhoneSilencesLaterSightings() {
    var ledger = PromptLogic.decide(emptyList(), sms(), now, true).seen
    ledger = PromptLogic.markNamed(ledger, "sms")
    val d = PromptLogic.decide(ledger, paytm(), now + 1000, true)
    assertEquals(PromptLogic.Do.NOTHING, d.action) // already named by the user: nothing to cancel, nothing to ask
    assertEquals(PromptLogic.Do.NOTHING, PromptLogic.decide(ledger, evt(key = "sms2", ref = "603412345678"), now + 2000, true).action)
  }

  @Test fun disabledOrOldPaymentsAreRememberedButNeverNotify() {
    val d = PromptLogic.decide(emptyList(), sms(at = now - 3 * 3_600_000), now, true)
    assertEquals(PromptLogic.Do.NOTHING, d.action)
    // the same old SMS re-read is still recognised
    assertEquals(PromptLogic.Do.NOTHING, PromptLogic.decide(d.seen, sms(at = now - 3 * 3_600_000), now + 5000, true).action)
    assertEquals(PromptLogic.Do.NOTHING, PromptLogic.decide(emptyList(), sms(), now, false).action)
  }

  @Test fun ledgerRoundTripAndBound() {
    var seen = emptyList<PromptLogic.Seen>()
    for (i in 0 until 100) seen = PromptLogic.decide(seen, evt(key = "k$i", ref = "ref$i" + "000000"), now + i, true).seen
    assertTrue(seen.size <= 80)
    assertEquals(seen, PromptLogic.decode(PromptLogic.encode(seen)))
    assertEquals(emptyList<PromptLogic.Seen>(), PromptLogic.decode("not json"))
  }

  @Test fun parsesAnEventJson() {
    val j = JSONObject("""{"event_key":"a","direction":"out","status":"success","amount_paise":100,
      "counterparty_raw":null,"reference":"R1","bank_code":"SBI","account_suffix":"1234","app_source":"bank",
      "source":"sms","person_name":"Ravi"}""")
    val e = Evt.from(j, now)
    assertEquals(null, e.counterparty)
    assertEquals("Ravi", e.personName)
    assertTrue(e.named)
    assertEquals("sms:bank", e.channel)
  }

  @Test fun summaryAndIds() {
    assertEquals("3 payments need a name", PromptLogic.summaryText(3, "{n} payments need a name"))
    assertEquals(PromptLogic.notificationId("a"), PromptLogic.notificationId("a"))
    assertNotEquals(PromptLogic.notificationId("a"), PromptLogic.notificationId("b"))
  }

  // ---- multi-source: bank SMS + e-mail alert + payment-app alert (+ bank-app / shared receipt) -----------------------
  private fun email(key: String = "mail", at: Long = now - 60_000, ref: String? = "603412345678", bank: String? = "UNION",
      suffix: String? = "8266", name: String? = null, paise: Long = 100) =
      evt(key = key, ref = ref, bank = bank, suffix = suffix, name = name, app = "bank", kind = "email", at = at, paise = paise)
  private fun bankApp(key: String = "yono", at: Long = now - 60_000, ref: String? = "603412345678") =
      evt(key = key, ref = ref, bank = null, suffix = null, app = "bank", kind = "notification", at = at)
  private fun receipt(key: String = "rcpt", at: Long = now - 60_000, ref: String? = "603412345678") =
      evt(key = key, ref = ref, bank = null, suffix = null, app = "phonepe", kind = "receipt", at = at, name = "Test Person Alpha")

  private fun <T> perms(l: List<T>): List<List<T>> =
      if (l.size <= 1) listOf(l) else l.flatMap { x -> perms(l - x).map { listOf(x) + it } }

  @Test fun smsEmailAndPhonePeWithTheSameReferenceAreOnePaymentInEverySixOrders() {
    val all = listOf(sms(), email(), evt(key = "pp", name = "Test Person Alpha", bank = null, suffix = null, app = "phonepe", kind = "notification"))
    val os = perms(all)
    assertEquals(6, os.size)
    for (o in os) {
      val (posted, cancelled) = run(*o.toTypedArray())
      assertEquals("${o.map { it.eventKey }}: $posted / $cancelled", 1, (posted - cancelled.toSet()).size)
    }
  }

  @Test fun fiveSourcesOneReferenceOnePaymentInAnyOrder() {
    val all = listOf(sms(), email(), bankApp(), receipt(), phonepe().copy(reference = "603412345678"))
    for (o in perms(all).filterIndexed { i, _ -> i % 7 == 0 }) {
      val (posted, cancelled) = run(*o.toTypedArray())
      assertEquals("${o.map { it.eventKey }}", 1, (posted - cancelled.toSet()).size)
    }
  }

  @Test fun emailOnlyIsOnePayment() {
    val (posted, _) = run(email(), email(), spacingMs = 60_000)
    assertEquals(listOf("mail"), posted)
  }

  @Test fun notificationOnlyIsOnePayment() {
    val (posted, _) = run(paytm(), paytm(), spacingMs = 60_000)
    assertEquals(listOf("paytm"), posted)
  }

  @Test fun twoTenRupeePaymentsWithDifferentReferencesStayTwo() {
    val (posted, cancelled) = run(email("a", ref = "603400000001", paise = 1000), email("b", ref = "603400000002", paise = 1000),
        evt(key = "c", paise = 1000, ref = "603400000001", app = "paytm", kind = "notification", name = "X Y"), spacingMs = 30_000)
    // c carries a's reference and a name: it replaces a's "who was it?" question; b stays its own payment
    assertEquals(listOf("b", "c"), posted - cancelled.toSet())
  }

  @Test fun noReferencesSameMinuteDifferentBanksAreTwoPayments() {
    val (posted, _) = run(sms("a", at = now).copy(reference = null),
        email("b", ref = null, bank = "ICICI", suffix = null, at = now), spacingMs = 10_000)
    assertEquals(listOf("a", "b"), posted)
    val (p2, _) = run(sms("a", at = now).copy(reference = null),
        email("b", ref = null, bank = "UNION", suffix = null, at = now), spacingMs = 10_000)
    assertEquals(listOf("a"), p2) // same bank, other channel, inside the window -> one payment
  }

  /** Like [run], but "now" is each event's own time (+10 s): events hours apart are all fresh when they arrive. */
  private fun runAt(vararg events: Evt): Pair<List<String>, List<String>> {
    var ledger = emptyList<PromptLogic.Seen>()
    val posted = mutableListOf<String>()
    val cancelled = mutableListOf<String>()
    for (e in events) {
      val d = PromptLogic.decide(PromptLogic.decode(PromptLogic.encode(ledger)), e, e.occurredAtMs + 10_000, true)
      ledger = d.seen
      when (d.action) {
        PromptLogic.Do.NOTIFY -> posted += e.eventKey
        PromptLogic.Do.REPLACE -> { cancelled += d.cancelKey!!; posted += e.eventKey }
        PromptLogic.Do.NOTHING -> {}
      }
    }
    return posted to cancelled
  }

  @Test fun emailHoursLaterMergesWithTheSameReferenceOrInTheSixHourEmailWindow() {
    val h = 40 * 60 * 1000L
    val (withRef, _) = runAt(sms("a", at = now), email("b", at = now + h))
    assertEquals(listOf("a"), withRef)
    // no references: an e-mail up to 6 h AFTER the bank SMS of the same bank is the same payment
    val (noRef, _) = runAt(sms("a", at = now).copy(reference = null), email("b", ref = null, at = now + h))
    assertEquals(listOf("a"), noRef)
    val five = 5 * 60 * 60 * 1000L
    assertEquals(listOf("a"), runAt(sms("a", at = now).copy(reference = null), email("b", ref = null, at = now + five)).first)
  }

  @Test fun theSixHourEmailWindowIsNarrow() {
    val seven = 7 * 60 * 60 * 1000L
    val noRef = sms("a", at = now).copy(reference = null)
    // too late
    assertEquals(listOf("a", "b"), runAt(noRef, email("b", ref = null, at = now + seven)).first)
    // e-mail BEFORE the sms by hours: not merged (the long window is for a LATE e-mail only)
    val h = 40 * 60 * 1000L
    assertEquals(listOf("b", "a"), runAt(email("b", ref = null, at = now + h), sms("a", at = now + 2 * h).copy(reference = null)).first)
    // another bank, or no bank evidence at all: never guessed
    assertEquals(listOf("a", "b"), runAt(noRef, email("b", ref = null, bank = "ICICI", suffix = null, at = now + h)).first)
    assertEquals(listOf("a", "b"), runAt(noRef, email("b", ref = null, bank = null, suffix = null, at = now + h)).first)
    // a different reference is never merged, however close
    assertEquals(listOf("a", "b"), runAt(sms("a", at = now), email("b", ref = "603499999999", at = now + h)).first)
  }

  @Test fun offlineResendOfTheSameEventsIsHarmless() {
    // a queue that was uploaded late and re-sent after a restart: same keys, any number of times
    val (posted, _) = run(sms(), email(), sms(), email(), sms(), spacingMs = 5_000)
    assertEquals(1, posted.size)
  }
}
