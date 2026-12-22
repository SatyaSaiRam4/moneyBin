package com.moneybin

import com.moneybin.capture.CaptureEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Payment apps often print the other person's name only in the notification TITLE. */
class TitleNameTest {
  private fun name(title: String, text: String, pkg: String = "com.phonepe.app"): String? {
    val o = CaptureEngine.processAppNotification(pkg, title, text, "k", 1_700_000_000_000, null)
    return (o as CaptureEngine.Outcome.Captured).event.fields.counterparty
  }

  @Test fun nameOnlyInTitleIsKept() {
    assertEquals("Gangadhar", name("Gangadhar", "₹1 received"))
    assertEquals("Gangadhar", name("Gangadhar", "Received ₹1"))
    assertEquals("Gangadhar", name("Gangadhar", "Payment received ₹1"))
    assertEquals("Ravi Kumar", name("Ravi Kumar", "You received ₹500"))
    assertEquals("shekar Ad", name("shekar Ad", "sent ₹10 to you."))
  }

  @Test fun textNameStillWins() {
    assertEquals("Ravi Kumar", name("PhonePe", "Received ₹500 from Ravi Kumar"))
  }

  @Test fun genericTitlesAreNeverNames() {
    for (t in listOf("PhonePe", "Payment received", "Money received", "Google Pay", "Paytm", "Transaction successful", "₹1 received", "UPI alert", "1234"))
        assertNull(t, CaptureEngine.titleName(t))
  }
}
