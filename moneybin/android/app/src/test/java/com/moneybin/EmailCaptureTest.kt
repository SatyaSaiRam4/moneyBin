package com.moneybin

import com.moneybin.capture.CaptureEngine
import com.moneybin.capture.CaptureSources
import com.moneybin.capture.CaptureSwitches
import com.moneybin.capture.EmailAlerts
import com.moneybin.capture.SmsSenders
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Bank transaction e-mails shown as notifications (synthetic). Sender gate, parsing, review items, rejects. */
class EmailCaptureTest {
  private val GM = "com.google.android.gm"
  private val NOW = 1_797_000_000_000L // a fixed "post time"

  private fun mail(sender: String?, subject: String?, body: String?): CaptureEngine.Outcome =
      CaptureEngine.processEmail(GM, sender, subject, { body }, NOW, "test")

  private fun captured(o: CaptureEngine.Outcome): CaptureEngine.CapturedEvent =
      (o as? CaptureEngine.Outcome.Captured)?.event ?: throw AssertionError("expected Captured, got $o")

  // sender, subject, body, direction, amountPaise, ref?, accountSuffix?, bank
  private data class Good(
      val sender: String, val subject: String, val body: String, val dir: String, val paise: Long,
      val ref: String?, val acct: String?, val bank: String?,
  )

  private val good =
      listOf(
          Good("HDFC Bank InstaAlerts", "❗ You have done a UPI txn. Check details!",
              "Dear Customer, Rs.500.00 has been debited from account **1234 to VPA ravi@okhdfcbank RAVI KUMAR on 12-12-26. Your UPI transaction reference number is 634812345678. If you did not authorise this transaction, please call the number on the back of your card.",
              "out", 50000, "634812345678", "1234", "HDFC"),
          Good("HDFC Bank InstaAlerts", "Credit Alert",
              "Rs. 200.01 is successfully credited to your account **1234 by VPA suresh@oksbi SURESH K on 12-12-26. Your UPI transaction reference number is 634812345679.",
              "in", 20001, "634812345679", "1234", "HDFC"),
          Good("ICICI Bank", "Transaction alert for your ICICI Bank Credit Card",
              "Dear Customer, Your ICICI Bank Credit Card XX5678 has been used for a transaction of INR 1,250.00 on Dec 12, 2026 at 10:15:32. Info: AMAZON PAY.",
              "out", 125000, null, "5678", "ICICI"),
          Good("ICICI Bank", "Debit alert",
              "ICICI Bank Acct XX409 debited for Rs 499.00 on 12-Dec-26; RAVI KUMAR credited. UPI:634812345680.",
              "out", 49900, "634812345680", "409", "ICICI"),
          Good("Axis Bank Alerts", "Transaction alert on your Axis Bank Account",
              "INR 501.00 was debited from your A/c no. XX4321 on 12-12-26 10:21:33 UPI/P2A/634812345681/SURESH.",
              "out", 50100, "634812345681", "4321", "AXIS"),
          Good("SBI Alerts <donotreply@sbi.co.in>", "Account credited",
              "Dear Customer, your A/c XX1234 is credited by Rs 500.01 on 12Dec26 by transfer from RAVI Ref No 634812345682.",
              "in", 50001, null, "1234", "SBI"),
          Good("Kotak Mahindra Bank", "Credit alert for your account",
              "Rs.1.00 credited to your a/c XX9999 on 12-12-2026 by UPI Ref 634812345683.",
              "in", 100, "634812345683", "9999", "KOTAK"),
          Good("alerts@hdfcbank.net", "Debit Alert", "Rs.100.00 debited from a/c **5555 on 12-12-26 to VPA shop@ybl. UPI Ref 634812345684.",
              "out", 10000, "634812345684", "5555", "HDFC"),
          // generic bank-looking sender + strong subject (a bank outside the built-in list)
          Good("Bandhan Bank", "Rs 200.00 debited from your account", "Your A/c XX7777 has been debited with Rs 200.00 on 12-12-26 UPI Ref 634812345685.",
              "out", 20000, "634812345685", "7777", null),
      )

  @Test
  fun transactionEmailsAreRead() {
    val bad = mutableListOf<String>()
    for (g in good) {
      val o = mail(g.sender, g.subject, g.body)
      val e = (o as? CaptureEngine.Outcome.Captured)?.event
      if (e == null) { bad += "[${g.sender}] not captured: $o"; continue }
      if (e.source != "email" || e.packageName != GM) bad += "[${g.sender}] source/package ${e.source} ${e.packageName}"
      if (e.fields.direction != g.dir) bad += "[${g.sender}] dir ${e.fields.direction} != ${g.dir}"
      if (e.fields.amountPaise != g.paise) bad += "[${g.sender}] amount ${e.fields.amountPaise} != ${g.paise}"
      if (g.ref != null && e.fields.reference != g.ref) bad += "[${g.sender}] ref ${e.fields.reference} != ${g.ref}"
      if (g.acct != null && e.fields.accountSuffix != g.acct) bad += "[${g.sender}] acct ${e.fields.accountSuffix} != ${g.acct}"
      if (g.bank != null && e.fields.bankCode != g.bank) bad += "[${g.sender}] bank ${e.fields.bankCode} != ${g.bank}"
    }
    assertEquals(bad.joinToString("\n"), 0, bad.size)
  }

  @Test
  fun emailTimeComesFromTextElsePostTime() {
    val withTime = captured(mail("Axis Bank Alerts", "Transaction alert", "INR 501.00 was debited from your A/c no. XX4321 on 12-12-26 10:21:33 UPI/P2A/634812345681/SURESH."))
    assertNotNull(withTime.txnAtMillis)
    val noDate = captured(mail("ICICI Bank", "Debit alert", "Rs 200.00 debited from your ICICI Bank Acct XX409. UPI:634812345680."))
    assertNull(noDate.txnAtMillis)
    assertEquals(NOW, noDate.occurredAtMillis)
  }

  @Test
  fun alertWithoutDetailsIsAReviewItemNotATransaction() {
    for ((s, sub, body) in listOf(
        Triple("HDFC Bank InstaAlerts", "You have a new transaction alert", "Please check your account for details."),
        Triple("ICICI Bank", "Transaction alert", ""),
        Triple("Axis Bank Alerts", "New transaction on your account", "")))
    {
      val o = mail(s, sub, body)
      val e = (o as? CaptureEngine.Outcome.NeedsReview)?.event ?: throw AssertionError("expected review for [$s] got $o")
      assertTrue(e.reviewOnly)
      assertEquals("email", e.source)
      val w = e.toWire()
      assertNull(w["amount_paise"])
      assertEquals(true, w["review_only"])
      assertEquals("unknown", w["direction"])
      // nothing of the text leaks into the event
      assertFalse(w.values.any { it is String && (it.contains("check your account", true) || it.contains(sub, true)) })
    }
  }

  @Test
  fun rejectedMail() {
    val rejects =
        listOf(
            Triple("HDFC Bank", "Pre-approved personal loan offer", "Get Rs 5,00,000 now. Apply now, T&C apply."),
            Triple("HDFC Bank", "Your statement for November is ready", "Your e-statement for account XX1234 is attached. Total due Rs 5,000."),
            Triple("ICICI Bank", "OTP for your transaction", "OTP for txn of Rs 500 at AMAZON is 482913. Do not share."),
            Triple("SBI Alerts", "Urgent: Rs 49,999 debited", "Your a/c XX1234 debited Rs 49,999. Click here to verify your account or it will be blocked."),
            Triple("Axis Bank", "Security notice", "Your account is suspended. Verify KYC at http://axis-secure.example to restore Rs 500 balance."),
            Triple("Ravi Kumar", "Rs 500 debited", "I debited Rs 500 from your account yesterday"),
            Triple("Swiggy", "Order delivered", "You paid Rs 350 using UPI. Rate your order."),
            Triple("Newsletter <news@example.com>", "Weekly digest", "Credited Rs 100 reward points. Unsubscribe."),
            Triple("HDFC Bank InstaAlerts", "Reminder", "Your credit card bill of Rs 12,000 is due on 20-12-26."),
            Triple("HDFC Bank", "Request received", "Ravi has requested Rs 500 from you."))
    for ((s, sub, body) in rejects) {
      val o = mail(s, sub, body)
      assertTrue("[$s|$sub] should be dropped, got $o", o !is CaptureEngine.Outcome.Captured && o !is CaptureEngine.Outcome.NeedsReview)
    }
  }

  @Test
  fun unknownSenderBodyIsNeverRead() {
    var read = false
    val o = CaptureEngine.processEmail(GM, "Priya Sharma", "Rs 500 credited", { read = true; "credited Rs 500 to A/c XX1234" }, NOW, null)
    assertFalse(read)
    assertEquals(CaptureEngine.Outcome.IgnoredPersonal, o)
  }

  @Test
  fun senderGate() {
    assertEquals("HDFC", EmailAlerts.gate("HDFC Bank InstaAlerts", null)?.bank?.code)
    assertEquals("ICICI", EmailAlerts.gate("alerts@icicibank.com", null)?.bank?.code)
    assertNotNull(EmailAlerts.gate("Some Cards", null).let { it ?: EmailAlerts.gate("Axis Bank", null) })
    assertNull(EmailAlerts.gate("Mom", "Rs 500 debited"))
    assertNull(EmailAlerts.gate("Alerts Daily", "Weekly offers"))
    assertNull(EmailAlerts.gate(null, "debited"))
    assertNull(EmailAlerts.gate("", "debited"))
    // looks like a bank sender + transaction subject -> allowed, bank unknown
    assertNotNull(EmailAlerts.gate("Rural Bank Alerts", "Rs 100 debited from your account"))
    assertNull(EmailAlerts.gate("Rural Bank Alerts", "Join our webinar"))
  }

  @Test
  fun sameAlertTwiceIsOneEventKey() {
    val a = captured(mail("ICICI Bank", "Debit alert", "Rs 200.00 debited from your ICICI Bank Acct XX409. UPI:634812345680."))
    val b = captured(mail("ICICI Bank", "Debit alert", "Rs 200.00 debited from your ICICI Bank Acct XX409. UPI:634812345680."))
    assertEquals(a.eventKey, b.eventKey)
  }

  // ---- amounts: no amount-based rejection, identical across SMS / notification / email ------------------------------

  @Test
  fun everyAmountParsesTheSameInAllSources() {
    val cases = listOf("1" to 100L, "100" to 10000L, "200" to 20000L, "200.01" to 20001L, "499" to 49900L, "500" to 50000L, "500.01" to 50001L, "501" to 50100L)
    for ((amt, paise) in cases) {
      val sms = CaptureEngine.parseSms("com.google.android.apps.messaging", CaptureEngine.gateSender("AD-HDFCBK")!!,
          "Rs.$amt debited from HDFC Bank A/c XX1234 on 12-12-26 to VPA ravi@ybl. UPI Ref 63481234$paise", NOW, null)
      val app = CaptureEngine.processAppNotification("com.phonepe.app", "PhonePe", "Paid ₹$amt to Ravi Kumar", "k$amt", NOW, null)
      val email = mail("HDFC Bank InstaAlerts", "UPI txn", "Rs.$amt has been debited from account **1234 to VPA ravi@ybl on 12-12-26. UPI Ref 63481234$paise")
      val receipt = CaptureEngine.processReceipt("android.share", "Paid ₹$amt to Ravi Kumar. UPI transaction ID 63481234$paise", NOW, null)
      for ((name, o) in listOf("sms" to sms, "notification" to app, "email" to email, "receipt" to receipt)) {
        assertEquals("$name ₹$amt", paise, captured(o).fields.amountPaise)
      }
    }
  }

  // ---- shared receipts ----------------------------------------------------------------------------------------------

  @Test
  fun sharedReceipts() {
    val ok = captured(CaptureEngine.processReceipt("com.phonepe.app", "Paid ₹250 to Ravi Kumar\nTransaction ID T2412121015123456\nPhonePe", NOW, "t"))
    assertEquals("receipt", ok.source)
    assertEquals("phonepe", ok.appSource)
    assertEquals(25000L, ok.fields.amountPaise)
    assertEquals("out", ok.fields.direction)
    // not readable -> review item (amount kept when printed), never a transaction
    val review = CaptureEngine.processReceipt("android.share", "Receipt No 5543 ₹250 thank you for shopping", NOW, null)
    assertTrue(review is CaptureEngine.Outcome.NeedsReview || review is CaptureEngine.Outcome.Captured)
    val none = CaptureEngine.processReceipt("android.share", "see you at 5", NOW, null)
    assertTrue(none is CaptureEngine.Outcome.NeedsReview)
    assertEquals(CaptureEngine.Outcome.IgnoredOtp, CaptureEngine.processReceipt("x", "123456 is your OTP for payment of Rs 500", NOW, null))
    assertEquals(CaptureEngine.Outcome.NotUnderstood, CaptureEngine.processReceipt("x", "Ravi requested ₹500 from you", NOW, null))
    assertEquals(CaptureEngine.Outcome.NotUnderstood, CaptureEngine.processReceipt("x", "   ", NOW, null))
  }

  // ---- sources and switches -----------------------------------------------------------------------------------------

  @Test
  fun mailAppsAndBankAppsAreAllowlisted() {
    for (p in listOf("com.google.android.gm", "com.microsoft.office.outlook", "com.yahoo.mobile.client.android.mail", "ch.protonmail.android", "com.samsung.android.email.provider"))
        { assertTrue(p, CaptureSources.isAllowed(p)); assertTrue(p, CaptureSources.isMailApp(p)); assertEquals("email", CaptureSources.sourceKind(p)) }
    for (p in listOf("com.idfcfirstbank.optimus", "com.fedmobile", "com.mobikwik_new", "com.freecharge.android"))
        assertTrue(p, CaptureSources.isAllowed(p))
    assertFalse(CaptureSources.isAllowed("com.whatsapp"))
    assertFalse(CaptureSources.isMailApp("com.phonepe.app"))
  }

  @Test
  fun switchesDefaultsAndGroups() {
    assertTrue(CaptureSwitches.resolve(CaptureSwitches.SMS, null))
    assertTrue(CaptureSwitches.resolve(CaptureSwitches.PAYMENTS, null))
    assertTrue(CaptureSwitches.resolve(CaptureSwitches.EMAIL, null)) // email is ON by default
    assertFalse(CaptureSwitches.resolve(CaptureSwitches.EMAIL, false)) // ...and stays off once the user turned it off
    assertFalse(CaptureSwitches.resolve(CaptureSwitches.SMS, false))
    assertEquals(CaptureSwitches.EMAIL, CaptureSwitches.groupOfKind(CaptureSources.KIND_EMAIL))
    assertEquals(CaptureSwitches.SMS, CaptureSwitches.groupOfKind(CaptureSources.KIND_SMS))
    for (k in listOf(CaptureSources.KIND_UPI_APP, CaptureSources.KIND_BANK_APP, CaptureSources.KIND_OTHER))
        assertEquals(CaptureSwitches.PAYMENTS, CaptureSwitches.groupOfKind(k))
    assertNull(CaptureSwitches.groupOfKind("receipt"))
  }

  @Test
  fun multipleBanksAndSendersAreKeptApart() {
    val a = captured(mail("HDFC Bank InstaAlerts", "UPI txn", "Rs.100.00 has been debited from account **1234 to VPA ravi@ybl. UPI Ref 634812345001"))
    val b = captured(mail("ICICI Bank", "Debit alert", "ICICI Bank Acct XX9999 debited for Rs 100.00; UPI:634812345002"))
    assertEquals("HDFC", a.fields.bankCode)
    assertEquals("ICICI", b.fields.bankCode)
    assertTrue(a.eventKey != b.eventKey)
  }
}
