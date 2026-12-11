package com.moneybin

import android.content.SharedPreferences
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.moneybin.capture.SecurePrefs

class SecureStoreModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx) {

  @Volatile private var prefs: SharedPreferences? = null

  private fun prefs(): SharedPreferences =
      prefs ?: synchronized(this) { prefs ?: SecurePrefs.open(ctx, PREFS).also { prefs = it } }

  override fun getName(): String = NAME

  @ReactMethod
  fun getItem(key: String, promise: Promise) {
    try {
      promise.resolve(prefs().getString(key, null))
    } catch (e: Exception) {
      promise.reject("E_SECURE_STORE", e)
    }
  }

  @ReactMethod
  fun setItem(key: String, value: String, promise: Promise) {
    try {
      prefs().edit().putString(key, value).commit()
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("E_SECURE_STORE", e)
    }
  }

  @ReactMethod
  fun removeItem(key: String, promise: Promise) {
    try {
      prefs().edit().remove(key).commit()
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("E_SECURE_STORE", e)
    }
  }

  companion object {
    const val NAME = "SecureStoreModule"
    private const val PREFS = "moneytrack_secure_store"
  }
}
