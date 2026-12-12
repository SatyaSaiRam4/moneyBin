package com.moneybin

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import android.os.Bundle
import com.moneybin.lock.AppFlags

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "moneybin"

  override fun onCreate(savedInstanceState: Bundle?) {
    // Apply "hide app content in recents/screenshots" before any content is drawn.
    AppFlags.applySecureWindow(this, AppFlags.isSecureWindow(this))
    super.onCreate(null)
  }

  /**
   * Returns the instance of the [ReactActivityDelegate].
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)
}
