package com.moneybin.capture

/**
 * Pure (Android-free) logic of the inbox catch-up reader, so it can be unit-tested on the JVM.
 *
 * Privacy order, always: (1) list ONLY sender + id + date of recent messages, (2) keep the ones whose
 * sender passes the bank / commercial gate ([CaptureEngine.gateSender]), (3) fetch the BODY of only
 * those ids. Personal conversations are never read. Nothing is stored or logged except parsed fields.
 */
object SmsInboxCore {
  const val LOOKBACK_DAYS = 90
  const val MAX_BANK_MESSAGES = 1500
  private const val DAY = 24L * 60 * 60 * 1000

  /** One inbox row, sender columns only (no body). */
  data class Header(val id: Long, val address: String?, val dateMillis: Long)

  /** Android-free view of the inbox. */
  interface Source {
    /** Headers with date >= [sinceMillis] and _id > [afterId], any order. Never touches the body column. */
    fun headers(sinceMillis: Long, afterId: Long): List<Header>

    /** Body of one message; called only for ids whose sender passed the gate. */
    fun body(id: Long): String?
  }

  /**
   * What to read. [sinceMillis] = never read messages older than this; [afterId] = only rows newer than this id.
   * - Normal run (already started): since = the start floor, after = the stored high-water mark.
   * - History import (explicit opt-in): the last [LOOKBACK_DAYS] days, any id; never moves the mark backwards.
   */
  data class Plan(val sinceMillis: Long, val afterId: Long)

  fun incremental(floorMillis: Long, highWaterId: Long) = Plan(floorMillis, highWaterId)

  fun history(now: Long, days: Int = LOOKBACK_DAYS) = Plan(now - days * DAY, 0L)

  data class Result(
      /** Messages whose sender passed the gate. */
      val bank: Int,
      /** Messages that were completed (or kept-for-review) transactions. */
      val captured: Int,
      /** Gated bank messages that are deliberately not payments (balance, promo, request, OTP). */
      val skipped: Int,
      val scanned: Int,
      /**
       * New high-water mark, or null = leave it alone. It only moves past rows that were parsed or deliberately
       * skipped: never past a message whose body could not be read, never past rows beyond the per-run cap.
       */
      val highWaterId: Long?,
      /** More bank messages are waiting (cap reached or a body could not be read): run again. */
      val more: Boolean,
  )

  /** Reads, gates and parses; each parsed outcome goes to [sink] (oldest first). */
  fun run(
      source: Source,
      plan: Plan,
      now: Long,
      device: String?,
      sink: (CaptureEngine.Outcome) -> Unit,
  ): Result {
    val rows = source.headers(plan.sinceMillis, plan.afterId).filter { it.id > plan.afterId }.sortedBy { it.id }
    var bank = 0
    var captured = 0
    var skipped = 0
    // Rows up to and including this id have each been parsed or deliberately skipped.
    var doneUpTo: Long? = null
    var more = false
    // Gate on the sender column BEFORE any body is read.
    for (row in rows) {
      val sender = CaptureEngine.gateSender(row.address)
      if (sender == null) {
        doneUpTo = row.id // personal / non-bank: deliberately skipped, never read
        continue
      }
      if (bank >= MAX_BANK_MESSAGES) {
        more = true // the rest waits for the next pass; nothing is skipped silently
        break
      }
      val body = source.body(row.id)
      if (body == null) {
        more = true // unreadable right now: retry it, do not move the mark past it
        break
      }
      bank++
      val ts = if (row.dateMillis > 0) row.dateMillis else now
      val out = CaptureEngine.parseSms(SmsReceiver.PSEUDO_PACKAGE, sender, body, ts, device)
      if (out is CaptureEngine.Outcome.Captured) captured++ else skipped++
      sink(out)
      doneUpTo = row.id
    }
    return Result(bank, captured, skipped, rows.size, doneUpTo, more)
  }
}
