package com.moneybin

import com.moneybin.scan.ScanLogic
import com.moneybin.scan.StableReadFilter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScanLogicTest {
  @Test
  fun ean13CheckDigit() {
    assertTrue(ScanLogic.isValidGtin("4006381333931"))
    assertTrue(ScanLogic.isValidGtin("8901030865275")) // Indian 890 prefix
    assertFalse(ScanLogic.isValidGtin("4006381333932"))
    assertFalse(ScanLogic.isValidGtin("8901030865270"))
    assertTrue(ScanLogic.checksumValid("4006381333931", "ean_13"))
    assertFalse(ScanLogic.checksumValid("4006381333930", "ean_13"))
  }

  @Test
  fun ean8AndUpcACheckDigit() {
    assertTrue(ScanLogic.isValidGtin("96385074"))
    assertFalse(ScanLogic.isValidGtin("96385075"))
    assertTrue(ScanLogic.checksumValid("96385074", "ean_8"))
    assertTrue(ScanLogic.isValidGtin("036000291452"))
    assertFalse(ScanLogic.isValidGtin("036000291453"))
    assertTrue(ScanLogic.checksumValid("036000291452", "upc_a"))
    // a valid code reported with the wrong format length is rejected
    assertFalse(ScanLogic.checksumValid("036000291452", "ean_13"))
  }

  @Test
  fun rejectsNonDigitsAndWrongLengths() {
    assertFalse(ScanLogic.isValidGtin(""))
    assertFalse(ScanLogic.isValidGtin("40063813339A1"))
    assertFalse(ScanLogic.isValidGtin("4006 381333931"))
    assertFalse(ScanLogic.isValidGtin("1234567")) // 7 digits
    assertFalse(ScanLogic.isValidGtin("12345678901")) // 11 digits
    assertFalse(ScanLogic.isValidGtin("123456789012345")) // 15 digits
    assertNull(ScanLogic.expandUpcE("0123456"))
    assertNull(ScanLogic.expandUpcE("0123456X"))
    assertNull(ScanLogic.expandUpcE("21234565")) // number system must be 0 or 1
  }

  @Test
  fun upcEExpansionAllRules() {
    // last data digit 0-2: manufacturer digits + d6 + 0000 + 3 product digits
    assertEquals("042100005264", ScanLogic.expandUpcE("04252614"))
    assertEquals("012000003455", ScanLogic.expandUpcE("01234505"))
    // 3
    assertEquals("012300000451", ScanLogic.expandUpcE("01234531"))
    // 4
    assertEquals("012340000053", ScanLogic.expandUpcE("01234543"))
    // 5-9
    assertEquals("012345000065", ScanLogic.expandUpcE("01234565"))
    for (c in listOf("04252614", "01234505", "01234531", "01234543", "01234565")) {
      assertTrue(c, ScanLogic.checksumValid(c, "upc_e"))
    }
    assertFalse(ScanLogic.checksumValid("01234566", "upc_e"))
    // ML Kit may hand back the expanded form
    assertTrue(ScanLogic.checksumValid("012345000065", "upc_e"))
  }

  @Test
  fun formatMappingAndChecksumFreeFormats() {
    assertEquals("ean_13", ScanLogic.formatName(32))
    assertEquals("ean_8", ScanLogic.formatName(64))
    assertEquals("upc_a", ScanLogic.formatName(512))
    assertEquals("upc_e", ScanLogic.formatName(1024))
    assertEquals("code_128", ScanLogic.formatName(1))
    assertEquals("qr", ScanLogic.formatName(256))
    assertEquals("unknown", ScanLogic.formatName(2048)) // PDF417 not requested
    assertEquals("unknown", ScanLogic.formatName(-1))
    assertEquals(32 or 64 or 512 or 1024 or 1 or 256, ScanLogic.SUPPORTED_FORMATS)
    assertTrue(ScanLogic.checksumValid("upi://pay?pa=shop@okaxis", "qr"))
    assertTrue(ScanLogic.checksumValid("ABC-123", "code_128"))
    assertTrue(ScanLogic.needsChecksum("upc_e"))
    assertFalse(ScanLogic.needsChecksum("qr"))
  }

  @Test
  fun stableFilterNeedsTwoReadsInWindow() {
    var now = 1_000L
    val f = StableReadFilter(requiredHits = 2, windowMs = 1500, clock = { now })
    assertFalse(f.offer("8901030865275")) // single read rejected
    now += 200
    assertTrue(f.offer("8901030865275")) // second read accepted
    // filter reset after accept
    now += 100
    assertFalse(f.offer("8901030865275"))
  }

  @Test
  fun stableFilterRejectsReadsOutsideWindowAndResetsOnChange() {
    var now = 0L
    val f = StableReadFilter(requiredHits = 2, windowMs = 1500, clock = { now })
    assertFalse(f.offer("A"))
    now += 1600 // too late: starts over
    assertFalse(f.offer("A"))
    now += 100
    assertFalse(f.offer("B")) // value change resets
    now += 100
    assertFalse(f.offer("A"))
    now += 100
    assertTrue(f.offer("A"))
    f.offer("C")
    f.reset()
    assertFalse(f.offer("C"))
  }
}
