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
 * The ONE-LINE "who was it?" notification, only for a captured payment that has NO name:
 *
 *   Got ₹500 · who sent it?                         [Name]  [Contact]  [Maya]
 *
 * A payment that already has a name (printed on the alert, or from an earlier source) gets nothing. The same
 * payment seen through SMS + PhonePe + Paytm + inbox catch-up is ONE notification ([PromptLogic.decide]); a
 * later source that brings the name withdraws it. "Name" is an inline reply ([PaymentNameReceiver]),
 * "Contact" opens the system contact picker in a tiny translucent activity ([ContactPickActivity]),
 * "Maya" opens the small voice card ([QuickMayaActivity]). All three work with the app not open.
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
      // Every sighting goes through the persisted ledger (also those that never notify), so the same payment
      // seen later through another channel is recognised in any order, even after a restart.
      val d =
          synchronized(QuickPayStore.lock) {
            val d = PromptLogic.decide(QuickPayStore.seen(ctx), e, nowMs, cfg.paymentPrompts)
            QuickPayStore.saveSeen(ctx, d.seen)
            if (d.action == PromptLogic.Do.NOTIFY) QuickPayStore.putEvent(ctx, event, e.occurredAtMs)
            d
          }
      when (d.action) {
        PromptLogic.Do.NOTIFY -> if (Notifier.canPost(ctx)) post(ctx, e.eventKey)
        // a later source brought the name: the nameless question is moot
        PromptLogic.Do.REPLACE -> {
          d.cancelKey?.let { QuickPayStore.removeEvent(ctx, it); cancel(ctx, it) }
          synchronized(QuickPayStore.lock) { QuickPayStore.putEvent(ctx, event, e.occurredAtMs) }
          if (Notifier.canPost(ctx)) post(ctx, e.eventKey)
        }
        PromptLogic.Do.NOTHING -> {}
      }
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
        if (notes.containsKey(key) || QuickPayStore.names(ctx).containsKey(key)) continue // already answered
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
        askIn = w("ask_in", R.string.qp_ask_in),
        askOut = w("ask_out", R.string.qp_ask_out),
        askPurpose = w("ask_purpose", R.string.qp_ask_purpose),
        nameIn = w("name_in", R.string.qp_name_in),
        nameOut = w("name_out", R.string.qp_name_out),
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

    val maya =
        NotificationCompat.Action.Builder(
                0, q(ctx, cfg, "maya", R.string.qp_maya),
                PendingIntent.getActivity(ctx, id + 1, QuickMayaActivity.intent(ctx, key), flagsImm))
            .build()

    val mutable = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
    val openIntent = PendingIntent.getActivity(ctx, id + 2, open, flagsImm)
    val b: NotificationCompat.Builder
    if (e.named) {
      // the payment says who it was with: one line, ask what it was FOR (type or Maya)
      val type =
          NotificationCompat.Action.Builder(
                  0, q(ctx, cfg, "add_note", R.string.qp_add_note),
                  PendingIntent.getBroadcast(
                      ctx, id + 4,
                      Intent(ctx, PaymentNoteReceiver::class.java).setAction(PaymentNoteReceiver.ACTION_NOTE)
                          .putExtra(PaymentNoteReceiver.EXTRA_KEY, key),
                      mutable))
              .addRemoteInput(
                  RemoteInput.Builder(PaymentNoteReceiver.RESULT_TEXT)
                      .setLabel(q(ctx, cfg, "note_hint", R.string.qp_note_hint))
                      .build())
              .setAllowGeneratedReplies(false)
              .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
              .setShowsUserInterface(false)
              .build()
      b = base(ctx, cfg, w).setContentTitle(PromptLogic.purposeTitle(e, w, cfg.hideAmounts))
          .setContentIntent(openIntent).addAction(type).addAction(maya)
    } else {
      val name =
          NotificationCompat.Action.Builder(
                  0, q(ctx, cfg, "add_name", R.string.qp_add_name),
                  PendingIntent.getBroadcast(
                      ctx, id,
                      Intent(ctx, PaymentNameReceiver::class.java).setAction(PaymentNameReceiver.ACTION_NAME)
                          .putExtra(PaymentNameReceiver.EXTRA_KEY, key),
                      mutable))
              .addRemoteInput(
                  RemoteInput.Builder(PaymentNameReceiver.RESULT_TEXT)
                      .setLabel(q(ctx, cfg, "hint", R.string.qp_hint))
                      .build())
              .setAllowGeneratedReplies(false)
              .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
              .setShowsUserInterface(false)
              .build()
      val contact =
          NotificationCompat.Action.Builder(
                  0, q(ctx, cfg, "contact", R.string.qp_contact),
                  PendingIntent.getActivity(ctx, id + 3, ContactPickActivity.intent(ctx, key), flagsImm))
              .build()
      b = base(ctx, cfg, w).setContentTitle(PromptLogic.title(e, w, cfg.hideAmounts))
          .setContentIntent(openIntent).addAction(name).addAction(contact).addAction(maya)
    }
    try {
      NotificationManagerCompat.from(ctx).notify(id, b.build())
      refreshSummary(ctx)
    } catch (_: SecurityException) {}
  }

  /** After typing what a named payment was for: `Got ₹500 · Munawar · groceries ✓`. */
  fun confirmNote(ctx: Context, key: String, note: String) {
    val cfg = NotifyConfig.read(ctx)
    if (!Notifier.canPost(ctx)) return
    val w = words(ctx, cfg)
    val e = QuickPayStore.event(ctx, key)
    val label = PromptLogic.cleanName(note) ?: note
    val title =
        if (e != null) PromptLogic.namedTitle(e, w, cfg.hideAmounts, (PromptLogic.cleanName(e.personName ?: e.counterparty) ?: "") + " · " + label)
        else "$label ✓"
    val b = base(ctx, cfg, w).setContentTitle(title).setTimeoutAfter(TIMEOUT_DONE_MS).setGroup(GROUP)
    try {
      NotificationManagerCompat.from(ctx).notify(PromptLogic.notificationId(key), b.build())
      refreshSummary(ctx)
    } catch (_: SecurityException) {}
  }

  /** After a name: `Got ₹500 · Munawar ✓` (one line), gone after a few seconds. [name] null = just "saved". */
  fun confirm(ctx: Context, key: String, name: String?) {
    val cfg = NotifyConfig.read(ctx)
    if (!Notifier.canPost(ctx)) return
    val w = words(ctx, cfg)
    val e = QuickPayStore.event(ctx, key)
    val title =
        when {
          e != null && name != null -> PromptLogic.namedTitle(e, w, cfg.hideAmounts, name)
          name != null -> (PromptLogic.cleanName(name) ?: name) + " ✓"
          else -> q(ctx, cfg, "saved", R.string.qp_saved)
        }
    val b = base(ctx, cfg, w).setContentTitle(title).setTimeoutAfter(TIMEOUT_DONE_MS).setGroup(GROUP)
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

  /** "3 payments need a name" when three or more wait; nothing otherwise. */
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
    if (active.size < 3) {
      nm.cancel(SUMMARY_ID)
      return
    }
    val cfg = NotifyConfig.read(ctx)
    val w = words(ctx, cfg)
    val title = PromptLogic.summaryText(active.size, q(ctx, cfg, "summary", R.string.qp_summary))
    val s =
        base(ctx, cfg, w)
            .setContentTitle(title)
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
