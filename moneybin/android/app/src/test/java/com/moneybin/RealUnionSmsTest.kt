package com.moneybin

import com.moneybin.capture.CaptureEngine
import org.junit.Assert.assertTrue
import org.junit.Test

/** The real Union Bank SMS that was missed on 14 Dec 2026 (Google Messages, sender JX-UNIONB-S). */
class RealUnionSmsTest {
  @Test
  fun realUnionBankCreditIsCaptured() {
    val body =
        "A/c *8266 Credited for Rs:1.00 on 14-12-2026 16:16:09 by Mob Bk ref no 671456989325 Avl Bal Rs:1412.53.Never Share OTP/PIN/CVV-Union Bank of India"
    val out =
        CaptureEngine.processSms("com.google.android.apps.messaging", "JX-UNIONB-S", 1797245181323L, "test") {
          listOf(body to 1797245181323L)
        }
    assertTrue(out.single() is CaptureEngine.Outcome.Captured)
  }

  @Test
  fun directSmsAndNotificationGiveTheSameEventKey() {
    val body =
        "A/c *8266 Credited for Rs:1.00 on 14-12-2026 16:16:09 by Mob Bk ref no 671456989325 Avl Bal Rs:1412.53.Never Share OTP/PIN/CVV-Union Bank of India"
    fun key(pkg: String) =
        (CaptureEngine.processSms(pkg, "JX-UNIONB-S", 1797245181323L, "t") { listOf(body to 1797245181323L) }
                .single() as CaptureEngine.Outcome.Captured)
            .event
            .eventKey
    // The same SMS seen by the SMS receiver and by the Google Messages notification is queued once.
    org.junit.Assert.assertEquals(key("com.google.android.apps.messaging"), key(com.moneybin.capture.SmsReceiver.PSEUDO_PACKAGE))
  }

  @Test
  fun redactedNotificationIsNotCaptured() {
    // What Android 15+ shows a notification reader for an SMS that mentions OTP.
    val out =
        CaptureEngine.processSms("com.google.android.apps.messaging", "Messages", 1L, "t") {
          listOf("Sensitive notification content hidden" to 1L)
        }
    assertTrue(out.single() is CaptureEngine.Outcome.IgnoredPersonal)
  }
}
