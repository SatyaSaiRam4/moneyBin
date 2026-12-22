package com.moneybin

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import com.moneybin.lock.BiometricLogic
import org.junit.Assert.assertEquals
import org.junit.Test

/** Fingerprint unlock: availability, prompt options, error mapping and the enrol screen per Android version. */
class BiometricLogicTest {
  private val ok = BiometricManager.BIOMETRIC_SUCCESS
  private val none = BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED
  private val noHw = BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE

  @Test
  fun statusPrefersAnyUsableClass() {
    assertEquals("available", BiometricLogic.status(ok, ok))
    assertEquals("available", BiometricLogic.status(none, ok)) // weak face only
    assertEquals("none_enrolled", BiometricLogic.status(none, none))
    assertEquals("none_enrolled", BiometricLogic.status(noHw, none))
    assertEquals("unavailable", BiometricLogic.status(noHw, noHw))
  }

  @Test
  fun biometricClass() {
    assertEquals("strong", BiometricLogic.biometricClass(ok, ok))
    assertEquals("weak", BiometricLogic.biometricClass(none, ok))
    assertEquals("none", BiometricLogic.biometricClass(none, none))
  }

  @Test
  fun screenLockIsAlwaysAFallback() {
    assertEquals(BIOMETRIC_STRONG or DEVICE_CREDENTIAL, BiometricLogic.authenticators(34, true))
    assertEquals(BIOMETRIC_WEAK or DEVICE_CREDENTIAL, BiometricLogic.authenticators(34, false))
    // Android 9–10 cannot combine STRONG with the screen lock
    assertEquals(BIOMETRIC_WEAK or DEVICE_CREDENTIAL, BiometricLogic.authenticators(29, true))
  }

  @Test
  fun errorCodes() {
    assertEquals("CANCELLED", BiometricLogic.errorCode(BiometricPrompt.ERROR_USER_CANCELED))
    assertEquals("CANCELLED", BiometricLogic.errorCode(BiometricPrompt.ERROR_NEGATIVE_BUTTON))
    assertEquals("CANCELLED", BiometricLogic.errorCode(BiometricPrompt.ERROR_CANCELED))
    assertEquals("LOCKOUT", BiometricLogic.errorCode(BiometricPrompt.ERROR_LOCKOUT))
    assertEquals("LOCKOUT", BiometricLogic.errorCode(BiometricPrompt.ERROR_LOCKOUT_PERMANENT))
    assertEquals("UNAVAILABLE", BiometricLogic.errorCode(BiometricPrompt.ERROR_NO_BIOMETRICS))
    assertEquals("UNAVAILABLE", BiometricLogic.errorCode(BiometricPrompt.ERROR_HW_NOT_PRESENT))
    assertEquals("FAILED", BiometricLogic.errorCode(BiometricPrompt.ERROR_TIMEOUT))
  }

  @Test
  fun enrolScreenPerVersion() {
    assertEquals("android.settings.BIOMETRIC_ENROLL", BiometricLogic.enrollAction(30))
    assertEquals("android.settings.FINGERPRINT_ENROLL", BiometricLogic.enrollAction(28))
    assertEquals("android.settings.SECURITY_SETTINGS", BiometricLogic.enrollAction(26))
  }
}
