package com.moneybin.pickers

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.ContactsContract
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Picks ONE phone contact through the system contacts app (ACTION_PICK). The result URI carries a
 * temporary read grant for that single contact, so READ_CONTACTS is not requested and the address
 * book is never read or uploaded. Resolves {name, phone}; rejects CANCELLED, NO_ACTIVITY, BUSY,
 * FAILED.
 */
class ContactPickerModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx), ActivityEventListener {

  private var pending: Promise? = null

  init {
    ctx.addActivityEventListener(this)
  }

  override fun getName(): String = NAME

  @ReactMethod
  fun pick(promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    if (pending != null) {
      promise.reject("BUSY", "The contact picker is already open")
      return
    }
    pending = promise
    try {
      activity.startActivityForResult(
          Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI),
          REQUEST_CODE)
    } catch (e: Exception) {
      pending = null
      promise.reject("FAILED", e.message ?: "No contacts app available", e)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQUEST_CODE) return
    val promise = pending ?: return
    pending = null
    val uri: Uri? = data?.data
    if (resultCode != Activity.RESULT_OK || uri == null) {
      promise.reject("CANCELLED", "No contact chosen")
      return
    }
    try {
      val cols =
          arrayOf(
              ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
              ContactsContract.CommonDataKinds.Phone.NUMBER)
      ctx.contentResolver.query(uri, cols, null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          val out = Arguments.createMap()
          out.putString("name", c.getString(0) ?: "")
          out.putString("phone", c.getString(1) ?: "")
          promise.resolve(out)
          return
        }
      }
      promise.reject("FAILED", "Could not read the chosen contact")
    } catch (e: Exception) {
      promise.reject("FAILED", e.message ?: "Could not read the chosen contact", e)
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  companion object {
    const val NAME = "ContactPickerModule"
    private const val REQUEST_CODE = 0x4D55
  }
}
