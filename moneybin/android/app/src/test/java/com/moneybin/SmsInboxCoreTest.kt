package com.moneybin

import com.moneybin.capture.CaptureEngine
import com.moneybin.capture.SmsInboxCore
import com.moneybin.capture.SmsReceiver
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Inbox catch-up: gate-before-body, high-water mark, 90-day window and event-key equality. All samples are synthetic except the first. */
class SmsInboxCoreTest {
  private val now = 1_797_245_300_000L // 14 Dec 2026, just after the real Union SMS
  private val day = 24L * 60 * 60 * 1000

  private class Fake(val rows: List<Triple<Long, String?, Long>>, val bodies: Map<Long, String>) : SmsInboxCore.Source {
    val bodiesRead = ArrayList<Long>()
    override fun headers(sinceMillis: Long, afterId: Long) =
        rows.filter { it.third >= sinceMillis && it.first > afterId }.map { SmsInboxCore.Header(it.first, it.second, it.third) }

    override fun body(id: Long): String? {
      bodiesRead.add(id)
      return bodies[id]
    }
  }

  private val union =
      "A/c *8266 Credited for Rs:1.00 on 14-12-2026 16:16:09 by Mob Bk ref no 671456989325 Avl Bal Rs:1412.53.Never Share OTP/PIN/CVV-Union Bank of India"

  // sender, body, expected: C = captured, O = otp, N = not a transaction
  private val samples =
      listOf(
          Triple("JX-UNIONB-S", union, 'C'),
          Triple("AX-HDFCBK-S", "Rs.2,500.00 debited from a/c **4521 on 12-12-26 to VPA rahul@okhdfc (UPI Ref No 634512345678). Not you? Call 18002586161", 'C'),
          Triple("VM-SBIUPI", "Dear UPI user A/C X4412 debited by 349.00 on date 11Dec26 trf to SWIGGY Refno 634455667788. If not u? call 1800111109", 'C'),
          Triple("AD-ICICIB", "ICICI Bank Acct XX771 credited with Rs 15,000.00 on 10-Dec-26 from AMIT KUMAR. IMPS Ref no 634412345611.", 'C'),
          Triple("JD-AXISBK-S", "INR 799.00 debited A/c no. XX9087 09-12-26 18:22:10 UPI/P2M/634400112233/NETFLIX Not you? SMS BLOCK 9087 to 18001035577 -Axis Bank", 'C'),
          Triple("VK-KOTAKB-S", "Sent Rs.120.00 from Kotak Bank AC X3345 to shop@ybl on 08-12-26.UPI Ref 634400998877. Not you, call 18602662666", 'C'),
          Triple("CP-PNBSMS-S", "Your a/c XX5521 is debited by Rs.10000.00 on 07-12-2026 ATM WDL at MUMBAI. Avl bal Rs.20000.00", 'C'),
          Triple("AD-CANBNK-S", "An amount of INR 25,000.00 has been CREDITED to your account XXXX3310 on 06/12/2026 by NEFT-SALARY DEC-ACME LTD. Total Avail.bal INR 41,000.00 - Canara Bank", 'C'),
          Triple("VM-BOBTXN-S", "Rs.560.00 Dr. to A/c XX8821 on 05-12-26 to MEDPLUS UPI Ref:634400777666 Not you? Call 1800 5700 -BOB", 'C'),
          Triple("JK-IDFCFB-S", "Refund of Rs.1,299.00 credited to your IDFC FIRST Bank A/c XX1234 on 04-12-2026 from AMAZON. Ref 634400111999", 'C'),
          Triple("AX-YESBNK-S", "Rs.4,000.00 spent on YES BANK Card XX7766 at BIGBASKET on 03-12-2026.", 'C'),
          Triple("VM-FEDBNK-S", "Your A/c XX4400 is credited with Rs.3,200.00 on 02-12-2026 by UPI-634411112222. Fed Bank", 'C'),
          Triple("JX-INDUSB-S", "Rs.150.00 debited from A/c XX6655 on 01-12-26 UPI Ref 634400555444 -IndusInd Bank", 'C'),
          Triple("AD-HDFCBK-S", "Your OTP for txn of Rs.2500 at AMAZON is 482913. Do not share this OTP with anyone. -HDFC Bank", 'O'),
          Triple("JX-UNIONB-S", "123456 is your OTP for login. Never share OTP with anyone -Union Bank of India", 'O'),
          Triple("VM-SBIINB-S", "Dear Customer, your account balance is Rs.5,421.00 as on 12-12-2026.", 'N'),
          Triple("AX-HDFCBK-S", "Get Rs.5 lakh personal loan at 10.5%! Apply now http://bit.ly/xyz T&C apply", 'N'),
          Triple("VK-ICICIB-S", "Dear Customer, a request of Rs 3,000 is pending. Pay at upi.link/abc. Ignore if paid", 'N'),
          Triple("AD-AXISBK-S", "Your Axis Bank statement for Nov 2026 is ready. Download from the app.", 'N'),
          Triple("JM-KOTAKB-S", "Win cashback up to Rs.500 on your next UPI payment. Offer valid till 31 Dec.", 'N'),
      )

  private fun rowsFor(samples: List<Triple<String, String, Char>>, startId: Long = 100): Pair<List<Triple<Long, String?, Long>>, Map<Long, String>> {
    val rows = ArrayList<Triple<Long, String?, Long>>()
    val bodies = HashMap<Long, String>()
    samples.forEachIndexed { i, s ->
      val id = startId + i
      rows.add(Triple(id, s.first, now - (i + 1) * 60_000L))
      bodies[id] = s.second
    }
    return rows to bodies
  }

  @Test
  fun realAndSyntheticSamplesClassifyAsExpected() {
    val (rows, bodies) = rowsFor(samples)
    val src = Fake(rows, bodies)
    val outs = ArrayList<CaptureEngine.Outcome>()
    val r = SmsInboxCore.run(src, SmsInboxCore.history(now), now, "t") { outs.add(it) }
    assertEquals(samples.size, r.bank)
    assertEquals(samples.count { it.third == 'C' }, r.captured)
    samples.forEachIndexed { i, s ->
      val o = outs[i]
      when (s.third) {
        'C' -> assertTrue("$i expected captured", o is CaptureEngine.Outcome.Captured)
        'O' -> assertTrue("$i expected otp", o is CaptureEngine.Outcome.IgnoredOtp)
        else -> assertTrue("$i expected not a transaction, got $o", o is CaptureEngine.Outcome.NotUnderstood)
      }
    }
  }

  @Test
  fun personalConversationsAreNeverReadBodyIncluded() {
    val rows =
        listOf(
            Triple(1L, "+919876543210", now - 1000),
            Triple(2L, "Mom", now - 2000),
            Triple(3L, "RAMESH", now - 3000),
            Triple(4L, null, now - 4000),
            Triple(5L, "JX-UNIONB-S", now - 5000),
        )
    val src = Fake(rows, mapOf(1L to "hi", 2L to "dinner?", 3L to "x", 5L to union))
    val r = SmsInboxCore.run(src, SmsInboxCore.history(now), now, "t") {}
    assertEquals(listOf(5L), src.bodiesRead) // only the bank row's body was fetched
    assertEquals(1, r.bank)
    assertEquals(5, r.scanned)
  }

  @Test
  fun newProfileStartsAtSignInAndNeverReadsOlderMessages() {
    val before = Triple(1L, "JX-UNIONB-S", now - 30 * day) // history: must not be read
    val justBefore = Triple(2L, "JX-UNIONB-S", now - 2 * day)
    val after = Triple(3L, "JX-UNIONB-S", now + 60_000)
    val src = Fake(listOf(before, justBefore, after), mapOf(1L to union, 2L to union, 3L to union))
    val outs = ArrayList<CaptureEngine.Outcome>()
    val r = SmsInboxCore.run(src, SmsInboxCore.incremental(now, 0), now, "t") { outs.add(it) }
    assertEquals(listOf(3L), src.bodiesRead)
    assertEquals(1, r.bank)
    assertEquals(3L, r.highWaterId)
  }

  @Test
  fun returningProfileReadsFromTheServerWatermarkMinusTwoDays() {
    val lastEvent = now - 10 * day
    val floor = lastEvent - 2 * day
    val tooOld = Triple(1L, "JX-UNIONB-S", floor - 1000)
    val overlap = Triple(2L, "JX-UNIONB-S", lastEvent - day) // inside the overlap: read again, deduped by key
    val missed = Triple(3L, "JX-UNIONB-S", now - 3 * day)
    val src = Fake(listOf(tooOld, overlap, missed), mapOf(1L to union, 2L to union, 3L to union))
    val r = SmsInboxCore.run(src, SmsInboxCore.incremental(floor, 0), now, "t") {}
    assertEquals(listOf(2L, 3L), src.bodiesRead)
    assertEquals(3L, r.highWaterId)
  }

  @Test
  fun markOnlyAdvancesOverRowsThatWereParsedOrDeliberatelySkipped() {
    // A: bank + parsed, B: bank + body unreadable, C: bank + parsed (must NOT be passed over B)
    val rows = listOf(Triple(1L, "JX-UNIONB-S", now - 3000), Triple(2L, "JX-UNIONB-S", now - 2000), Triple(3L, "JX-UNIONB-S", now - 1000))
    val src = Fake(rows, mapOf(1L to union, 3L to union.replace("671456989325", "222222222222")))
    val r = SmsInboxCore.run(src, SmsInboxCore.incremental(0, 0), now, "t") {}
    assertEquals(1L, r.highWaterId)
    assertTrue(r.more)
    assertEquals(1, r.captured)
  }

  @Test
  fun personalAndNonBankRowsAreSkippedDeliberatelyAndAdvanceTheMark() {
    val rows = listOf(Triple(1L, "Mom", now - 3000), Triple(2L, "+919876543210", now - 2000))
    val r = SmsInboxCore.run(Fake(rows, emptyMap()), SmsInboxCore.incremental(0, 0), now, "t") {}
    assertEquals(2L, r.highWaterId)
    assertFalse(r.more)
  }

  @Test
  fun perRunCapDoesNotSkipOlderMessages() {
    val n = SmsInboxCore.MAX_BANK_MESSAGES + 5
    val rows = (1L..n).map { Triple(it, "JX-UNIONB-S", now - (n - it) * 1000) }
    val bodies = rows.associate { it.first to union.replace("671456989325", "9${it.first}") }
    val first = SmsInboxCore.run(Fake(rows, bodies), SmsInboxCore.incremental(0, 0), now, "t") {}
    assertEquals(SmsInboxCore.MAX_BANK_MESSAGES, first.bank)
    assertTrue(first.more)
    assertEquals(SmsInboxCore.MAX_BANK_MESSAGES.toLong(), first.highWaterId) // oldest first; nothing skipped
    val second = SmsInboxCore.run(Fake(rows, bodies), SmsInboxCore.incremental(0, first.highWaterId!!), now, "t") {}
    assertEquals(5, second.bank)
    assertFalse(second.more)
  }

  @Test
  fun rereadingTheSameMessagesNeverDoublesTheEventKey() {
    val (rows, bodies) = rowsFor(listOf(samples[0], samples[1]))
    val keys = ArrayList<String>()
    repeat(2) {
      SmsInboxCore.run(Fake(rows, bodies), SmsInboxCore.incremental(0, 0), now, "t") { o ->
        keys.add((o as CaptureEngine.Outcome.Captured).event.eventKey)
      }
    }
    assertEquals(2, keys.toSet().size)
  }

  @Test
  fun bankMessageWithAmountButUnclearDirectionIsKeptForReviewNotDropped() {
    val body = "Transaction of Rs.750.00 on A/c XX4412 on 12-12-2026 UPI Ref 634455667788. Avl Bal Rs.100.00"
    val src = Fake(listOf(Triple(1L, "VM-SBIUPI", now - 1000)), mapOf(1L to body))
    val outs = ArrayList<CaptureEngine.Outcome>()
    SmsInboxCore.run(src, SmsInboxCore.incremental(0, 0), now, "t") { outs.add(it) }
    val e = (outs.single() as CaptureEngine.Outcome.Captured).event
    assertEquals("unknown", e.fields.direction)
    assertEquals(75000L, e.fields.amountPaise)
  }

  @Test
  fun emptyInboxKeepsNoMarkAndNeverCrashes() {
    val r = SmsInboxCore.run(Fake(emptyList(), emptyMap()), SmsInboxCore.incremental(now, 0), now, "t") {}
    assertEquals(0, r.scanned)
    assertNull(r.highWaterId)
  }

  @Test
  fun historyPlanIsNinetyDaysOnlyOnExplicitRequest() {
    val h = SmsInboxCore.history(now)
    assertEquals(now - 90 * day, h.sinceMillis)
    assertEquals(0L, h.afterId)
    val later = SmsInboxCore.incremental(123L, 77L)
    assertEquals(77L, later.afterId)
    assertEquals(123L, later.sinceMillis)
  }

  @Test
  fun inboxReceiverAndNotificationPathsShareTheEventKey() {
    val t = 1797245181323L
    fun key(f: () -> CaptureEngine.Outcome) = (f() as CaptureEngine.Outcome.Captured).event.eventKey
    val sender = CaptureEngine.gateSender("JX-UNIONB-S")!!
    val inbox = key { CaptureEngine.parseSms(SmsReceiver.PSEUDO_PACKAGE, sender, union, t, "a") }
    val receiver = key { CaptureEngine.processSms(SmsReceiver.PSEUDO_PACKAGE, "JX-UNIONB-S", t, "b") { listOf(union to t) }.single() }
    val notif = key { CaptureEngine.processSms("com.google.android.apps.messaging", "JX-UNIONB-S", t + 5_000, "c") { listOf(union to 0L) }.single() }
    assertEquals(inbox, receiver)
    assertEquals(inbox, notif)
  }

  @Test
  fun inboxOutcomesMapToTheSameEventAsTheLiveReceiver() {
    val (rows, bodies) = rowsFor(listOf(samples[0]))
    val outs = ArrayList<CaptureEngine.Outcome>()
    SmsInboxCore.run(Fake(rows, bodies), SmsInboxCore.history(now), now, "t") { outs.add(it) }
    val e = (outs.single() as CaptureEngine.Outcome.Captured).event
    assertEquals(100L, 100L)
    assertEquals("sms", e.source)
    assertEquals(100L, e.fields.amountPaise)
    assertEquals("8266", e.fields.accountSuffix)
    assertEquals(141253L, e.fields.balancePaise)
  }
}
