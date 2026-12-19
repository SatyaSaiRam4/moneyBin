package com.moneybin

import com.moneybin.scan.BatchDebouncer
import com.moneybin.scan.BatchTray
import com.moneybin.scan.StableReadFilter
import com.moneybin.scan.TrayEntry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BatchScanTest {
  private var now = 0L
  private val clock = { now }

  @Test
  fun sameCodeWithinWindowIsRejected() {
    val d = BatchDebouncer(windowMs = 2500, clock = clock)
    assertTrue(d.offer("ean_13:8901030865275"))
    now = 1000
    assertFalse(d.offer("ean_13:8901030865275"))
    now = 3000 // still in view: each sighting refreshes the timer
    assertFalse(d.offer("ean_13:8901030865275"))
  }

  @Test
  fun sameCodeAfterWindowIsAccepted() {
    val d = BatchDebouncer(windowMs = 2500, clock = clock)
    assertTrue(d.offer("a"))
    now = 2501
    assertTrue(d.offer("a"))
    now = 2600
    assertFalse(d.offer("a"))
  }

  @Test
  fun differentCodesAreAccepted() {
    val d = BatchDebouncer(windowMs = 2500, clock = clock)
    assertTrue(d.offer("a"))
    assertTrue(d.offer("b"))
    now = 10
    assertFalse(d.offer("a"))
    assertFalse(d.offer("b"))
  }

  @Test
  fun addAgainAndForgetClearTheGuard() {
    val d = BatchDebouncer(windowMs = 2500, clock = clock)
    assertTrue(d.offer("a"))
    d.allowAgain("a")
    assertTrue(d.offer("a"))
    d.forget("a")
    assertTrue(d.offer("a"))
    assertFalse(d.offer("a"))
    d.reset()
    assertTrue(d.offer("a"))
  }

  @Test
  fun stableFilterThenDebouncerAddsOncePerPickup() {
    val f = StableReadFilter(requiredHits = 2, windowMs = 1500, clock = clock)
    val d = BatchDebouncer(windowMs = 2500, clock = clock)
    val tray = BatchTray()
    var t = 0L
    // camera stays on the same pack for 5 seconds, ~10 frames a second
    while (t <= 5000) {
      now = t
      if (f.offer("x") && d.offer("x")) tray.addCode("x", "ean_13", true)
      t += 100
    }
    assertEquals(1, tray.itemCount())
    // pack leaves view for 3 s, then comes back: a second pick-up
    now = 8100
    f.offer("x")
    now = 8200
    if (f.offer("x") && d.offer("x")) tray.addCode("x", "ean_13", true)
    assertEquals(2, (tray.entries[0] as TrayEntry.Code).count)
  }

  @Test
  fun trayFoldsCountsRemovesAndSerialises() {
    val tray = BatchTray()
    assertEquals(0, tray.addCode("8901030865275", "ean_13", true))
    assertEquals(0, tray.addCode("8901030865275", "ean_13", true))
    assertEquals(1, tray.addCode("96385074", "ean_8", true))
    assertEquals(2, tray.addLabel("MRP ₹ 45.00\n\"Buy 1 Get 1\""))
    assertEquals(4, tray.itemCount())
    assertEquals(
        "[{\"kind\":\"barcode\",\"value\":\"8901030865275\",\"format\":\"ean_13\",\"checksumValid\":true,\"count\":2}," +
            "{\"kind\":\"barcode\",\"value\":\"96385074\",\"format\":\"ean_8\",\"checksumValid\":true,\"count\":1}," +
            "{\"kind\":\"label\",\"text\":\"MRP ₹ 45.00\\n\\\"Buy 1 Get 1\\\"\"}]",
        tray.toJson())
    assertTrue(tray.remove(1) is TrayEntry.Code)
    assertNull(tray.remove(5))
    assertEquals(2, tray.entries.size)
    assertEquals(3, tray.itemCount())
  }

  @Test
  fun labelPreviewPicksFirstLineWithADigit() {
    assertEquals("MRP Rs 45", BatchTray.labelPreview("\n  Tasty Chips \nMRP Rs 45\nBuy 2"))
    assertEquals("Hello", BatchTray.labelPreview("Hello\nWorld"))
    assertEquals("", BatchTray.labelPreview("  \n "))
  }
}
