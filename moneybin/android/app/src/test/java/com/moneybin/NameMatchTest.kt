package com.moneybin

import com.moneybin.quickpay.NameMatch
import com.moneybin.quickpay.PromptLogic
import com.moneybin.quickpay.PromptLogic.Evt
import com.moneybin.quickpay.PromptLogic.Words
import com.moneybin.quickpay.QuickPayStore
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** "Is it Gangadhar?": the phone's matcher runs the SAME corpus as the server (person_match_corpus.json). */
class NameMatchTest {
  private fun corpus(): JSONArray {
    val s = javaClass.classLoader!!.getResourceAsStream("person_match_corpus.json")!!.bufferedReader().readText()
    return JSONArray(s)
  }

  @Test fun sharedCorpusMatchesTheServer() {
    val c = corpus()
    assertTrue(c.length() >= 30)
    for (i in 0 until c.length()) {
      val o = c.getJSONObject(i)
      val a = o.getString("a")
      val b = o.getString("b")
      val want = NameMatch.Result(o.getString("kind"), o.getInt("score"))
      assertEquals("'$a' vs '$b'", want, NameMatch.compare(a, b))
      assertEquals("'$b' vs '$a' (symmetric)", want, NameMatch.compare(b, a))
    }
  }

  private val people =
      listOf(
          NameMatch.Person("p1", "Gangadhar"),
          NameMatch.Person("p2", "Shekar Ad"),
          NameMatch.Person("p3", "Munawar Gait", listOf("munawar g")),
          NameMatch.Person("p4", "Ravi Kumar"))

  @Test fun printedNameSimilarToAPersonIsAsked() {
    val c = NameMatch.askAbout("BOSETTI GANGADHAR", people)!!
    assertEquals("p1", c.id)
    assertEquals("Gangadhar", c.name)
    assertEquals("similar", c.kind)
  }

  @Test fun exactNameIsNeverAsked() {
    assertNull(NameMatch.askAbout("MUNAWAR  GAIT", people))
    assertNull(NameMatch.askAbout("Munawar G", people)) // a name the user already confirmed (alias)
  }

  @Test fun nobodySimilarIsNeverAsked() {
    assertNull(NameMatch.askAbout("Ravi Teja", people))
    assertNull(NameMatch.askAbout("", people))
    assertNull(NameMatch.askAbout("Gangadhar", emptyList()))
  }

  @Test fun rankingIsBestFirstAndExactOnlyWhenExact() {
    val r = NameMatch.rank("shekar", people + NameMatch.Person("p5", "Sekhar"))
    assertEquals(listOf("p5", "p2"), r.map { it.id }) // same sound (95) before a longer name (85)
    val e = NameMatch.rank("Gangadhar", people + NameMatch.Person("p6", "Gangadharam"))
    assertEquals(listOf("p1"), e.map { it.id })
  }

  @Test fun titleAsksOneLine() {
    val e =
        Evt("k1", "in", "success", 100, "BOSETTI GANGADHAR", null, null, null, null, "phonepe", 0L, null)
    assertEquals("Is it Gangadhar? · Got ₹1", PromptLogic.askPersonTitle(e, Words(), false, "Gangadhar"))
    assertEquals("Is it Gangadhar? · Got ₹•••", PromptLogic.askPersonTitle(e, Words(), true, "Gangadhar"))
    val out = e.copy(direction = "out", amountPaise = 25000)
    assertEquals("Is it Gangadhar? · Paid ₹250", PromptLogic.askPersonTitle(out, Words(), false, "Gangadhar"))
  }

  @Test fun peopleListRoundTripsAndIgnoresJunk() {
    val list = QuickPayStore.decodePeople(QuickPayStore.encodePeople(people))!!
    assertEquals(people, list)
    assertNull(QuickPayStore.decodePeople("not json"))
    assertEquals(
        listOf(NameMatch.Person("x", "X")),
        QuickPayStore.decodePeople("""[{"id":"x","name":"X"},{"id":"","name":"Y"},{"name":"Z"}]"""))
  }
}
