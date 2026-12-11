package com.moneybin.notify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject

/** Handles "Snooze 1 day" and "Don't remind" buttons on reminder notifications. */
class NotifyActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val raw = intent.getStringExtra("note") ?: return
    val j =
        try {
          JSONObject(raw)
        } catch (_: Exception) {
          return
        }
    val note =
        LocalNote(
            id = j.optString("id"),
            channel = j.optString("channel", Notifier.CH_REMINDERS),
            title = j.optString("title"),
            body = j.optString("body"),
            link = j.optString("link").ifBlank { null },
            group = j.optString("group", Notifier.CH_REMINDERS),
            snoozable = true,
        )
    if (note.id.isBlank()) return
    NotificationManagerCompat.from(context).cancel(NotifyLogic.intId(note.id))
    when (intent.action) {
      ACTION_SNOOZE ->
          Notifier.scheduleAt(context, note, System.currentTimeMillis() + 24L * 60 * 60 * 1000)
      ACTION_DISABLE -> {
        NotifyConfig.setDisabled(context, note.id, true)
        Notifier.cancel(context, note.id)
      }
    }
  }

  companion object {
    const val ACTION_SNOOZE = "com.moneybin.notify.SNOOZE"
    const val ACTION_DISABLE = "com.moneybin.notify.DISABLE"
  }
}
