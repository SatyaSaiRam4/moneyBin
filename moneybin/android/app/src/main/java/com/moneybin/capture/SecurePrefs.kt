package com.moneybin.capture

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

object SecurePrefs {
  private const val TAG = "MoneyTrackSecurePrefs"

  /** Opens an EncryptedSharedPreferences file; if the keyset is unreadable, wipes and recreates it. */
  fun open(context: Context, name: String): SharedPreferences {
    val app = context.applicationContext
    return try {
      create(app, name)
    } catch (e: Exception) {
      Log.w(TAG, "Encrypted prefs '$name' unreadable, resetting", e)
      app.deleteSharedPreferences(name)
      create(app, name)
    }
  }

  private fun create(context: Context, name: String): SharedPreferences {
    val masterKey =
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build()
    return EncryptedSharedPreferences.create(
        context,
        name,
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )
  }
}
