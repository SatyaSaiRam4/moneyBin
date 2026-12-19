package com.moneybin.quickpay

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import com.moneybin.MainActivity
import com.moneybin.R
import com.moneybin.notify.NotifyConfig
import com.moneybin.notify.NotifyLogic
import com.moneybin.notify.Notifier
import java.util.Calendar
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/**
 * The compact "what was it for?" notification for a payment captured on its own.
 *
 *   Paid ₹1 · Union ••8266
 *   To BOSET · What was it for?            [Add note]  [🎙 Maya]
 *
 * One notification per payment, only once; quiet by default (own low-importance channel: no sound, no
 * heads-up); lock screen shows only "Payment noted"; amounts follow "Hide amounts". "Add note" is an inline
 * reply handled with no UI ([PaymentNoteReceiver]); "Maya" opens a small voice card ([QuickMayaActivity]).
 */
object PaymentAsk {
  private const val TAG = "MoneyTrackQuickPay"
  const val CHANNEL = "payment_questions_v2"
  private const val OLD_CHANNEL = "payment_questions"
  const val GROUP = "mt_payment_questions"
  private const val SUMMARY_ID = 0x51504d
  const val TIMEOUT_DONE_MS = 4000L
  private const val WORK_TAG = "qp"

  /** Entry point from the capture pipeline. Never throws. */
  fun onCaptured(ctx: Context, event: JSONObject, nowMs: Long = System.currentTimeMillis()) {
    try {
      val cfg = NotifyConfig.read(ctx)
      val e = PromptLogic.Evt.from(event, occurredMillis(event.optString("occurred_at"), nowMs))
      if (PromptLogic.skipReason(e, nowMs, cfg.paymentPrompts) != PromptLogic.Skip.NONE) return
      if (!Notifier.canPost(ctx)) return
      synchronized(QuickPayStore.lock) {
        val seen = QuickPayStore.seen(ctx)
        if (PromptLogic.isDuplicate(seen, e, nowMs)) return
        QuickPayStore.saveSeen(ctx, PromptLogic.remember(seen, e, nowMs))
        QuickPayStore.putEvent(ctx, event, e.occurredAtMs)
      }
      // Never held back: this notification is already silent (own low-importance channel: no sound, no pop-up),
      // so quiet hours have nothing to protect. (It used to wait until 7 am, so a night payment got no question.)
      post(ctx, e.eventKey)
    } catch (ex: Exception) {
      Log.w(TAG, "prompt failed: ${ex.javaClass.simpleName}")
    }
  }

  private fun occurredMillis(iso: String, fallback: Long): Long =
      try {
        java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US)
            .apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }
            .parse(iso)?.time ?: fallback
      } catch (_: Exception) {
        fallback
      }

  /**
   * Posts the question for payments captured earlier that were held for quiet hours (older builds), and
   * cancels the pending delayed jobs. Safe to call often: posting the same payment again just updates it.
   */
  fun releaseHeld(ctx: Context, nowMs: Long = System.currentTimeMillis()) {
    try {
      WorkManager.getInstance(ctx).cancelAllWorkByTag(WORK_TAG)
      val notes = QuickPayStore.notes(ctx)
      for (key in QuickPayStore.recentKeys(ctx, nowMs, PromptLogic.MAX_AGE_MS)) {
        if (notes.containsKey(key)) continue // already answered
        post(ctx, key)
      }
    } catch (ex: Exception) {
      Log.w(TAG, "release failed: ${ex.javaClass.simpleName}")
    }
  }

  private fun quietEnd(cfg: NotifyConfig.Config, now: Calendar): Long? {
    if (!cfg.quietEnabled) return null
    val start = NotifyLogic.parseHm(cfg.quietStart) ?: return null
    val end = NotifyLogic.parseHm(cfg.quietEnd) ?: return null
    val minute = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
    return if (NotifyLogic.isQuiet(minute, start, end)) NotifyLogic.quietEndAfter(now, end) else null
  }

  private fun schedule(ctx: Context, key: String, at: Long) {
    val req =
        OneTimeWorkRequestBuilder<QuickPayWorker>()
            .setInitialDelay((at - System.currentTimeMillis()).coerceAtLeast(0), TimeUnit.MILLISECONDS)
            .setInputData(workDataOf("key" to key))
            .addTag(WORK_TAG)
            .build()
    WorkManager.getInstance(ctx).enqueueUniqueWork("qp:$key", ExistingWorkPolicy.REPLACE, req)
  }

  // ---- words ------------------------------------------------------------------------------------
  fun words(ctx: Context, cfg: NotifyConfig.Config): PromptLogic.Words {
    fun w(k: String, res: Int) = cfg.qp[k]?.takeIf { it.isNotBlank() } ?: ctx.getString(res)
    return PromptLogic.Words(
        paid = w("paid", R.string.qp_paid),
        got = w("got", R.string.qp_got),
        to = w("to", R.string.qp_to),
        from = w("from", R.string.qp_from),
        ask = w("ask", R.string.qp_ask),
        publicTitle = w("public", R.string.qp_public),
    )
  }

  private fun q(ctx: Context, cfg: NotifyConfig.Config, k: String, res: Int): String =
      cfg.qp[k]?.takeIf { it.isNotBlank() } ?: ctx.getString(res)

  fun ensureChannel(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
    // The first version of this channel was LOW (folded into the "Silent" section, no sound): payment
    // questions were easy to miss. Android keeps a channel's importance, so it is replaced by a new one.
    if (nm.getNotificationChannel(OLD_CHANNEL) != null) nm.deleteNotificationChannel(OLD_CHANNEL)
    if (nm.getNotificationChannel(CHANNEL) != null) return
    nm.createNotificationChannel(
        NotificationChannel(CHANNEL, ctx.getString(R.string.channel_payment_questions),
            NotificationManager.IMPORTANCE_DEFAULT).apply {
          description = ctx.getString(R.string.channel_payment_questions_desc)
          lockscreenVisibility = Notification.VISIBILITY_PRIVATE
          setShowBadge(true)
        })
  }

  private fun base(ctx: Context, cfg: NotifyConfig.Config, w: PromptLogic.Words): NotificationCompat.Builder {
    ensureChannel(ctx)
    val accent = ContextCompat.getColor(ctx, R.color.notification_accent)
    val public =
        NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_moneytrack)
            .setColor(accent)
            .setContentTitle(PromptLogic.publicTitle(w))
            .build()
    return NotificationCompat.Builder(ctx, CHANNEL)
        .setSmallIcon(R.drawable.ic_stat_moneytrack)
        .setColor(accent)
        .setCategory(NotificationCompat.CATEGORY_STATUS)
        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setPublicVersion(public)
        .setOnlyAlertOnce(true)
        .setGroup(GROUP)
        .setAutoCancel(true)
  }

  /** Draw (or redraw) the question for [key]. */
  fun post(ctx: Context, key: String) {
    val cfg = NotifyConfig.read(ctx)
    val e = QuickPayStore.event(ctx, key) ?: return
    if (!Notifier.canPost(ctx)) return
    val w = words(ctx, cfg)
    val id = PromptLogic.notificationId(key)
    val flagsImm = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

    // tap = open the payment in the app (same link as before)
    val open =
        Intent(ctx, MainActivity::class.java).apply {
          action = Intent.ACTION_VIEW
          data = Uri.parse("moneytrack://payment/" + Uri.encode(key) + "?a=" + e.amountPaise + "&t=" + e.occurredAtMs)
          addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }

    val note =
        NotificationCompat.Action.Builder(
                0, q(ctx, cfg, "add_note", R.string.qp_add_note),
                PendingIntent.getBroadcast(
                    ctx, id,
                    Intent(ctx, PaymentNoteReceiver::class.java).setAction(PaymentNoteReceiver.ACTION_NOTE)
                        .putExtra(PaymentNoteReceiver.EXTRA_KEY, key),
                    PendingIntent.FLAG_UPDATE_CURRENT or
                        (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)))
            .addRemoteInput(
                RemoteInput.Builder(PaymentNoteReceiver.RESULT_TEXT)
                    .setLabel(q(ctx, cfg, "hint", R.string.qp_hint))
                    .build())
            .setAllowGeneratedReplies(false)
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .setShowsUserInterface(false)
            .build()

    val maya =
        NotificationCompat.Action.Builder(
                0, q(ctx, cfg, "maya", R.string.qp_maya),
                PendingIntent.getActivity(ctx, id + 1, QuickMayaActivity.intent(ctx, key), flagsImm))
            .build()

    val b =
        base(ctx, cfg, w)
            .setContentTitle(PromptLogic.title(e, w, cfg.hideAmounts))
            .setContentText(PromptLogic.text(e, w))
            .setContentIntent(PendingIntent.getActivity(ctx, id + 2, open, flagsImm))
            .addAction(note)
            .addAction(maya)
    try {
      NotificationManagerCompat.from(ctx).notify(id, b.build())
      refreshSummary(ctx)
    } catch (_: SecurityException) {}
  }

  /** After a note: "Noted: Food ✓" / "Saved on this phone", then it goes away by itself. */
  fun confirm(ctx: Context, key: String, label: String?) {
    val cfg = NotifyConfig.read(ctx)
    if (!Notifier.canPost(ctx)) return
    val w = words(ctx, cfg)
    val e = QuickPayStore.event(ctx, key)
    val text =
        if (label != null) q(ctx, cfg, "noted", R.string.qp_noted).replace("{label}", label)
        else q(ctx, cfg, "saved", R.string.qp_saved)
    val b =
        base(ctx, cfg, w)
            .setContentTitle(if (e != null) PromptLogic.title(e, w, cfg.hideAmounts) else w.publicTitle)
            .setContentText(text)
            .setTimeoutAfter(TIMEOUT_DONE_MS)
            .setGroup(GROUP)
    try {
      NotificationManagerCompat.from(ctx).notify(PromptLogic.notificationId(key), b.build())
      refreshSummary(ctx)
    } catch (_: SecurityException) {}
  }

  /** Answered somewhere else (app, Maya card, centre): take it off the shade. */
  fun cancel(ctx: Context, key: String) {
    NotificationManagerCompat.from(ctx).cancel(PromptLogic.notificationId(key))
    refreshSummary(ctx)
  }

  /** "3 payments to sort" when several wait; nothing when one or none. */
  fun refreshSummary(ctx: Context) {
    val nm = NotificationManagerCompat.from(ctx)
    val active =
        try {
          ctx.getSystemService(NotificationManager::class.java)?.activeNotifications
              ?.filter { it.notification.group == GROUP && it.id != SUMMARY_ID }
              .orEmpty()
        } catch (_: Exception) {
          emptyList()
        }
    if (active.size < 2) {
      nm.cancel(SUMMARY_ID)
      return
    }
    val cfg = NotifyConfig.read(ctx)
    val w = words(ctx, cfg)
    val title = PromptLogic.summaryText(active.size, q(ctx, cfg, "summary", R.string.qp_summary))
    val inbox = NotificationCompat.InboxStyle().setBigContentTitle(title)
    active.take(5).forEach { sbn ->
      sbn.notification.extras.getCharSequence(Notification.EXTRA_TITLE)?.let { inbox.addLine(it) }
    }
    val s =
        base(ctx, cfg, w)
            .setContentTitle(title)
            .setStyle(inbox)
            .setGroupSummary(true)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .setContentIntent(
                PendingIntent.getActivity(
                    ctx, SUMMARY_ID,
                    Intent(ctx, MainActivity::class.java).apply {
                      action = Intent.ACTION_VIEW
                      data = Uri.parse("moneytrack://needs-answer")
                      addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    },
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    try {
      nm.notify(SUMMARY_ID, s.build())
    } catch (_: SecurityException) {}
  }
}
