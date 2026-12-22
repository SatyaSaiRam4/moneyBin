package com.moneybin.quickpay

import android.content.Context
import android.content.SharedPreferences
import com.moneybin.capture.SecurePrefs
import org.json.JSONObject

/**
 * Encrypted state of the "what was it for?" notifications: which payments we already asked about, the
 * parsed fields needed to redraw a notification, and notes typed/spoken before they reached the server.
 * Parsed fields only; never raw message text.
 */
object QuickPayStore {
  private const val PREFS = "moneytrack_quickpay"
  private const val KEY_SEEN = "seen"
  private const val KEY_EVENTS = "events"
  private const val KEY_NOTES = "notes"
  private const val KEY_NAMES = "names"
  private const val KEY_AWAIT = "await"
  private const val KEY_PEOPLE = "people"
  private const val MAX_PEOPLE = 2000
  private const val MAX_EVENTS = 40

  @Volatile private var prefs: SharedPreferences? = null
  val lock = Any()

  private fun p(ctx: Context): SharedPreferences =
      prefs ?: synchronized(lock) { prefs ?: SecurePrefs.open(ctx, PREFS).also { prefs = it } }

  private fun obj(ctx: Context, key: String): JSONObject =
      try {
        JSONObject(p(ctx).getString(key, "{}") ?: "{}")
      } catch (_: Exception) {
        JSONObject()
      }

  // ---- dedupe ledger ----------------------------------------------------------------------------
  fun seen(ctx: Context): List<PromptLogic.Seen> = PromptLogic.decode(p(ctx).getString(KEY_SEEN, null))

  fun saveSeen(ctx: Context, list: List<PromptLogic.Seen>) {
    p(ctx).edit().putString(KEY_SEEN, PromptLogic.encode(list)).apply()
  }

  // ---- events behind the notifications ----------------------------------------------------------
  fun putEvent(ctx: Context, event: JSONObject, occurredAtMs: Long) {
    synchronized(lock) {
      val all = obj(ctx, KEY_EVENTS)
      all.put(event.getString("event_key"), JSONObject(event.toString()).put("_at", occurredAtMs))
      val keys = all.keys().asSequence().toList()
      if (keys.size > MAX_EVENTS) {
        keys.sortedBy { all.getJSONObject(it).optLong("_at") }.take(keys.size - MAX_EVENTS).forEach { all.remove(it) }
      }
      p(ctx).edit().putString(KEY_EVENTS, all.toString()).apply()
    }
  }

  /** Keys of the stored events not older than [maxAgeMs] (used to release held notifications). */
  fun recentKeys(ctx: Context, nowMs: Long, maxAgeMs: Long): List<String> =
      synchronized(lock) {
        val all = obj(ctx, KEY_EVENTS)
        all.keys().asSequence().filter { nowMs - all.getJSONObject(it).optLong("_at") <= maxAgeMs }.toList()
      }

  fun event(ctx: Context, key: String): PromptLogic.Evt? {
    val o = synchronized(lock) { obj(ctx, KEY_EVENTS).optJSONObject(key) } ?: return null
    return PromptLogic.Evt.from(o, o.optLong("_at"))
  }

  fun removeEvent(ctx: Context, key: String) {
    synchronized(lock) {
      val all = obj(ctx, KEY_EVENTS)
      if (all.has(key)) {
        all.remove(key)
        p(ctx).edit().putString(KEY_EVENTS, all.toString()).apply()
      }
    }
  }

  // ---- names waiting for the server ("who was it?") ----------------------------------------------
  data class Name(val name: String, val phone: String?)

  fun putName(ctx: Context, key: String, name: String, phone: String?) {
    synchronized(lock) {
      val n = obj(ctx, KEY_NAMES)
      n.put(key, JSONObject().put("name", name).put("phone", phone ?: JSONObject.NULL)
          .put("at", System.currentTimeMillis()))
      p(ctx).edit().putString(KEY_NAMES, n.toString()).apply()
    }
  }

  /** event key -> name (+ phone from the contact picker) not yet confirmed by the server. */
  fun names(ctx: Context): Map<String, Name> =
      synchronized(lock) {
        val n = obj(ctx, KEY_NAMES)
        n.keys().asSequence().associateWith {
          val o = n.getJSONObject(it)
          Name(o.optString("name"), if (o.isNull("phone")) null else o.optString("phone"))
        }
      }

  fun removeName(ctx: Context, key: String) {
    synchronized(lock) {
      val n = obj(ctx, KEY_NAMES)
      n.remove(key)
      p(ctx).edit().putString(KEY_NAMES, n.toString()).apply()
    }
  }

  // ---- notes waiting for the server -------------------------------------------------------------
  fun putNote(ctx: Context, key: String, text: String) {
    clearAwait(ctx, key) // the purpose is given: nothing more to ask for this payment
    synchronized(lock) {
      val n = obj(ctx, KEY_NOTES)
      n.put(key, JSONObject().put("text", text).put("at", System.currentTimeMillis()))
      p(ctx).edit().putString(KEY_NOTES, n.toString()).apply()
    }
  }

  /** key -> text */
  fun notes(ctx: Context): Map<String, String> =
      synchronized(lock) {
        val n = obj(ctx, KEY_NOTES)
        n.keys().asSequence().associateWith { n.getJSONObject(it).optString("text") }
      }

  fun removeNote(ctx: Context, key: String) {
    synchronized(lock) {
      val n = obj(ctx, KEY_NOTES)
      n.remove(key)
      p(ctx).edit().putString(KEY_NOTES, n.toString()).apply()
    }
  }

  // ---- the purpose question that follows a name ----------------------------------------------------
  /** The payment has its name now (also on the stored event, so the notification can be redrawn with it). */
  fun setEventName(ctx: Context, key: String, name: String) {
    synchronized(lock) {
      val all = obj(ctx, KEY_EVENTS)
      val o = all.optJSONObject(key) ?: return
      o.put("person_name", name)
      p(ctx).edit().putString(KEY_EVENTS, all.toString()).apply()
    }
  }

  /** A name was saved without a purpose: the same notification now asks "what for?" until it is answered. */
  fun putAwait(ctx: Context, key: String) {
    synchronized(lock) {
      val n = obj(ctx, KEY_AWAIT)
      n.put(key, System.currentTimeMillis())
      p(ctx).edit().putString(KEY_AWAIT, n.toString()).apply()
    }
  }

  fun awaiting(ctx: Context, key: String): Boolean = synchronized(lock) { obj(ctx, KEY_AWAIT).has(key) }

  fun clearAwait(ctx: Context, key: String) {
    synchronized(lock) {
      val n = obj(ctx, KEY_AWAIT)
      if (n.has(key)) {
        n.remove(key)
        p(ctx).edit().putString(KEY_AWAIT, n.toString()).apply()
      }
    }
  }

  // ---- the user's people, names only ("Is it Gangadhar?") ------------------------------------------
  /**
   * Replace the list (synced by the app when it opens: [{id, name, aliases}]). Names only, never amounts; kept in
   * the same encrypted prefs. A list that cannot be read is ignored (the old one stays).
   */
  fun setPeople(ctx: Context, json: String) {
    val list = decodePeople(json) ?: return
    synchronized(lock) { p(ctx).edit().putString(KEY_PEOPLE, encodePeople(list.take(MAX_PEOPLE))).apply() }
  }

  fun people(ctx: Context): List<NameMatch.Person> =
      synchronized(lock) { decodePeople(p(ctx).getString(KEY_PEOPLE, "[]")) ?: emptyList() }

  /** The user said "yes, it is Gangadhar": the printed name is one of that person's names from now on. */
  fun addPersonAlias(ctx: Context, id: String, alias: String) {
    if (alias.isBlank()) return
    synchronized(lock) {
      val list = decodePeople(p(ctx).getString(KEY_PEOPLE, "[]")) ?: return
      val next = list.map { if (it.id == id && alias !in it.aliases) it.copy(aliases = it.aliases + alias) else it }
      p(ctx).edit().putString(KEY_PEOPLE, encodePeople(next)).apply()
    }
  }

  fun decodePeople(json: String?): List<NameMatch.Person>? =
      try {
        val a = org.json.JSONArray(json ?: "[]")
        (0 until a.length()).mapNotNull { i ->
          val o = a.optJSONObject(i) ?: return@mapNotNull null
          val id = o.optString("id")
          val name = o.optString("name")
          if (id.isBlank() || name.isBlank()) return@mapNotNull null
          val al = o.optJSONArray("aliases")
          NameMatch.Person(id, name, if (al == null) emptyList() else (0 until al.length()).map { al.optString(it) }
              .filter { it.isNotBlank() })
        }
      } catch (_: Exception) {
        null
      }

  fun encodePeople(list: List<NameMatch.Person>): String {
    val a = org.json.JSONArray()
    for (p in list) a.put(JSONObject().put("id", p.id).put("name", p.name).put("aliases", org.json.JSONArray(p.aliases)))
    return a.toString()
  }
}
