package com.moneybin

import com.moneybin.quickpay.NameParse
import com.moneybin.quickpay.PromptLogic
import com.moneybin.quickpay.PromptLogic.AfterName
import com.moneybin.quickpay.PromptLogic.Evt
import com.moneybin.quickpay.PromptLogic.Words
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NameParseTest {
  private val w = Words()
  private val now = 1_800_000_000_000L

  private fun corpus(): JSONArray {
    val s = javaClass.classLoader!!.getResourceAsStream("name_split_corpus.json")!!.bufferedReader().readText()
    return JSONArray(s)
  }

  @Test fun sharedCorpusMatchesServerAndApp() {
    val c = corpus()
    assertTrue(c.length() >= 30)
    for (i in 0 until c.length()) {
      val o = c.getJSONObject(i)
      val input = o.getString("input")
      val r = NameParse.split(input)
      assertEquals("name of '$input'", if (o.isNull("name")) "" else o.getString("name"), r.name)
      assertEquals("purpose of '$input'", if (o.isNull("purpose")) null else o.getString("purpose"), r.purpose)
      val err = if (o.isNull("error")) null else NameParse.Error.valueOf(o.getString("error").uppercase())
      assertEquals("error of '$input'", err, r.error)
    }
  }

  @Test fun theReportedBugSentenceIsSplit() {
    val r = NameParse.split("I paid to Munawar for the books purchase")
    assertEquals("Munawar", r.name)
    assertEquals("books purchase", r.purpose)
  }

  @Test fun aLongSentenceIsNeverAName() {
    val r = NameParse.split("I think it was something that I bought yesterday at the shop")
    assertFalse(r.ok)
    assertEquals("", r.name)
    assertEquals(NameParse.Error.LONG, r.error)
  }

  private fun evt(person: String? = null, dir: String = "in") =
      Evt("k1", dir, "success", 50000, null, "603412345678", "UNION", "Union Bank of India", "8266", "bank", now - 1000, null, person, "sms")

  @Test fun afterNameChain() {
    assertEquals(AfterName.ASK_PURPOSE, PromptLogic.afterName(null, true))
    assertEquals(AfterName.CONFIRM_BOTH, PromptLogic.afterName("books", true))
    assertEquals(AfterName.CONFIRM_NAME, PromptLogic.afterName(null, false))
    assertEquals(AfterName.CONFIRM_NAME, PromptLogic.afterName("  ", false))
  }

  @Test fun nameThenSamePaymentAsksWhatFor() {
    val nameless = evt()
    assertFalse(nameless.named)
    assertEquals("Got ₹500 · who sent it?", PromptLogic.title(nameless, w, false))
    val named = PromptLogic.withName(nameless, "Munawar")
    assertTrue(named.named)
    assertEquals("Munawar paid ₹500 · what for?", PromptLogic.purposeTitle(named, w, false))
    assertEquals("Got ₹500 · Munawar · books ✓", PromptLogic.namedNoteTitle(named, w, false, "Munawar", "books"))
    // a payment already named on the alert keeps its printed name
    assertEquals("Ravi", PromptLogic.withName(evt(person = "Ravi"), "Munawar").personName)
  }

  @Test fun afterNamingLaterSightingsStayQuiet() {
    val first = PromptLogic.decide(emptyList(), evt(), now, true)
    assertEquals(PromptLogic.Do.NOTIFY, first.action)
    val marked = PromptLogic.markNamed(first.seen, "k1")
    val again = PromptLogic.decide(marked, evt(person = "Munawar").copy(eventKey = "k2", sourceKind = "sms", reference = null, appSource = "paytm"), now, true)
    assertEquals(PromptLogic.Do.NOTHING, again.action)
  }
}
