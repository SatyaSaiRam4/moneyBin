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
      key: String = "k1", dir: String = "out", status: String = "success", paise: Long = 100,
      name: String? = "BOSET", ref: String? = "634812345678", at: Long = now - 60_000, purpose: String? = null,
      bank: String? = "UNION", suffix: String? = "8266", app: String? = "bank",
  ) = Evt(key, dir, status, paise, name, ref, bank, bank?.let { "Union Bank of India" }, suffix, app, at, purpose)

  @Test fun titleAndTextOut() {
    assertEquals("Paid ₹1 · Union ••8266", PromptLogic.title(evt(), w, false))
    assertEquals("To BOSET · What was it for?", PromptLogic.text(evt(), w))
  }

  @Test fun titleAndTextIn() {
    val e = evt(dir = "in", paise = 50000)
    assertEquals("Got ₹500 · Union ••8266", PromptLogic.title(e, w, false))
    assertEquals("From BOSET · What was it for?", PromptLogic.text(e, w))
  }

  @Test fun noNameAndAppSource() {
    assertEquals("What was it for?", PromptLogic.text(evt(name = null), w))
    assertEquals("Paid ₹250 · PhonePe", PromptLogic.title(evt(paise = 25000, bank = null, suffix = null, app = "phonepe"), w, false))
    assertEquals("Paid ₹250", PromptLogic.title(evt(paise = 25000, bank = null, suffix = null, app = "other"), w, false))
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
    assertFalse(p.contains("BOSET") || p.contains("₹"))
  }

  @Test fun longNamesAreShortened() {
    assertTrue(PromptLogic.cleanName("A".repeat(60))!!.length <= 28)
    assertEquals("Sagar K", PromptLogic.cleanName("  Sagar   K "))
  }

  @Test fun whoIsAsked() {
    val on = { e: Evt -> PromptLogic.skipReason(e, now, true) }
    assertEquals(Skip.NONE, on(evt()))
    assertEquals(Skip.NONE, on(evt(dir = "in")))
    assertEquals(Skip.DIRECTION, on(evt(dir = "unknown")))
    assertEquals(Skip.STATUS, on(evt(status = "failed")))
    assertEquals(Skip.STATUS, on(evt(status = "pending")))
    assertEquals(Skip.NO_KEY, on(evt(key = "")))
    assertEquals(Skip.HAS_PURPOSE, on(evt(purpose = "Food")))
    assertEquals(Skip.DISABLED, PromptLogic.skipReason(evt(), now, false))
    assertEquals(Skip.HAS_PURPOSE, PromptLogic.skipReason(evt(), now, true, rule = true))
  }

  @Test fun oldCatchUpEventsAreSilent() {
    assertEquals(Skip.STALE, PromptLogic.skipReason(evt(at = now - 61 * 60_000), now, true))
    assertEquals(Skip.NONE, PromptLogic.skipReason(evt(at = now - 59 * 60_000), now, true))
  }

  @Test fun sameReferenceOrKeyIsOnePayment() {
    val seen = PromptLogic.remember(emptyList(), evt(), now)
    assertTrue(PromptLogic.isDuplicate(seen, evt(), now + 10_000)) // same key
    assertTrue(PromptLogic.isDuplicate(seen, evt(key = "k2"), now + 10 * 60_000)) // same reference, later
    assertFalse(PromptLogic.isDuplicate(seen, evt(key = "k2", ref = "999999999999"), now + 1000)) // different ref
  }

  @Test fun smsPlusPhonePeAlertWithinThreeMinutes() {
    val seen = PromptLogic.remember(emptyList(), evt(), now)
    val pp = evt(key = "pp", ref = null, bank = null, suffix = null, app = "phonepe")
    assertTrue(PromptLogic.isDuplicate(seen, pp, now + 2 * 60_000))
    assertFalse(PromptLogic.isDuplicate(seen, pp, now + 4 * 60_000))
    assertFalse(PromptLogic.isDuplicate(seen, evt(key = "pp", ref = null, paise = 200), now + 1000))
    assertFalse(PromptLogic.isDuplicate(seen, evt(key = "pp", ref = null, dir = "in"), now + 1000))
  }

  @Test fun ledgerRoundTripAndBound() {
    var seen = emptyList<PromptLogic.Seen>()
    for (i in 0 until 100) seen = PromptLogic.remember(seen, evt(key = "k$i", ref = "ref$i" + "000000"), now + i)
    assertTrue(seen.size <= 60)
    assertEquals(seen, PromptLogic.decode(PromptLogic.encode(seen)))
    assertEquals(emptyList<PromptLogic.Seen>(), PromptLogic.decode("not json"))
  }

  @Test fun parsesAnEventJson() {
    val j = JSONObject("""{"event_key":"a","direction":"out","status":"success","amount_paise":100,
      "counterparty_raw":null,"reference":"R1","bank_code":"SBI","account_suffix":"1234","app_source":"bank"}""")
    val e = Evt.from(j, now)
    assertEquals(null, e.counterparty)
    assertEquals("Paid ₹1 · SBI ••1234", PromptLogic.title(e, w, false))
  }

  @Test fun summaryAndIds() {
    assertEquals("3 payments to sort", PromptLogic.summaryText(3, "{n} payments to sort"))
    assertEquals(PromptLogic.notificationId("a"), PromptLogic.notificationId("a"))
    assertNotEquals(PromptLogic.notificationId("a"), PromptLogic.notificationId("b"))
  }
}
