package com.moneybin.quickpay

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.provider.ContactsContract
import android.util.Log

/**
 * "Contact" on the "who was it?" notification: a tiny translucent activity that opens the system contact picker
 * (`ACTION_PICK` on phone numbers; the picker returns the one chosen contact with a one-time read grant, so the
 * READ_CONTACTS permission is NOT needed) and saves the picked name, plus the number as an identity of that person.
 * Shows nothing of its own; cancelling the picker leaves the notification as it was.
 */
class ContactPickActivity : Activity() {
  private var key: String = ""

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    key = intent?.getStringExtra(EXTRA_KEY).orEmpty()
    if (key.isEmpty()) {
      finish()
      return
    }
    if (savedInstanceState == null) {
      try {
        startActivityForResult(
            Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI), REQ)
      } catch (e: Exception) {
        Log.w(TAG, "no contact picker: ${e.javaClass.simpleName}")
        finish()
      }
    }
  }

  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode == REQ && resultCode == RESULT_OK) {
      val uri = data?.data
      if (uri != null) {
        try {
          contentResolver.query(
              uri,
              arrayOf(
                  ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                  ContactsContract.CommonDataKinds.Phone.NUMBER),
              null, null, null)?.use { c ->
            if (c.moveToFirst()) {
              val name = c.getString(0)?.trim().orEmpty()
              val number = c.getString(1)?.trim()
              if (name.isNotEmpty()) NameActions.save(applicationContext, key, name, number, fromContact = true)
            }
          }
        } catch (e: Exception) {
          Log.w(TAG, "contact read failed: ${e.javaClass.simpleName}")
        }
      }
    }
    finish()
  }

  companion object {
    private const val TAG = "MoneyTrackQuickPay"
    private const val REQ = 41
    const val EXTRA_KEY = "event_key"

    fun intent(ctx: Context, key: String): Intent =
        Intent(ctx, ContactPickActivity::class.java)
            .putExtra(EXTRA_KEY, key)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_HISTORY)
  }
}
