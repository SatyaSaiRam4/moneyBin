package com.moneybin.capture

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Telephony
import android.util.Log
import org.json.JSONObject

/**
 * Catch-up reader: imports bank SMS that arrived while the app was closed / the permission was off
 * (the last 90 days the first time, then only what is newer than a stored high-water mark). Needs
 * READ_SMS. Only messages from bank / commercial senders are read; see [SmsInboxCore].
 */
object SmsInboxReader {
  private const val TAG = "MoneyTrackCapture"
  private const val PREFS = "moneytrack_sms_inbox"
  private const val K_HWM = "high_water_id"
  private const val K_LAST = "last_read_at"
  private const val K_FOUND = "last_found"
  private val lock = Any()

  fun hasReadPermission(c: Context): Boolean =
      c.checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED

  fun hasReceivePermission(c: Context): Boolean =
      c.checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED

  fun lastReadAt(c: Context): Long? =
      SecurePrefs.open(c, PREFS).getLong(K_LAST, 0).takeIf { it > 0 }

  fun lastFound(c: Context): Int = SecurePrefs.open(c, PREFS).getInt(K_FOUND, 0)

  /**
   * Runs one catch-up. Returns {"permission":bool,"firstRun":bool,"bank":n,"found":n,"queued":n,"scanned":n}.
   * Safe to call any time and from any thread; concurrent calls are serialised.
   */
  fun catchUp(ctx: Context, now: Long = System.currentTimeMillis()): JSONObject {
    val app = ctx.applicationContext
    val out = JSONObject().put("permission", false).put("firstRun", false)
        .put("bank", 0).put("found", 0).put("queued", 0).put("scanned", 0)
    if (!hasReadPermission(app)) return out
    out.put("permission", true)
    synchronized(lock) {
      try {
        val prefs = SecurePrefs.open(app, PREFS)
        val hwm = if (prefs.contains(K_HWM)) prefs.getLong(K_HWM, 0) else null
        var queued = 0
        val r =
            SmsInboxCore.run(ContentSource(app), hwm, now, PaymentNotificationListener.DEVICE) { o ->
              if (o is CaptureEngine.Outcome.Captured) {
                if (CaptureSink.handle(app, o, count = false, prompt = false)) queued++
              }
            }
        val e = prefs.edit().putLong(K_LAST, now).putInt(K_FOUND, r.captured)
        r.highWaterId?.let { e.putLong(K_HWM, it) }
        // An empty inbox on the first run still marks the import as done.
        if (hwm == null && r.highWaterId == null) e.putLong(K_HWM, 0)
        e.apply()
        out.put("firstRun", hwm == null).put("bank", r.bank).put("found", r.captured)
            .put("queued", queued).put("scanned", r.scanned)
      } catch (e: Exception) {
        // Never log message content.
        Log.w(TAG, "SMS inbox catch-up failed: ${e.javaClass.simpleName}")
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
