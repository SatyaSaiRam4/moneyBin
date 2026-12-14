package com.moneybin.capture

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Encrypted, bounded queue of parsed payment events (never raw notification text).
 * Events stay until acknowledged by JS via [ack].
 */
object CaptureQueue {
  const val MAX_EVENTS = 2000
  private const val MAX_SEEN = 4000
  private const val PREFS = "moneytrack_capture_queue"
  private const val KEY_QUEUE = "queue"
  private const val KEY_SEEN = "seen_keys"
  private const val KEY_LAST = "last_capture_at"

  @Volatile private var prefs: SharedPreferences? = null
  private val lock = Any()

  private fun prefs(context: Context): SharedPreferences =
      prefs ?: synchronized(lock) { prefs ?: SecurePrefs.open(context, PREFS).also { prefs = it } }

  /** Returns true if the event was added (false if it is a duplicate). */
  fun enqueue(context: Context, event: JSONObject, capturedAtIso: String): Boolean {
    val p = prefs(context)
    synchronized(lock) {
      val key = event.getString("event_key")
      val seen = readArray(p, KEY_SEEN)
      for (i in 0 until seen.length()) if (seen.optString(i) == key) return false
      val queue = readArray(p, KEY_QUEUE)
      queue.put(event)
      seen.put(key)
      p.edit()
          .putString(KEY_QUEUE, trim(queue, MAX_EVENTS).toString())
          .putString(KEY_SEEN, trim(seen, MAX_SEEN).toString())
          .putString(KEY_LAST, capturedAtIso)
          .apply()
      return true
    }
  }

  fun drain(context: Context): String {
    val p = prefs(context)
    synchronized(lock) { return readArray(p, KEY_QUEUE).toString() }
  }

  fun ack(context: Context, keys: Set<String>) {
    if (keys.isEmpty()) return
    val p = prefs(context)
    synchronized(lock) {
      val queue = readArray(p, KEY_QUEUE)
      val kept = JSONArray()
      for (i in 0 until queue.length()) {
        val e = queue.optJSONObject(i) ?: continue
        if (e.optString("event_key") !in keys) kept.put(e)
      }
      p.edit().putString(KEY_QUEUE, kept.toString()).apply()
    }
  }

  fun lastCaptureAt(context: Context): String? = prefs(context).getString(KEY_LAST, null)

  /** Number of captured events waiting to be uploaded. */
  fun size(context: Context): Int {
    val p = prefs(context)
    synchronized(lock) { return readArray(p, KEY_QUEUE).length() }
  }

  private fun readArray(p: SharedPreferences, key: String): JSONArray =
      try {
        JSONArray(p.getString(key, "[]") ?: "[]")
      } catch (_: Exception) {
        JSONArray()
      }

  private fun trim(arr: JSONArray, max: Int): JSONArray {
    if (arr.length() <= max) return arr
    val out = JSONArray()
    for (i in (arr.length() - max) until arr.length()) out.put(arr.get(i))
    return out
  }
}
