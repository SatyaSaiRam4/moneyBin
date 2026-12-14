package com.moneybin

import com.moneybin.capture.CaptureOwnership
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptureOwnershipTest {
  private val a = "11111111-aaaa"
  private val b = "22222222-bbbb"

  @Test
  fun taggedEventsOnlyVisibleToTheirOwner() {
    assertTrue(CaptureOwnership.visibleTo(a, a, a))
    assertFalse(CaptureOwnership.visibleTo(a, a, b))
    // capture moved to B later: A's queued events still belong to A
    assertFalse(CaptureOwnership.visibleTo(a, b, b))
    assertTrue(CaptureOwnership.visibleTo(a, b, a))
  }

  @Test
  fun signedOutSeesNothing() {
    assertFalse(CaptureOwnership.visibleTo(a, a, null))
    assertFalse(CaptureOwnership.visibleTo(null, a, ""))
  }

  @Test
  fun untaggedEventsBelongToBoundOwner() {
    assertTrue(CaptureOwnership.visibleTo(null, a, a))
    assertFalse(CaptureOwnership.visibleTo(null, a, b))
    assertFalse(CaptureOwnership.visibleTo(null, null, a))
    assertEquals(a, CaptureOwnership.ownerOf("", a))
  }

  @Test
  fun tagForIgnoresBlank() {
    assertNull(CaptureOwnership.tagFor(null))
    assertNull(CaptureOwnership.tagFor(" "))
    assertEquals(a, CaptureOwnership.tagFor(a))
  }
}
