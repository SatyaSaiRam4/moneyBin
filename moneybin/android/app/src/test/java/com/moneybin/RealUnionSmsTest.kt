package com.moneybin

import com.moneybin.capture.CaptureEngine
import org.junit.Assert.assertTrue
import org.junit.Test

/** The real Union Bank SMS that was missed on 14 Dec 2026 (Google Messages, sender JX-UNIONB-S). */
class RealUnionSmsTest {
  @Test
  fun realUnionBankCreditIsCaptured() {
    val body =
        "A/c *8266 Credited for Rs:1.00 on 14-12-2026 16:16:09 by Mob Bk ref no 671456989325 Avl Bal Rs:1412.53.Never Share OTP/PIN/CVV-Union Bank of India"
    val out =
        CaptureEngine.processSms("com.google.android.apps.messaging", "JX-UNIONB-S", 1797245181323L, "test") {
          listOf(body to 1797245181323L)
        }
    assertTrue(out.single() is CaptureEngine.Outcome.Captured)
  }

  @Test
  fun directSmsAndNotificationGiveTheSameEventKey() {
    val body =
        "A/c *8266 Credited for Rs:1.00 on 14-12-2026 16:16:09 by Mob Bk ref no 671456989325 Avl Bal Rs:1412.53.Never Share OTP/PIN/CVV-Union Bank of India"
    fun key(pkg: String) =
        (CaptureEngine.processSms(pkg, "JX-UNIONB-S", 1797245181323L, "t") { listOf(body to 1797245181323L) }
                .single() as CaptureEngine.Outcome.Captured)
            .event
            .eventKey
    // The same SMS seen by the SMS receiver and by the Google Messages notification is queued once.
    org.junit.Assert.assertEquals(key("com.google.android.apps.messaging"), key(com.moneybin.capture.SmsReceiver.PSEUDO_PACKAGE))
  }

  @Test
  fun redactedNotificationIsNotCaptured() {
    // What Android 15+ shows a notification reader for an SMS that mentions OTP.
    val out =
        CaptureEngine.processSms("com.google.android.apps.messaging", "Messages", 1L, "t") {
          listOf("Sensitive notification content hidden" to 1L)
        }
    assertTrue(out.single() is CaptureEngine.Outcome.IgnoredPersonal)
  }
}

/** Union Bank UPI debit alerts seen on a real phone, 19 Dec 2026 (numbers changed): "Dr", "MB", "Fv.". */
class UnionDebitFormatTest {
  private fun parse(body: String) =
      CaptureEngine.processSms("com.google.android.apps.messaging", "JD-UNIONB-S", 1797700000000L, "t") {
        listOf(body to 1797700000000L)
      }.single()

  @Test
  fun unionUpiDebitWithDrAndFv() {
    val o = parse("Union Bank of India A/c*8266 Dr Rs1.00 on 19-12-26 22:30 by MB 211300396280 Fv.BOSET, Bal Rs496.92 Not U?Call 18002333/SMS BLOCK 8266 to 8879635472")
    val f = (o as CaptureEngine.Outcome.Captured).event.fields
    org.junit.Assert.assertEquals(100L, f.amountPaise)
    org.junit.Assert.assertEquals("out", f.direction)
    org.junit.Assert.assertEquals("8266", f.accountSuffix)
    org.junit.Assert.assertEquals("211300396280", f.reference)
    org.junit.Assert.assertEquals("BOSET", f.counterparty)
    org.junit.Assert.assertEquals(49692L, f.balancePaise)
  }

  @Test
  fun googleAutopayDebit() {
    val o = parse("Dear Customer, Your account has  been successfully debited with Rs.4.00 on 19/12/2026 towards Google UPI AutoPay-Union Bank of India")
    val f = (o as CaptureEngine.Outcome.Captured).event.fields
    org.junit.Assert.assertEquals(400L, f.amountPaise)
    org.junit.Assert.assertEquals("out", f.direction)
    org.junit.Assert.assertEquals("Google", f.counterparty)
  }

  @Test
  fun mandateNoticesAreNotPayments() {
    val a = parse("Dear Customer, UPI AutoPay Mandate is successfully Revoked towards Google for Rs.59.00-Union Bank of India")
    val b = parse("Dear Customer,UPI AutoPay Mandate with ASPRESENTED is successfully created towards Google from 19/12/2026 to 31/12/2036 for Rs.59.00-Union Bank of India")
    assertTrue(a !is CaptureEngine.Outcome.Captured)
    assertTrue(b !is CaptureEngine.Outcome.Captured)
  }
}
