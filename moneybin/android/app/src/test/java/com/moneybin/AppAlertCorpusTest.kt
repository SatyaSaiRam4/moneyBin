package com.moneybin

import com.moneybin.capture.TxnParser
import org.junit.Assert.assertEquals
import org.junit.Test

/** Payment-app alerts (title + text, as the listener joins them: "title. text"). Wording seen in PhonePe, Google Pay, Paytm, BHIM. */
class AppAlertCorpusTest {
  // expected: "in" / "out" / null (not a completed payment: must never be saved)
  private val cases: List<Triple<String, String?, String?>> =
      listOf(
          // ---- money IN -------------------------------------------------------------------------------
          Triple("shekar Ad. sent ₹10 to you.", "in", "shekar Ad"),
          Triple("Ravi Kumar. paid ₹250 to you.", "in", "Ravi Kumar"),
          Triple("PhonePe. Ravi Kumar sent ₹250 to you.", "in", "Ravi Kumar"),
          Triple("Ravi Kumar. has sent ₹250 to you", "in", "Ravi Kumar"),
          Triple("Received ₹500 from Ravi Kumar", "in", "Ravi Kumar"),
          Triple("Money received. ₹500 received from Ravi Kumar", "in", "Ravi Kumar"),
          Triple("PhonePe. You received ₹500 from Ravi Kumar", "in", "Ravi Kumar"),
          Triple("Ravi Kumar paid you ₹500", "in", "Ravi Kumar"),
          Triple("Ravi Kumar sent you ₹500", "in", "Ravi Kumar"),
          Triple("Google Pay. Ravi Kumar paid you ₹500", "in", "Ravi Kumar"),
          Triple("Paytm. ₹500 received from Ravi Kumar", "in", null),
          Triple("Paytm. Money Received: Rs 500 from Ravi Kumar", "in", null),
          Triple("PhonePe. ₹500 credited to your account", "in", null),
          Triple("BHIM. Rs 500 credited to your bank account by Ravi Kumar", "in", null),
          Triple("Ravi Kumar. Payment received ₹500", "in", null),
          // ---- money OUT ------------------------------------------------------------------------------
          Triple("Paid ₹500 to Ravi Kumar", "out", "Ravi Kumar"),
          Triple("PhonePe. ₹500 paid to Ravi Kumar", "out", "Ravi Kumar"),
          Triple("PhonePe. Sent ₹500 to Ravi Kumar", "out", "Ravi Kumar"),
          Triple("PhonePe. Payment successful. ₹500 sent to Ravi Kumar", "out", "Ravi Kumar"),
          Triple("PhonePe. You paid ₹500 to Ravi Kumar", "out", "Ravi Kumar"),
          Triple("Google Pay. You paid Ravi Kumar ₹500", "out", "Ravi Kumar"),
          Triple("Google Pay. Paid ₹500 to Ravi Kumar", "out", "Ravi Kumar"),
          Triple("Paytm. Paid ₹500 to Ravi Kumar", "out", "Ravi Kumar"),
          Triple("Paytm. Money sent to Ravi Kumar ₹500", "out", "Ravi Kumar"),
          Triple("BHIM. Rs 500 debited from your account", "out", null),
          Triple("Payment of ₹500 to Ravi Kumar is successful", "out", "Ravi Kumar"),
          // ---- never a completed payment --------------------------------------------------------------
          Triple("Ravi Kumar. requested ₹500 from you", null, null),
          Triple("Ravi Kumar. sent you a payment request of ₹500", null, null),
          Triple("PhonePe. Ravi Kumar has requested ₹500. Pay now", null, null),
          Triple("Google Pay. Ravi Kumar requested ₹500", null, null),
          Triple("Paytm. Payment request from Ravi Kumar for ₹500", null, null),
          Triple("PhonePe. Reminder: pay ₹500 to Ravi Kumar", null, null),
          Triple("PhonePe. You will receive ₹500 from Ravi Kumar once approved", null, null),
          Triple("PhonePe. Payment failed. ₹500 to Ravi Kumar was not completed", null, null),
          Triple("PhonePe. Your payment of ₹500 to Ravi Kumar is pending", null, null),
          Triple("Google Pay. Pay ₹500 to Ravi Kumar? Tap to approve", null, null),
          Triple("PhonePe. Get ₹50 cashback when you pay ₹500", null, null),
          Triple("Paytm. Add ₹500 to your wallet and win rewards", null, null),
      )

  @Test
  fun everyAppAlertIsReadTheRightWay() {
    val bad = mutableListOf<String>()
    for ((text, dir, who) in cases) {
      val r = TxnParser.parse(text, TxnParser.Context(allowUnknownDirection = false))
      val f = (r as? TxnParser.Result.Parsed)?.fields
      val got = f?.direction
      val status = f?.status
      val saved = if (f != null && status == "success") got else null
      if (saved != dir) bad += "[$text] expected $dir got $saved (status=$status)"
      else if (who != null && f?.counterparty != who) bad += "[$text] name expected $who got ${f?.counterparty}"
    }
    assertEquals(bad.joinToString("\n"), 0, bad.size)
  }
}
