package com.moneybin

import com.moneybin.capture.PaymentParser
import com.moneybin.capture.PaymentParser.Direction
import com.moneybin.capture.PaymentParser.Status
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/** All fixtures are synthetic. */
class PaymentParserTest {

  private fun ok(text: String): PaymentParser.ParsedPayment {
    val p = PaymentParser.parse(text)
    assertNotNull("expected parse: $text", p)
    return p!!
  }

  @Test
  fun phonePeSent() {
    val p = ok("Payment Successful. ₹250 paid to Ramesh Kirana Store. UPI Ref No 412345678901")
    assertEquals(25000L, p.amountPaise)
    assertEquals(Direction.OUT, p.direction)
    assertEquals("Ramesh Kirana Store", p.counterparty)
    assertEquals("412345678901", p.reference)
    assertEquals(Status.SUCCESS, p.status)
  }

  @Test
  fun phonePeSentToVpa() {
    val p = ok("Sent ₹1,500 to rahul.k@ybl using PhonePe UPI")
    assertEquals(150000L, p.amountPaise)
    assertEquals(Direction.OUT, p.direction)
    assertEquals("rahul.k@ybl", p.counterparty)
  }

  @Test
  fun gpayReceivedActorFirst() {
    val p = ok("Priya Sharma paid you ₹500.00")
    assertEquals(50000L, p.amountPaise)
    assertEquals(Direction.IN, p.direction)
    assertEquals("Priya Sharma", p.counterparty)
  }

  @Test
  fun gpayReceivedWithTitlePrefix() {
    val p = ok("Google Pay. Rohan Verma sent you ₹1,000")
    assertEquals(Direction.IN, p.direction)
    assertEquals("Rohan Verma", p.counterparty)
  }

  @Test
  fun phonePeFriendSentToYouIsMoneyIn() {
    // the real PhonePe alert: title "shekar Ad", text "sent ₹10 to you." (must NOT be read as money going out)
    for (text in listOf("shekar Ad sent ₹10 to you.", "shekar Ad\nsent ₹10 to you.", "shekar Ad. sent ₹10 to you.")) {
      val p = ok(text)
      assertEquals(text, 1000L, p.amountPaise)
      assertEquals(text, Direction.IN, p.direction)
      assertEquals(text, "shekar Ad", p.counterparty)
    }
    assertEquals(Direction.IN, ok("Rohan paid ₹250 to you").direction)
    assertEquals(Direction.OUT, ok("Sent ₹10 to Rahul using PhonePe UPI").direction)
  }

  @Test
  fun gpayReceivedFrom() {
    val p = ok("Received ₹75 from Amit via Google Pay")
    assertEquals(7500L, p.amountPaise)
    assertEquals(Direction.IN, p.direction)
    assertEquals("Amit", p.counterparty)
  }

  @Test
  fun paytmPaid() {
    val p = ok("Paid Rs. 120 to Chai Point on 10 Dec. UPI Ref: 334455667788")
    assertEquals(12000L, p.amountPaise)
    assertEquals(Direction.OUT, p.direction)
    assertEquals("Chai Point", p.counterparty)
    assertEquals("334455667788", p.reference)
  }

  @Test
  fun paytmWalletAdded() {
    val p = ok("Rs 2,000 added to your Paytm Wallet")
    assertEquals(200000L, p.amountPaise)
    assertEquals(Direction.IN, p.direction)
    assertNull(p.counterparty)
  }

  @Test
  fun bankDebit() {
    val p =
        ok("Your A/c XX1234 is debited with INR 2,000.00 on 10-12-26 transferred to SURESH M. UTR: HDFC0012345678")
    assertEquals(200000L, p.amountPaise)
    assertEquals(Direction.OUT, p.direction)
    assertEquals("SURESH M", p.counterparty)
    assertEquals("HDFC0012345678", p.reference)
  }

  @Test
  fun bankCredit() {
    val p = ok("Rs 500.00 credited to your a/c XX9876 from ACME PAYROLL. Ref No: AB12CD34EF")
    assertEquals(50000L, p.amountPaise)
    assertEquals(Direction.IN, p.direction)
    assertEquals("ACME PAYROLL", p.counterparty)
    assertEquals("AB12CD34EF", p.reference)
  }

  @Test
  fun bankDebitFromAccountPicksToParty() {
    val p = ok("Rs.999 debited from A/c XX1111 to Bank of Baroda Credit Card on 01-Dec")
    assertEquals(99900L, p.amountPaise)
    assertEquals(Direction.OUT, p.direction)
    assertEquals("Bank of Baroda Credit Card", p.counterparty)
  }

  @Test
  fun indianNumberGrouping() {
    val p = ok("₹1,23,456.78 sent to Landlord")
    assertEquals(12345678L, p.amountPaise)
    assertEquals(Direction.OUT, p.direction)
  }

  @Test
  fun failedPayment() {
    val p = ok("Payment of ₹300 to Swiggy failed. Money will be refunded if debited")
    assertEquals(Status.FAILED, p.status)
    assertEquals(Direction.OUT, p.direction)
    assertEquals("Swiggy", p.counterparty)
  }

  @Test
  fun pendingPayment() {
    val p = ok("Payment of Rs 450 to Ola is pending. We will update you shortly")
    assertEquals(Status.PENDING, p.status)
    assertEquals("Ola", p.counterparty)
  }

  @Test
  fun declinedCardSpend() {
    val p = ok("INR 1,200 spent at AMAZON was declined")
    assertEquals(Status.FAILED, p.status)
    assertEquals(Direction.OUT, p.direction)
    assertEquals("AMAZON", p.counterparty)
  }

  @Test
  fun otpMessageDropped() {
    assertNull(PaymentParser.parse("123456 is your OTP for payment of Rs 500 to Flipkart. Do not share"))
    assertNull(PaymentParser.parse("Use One Time Password 4321 to complete txn of ₹200"))
    assertNull(PaymentParser.parse("Enter UPI PIN to pay ₹100 to Rahul"))
    assertNull(PaymentParser.parse("Your verification code is 9988. ₹1 debited"))
  }

  @Test
  fun securityFooterAloneIsNotAnOtp() {
    // v2: a real payment that only carries a "never share" footer is captured.
    val p = ok("Rs 10 paid to chai@ybl. Never share your CVV.")
    assertEquals(1000L, p.amountPaise)
    assertEquals(Direction.OUT, p.direction)
  }

  @Test
  fun unrelatedMessagesDropped() {
    assertNull(PaymentParser.parse("Get 20% cashback on your next recharge!"))
    assertNull(PaymentParser.parse("Your KYC is complete"))
    assertNull(PaymentParser.parse(null))
    assertNull(PaymentParser.parse("   "))
  }

  @Test
  fun noDirectionDropped() {
    assertNull(PaymentParser.parse("Electricity bill of ₹1,240 generated"))
  }

  @Test
  fun requestsDropped() {
    assertNull(PaymentParser.parse("Rahul requested ₹500 from you"))
  }

  @Test
  fun invalidAmountsDropped() {
    assertNull(PaymentParser.parse("Paid ₹0 to Test"))
    assertNull(PaymentParser.parse("Paid ₹10.505 to Test"))
  }
}
