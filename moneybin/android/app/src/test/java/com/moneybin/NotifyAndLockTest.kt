package com.moneybin

import com.moneybin.lock.PinHasher
import com.moneybin.notify.NotifyLogic
import com.moneybin.pickers.DocumentPickerModule
import java.util.Calendar
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NotifyAndLockTest {

  @Test
  fun pinHashRoundTrip() {
    val stored = PinHasher.hash("482915", iterations = 1000)
    assertTrue(PinHasher.verify("482915", stored))
    assertFalse(PinHasher.verify("482916", stored))
    assertFalse(PinHasher.verify("48291", stored))
    assertFalse(stored.contains("482915"))
  }

  @Test
  fun pinHashesAreSalted() {
    val a = PinHasher.hash("1234", iterations = 1000)
    val b = PinHasher.hash("1234", iterations = 1000)
    assertTrue(a != b)
  }

  @Test
  fun pinValidation() {
    assertTrue(PinHasher.isValidPin("1234"))
    assertTrue(PinHasher.isValidPin("123456"))
    assertFalse(PinHasher.isValidPin("123"))
    assertFalse(PinHasher.isValidPin("1234567"))
    assertFalse(PinHasher.isValidPin("12a4"))
  }

  @Test
  fun lockoutGrows() {
    assertEquals(0, PinHasher.lockoutMs(4))
    assertEquals(30_000, PinHasher.lockoutMs(5))
    assertEquals(60_000, PinHasher.lockoutMs(6))
    assertEquals(15 * 60_000L, PinHasher.lockoutMs(40))
  }

  @Test
  fun quietHoursWrapMidnight() {
    val s = NotifyLogic.parseHm("22:00")!!
    val e = NotifyLogic.parseHm("07:00")!!
    assertTrue(NotifyLogic.isQuiet(23 * 60, s, e))
    assertTrue(NotifyLogic.isQuiet(3 * 60, s, e))
    assertFalse(NotifyLogic.isQuiet(7 * 60, s, e))
    assertFalse(NotifyLogic.isQuiet(12 * 60, s, e))
    assertTrue(NotifyLogic.isQuiet(13 * 60, 12 * 60, 14 * 60))
    assertFalse(NotifyLogic.isQuiet(13 * 60, 600, 600))
  }

  @Test
  fun quietEndIsInFuture() {
    val now = Calendar.getInstance().apply { set(2026, 11, 11, 23, 30, 0) }
    val end = Calendar.getInstance().apply { timeInMillis = NotifyLogic.quietEndAfter(now, 7 * 60) }
    assertEquals(12, end.get(Calendar.DAY_OF_MONTH))
    assertEquals(7, end.get(Calendar.HOUR_OF_DAY))
  }

  @Test
  fun rupeesUseIndianGrouping() {
    assertEquals("₹450", NotifyLogic.formatRupees(45000))
    assertEquals("₹1,23,456.78", NotifyLogic.formatRupees(12345678))
    assertEquals("₹12,34,567", NotifyLogic.formatRupees(123456700))
    assertEquals("₹999.05", NotifyLogic.formatRupees(99905))
  }

  @Test
  fun templatesFill() {
    assertEquals(
        "₹450 to Swiggy — what was it for?",
        NotifyLogic.fill("{amount} to {name} — what was it for?", mapOf("amount" to "₹450", "name" to "Swiggy")))
  }

  @Test
  fun documentTextDecoding() {
    val bom = byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte()) + "a,b\n1,2".toByteArray()
    assertEquals("a,b\n1,2", DocumentPickerModule.decodeText(bom))
    val latin = byteArrayOf(0x63, 0x61, 0x66, 0xE9.toByte())
    assertEquals("café", DocumentPickerModule.decodeText(latin))
    assertTrue(DocumentPickerModule.isTextLike("text/comma-separated-values", "x.csv"))
    assertFalse(DocumentPickerModule.isTextLike("application/pdf", "s.pdf"))
    assertEquals("application/pdf", DocumentPickerModule.guessMime("Statement.PDF"))
  }
}
