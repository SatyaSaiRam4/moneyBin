package com.moneybin.capture

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.util.Log

/**
 * After a reboot or an app update, gently ask Android to bind the payment listener again.
 * Only when the user already granted notification access; does nothing otherwise.
 */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    requestRebindIfGranted(context)
    // Pick up bank SMS that arrived while the phone was off / the app updated.
    val pending = goAsync()
    Thread {
          try {
            SmsInboxReader.catchUp(context)
          } finally {
            pending.finish()
          }
        }
        .start()
  }

  companion object {
    private const val TAG = "MoneyTrackCapture"

    fun component(context: Context) = ComponentName(context, PaymentNotificationListener::class.java)

    fun hasAccess(context: Context): Boolean {
      val enabled =
          Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners").orEmpty()
      val me = component(context)
      return enabled.split(':').any { ComponentName.unflattenFromString(it) == me }
    }

    /** Returns true when a rebind was requested. */
    fun requestRebindIfGranted(context: Context): Boolean =
        try {
          if (hasAccess(context)) {
            NotificationListenerService.requestRebind(component(context))
            true
          } else false
        } catch (e: Exception) {
          Log.w(TAG, "requestRebind failed: ${e.javaClass.simpleName}")
          false
        }
  }
}
