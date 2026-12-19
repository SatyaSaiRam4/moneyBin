package com.moneybin

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import android.os.Bundle
import android.content.Intent
import android.net.Uri
import com.moneybin.lock.AppFlags
import com.moneybin.voice.AppVisibility

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "moneybin"

  override fun onCreate(savedInstanceState: Bundle?) {
    // Apply "hide app content in recents/screenshots" before any content is drawn.
    AppFlags.applySecureWindow(this, AppFlags.isSecureWindow(this))
    mapAssist(intent)
    super.onCreate(null)
  }

  /** The system Assist gesture / voice command opens Maya already listening (read by the JS link handler). */
  private fun mapAssist(i: Intent?) {
    if (i == null) return
    when (i.action) {
      Intent.ACTION_ASSIST, Intent.ACTION_VOICE_COMMAND, "android.intent.action.VOICE_ASSIST" -> {
        i.action = Intent.ACTION_VIEW
        i.data = Uri.parse("moneytrack://maya?listen=1&src=assist")
      }
    }
  }

  override fun onNewIntent(intent: Intent) {
    mapAssist(intent)
    super.onNewIntent(intent)
  }

  override fun onResume() {
    super.onResume()
    AppVisibility.visible = true
  }

  override fun onPause() {
    AppVisibility.visible = false
    super.onPause()
  }

  /**
   * Returns the instance of the [ReactActivityDelegate].
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)
}
