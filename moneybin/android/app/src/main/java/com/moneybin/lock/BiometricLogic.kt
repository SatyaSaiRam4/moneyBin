package com.moneybin.lock

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt

/**
 * Pure decisions behind fingerprint unlock (unit-tested in BiometricLogicTest, no Android runtime needed).
 *
 * - Class 3 (STRONG) biometrics are preferred; a phone that only has class 2 (WEAK, e.g. some face unlocks)
 *   still counts as "available".
 * - The phone's own screen lock (DEVICE_CREDENTIAL) is always allowed in the prompt, so a failed sensor or a
 *   biometric lockout never strands the user. Android 9–10 cannot combine STRONG with DEVICE_CREDENTIAL, so
 *   those versions use WEAK.
 */
object BiometricLogic {
  /** Android 11 (API 30): STRONG | DEVICE_CREDENTIAL allowed; ACTION_BIOMETRIC_ENROLL exists. */
  private const val API_R = 30
  /** Android 9 (API 28): ACTION_FINGERPRINT_ENROLL exists. */
  private const val API_P = 28

  /** "available" | "none_enrolled" | "unavailable" from the STRONG and WEAK canAuthenticate() answers. */
  fun status(strong: Int, weak: Int): String =
      when {
        strong == BiometricManager.BIOMETRIC_SUCCESS || weak == BiometricManager.BIOMETRIC_SUCCESS ->
            "available"
        strong == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ||
            weak == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "none_enrolled"
        else -> "unavailable"
      }

  /** "strong" | "weak" | "none": which biometric class the phone can use right now. */
  fun biometricClass(strong: Int, weak: Int): String =
      when {
        strong == BiometricManager.BIOMETRIC_SUCCESS -> "strong"
        weak == BiometricManager.BIOMETRIC_SUCCESS -> "weak"
        else -> "none"
      }

  /** Authenticators for the prompt: best biometric class + the phone's screen lock. */
  fun authenticators(sdk: Int, strongOk: Boolean): Int =
      if (sdk >= API_R && strongOk) BIOMETRIC_STRONG or DEVICE_CREDENTIAL
      else BIOMETRIC_WEAK or DEVICE_CREDENTIAL

  /** BiometricPrompt error → the JS rejection code (CANCELLED, LOCKOUT, UNAVAILABLE, FAILED). */
  fun errorCode(code: Int): String =
      when (code) {
        BiometricPrompt.ERROR_USER_CANCELED,
        BiometricPrompt.ERROR_NEGATIVE_BUTTON,
        BiometricPrompt.ERROR_CANCELED -> "CANCELLED"
        BiometricPrompt.ERROR_LOCKOUT,
        BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> "LOCKOUT"
        BiometricPrompt.ERROR_NO_BIOMETRICS,
        BiometricPrompt.ERROR_HW_NOT_PRESENT,
        BiometricPrompt.ERROR_HW_UNAVAILABLE,
        BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL -> "UNAVAILABLE"
        else -> "FAILED"
      }

  /** Settings screen that lets the user add a fingerprint on this Android version. */
  fun enrollAction(sdk: Int): String =
      when {
        sdk >= API_R -> "android.settings.BIOMETRIC_ENROLL"
        sdk >= API_P -> "android.settings.FINGERPRINT_ENROLL"
        else -> "android.settings.SECURITY_SETTINGS"
      }
}
