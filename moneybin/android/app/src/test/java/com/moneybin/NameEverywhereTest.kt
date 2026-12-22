package com.moneybin

import com.moneybin.capture.CaptureEngine
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Owner's rule: if a payment alert contains the other person's name, the app must pick it up. (title, text) as the
 * payment apps post them; expected direction and name.
 */
class NameEverywhereTest {
  private val cases =
      listOf(
          Triple("Money received" to "BOSETTI GANGADHAR has sent ₹1 to your bank account Union Bank Of India-8266", "in", "BOSETTI GANGADHAR"),
          Triple("Payment received" to "₹1 received from BOSETTI GANGADHAR", "in", "BOSETTI GANGADHAR"),
          Triple("BOSETTI GANGADHAR" to "Received ₹1", "in", "BOSETTI GANGADHAR"),
          Triple("Paytm" to "Received ₹1 from Mohammed Munawar Zakeruddin", "in", "Mohammed Munawar Zakeruddin"),
          Triple("Paytm" to "₹1 received from Mohammed Munawar Zakeruddin in your Union Bank a/c", "in", "Mohammed Munawar Zakeruddin"),
          Triple("Google Pay" to "Gangadhar paid you ₹1.00", "in", "Gangadhar"),
          Triple("Google Pay" to "You received ₹1 from Gangadhar", "in", "Gangadhar"),
          Triple("Money received" to "Ravi Kumar transferred ₹500 to your account", "in", "Ravi Kumar"),
          Triple("Money received" to "Ravi Kumar has paid ₹500 to your bank account SBI-1234", "in", "Ravi Kumar"),
          Triple("shekar Ad" to "sent ₹10 to you.", "in", "shekar Ad"),
          Triple("PhonePe" to "Payment successful. Paid ₹1 to VARUN ANNA GAIT", "out", "VARUN ANNA GAIT"),
          Triple("PhonePe" to "₹1 sent to VARUN ANNA GAIT successfully", "out", "VARUN ANNA GAIT"),
          Triple("Paytm" to "Paid Rs.1 to VARUN ANNA GAIT from Union Bank-8266", "out", "VARUN ANNA GAIT"),
          Triple("BHIM" to "Money transferred to Ravi Kumar ₹500", "out", "Ravi Kumar"),
          Triple("PhonePe" to "You paid ₹500 to Ravi Kumar", "out", "Ravi Kumar"),
          Triple("Amazon Pay" to "You sent ₹500 to Ravi Kumar", "out", "Ravi Kumar"),
          Triple("Google Pay" to "You paid Ravi Kumar ₹500", "out", "Ravi Kumar"),
      )

  @Test fun everyNamedAlertKeepsTheName() {
    val bad = mutableListOf<String>()
    for ((tt, dir, name) in cases) {
      val (title, text) = tt
      val o = CaptureEngine.processAppNotification("com.phonepe.app", title, text, "k", 1_700_000_000_000, null)
      val f = (o as? CaptureEngine.Outcome.Captured)?.event?.fields
      if (f == null) bad += "[$title | $text] not captured: $o"
      else if (f.direction != dir || f.counterparty != name) bad += "[$title | $text] got ${f.direction}/${f.counterparty}"
    }
    assertEquals(bad.joinToString("\n"), 0, bad.size)
  }
}
