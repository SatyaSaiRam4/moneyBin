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
  const val MAX_EVENTS = 5000
  private const val MAX_SEEN = 4000
  private const val PREFS = "moneytrack_capture_queue"
  private const val KEY_QUEUE = "queue"
  private const val KEY_SEEN = "seen_keys"
  private const val KEY_LAST = "last_capture_at"
  private const val KEY_OWNER = "capture_owner_id"
  private const val KEY_OVERFLOW = "overflow_dropped"
  private const val KEY_RECENT = "recent_sigs"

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
      // The same message under a NEW key (re-posted alert, inbox re-read across midnight): dropped here, see DupGuard.
      val sig = DupGuard.signature(event, DupGuard.parseIso(event.optString("occurred_at"), System.currentTimeMillis()))
      val recent = DupGuard.decode(p.getString(KEY_RECENT, null))
      if (DupGuard.isRepeat(recent, sig)) {
        p.edit().putString(KEY_SEEN, seen.put(key).toString()).apply()
        return false
      }
      val queue = readArray(p, KEY_QUEUE)
      // Phase 1B: tag with the profile that owns capture on this phone (kept even after logout)
      CaptureOwnership.tagFor(p.getString(KEY_OWNER, null))?.let { event.put(CaptureOwnership.FIELD, it) }
      queue.put(event)
      seen.put(key)
      val kept = trimQueue(queue, MAX_EVENTS)
      // A payment pushed out of a full queue is never lost silently: it is counted (shown in Troubleshooting)
      // and its key is forgotten, so a later inbox read can bring it back.
      var seenOut = trim(seen, MAX_SEEN)
      val e = p.edit()
      if (kept.dropped.length() > 0) {
        seenOut = withoutKeys(seenOut, kept.dropped)
        e.putInt(KEY_OVERFLOW, p.getInt(KEY_OVERFLOW, 0) + kept.dropped.length())
      }
      e.putString(KEY_QUEUE, kept.queue.toString())
          .putString(KEY_SEEN, seenOut.toString())
          .putString(KEY_LAST, capturedAtIso)
          .putString(KEY_RECENT, DupGuard.encode(DupGuard.remember(recent, sig, System.currentTimeMillis())))
          .apply()
      return true
    }
  }

  fun drain(context: Context): String {
    val p = prefs(context)
    synchronized(lock) { return readArray(p, KEY_QUEUE).toString() }
  }

  /** Only the events [requester] may upload (see [CaptureOwnership]); nothing when signed out. */
  fun drainFor(context: Context, requester: String?): String {
    val p = prefs(context)
    synchronized(lock) {
      val bound = p.getString(KEY_OWNER, null)
      val queue = readArray(p, KEY_QUEUE)
      val out = JSONArray()
      for (i in 0 until queue.length()) {
        val e = queue.optJSONObject(i) ?: continue
        val tag = if (e.has(CaptureOwnership.FIELD)) e.optString(CaptureOwnership.FIELD) else null
        if (CaptureOwnership.visibleTo(tag, bound, requester)) out.put(e)
      }
      return out.toString()
    }
  }

  /**
   * Bind capture on this phone to [ownerId] (null = no owner). Untagged (older) events are claimed by
   * the owner bound before this call, or by [ownerId] if there was none, so they never change hands.
   */
  fun setOwner(context: Context, ownerId: String?) {
    val p = prefs(context)
    synchronized(lock) {
      val previous = p.getString(KEY_OWNER, null)
      val claimer = CaptureOwnership.tagFor(previous) ?: CaptureOwnership.tagFor(ownerId)
      val queue = readArray(p, KEY_QUEUE)
      if (claimer != null) {
        for (i in 0 until queue.length()) {
          val e = queue.optJSONObject(i) ?: continue
          if (!e.has(CaptureOwnership.FIELD)) e.put(CaptureOwnership.FIELD, claimer)
        }
      }
      p.edit().putString(KEY_QUEUE, queue.toString()).putString(KEY_OWNER, ownerId).apply()
    }
  }

  fun owner(context: Context): String? = prefs(context).getString(KEY_OWNER, null)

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

  /**
   * "What was it for?" typed on the notification before the event was uploaded: it travels with the event
   * (EventIn.purpose). False when the event is no longer queued (already uploaded).
   */
  fun setPurpose(context: Context, eventKey: String, purpose: String): Boolean {
    val p = prefs(context)
    synchronized(lock) {
      val queue = readArray(p, KEY_QUEUE)
      var hit = false
      for (i in 0 until queue.length()) {
        val e = queue.optJSONObject(i) ?: continue
        if (e.optString("event_key") == eventKey) {
          e.put("purpose", purpose.take(100))
          hit = true
        }
      }
      if (hit) p.edit().putString(KEY_QUEUE, queue.toString()).apply()
      return hit
    }
  }

  /**
   * "Who was it?" given on the notification (Name / Contact / Maya) before the event was uploaded: it travels
   * with the event (EventIn.person_name / person_phone). False when the event is no longer queued.
   */
  fun setPerson(context: Context, eventKey: String, name: String, phone: String?): Boolean {
    val p = prefs(context)
    synchronized(lock) {
      val queue = readArray(p, KEY_QUEUE)
      var hit = false
      for (i in 0 until queue.length()) {
        val e = queue.optJSONObject(i) ?: continue
        if (e.optString("event_key") == eventKey) {
          e.put("person_name", name.take(100))
          if (!phone.isNullOrBlank()) e.put("person_phone", phone.take(30))
          hit = true
        }
      }
      if (hit) p.edit().putString(KEY_QUEUE, queue.toString()).apply()
      return hit
    }
  }

  /**
   * Moves the waiting payments of [from] to [to] (explicit "Move N waiting payments here" only). Returns how many
   * were re-tagged. Untagged events count as [from]'s when [from] is the phone's bound owner.
   */
  fun retag(context: Context, from: String, to: String): Int {
    if (from.isBlank() || to.isBlank() || from == to) return 0
    val p = prefs(context)
    synchronized(lock) {
      val bound = p.getString(KEY_OWNER, null)
      val queue = readArray(p, KEY_QUEUE)
      var n = 0
      for (i in 0 until queue.length()) {
        val e = queue.optJSONObject(i) ?: continue
        val tag = if (e.has(CaptureOwnership.FIELD)) e.optString(CaptureOwnership.FIELD) else null
        if (CaptureOwnership.ownerOf(tag, bound) == from) {
          e.put(CaptureOwnership.FIELD, to)
          n++
        }
      }
      if (n > 0) p.edit().putString(KEY_QUEUE, queue.toString()).apply()
      return n
    }
  }

  /** {"total":n,"byOwner":{"<profile id>":n,"":untagged},"overflowDropped":n} (counts only). */
  fun summary(context: Context): String {
    val p = prefs(context)
    synchronized(lock) {
      val queue = readArray(p, KEY_QUEUE)
      val bound = p.getString(KEY_OWNER, null)
      val by = JSONObject()
      for (i in 0 until queue.length()) {
        val e = queue.optJSONObject(i) ?: continue
        val tag = if (e.has(CaptureOwnership.FIELD)) e.optString(CaptureOwnership.FIELD) else null
        val owner = CaptureOwnership.ownerOf(tag, bound) ?: ""
        by.put(owner, by.optInt(owner, 0) + 1)
      }
      return JSONObject().put("total", queue.length()).put("byOwner", by)
          .put("bound", bound ?: JSONObject.NULL).put("overflowDropped", p.getInt(KEY_OVERFLOW, 0)).toString()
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

  private class Trimmed(val queue: JSONArray, val dropped: JSONArray)

  /** Keeps the newest [max]; returns the event keys of those pushed out (oldest first). */
  private fun trimQueue(arr: JSONArray, max: Int): Trimmed {
    if (arr.length() <= max) return Trimmed(arr, JSONArray())
    val out = JSONArray()
    val dropped = JSONArray()
    val cut = arr.length() - max
    for (i in 0 until arr.length()) {
      if (i < cut) dropped.put(arr.optJSONObject(i)?.optString("event_key") ?: "") else out.put(arr.get(i))
    }
    return Trimmed(out, dropped)
  }

  private fun withoutKeys(arr: JSONArray, drop: JSONArray): JSONArray {
    val gone = HashSet<String>()
    for (i in 0 until drop.length()) gone.add(drop.optString(i))
    val out = JSONArray()
    for (i in 0 until arr.length()) if (arr.optString(i) !in gone) out.put(arr.get(i))
    return out
  }

  private fun trim(arr: JSONArray, max: Int): JSONArray {
    if (arr.length() <= max) return arr
    val out = JSONArray()
    for (i in (arr.length() - max) until arr.length()) out.put(arr.get(i))
    return out
  }
}
