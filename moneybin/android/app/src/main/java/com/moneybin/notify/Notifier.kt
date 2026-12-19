package com.moneybin.notify

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.moneybin.MainActivity
import com.moneybin.R
import java.util.Calendar
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/** A local notification. [id] is a stable string key (e.g. "due:<obligationId>"). */
data class LocalNote(
    val id: String,
    val channel: String,
    val title: String,
    val body: String,
    val link: String?,
    val group: String = channel,
    /** Offer "Snooze 1 day" / "Don't remind" actions. */
    val snoozable: Boolean = false,
) {
  fun toData(): Data =
      Data.Builder()
          .putString("id", id)
          .putString("channel", channel)
          .putString("title", title)
          .putString("body", body)
          .putString("link", link)
          .putString("group", group)
          .putBoolean("snoozable", snoozable)
          .build()

  companion object {
    fun fromData(d: Data): LocalNote? {
      val id = d.getString("id") ?: return null
      return LocalNote(
          id = id,
          channel = d.getString("channel") ?: Notifier.CH_REMINDERS,
          title = d.getString("title").orEmpty(),
          body = d.getString("body").orEmpty(),
          link = d.getString("link"),
          group = d.getString("group") ?: Notifier.CH_REMINDERS,
          snoozable = d.getBoolean("snoozable", false),
      )
    }
  }
}

object Notifier {
  const val CH_PAYMENTS = "payments"
  const val CH_REMINDERS = "reminders"
  const val CH_BUDGETS = "budgets"
  const val WORK_TAG = "mt-local-notify"

  fun ensureChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = context.getSystemService(NotificationManager::class.java) ?: return
    fun ch(id: String, name: Int, desc: Int, importance: Int) =
        NotificationChannel(id, context.getString(name), importance).apply {
          description = context.getString(desc)
          lockscreenVisibility = android.app.Notification.VISIBILITY_PRIVATE
        }
    nm.createNotificationChannels(
        listOf(
            ch(CH_PAYMENTS, R.string.channel_payments, R.string.channel_payments_desc,
                NotificationManager.IMPORTANCE_DEFAULT),
            ch(CH_REMINDERS, R.string.channel_reminders, R.string.channel_reminders_desc,
                NotificationManager.IMPORTANCE_DEFAULT),
            ch(CH_BUDGETS, R.string.channel_budgets, R.string.channel_budgets_desc,
                NotificationManager.IMPORTANCE_DEFAULT),
        ))
  }

  fun canPost(context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= 33 &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED)
        return false
    return NotificationManagerCompat.from(context).areNotificationsEnabled()
  }

  private fun channelAllowed(cfg: NotifyConfig.Config, channel: String): Boolean =
      when (channel) {
        CH_PAYMENTS -> cfg.paymentPrompts
        CH_BUDGETS -> cfg.budgets
        else -> cfg.reminders
      }

  /**
   * Posts now, or defers to the end of quiet hours. Returns true if posted or deferred.
   * Honours per-channel preferences and per-item "don't remind" choices.
   */
  fun postOrDefer(context: Context, note: LocalNote): Boolean {
    val cfg = NotifyConfig.read(context)
    if (!channelAllowed(cfg, note.channel)) return false
    if (note.id in NotifyConfig.disabledIds(context)) return false
    if (cfg.quietEnabled) {
      val start = NotifyLogic.parseHm(cfg.quietStart)
      val end = NotifyLogic.parseHm(cfg.quietEnd)
      if (start != null && end != null) {
        val now = Calendar.getInstance()
        val minute = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
        if (NotifyLogic.isQuiet(minute, start, end)) {
          scheduleAt(context, note, NotifyLogic.quietEndAfter(now, end))
          return true
        }
      }
    }
    return post(context, note, cfg)
  }

  private fun post(context: Context, note: LocalNote, cfg: NotifyConfig.Config): Boolean {
    if (!canPost(context)) return false
    ensureChannels(context)
    val notifId = NotifyLogic.intId(note.id)
    val tap =
        Intent(context, MainActivity::class.java).apply {
          action = Intent.ACTION_VIEW
          if (note.link != null) data = Uri.parse(note.link)
          addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val contentIntent = PendingIntent.getActivity(context, notifId, tap, flags)
    val publicVersion =
        NotificationCompat.Builder(context, note.channel)
            .setSmallIcon(R.drawable.ic_stat_moneytrack)
            .setColor(ContextCompat.getColor(context, R.color.notification_accent))
            .setContentTitle(cfg.publicText)
            .build()
    val b =
        NotificationCompat.Builder(context, note.channel)
            .setSmallIcon(R.drawable.ic_stat_moneytrack)
            .setColor(ContextCompat.getColor(context, R.color.notification_accent))
            .setContentTitle(note.title)
            .setContentText(note.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(note.body))
            .setAutoCancel(true)
            .setContentIntent(contentIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion)
            .setCategory(
                if (note.channel == CH_PAYMENTS) NotificationCompat.CATEGORY_STATUS
                else NotificationCompat.CATEGORY_REMINDER)
    // "Ask Maya": a captured payment with no purpose yet can be answered by voice. Opens Maya listening,
    // with that payment as context (moneytrack://maya?payment=<key>&a=..&t=..).
    val link = note.link
    if (note.channel == CH_PAYMENTS && link != null && link.startsWith("moneytrack://payment/")) {
      val mayaLink =
          "moneytrack://maya?payment=" + link.removePrefix("moneytrack://payment/").replaceFirst("?", "&") +
              "&listen=1&src=notification"
      val ask =
          Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse(mayaLink)
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
          }
      b.addAction(0, context.getString(R.string.notification_ask_maya),
          PendingIntent.getActivity(context, NotifyLogic.intId(note.id + "maya"), ask, flags))
    }
    if (note.snoozable) {
      b.addAction(0, cfg.snoozeLabel, actionIntent(context, note, NotifyActionReceiver.ACTION_SNOOZE))
      b.addAction(0, cfg.disableLabel, actionIntent(context, note, NotifyActionReceiver.ACTION_DISABLE))
    }
    return try {
      NotificationManagerCompat.from(context).notify(notifId, b.build())
      true
    } catch (_: SecurityException) {
      false
    }
  }

  private fun actionIntent(context: Context, note: LocalNote, action: String): PendingIntent {
    val i =
        Intent(context, NotifyActionReceiver::class.java).apply {
          this.action = action
          putExtra("note", JSONObject()
              .put("id", note.id)
              .put("channel", note.channel)
              .put("title", note.title)
              .put("body", note.body)
              .put("link", note.link ?: "")
              .put("group", note.group)
              .toString())
        }
    val code = NotifyLogic.intId(note.id + action)
    return PendingIntent.getBroadcast(
        context, code, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun scheduleAt(context: Context, note: LocalNote, atMillis: Long) {
    val delay = (atMillis - System.currentTimeMillis()).coerceAtLeast(0)
    val req =
        OneTimeWorkRequestBuilder<NotifyWorker>()
            .setInitialDelay(delay, TimeUnit.MILLISECONDS)
            .setInputData(note.toData())
            .addTag(WORK_TAG)
            .addTag("$WORK_TAG:${note.group}")
            .build()
    WorkManager.getInstance(context)
        .enqueueUniqueWork(workName(note.id), ExistingWorkPolicy.REPLACE, req)
  }

  fun cancel(context: Context, id: String) {
    WorkManager.getInstance(context).cancelUniqueWork(workName(id))
    NotificationManagerCompat.from(context).cancel(NotifyLogic.intId(id))
  }

  fun cancelGroup(context: Context, group: String) {
    WorkManager.getInstance(context).cancelAllWorkByTag("$WORK_TAG:$group")
  }

  private fun workName(id: String) = "mt-notify:$id"
}
