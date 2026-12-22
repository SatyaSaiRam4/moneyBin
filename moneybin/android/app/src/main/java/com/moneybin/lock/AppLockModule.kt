package com.moneybin.lock

import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import android.provider.Settings
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.moneybin.capture.SecurePrefs

/**
 * App lock: system biometric prompt (with device-credential fallback) plus an app PIN.
 *
 * The PIN is stored only as a salted PBKDF2 hash in encrypted prefs, with a growing lockout
 * after repeated wrong attempts. Rejection codes for authenticate(): CANCELLED, LOCKOUT,
 * UNAVAILABLE, NO_ACTIVITY, FAILED.
 */
class AppLockModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

  @Volatile private var prefs: SharedPreferences? = null

  private fun prefs(): SharedPreferences =
      prefs ?: synchronized(this) { prefs ?: SecurePrefs.open(ctx, PREFS).also { prefs = it } }

  override fun getName(): String = NAME

  private fun bm(): BiometricManager = BiometricManager.from(ctx)

  private fun strongOk(m: BiometricManager): Boolean =
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
          m.canAuthenticate(BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS

  private fun authenticators(m: BiometricManager = bm()): Int =
      BiometricLogic.authenticators(Build.VERSION.SDK_INT, strongOk(m))

  /**
   * {biometric: "available" | "none_enrolled" | "unavailable", biometricClass: "strong" | "weak" | "none",
   * deviceAuth: biometric OR screen lock usable}.
   */
  @ReactMethod
  fun getBiometricStatus(promise: Promise) {
    try {
      val m = bm()
      val strong =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) m.canAuthenticate(BIOMETRIC_STRONG)
          else BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE
      val weak = m.canAuthenticate(BIOMETRIC_WEAK)
      val result = Arguments.createMap()
      result.putString("biometric", BiometricLogic.status(strong, weak))
      result.putString("biometricClass", BiometricLogic.biometricClass(strong, weak))
      result.putBoolean(
          "deviceAuth", m.canAuthenticate(authenticators(m)) == BiometricManager.BIOMETRIC_SUCCESS)
      promise.resolve(result)
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  /** Opens the phone's "add a fingerprint" screen (falls back to security settings). */
  @ReactMethod
  fun openBiometricEnroll(promise: Promise) {
    val sdk = Build.VERSION.SDK_INT
    val intent =
        Intent(BiometricLogic.enrollAction(sdk)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).apply {
          if (sdk >= Build.VERSION_CODES.R) {
            putExtra(
                Settings.EXTRA_BIOMETRIC_AUTHENTICATORS_ALLOWED,
                BIOMETRIC_STRONG or BIOMETRIC_WEAK)
          }
        }
    try {
      ctx.startActivity(intent)
      promise.resolve(true)
    } catch (e: Exception) {
      try {
        ctx.startActivity(
            Intent(Settings.ACTION_SECURITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        promise.resolve(true)
      } catch (e2: Exception) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun authenticate(title: String, subtitle: String?, promise: Promise) {
    val activity = ctx.currentActivity as? FragmentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    UiThreadUtil.runOnUiThread {
      try {
        val m = BiometricManager.from(activity)
        val allowed = authenticators(m)
        if (m.canAuthenticate(allowed) !=
            BiometricManager.BIOMETRIC_SUCCESS) {
          promise.reject("UNAVAILABLE", "No fingerprint, face or screen lock is set up")
          return@runOnUiThread
        }
        var settled = false
        val prompt =
            BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(activity),
                object : BiometricPrompt.AuthenticationCallback() {
                  override fun onAuthenticationSucceeded(
                      result: BiometricPrompt.AuthenticationResult
                  ) {
                    if (settled) return
                    settled = true
                    promise.resolve(true)
                  }

                  override fun onAuthenticationError(code: Int, msg: CharSequence) {
                    if (settled) return
                    settled = true
                    val c = BiometricLogic.errorCode(code)
                    promise.reject(c, msg.toString())
                  }
                  // onAuthenticationFailed: a single bad read; the prompt stays open.
                })
        val info =
            BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .apply { if (!subtitle.isNullOrBlank()) setSubtitle(subtitle) }
                .setAllowedAuthenticators(allowed)
                .build()
        prompt.authenticate(info)
      } catch (e: Exception) {
        promise.reject("FAILED", e.message ?: "Authentication failed", e)
      }
    }
  }

  @ReactMethod
  fun hasPin(promise: Promise) {
    try {
      promise.resolve(prefs().getString(KEY_PIN, null) != null)
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  @ReactMethod
  fun setPin(pin: String, promise: Promise) {
    try {
      if (!PinHasher.isValidPin(pin)) {
        promise.reject("INVALID_PIN", "PIN must be 4 to 6 digits")
        return
      }
      prefs()
          .edit()
          .putString(KEY_PIN, PinHasher.hash(pin))
          .putInt(KEY_FAILS, 0)
          .putLong(KEY_UNTIL, 0)
          .commit()
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  @ReactMethod
  fun clearPin(promise: Promise) {
    try {
      prefs().edit().remove(KEY_PIN).remove(KEY_FAILS).remove(KEY_UNTIL).commit()
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  /** Resolves {ok, lockedForMs, failures}. Hashing runs off the UI thread. */
  @ReactMethod
  fun verifyPin(pin: String, promise: Promise) {
    Thread {
          try {
            val p = prefs()
            val now = System.currentTimeMillis()
            val until = p.getLong(KEY_UNTIL, 0)
            val out = Arguments.createMap()
            if (until > now) {
              out.putBoolean("ok", false)
              out.putDouble("lockedForMs", (until - now).toDouble())
              out.putInt("failures", p.getInt(KEY_FAILS, 0))
              promise.resolve(out)
              return@Thread
            }
            val stored = p.getString(KEY_PIN, null)
            val ok = stored != null && PinHasher.verify(pin, stored)
            if (ok) {
              p.edit().putInt(KEY_FAILS, 0).putLong(KEY_UNTIL, 0).commit()
              out.putBoolean("ok", true)
              out.putDouble("lockedForMs", 0.0)
              out.putInt("failures", 0)
            } else {
              val fails = p.getInt(KEY_FAILS, 0) + 1
              val wait = PinHasher.lockoutMs(fails)
              p.edit().putInt(KEY_FAILS, fails).putLong(KEY_UNTIL, if (wait > 0) now + wait else 0).commit()
              out.putBoolean("ok", false)
              out.putDouble("lockedForMs", wait.toDouble())
              out.putInt("failures", fails)
            }
            promise.resolve(out)
          } catch (e: Exception) {
            promise.reject("FAILED", e)
          }
        }
        .start()
  }

  /** Hide app content in recents and block screenshots (FLAG_SECURE). Persisted for cold starts. */
  @ReactMethod
  fun setSecureWindow(enabled: Boolean, promise: Promise) {
    try {
      AppFlags.setSecureWindow(ctx, enabled)
      val activity = ctx.currentActivity
      if (activity != null) {
        UiThreadUtil.runOnUiThread { AppFlags.applySecureWindow(activity, enabled) }
      }
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("FAILED", e)
    }
  }

  @ReactMethod
  fun isSecureWindow(promise: Promise) {
    promise.resolve(AppFlags.isSecureWindow(ctx))
  }

  companion object {
    const val NAME = "AppLockModule"
    private const val PREFS = "moneytrack_app_lock"
    private const val KEY_PIN = "pin_hash"
    private const val KEY_FAILS = "pin_failures"
    private const val KEY_UNTIL = "pin_locked_until"
  }
}
