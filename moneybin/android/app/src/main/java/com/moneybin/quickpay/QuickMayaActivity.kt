package com.moneybin.quickpay

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

/**
 * "🎙 Maya" on a payment notification: a SMALL translucent card over whatever the user was doing, not the
 * MoneyTrack screen. It hosts the `QuickMaya` React root (src/quickpay/QuickMaya.tsx) in the app's single JS
 * runtime, so speech, voice and the API client are the same as everywhere else.
 *
 * - Locked phone: not shown over the lock screen; the system asks the user to unlock first.
 * - Own task, singleInstance, not in Recents; every launch is a fresh instance (CLEAR_TASK) for the new payment.
 */
class QuickMayaActivity : ReactActivity() {

  override fun getMainComponentName(): String = "QuickMaya"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      object : DefaultReactActivityDelegate(this, mainComponentName) {
        override fun getLaunchOptions(): Bundle =
            Bundle().apply { putString("eventKey", intent?.getStringExtra(EXTRA_KEY).orEmpty()) }
      }

  override fun onCreate(savedInstanceState: Bundle?) {
    val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
    if (km?.isKeyguardLocked == true) {
      // never over the lock screen: ask to unlock, then the card continues
      km.requestDismissKeyguard(this, null)
    }
    super.onCreate(null)
  }

  companion object {
    const val EXTRA_KEY = "event_key"

    fun intent(ctx: Context, key: String): Intent =
        Intent(ctx, QuickMayaActivity::class.java)
            .putExtra(EXTRA_KEY, key)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
  }
}
