package com.moneybin

import com.moneybin.capture.CaptureEngine
import com.moneybin.capture.CaptureSources
import com.moneybin.capture.OtpClassifier
import com.moneybin.capture.SmsSenders
import com.moneybin.capture.TxnDate
import com.moneybin.capture.TxnParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Sender gate, OTP classifier, amount variants and source table. All fixtures are synthetic. */
class CaptureUnitsTest {

  @Test
  fun commercialHeaders() {
    for (h in listOf("AD-UNIONB", "JM-UBOIIN", "VM-SBIUPI", "AX-HDFCBK-S", "JD-UNIONB-T", "UNIONB", "HDFCBK", "56161", "Union Bank of India", "HDFC Bank"))
        assertTrue(h, SmsSenders.isCommercialHeader(h))
  }

  @Test
  fun personalSenders() {
    for (h in listOf("Amma", "Ravi Kumar", "+919876543210", "9876543210", "+91 98765 43210", "RAMESH", "Jo-Anne", "", null, "Dad (Office)", "Ad-Unionb"))
        assertFalse("$h", SmsSenders.isCommercialHeader(h))
  }

  @Test
  fun bankForHeader() {
    assertEquals("UNION", SmsSenders.bankForHeader("AD-UNIONB")?.code)
    assertEquals("UNION", SmsSenders.bankForHeader("JM-UBOIIN")?.code)
    assertEquals("SBI", SmsSenders.bankForHeader("VM-SBIUPI")?.code)
    assertEquals("HDFC", SmsSenders.bankForHeader("AX-HDFCBK-S")?.code)
    assertEquals("ICICI", SmsSenders.bankForHeader("JD-ICICIT")?.code)
    assertEquals("UNION", SmsSenders.bankForHeader("Union Bank of India")?.code)
    assertNull(SmsSenders.bankForHeader("AD-AMAZON"))
    assertEquals("UNIONB", SmsSenders.core("JD-UNIONB-T"))
  }

  @Test
  fun personalBodyIsNeverRead() {
    var read = false
    val out = CaptureEngine.processSms("com.google.android.apps.messaging", "Amma", 0L, null) {
      read = true
      listOf("Rs 500 credited to your a/c XX1234" to 0L)
    }
    assertFalse(read)
    assertEquals(listOf(CaptureEngine.Outcome.IgnoredPersonal), out)
  }

  @Test
  fun otpClassifier() {
    val otp =
        listOf(
            "123456 is your OTP for payment of Rs 500",
            "OTP for txn of Rs 500 is 482913",
            "Use code 1234 to log in",
            "Your verification code is 9988",
            "482913 is the One Time Password for your transaction",
            "Enter UPI PIN to pay Rs 100 to Rahul",
            "Never share OTP 482913 with anyone. It is for txn of Rs 500",
        )
    for (t in otp) assertTrue(t, OtpClassifier.isOtp(t))
    val footers =
        listOf(
            "A/c *8266 Credited for Rs:1.00 on 14-12-2026. Avl Bal Rs:1234.56.Never Share OTP/PIN/CVV-Union Bank of India",
            "Rs 500 debited from A/c XX1234. Do not share your OTP with anyone",
            "Rs 500 debited from A/c XX1234. Not you? Call 18001234",
            "Rs 500 debited from A/c XX1234. If not done by you, SMS BLOCK to 9999",
            "Rs 10 paid to chai@ybl. Never share your CVV.",
            "Rs 10 paid to chai@ybl. Bank never asks for your PIN or OTP.",
        )
    for (t in footers) assertFalse(t, OtpClassifier.isOtp(t))
    assertFalse(OtpClassifier.stripFooters(footers[0]).contains("OTP"))
  }

  @Test
  fun amountVariants() {
    val cases =
        mapOf(
            "Rs:1.00 credited" to 100L,
            "Rs.1.00/- credited" to 100L,
            "INR1.00 credited" to 100L,
            "INR 500.00 credited" to 50000L,
            "Rs 1,00,000.00 credited" to 10000000L,
            "₹1,23,456.78 credited" to 12345678L,
            "Rs.500 credited" to 50000L,
            "Rs500 credited" to 50000L,
            "Avl Bal Rs:1234.56. Credited Rs 25" to 2500L,
        )
    for ((t, want) in cases) assertEquals(t, want, TxnParser.parseAmount(t))
    assertNull(TxnParser.parseAmount("Avl Bal Rs 500.00"))
    assertNull(TxnParser.parseAmount("Rs 10.505 paid"))
    assertNull(TxnParser.parseAmount("MRS 500"))
  }

  @Test
  fun dates() {
    assertEquals(TxnDate(2026, 12, 14, 10, 21, 33), TxnParser.parseDate("on 14-12-2026 10:21:33 by"))
    assertEquals(TxnDate(2026, 12, 12), TxnParser.parseDate("on date 12Dec26 trf"))
    assertEquals(TxnDate(2026, 12, 12), TxnParser.parseDate("on 12-Dec-26;"))
    assertEquals(TxnDate(2026, 12, 12), TxnParser.parseDate("On 12/12/26"))
    assertEquals(TxnDate(2026, 12, 11, 14, 22, 5), TxnParser.parseDate("on 2026-12-11:14:22:05."))
    assertEquals(TxnDate(2026, 12, 12, 22, 5, 0), TxnParser.parseDate("12 Dec 2026 at 10:05 PM"))
    assertNull(TxnParser.parseDate("Rs 1,00,000.00 ref 634812345678"))
    assertNull(TxnParser.parseDate("on 31-02-2026"))
  }

  @Test
  fun txnAtRules() {
    val post = 1_797_229_800_000L // 14 Dec 2026 12:00 IST
    assertEquals(null, CaptureEngine.txnAtMillis(TxnDate(2026, 12, 14), post)) // same day, no time
    assertEquals(TxnDate(2026, 12, 13).toUtcMillis(), CaptureEngine.txnAtMillis(TxnDate(2026, 12, 13), post))
    assertNull(CaptureEngine.txnAtMillis(TxnDate(2027, 3, 1), post)) // future -> misread
    assertNull(CaptureEngine.txnAtMillis(TxnDate(2020, 1, 1), post)) // too old -> misread
  }

  @Test
  fun sources() {
    assertTrue(CaptureSources.isAllowed("com.google.android.apps.messaging"))
    assertEquals("sms", CaptureSources.sourceKind("com.google.android.apps.messaging"))
    assertEquals("bank", CaptureSources.appSource("com.google.android.apps.messaging"))
    for (p in listOf("com.samsung.android.messaging", "com.android.messaging", "com.motorola.messaging", "com.oneplus.mms", "com.android.mms", "com.truecaller"))
        assertTrue(p, CaptureSources.isSmsApp(p))
    assertEquals("upi_app", CaptureSources.sourceKind("com.phonepe.app"))
    assertEquals("phonepe", CaptureSources.appSource("com.phonepe.app"))
    assertEquals("bank_app", CaptureSources.sourceKind("com.infrasoft.uboi"))
    assertFalse(CaptureSources.isAllowed("com.whatsapp"))
  }

  @Test
  fun appNotificationEvent() {
    val o = CaptureEngine.processAppNotification("com.phonepe.app", "Payment Successful", "₹250 paid to Ramesh Kirana Store. UPI Ref No 412345678901", "k1", 1_797_229_800_000L, null)
    val w = (o as CaptureEngine.Outcome.Captured).event.toWire()
    assertEquals("notification", w["source"])
    assertEquals("phonepe", w["app_source"])
    assertEquals(null, w["sender_header"])
    assertEquals("out", w["direction"])
    assertEquals("412345678901", w["reference"])
    assertEquals("Ramesh Kirana Store", w["counterparty_raw"])
    // app notifications never produce "unknown"
    assertEquals(
        CaptureEngine.Outcome.NotUnderstood,
        CaptureEngine.processAppNotification("com.phonepe.app", "", "A/c XX1234 txn of Rs 500", "k2", 0L, null))
  }
}
