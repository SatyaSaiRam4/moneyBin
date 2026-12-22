package com.moneybin.capture

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Telephony
import android.util.Log
import org.json.JSONObject

/**
 * Catch-up reader: reads bank SMS that arrived while the app was closed / the permission was off.
 *
 * It never reads history on its own. Recording starts when [start] is called (at first sign-in: "now"; for a
 * returning profile: just before the newest payment the server already has). After that it reads only rows
 * newer than a stored high-water mark. The 90-day import is an explicit user choice ([importHistory]).
 * Needs READ_SMS. Only messages from bank / commercial senders are read; see [SmsInboxCore].
 */
object SmsInboxReader {
  private const val TAG = "MoneyTrackCapture"
  private const val PREFS = "moneytrack_sms_inbox"
  private const val K_HWM = "high_water_id"
  private const val K_FLOOR = "start_floor_ms"
  private const val K_LAST = "last_read_at"
  private const val K_FOUND = "last_found"
  private const val K_HISTORY = "history_imported_at"
  private const val MAX_PASSES = 10
  private val lock = Any()

  fun hasReadPermission(c: Context): Boolean =
      c.checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED

  fun hasReceivePermission(c: Context): Boolean =
      c.checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED

  fun lastReadAt(c: Context): Long? =
      SecurePrefs.open(c, PREFS).getLong(K_LAST, 0).takeIf { it > 0 }

  fun lastFound(c: Context): Int = SecurePrefs.open(c, PREFS).getInt(K_FOUND, 0)

  fun historyImportedAt(c: Context): Long? =
      SecurePrefs.open(c, PREFS).getLong(K_HISTORY, 0).takeIf { it > 0 }

  /** True once recording has a starting point (a floor from [start], or a mark from an older version). */
  fun started(c: Context): Boolean {
    val p = SecurePrefs.open(c, PREFS)
    return p.contains(K_FLOOR) || p.contains(K_HWM)
  }

  /**
   * Fixes the starting point of recording: messages older than [sinceMillis] are never read by the normal
   * catch-up. Does nothing when already started (the stored mark wins), unless [force].
   */
  fun start(c: Context, sinceMillis: Long, force: Boolean = false): Boolean {
    synchronized(lock) {
      val p = SecurePrefs.open(c.applicationContext, PREFS)
      if (!force && (p.contains(K_FLOOR) || p.contains(K_HWM))) return false
      p.edit().putLong(K_FLOOR, sinceMillis.coerceAtLeast(0)).remove(K_HWM).apply()
      return true
    }
  }

  private fun result(): JSONObject =
      JSONObject().put("permission", false).put("started", false).put("firstRun", false)
          .put("bank", 0).put("found", 0).put("queued", 0).put("scanned", 0).put("skipped", 0).put("more", false)

  /**
   * Runs one catch-up from the stored starting point. Returns
   * {"permission","started","firstRun","bank","found","queued","scanned","skipped","more"}.
   * Safe to call any time and from any thread; concurrent calls are serialised. Before [start] it reads nothing.
   */
  fun catchUp(ctx: Context, now: Long = System.currentTimeMillis()): JSONObject {
    val app = ctx.applicationContext
    val out = result()
    if (!hasReadPermission(app)) return out
    if (!CaptureSwitches.isEnabled(app, CaptureSwitches.SMS)) return out // switched off: read nothing
    out.put("permission", true)
    synchronized(lock) {
      try {
        val prefs = SecurePrefs.open(app, PREFS)
        if (!prefs.contains(K_FLOOR) && !prefs.contains(K_HWM)) return out // not started: never back-fill
        out.put("started", true)
        val floor = prefs.getLong(K_FLOOR, 0)
        var hwm = if (prefs.contains(K_HWM)) prefs.getLong(K_HWM, 0) else null
        out.put("firstRun", hwm == null)
        var queued = 0
        var bank = 0
        var found = 0
        var scanned = 0
        var skipped = 0
        var more = false
        var passes = 0
        do {
          val r =
              SmsInboxCore.run(ContentSource(app), SmsInboxCore.incremental(floor, hwm ?: 0L), now,
                  PaymentNotificationListener.DEVICE) { o ->
                if (o is CaptureEngine.Outcome.Captured) {
                  if (CaptureSink.handle(app, o, count = false, prompt = false)) queued++
                }
              }
          bank += r.bank; found += r.captured; scanned += r.scanned; skipped += r.skipped
          // The mark moves only past messages that were parsed or deliberately skipped.
          r.highWaterId?.let { if (hwm == null || it > hwm!!) { hwm = it; prefs.edit().putLong(K_HWM, it).apply() } }
          more = r.more
          passes++
        } while (more && r.highWaterId != null && passes < MAX_PASSES)
        prefs.edit().putLong(K_LAST, now).putInt(K_FOUND, found).apply()
        out.put("bank", bank).put("found", found).put("queued", queued).put("scanned", scanned)
            .put("skipped", skipped).put("more", more)
      } catch (e: Exception) {
        // Never log message content. The mark is untouched for the failed pass, so nothing is skipped.
        Log.w(TAG, "SMS inbox catch-up failed: ${e.javaClass.simpleName}")
        out.put("error", e.javaClass.simpleName)
      }
    }
    return out
  }

  /**
   * Explicit opt-in ("Add my last 3 months of bank messages"): reads the last 90 days regardless of the mark.
   * Duplicates are harmless (same event key). Does not change the normal starting point.
   */
  fun importHistory(ctx: Context, now: Long = System.currentTimeMillis()): JSONObject {
    val app = ctx.applicationContext
    val out = result()
    if (!hasReadPermission(app)) return out
    if (!CaptureSwitches.isEnabled(app, CaptureSwitches.SMS)) return out // switched off: read nothing
    out.put("permission", true).put("started", started(app))
    synchronized(lock) {
      try {
        var plan = SmsInboxCore.history(now)
        var queued = 0
        var bank = 0
        var found = 0
        var scanned = 0
        var skipped = 0
        var more = false
        var passes = 0
        do {
          val r =
              SmsInboxCore.run(ContentSource(app), plan, now, PaymentNotificationListener.DEVICE) { o ->
                if (o is CaptureEngine.Outcome.Captured) {
                  if (CaptureSink.handle(app, o, count = false, prompt = false)) queued++
                }
              }
          bank += r.bank; found += r.captured; scanned += r.scanned; skipped += r.skipped
          more = r.more
          passes++
          val done = r.highWaterId
          if (!more || done == null) break
          plan = SmsInboxCore.Plan(plan.sinceMillis, done)
        } while (passes < MAX_PASSES)
        if (!more) SecurePrefs.open(app, PREFS).edit().putLong(K_HISTORY, now).apply()
        out.put("bank", bank).put("found", found).put("queued", queued).put("scanned", scanned)
            .put("skipped", skipped).put("more", more)
      } catch (e: Exception) {
        Log.w(TAG, "SMS history import failed: ${e.javaClass.simpleName}")
        out.put("error", e.javaClass.simpleName)
      }
    }
    return out
  }

  /** ContentResolver view of the inbox: sender-only query first, bodies fetched per gated id. */
  private class ContentSource(private val ctx: Context) : SmsInboxCore.Source {
    private val inbox: Uri = Telephony.Sms.Inbox.CONTENT_URI

    override fun headers(sinceMillis: Long, afterId: Long): List<SmsInboxCore.Header> {
      val rows = ArrayList<SmsInboxCore.Header>()
      val cur =
          ctx.contentResolver.query(
              inbox,
              arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.DATE),
              "${Telephony.Sms._ID} > ? AND ${Telephony.Sms.DATE} >= ?",
              arrayOf(afterId.toString(), sinceMillis.toString()),
              "${Telephony.Sms._ID} ASC",
          ) ?: return rows
      cur.use {
        while (it.moveToNext()) rows.add(SmsInboxCore.Header(it.getLong(0), it.getString(1), it.getLong(2)))
      }
      return rows
    }

    override fun body(id: Long): String? {
      val cur =
          ctx.contentResolver.query(
              inbox, arrayOf(Telephony.Sms.BODY), "${Telephony.Sms._ID} = ?", arrayOf(id.toString()), null)
              ?: return null
      cur.use { return if (it.moveToFirst()) it.getString(0) else null }
    }
  }
}
