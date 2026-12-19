package com.moneybin

import com.moneybin.capture.CaptureEngine
import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/**
 * Runs every case of the shared corpus (Backend/tests/fixtures/bank_sms_corpus.json, also used by
 * the backend tests) through the exact entry point the listener uses for SMS-app notifications.
 * All samples are synthetic.
 */
class BankSmsCorpusTest {

  private fun corpusFile(): File {
    val rel = "Backend/tests/fixtures/bank_sms_corpus.json"
    var dir: File? = File(System.getProperty("user.dir") ?: ".").absoluteFile
    while (dir != null) {
      val f = File(dir, rel)
      if (f.isFile) return f
      dir = dir.parentFile
    }
    throw AssertionError("corpus not found from ${System.getProperty("user.dir")}")
  }

  private val postTime = 1_797_229_800_000L // 14 Dec 2026 12:00 IST; corpus dates are just before it

  private fun corpus(): JSONArray = JSONArray(corpusFile().readText())

  @Test
  fun corpusIsLargeAndCoversEveryBank() {
    val c = corpus()
    assertTrue("corpus too small: ${c.length()}", c.length() >= 120)
    val banks = (0 until c.length()).map { c.getJSONObject(it).getString("bank") }.toSet()
    for (b in listOf("UNION", "SBI", "HDFC", "ICICI", "AXIS", "CANARA", "BOB", "KOTAK", "PNB", "IDFC", "FEDERAL", "YES", "INDUSIND", "BHIM", "PERSONAL")) {
      assertTrue("missing bank $b", b in banks)
    }
  }

  @Test
  fun everyCaseMatches() {
    val c = corpus()
    val failures = ArrayList<String>()
    for (i in 0 until c.length()) {
      val case = c.getJSONObject(i)
      val id = case.getString("id")
      var bodyRead = false
      val outcomes =
          CaptureEngine.processSms("com.google.android.apps.messaging", case.getString("sender"), postTime, "test") {
            bodyRead = true
            listOf(case.getString("body") to 0L)
          }
      val outcome = outcomes.single()
      if (case.isNull("expect")) {
        if (outcome is CaptureEngine.Outcome.Captured) failures.add("$id: expected reject, got ${outcome.event.fields}")
        if (case.optString("reject_reason") == "personal") {
          if (bodyRead) failures.add("$id: personal sender body was read")
          if (outcome !is CaptureEngine.Outcome.IgnoredPersonal) failures.add("$id: expected IgnoredPersonal, got $outcome")
        }
        if (case.optString("reject_reason") == "otp" && outcome !is CaptureEngine.Outcome.IgnoredOtp)
            failures.add("$id: expected IgnoredOtp, got $outcome")
        continue
      }
      if (outcome !is CaptureEngine.Outcome.Captured) {
        failures.add("$id: expected capture, got $outcome")
        continue
      }
      val wire = outcome.event.toWire()
      val exp = case.getJSONObject("expect")
      for (key in exp.keys()) {
        val want: Any? = if (exp.isNull(key)) null else exp.get(key)
        val got = wire[key]
        val match =
            when (want) {
              null -> got == null
              is Number -> got is Number && got.toLong() == want.toLong()
              else -> want.toString() == got?.toString()
            }
        if (!match) failures.add("$id: $key expected <$want> got <$got>")
      }
      if (wire["source"] != "sms") failures.add("$id: source")
    }
    if (failures.isNotEmpty()) fail("${failures.size} corpus failures:\n" + failures.joinToString("\n"))
  }

  @Test
  fun unionBankRupeeSmsProducesContractEvent() {
    val out =
        CaptureEngine.processSms("com.google.android.apps.messaging", "AD-UNIONB", postTime, "motorola edge 60 fusion") {
          listOf(
              "A/c *8266 Credited for Rs:1.00 on 14-12-2026 10:21:33 by Mob Bk ref no 634812345678 Avl Bal Rs:1234.56.Never Share OTP/PIN/CVV-Union Bank of India" to
                  1_797_223_900_000L)
        }
    val e = (out.single() as CaptureEngine.Outcome.Captured).event.toWire()
    val json = JSONObject()
    for ((k, v) in e) json.put(k, v ?: JSONObject.NULL)
    assertEquals("sms", json.getString("source"))
    assertEquals("bank", json.getString("app_source"))
    assertEquals("com.google.android.apps.messaging", json.getString("package_name"))
    assertEquals("AD-UNIONB", json.getString("sender_header"))
    assertEquals(100L, json.getLong("amount_paise"))
    assertEquals("in", json.getString("direction"))
    assertEquals("UNION", json.getString("bank_code"))
    assertEquals("Union Bank of India", json.getString("bank_name"))
    assertEquals("8266", json.getString("account_suffix"))
    assertEquals(123456L, json.getLong("balance_paise"))
    assertEquals("634812345678", json.getString("reference"))
    assertEquals("2026-12-14T04:51:33.000Z", json.getString("txn_at"))
    assertEquals("2026-12-14T04:51:33.000Z", json.getString("occurred_at"))
    assertEquals("2.0.0", json.getString("parser_version"))
    assertEquals(64, json.getString("event_key").length)
    // the raw text is never part of the event
    assertTrue(json.toString().indexOf("Never Share") < 0)
  }

  @Test
  fun sameSmsInTwoSmsAppsHasSameKey() {
    val body = "A/c *8266 Credited for Rs:1.00 on 14-12-2026 10:21:33 by Mob Bk ref no 634812345678"
    fun key(pkg: String, title: String, time: Long) =
        (CaptureEngine.processSms(pkg, title, time, null) { listOf(body to 0L) }.single() as CaptureEngine.Outcome.Captured)
            .event.eventKey
    val a = key("com.google.android.apps.messaging", "AD-UNIONB", postTime)
    val b = key("com.truecaller", "AD-UNIONB", postTime + 4_000)
    assertEquals(a, b)
    // re-posted notification (new post time, same day) also dedupes
    assertEquals(a, key("com.google.android.apps.messaging", "AD-UNIONB", postTime + 60_000))
  }
}
