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

  data class Plan(val sinceMillis: Long, val afterId: Long, val firstRun: Boolean)

  /** First run: the last 90 days, no id limit. Later runs: only rows newer than the stored id. */
  fun plan(highWaterId: Long?, now: Long): Plan =
      if (highWaterId == null) Plan(now - LOOKBACK_DAYS * DAY, 0L, true) else Plan(0L, highWaterId, false)

  data class Result(
      /** Messages whose sender passed the gate. */
      val bank: Int,
      /** Messages that were completed transactions. */
      val captured: Int,
      val scanned: Int,
      /** New high-water mark: the biggest _id seen (null when the inbox was empty and none stored). */
      val highWaterId: Long?,
  )

  /** Reads, gates and parses; each parsed outcome goes to [sink] (oldest first). */
  fun run(
      source: Source,
      highWaterId: Long?,
      now: Long,
      device: String?,
      sink: (CaptureEngine.Outcome) -> Unit,
  ): Result {
    val p = plan(highWaterId, now)
    val rows = source.headers(p.sinceMillis, p.afterId).filter { it.id > p.afterId }.sortedBy { it.id }
    var maxId = highWaterId
    for (r in rows) if (maxId == null || r.id > maxId) maxId = r.id
    var bank = 0
    var captured = 0
    // Gate on the sender column BEFORE any body is read.
    val gated = rows.mapNotNull { r -> CaptureEngine.gateSender(r.address)?.let { r to it } }
    for ((row, sender) in gated.takeLast(MAX_BANK_MESSAGES)) {
      bank++
      val body = source.body(row.id) ?: continue
      val ts = if (row.dateMillis > 0) row.dateMillis else now
      val out = CaptureEngine.parseSms(SmsReceiver.PSEUDO_PACKAGE, sender, body, ts, device)
      if (out is CaptureEngine.Outcome.Captured) captured++
      sink(out)
    }
    return Result(bank, captured, rows.size, maxId)
  }
}
