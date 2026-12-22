package com.moneybin

import com.moneybin.capture.DupGuard
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** One message under two event keys (re-posted alert, inbox re-read across midnight) must be queued once. */
class DupGuardTest {
  private val t0 = 1_800_000_000_000L

  private fun ev(
      source: String = "notification", pkg: String = "com.phonepe.app", ref: String? = null, amount: Long = 25000,
      name: String? = "Ravi", balance: Long? = null, txnAt: String? = null, header: String? = null,
  ) = JSONObject().apply {
    put("source", source); put("package_name", pkg); put("sender_header", header ?: JSONObject.NULL)
    put("direction", "out"); put("amount_paise", amount); put("reference", ref ?: JSONObject.NULL)
    put("counterparty_raw", name ?: JSONObject.NULL); put("balance_paise", balance ?: JSONObject.NULL)
    put("txn_at", txnAt ?: JSONObject.NULL)
  }

  private fun sig(e: JSONObject, at: Long) = DupGuard.signature(e, at)

  @Test fun repostedAlertWithinTwoMinutesIsOneMessage() {
    val recent = DupGuard.remember(emptyList(), sig(ev(), t0), t0)
    assertTrue(DupGuard.isRepeat(recent, sig(ev(), t0 + 30_000)))
    assertTrue(DupGuard.isRepeat(recent, sig(ev(), t0 + 119_000)))
  }

  @Test fun sameFieldsMinutesLaterWithNoAnchorIsAnotherPayment() {
    val recent = DupGuard.remember(emptyList(), sig(ev(), t0), t0)
    assertFalse(DupGuard.isRepeat(recent, sig(ev(), t0 + 5 * 60_000)))
  }

  @Test fun anAnchoredMessageIsTheSameWheneverItIsReread() {
    val sms = ev(source = "sms", pkg = "com.moneybin.sms", header = "AX-HDFCBK-S", balance = 1234500)
    val recent = DupGuard.remember(emptyList(), sig(sms, t0), t0)
    assertTrue(DupGuard.isRepeat(recent, sig(sms, t0 + 40_000))) // catch-up read right after midnight
    assertTrue(DupGuard.isRepeat(recent, sig(sms, t0 + 6 * 60 * 60_000)))
    // a second real payment of the same amount has another balance
    assertFalse(DupGuard.isRepeat(recent, sig(ev(source = "sms", pkg = "com.moneybin.sms", header = "AX-HDFCBK-S", balance = 1209500), t0 + 60_000)))
  }

  @Test fun sameReferenceIsTheSameMessageButAnotherReferenceIsNot() {
    val a = ev(ref = "603412345678")
    val recent = DupGuard.remember(emptyList(), sig(a, t0), t0)
    assertTrue(DupGuard.isRepeat(recent, sig(a, t0 + 3_600_000)))
    assertFalse(DupGuard.isRepeat(recent, sig(ev(ref = "603412345679"), t0 + 1000)))
  }

  @Test fun otherChannelsAreNeverRepeats() {
    val recent = DupGuard.remember(emptyList(), sig(ev(), t0), t0)
    assertFalse(DupGuard.isRepeat(recent, sig(ev(pkg = "com.google.android.apps.nbu.paisa.user"), t0 + 1000)))
    assertFalse(DupGuard.isRepeat(recent, sig(ev(source = "email", pkg = "com.google.android.gm"), t0 + 1000)))
    assertFalse(DupGuard.isRepeat(recent, sig(ev(amount = 25100), t0 + 1000)))
  }

  @Test fun roundTripAndBound() {
    var list = emptyList<DupGuard.Sig>()
    for (i in 0 until 300) list = DupGuard.remember(list, sig(ev(amount = 100L + i), t0 + i), t0 + i)
    assertTrue(list.size <= 150)
    assertEquals(list, DupGuard.decode(DupGuard.encode(list)))
    assertTrue(DupGuard.decode("not json").isEmpty())
    // old entries are forgotten
    val aged = DupGuard.remember(list, sig(ev(amount = 5), t0 + 2 * 86_400_000L), t0 + 2 * 86_400_000L)
    assertEquals(1, aged.size)
  }

  @Test fun parsesTheWireTime() {
    assertEquals(1_800_000_000_000L, DupGuard.parseIso("2027-01-15T08:00:00.000Z", 0))
    assertEquals(7L, DupGuard.parseIso("garbage", 7L))
  }
}
