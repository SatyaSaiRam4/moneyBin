package com.moneybin

import com.moneybin.voice.EnergyGate
import com.moneybin.voice.SentenceSplitter
import com.moneybin.voice.SilenceTracker
import com.moneybin.voice.SilenceTracker.Decision
import com.moneybin.voice.VoiceInfo
import com.moneybin.voice.VoiceRank
import com.moneybin.voice.WakePhrase
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VoiceLogicTest {
  // ---------- wake phrase ----------
  @Test
  fun wakePhraseVariants() {
    for (s in listOf("Maya", "hey maya", "Hey Maya!", "OK Maya", "okay maya", "Hi Maya", "yo maya", "Hello, Maya.",
        "hey maaya", "hey mayaa", "ok maayaa", "hi mayya", "hey maiya", "hey maia", "hey ma ya", "హే మాయ", "हे माया", "ओके माया")) {
      // Hindi / Telugu "hey" is not in the prefix list: bare name still matches
      assertNotNull("should match: $s", WakePhrase.match(s))
    }
  }

  @Test
  fun commandInSameBreath() {
    val m = WakePhrase.match("Hey Maya, how much did I spend today?")!!
    assertEquals("how much did i spend today", m.command)
    assertTrue(m.hadPrefix)
    assertEquals("", WakePhrase.match("hey maya")!!.command)
    assertEquals("500 pampinchadu", WakePhrase.match("maya 500 pampinchadu")!!.command)
  }

  @Test
  fun notAWakePhrase() {
    for (s in listOf("my friend Maya paid me", "maybe later", "hey there", "mayank called", "", "   ", "I love Maya", "okay")) {
      assertNull("should not match: $s", WakePhrase.match(s))
    }
  }

  @Test
  fun servicePrefixRequired() {
    assertNull(WakePhrase.match("maya how are you", requirePrefix = true))
    assertNotNull(WakePhrase.match("ok maya how are you", requirePrefix = true))
    assertNull(WakePhrase.match("maya", requirePrefix = true))
  }

  // ---------- silence tracker ----------
  @Test
  fun noSpeechTimeout() {
    val t = SilenceTracker(noSpeechMs = 8000)
    t.onReady(0)
    assertEquals(Decision.CONTINUE, t.tick(7999))
    assertEquals(Decision.NO_SPEECH, t.tick(8000))
  }

  @Test
  fun endOfSpeechAfterQuiet() {
    val t = SilenceTracker(endSilenceMs = 1300)
    t.onReady(0)
    t.onSpeechStart(500)
    t.onPartial(900, "how much")
    assertEquals(Decision.CONTINUE, t.tick(1500))
    t.onPartial(1800, "how much did i spend")
    assertEquals(Decision.CONTINUE, t.tick(3000))
    assertEquals(Decision.END_OF_SPEECH, t.tick(3100))
  }

  @Test
  fun levelKeepsSpeechAlive_butSameTextDoesNot() {
    val t = SilenceTracker(endSilenceMs = 1000)
    t.onReady(0)
    t.onSpeechStart(100)
    t.onPartial(200, "hello")
    t.onPartial(900, "hello") // unchanged: no new activity
    assertEquals(Decision.END_OF_SPEECH, t.tick(1300))
    val u = SilenceTracker(endSilenceMs = 1000)
    u.onReady(0)
    u.onSpeechStart(100)
    u.onLevel(1000, 0.5) // still talking
    assertEquals(Decision.CONTINUE, u.tick(1900))
    u.onLevel(1500, 0.02) // background noise is not speech
    assertEquals(Decision.END_OF_SPEECH, u.tick(2000))
  }

  @Test
  fun tooLongAndNotReady() {
    val t = SilenceTracker(maxMs = 5000, noSpeechMs = 99999)
    assertEquals(Decision.CONTINUE, t.tick(100000)) // never became ready
    t.onReady(0)
    t.onSpeechStart(10)
    t.onLevel(4900, 1.0)
    assertEquals(Decision.TOO_LONG, t.tick(5000))
  }

  // ---------- sentences ----------
  @Test
  fun sentencesKeepDecimalsAndAmounts() {
    assertEquals(listOf("You spent ₹1,250.50 today.", "That is 1.5 lakh in total!", "Shall I save it?"),
        SentenceSplitter.split("You spent ₹1,250.50 today. That is 1.5 lakh in total! Shall I save it?"))
    assertEquals(listOf("ఈ రోజు మీరు 500 ఖర్చు చేశారు।", "ఇంకేమైనా?"), SentenceSplitter.split("ఈ రోజు మీరు 500 ఖర్చు చేశారు। ఇంకేమైనా?"))
    assertEquals(listOf("Hmm...", "ok"), SentenceSplitter.split("Hmm... ok"))
    assertTrue(SentenceSplitter.split("  ...  ").isEmpty())
  }

  @Test
  fun longSentenceCutAtComma() {
    val long = (1..40).joinToString(", ") { "item$it" }
    val parts = SentenceSplitter.split(long, maxLen = 60)
    assertTrue(parts.size > 3)
    assertTrue(parts.all { it.length <= 61 })
  }

  // ---------- voice ranking ----------
  private fun v(name: String, tag: String, q: Int, net: Boolean = false, missing: Boolean = false, lat: Int = 200) =
      VoiceInfo(name, tag, q, lat, net, missing)

  @Test
  fun rankingPrefersQualityAndRegion() {
    val all = listOf(
        v("en-us-x", "en-US", 400),
        v("en-in-low", "en-IN", 300),
        v("en-in-net", "en-IN", 400, net = true),
        v("hi-a", "hi-IN", 400))
    assertEquals("en-in-net", VoiceRank.best(all, "en-IN", online = true)!!.name)
    assertEquals("en-in-low", VoiceRank.best(all, "en-IN", online = false)!!.name) // network voice unusable offline
    assertEquals("hi-a", VoiceRank.best(all, "hi-IN", true)!!.name)
  }

  @Test
  fun rankingSkipsMissingAndOtherLanguages() {
    val all = listOf(v("te-a", "te-IN", 500, missing = true), v("en-a", "en-IN", 400))
    assertNull(VoiceRank.best(all, "te-IN", true))
    assertNull(VoiceRank.best(emptyList(), "en-IN", true))
  }

  // ---------- energy gate ----------
  @Test
  fun gateStaysClosedInQuietAndOpensForSpeech() {
    val g = EnergyGate(frameMs = 30, hangoverMs = 90)
    repeat(100) { assertFalse(g.feed(0.004)) }
    assertTrue(g.feed(0.2)) // speech
    assertTrue(g.feed(0.004)) // hang-over
    assertTrue(g.feed(0.004))
    assertTrue(g.feed(0.004))
    assertFalse(g.feed(0.004)) // closed again
  }

  @Test
  fun gateAdaptsToNoisyRoom() {
    val g = EnergyGate(frameMs = 30, hangoverMs = 30)
    repeat(400) { g.feed(0.03) } // constant fan noise
    assertFalse(g.feed(0.03))
    assertTrue(g.feed(0.3))
  }

  @Test
  fun wakeModelFingerprintMustMatchThePinnedOne() {
    val ok = com.moneybin.voice.WakeModel.SHA256
    org.junit.Assert.assertEquals(64, ok.length)
    org.junit.Assert.assertTrue(com.moneybin.voice.WakeModel.matchesPinned(ok.uppercase()))
    // one flipped character is rejected
    val bad = (if (ok[0] == '0') "1" else "0") + ok.substring(1)
    org.junit.Assert.assertFalse(com.moneybin.voice.WakeModel.matchesPinned(bad))
    org.junit.Assert.assertFalse(com.moneybin.voice.WakeModel.matchesPinned(""))
    // hex() of a known digest
    val md = java.security.MessageDigest.getInstance("SHA-256").digest("abc".toByteArray())
    org.junit.Assert.assertEquals(
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        com.moneybin.voice.WakeModel.hex(md),
    )
  }

  @Test
  fun googleSpeechServiceTakingTransientFocusDoesNotCancelListening() {
    // The speech service asks for transient focus as recognition starts: that must NOT stop Maya's mic.
    org.junit.Assert.assertFalse(com.moneybin.media.SpeechToTextModule.interruptsListening(android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT))
    org.junit.Assert.assertFalse(com.moneybin.media.SpeechToTextModule.interruptsListening(android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK))
    org.junit.Assert.assertFalse(com.moneybin.media.SpeechToTextModule.interruptsListening(android.media.AudioManager.AUDIOFOCUS_GAIN))
    // Another app taking the audio for good does.
    org.junit.Assert.assertTrue(com.moneybin.media.SpeechToTextModule.interruptsListening(android.media.AudioManager.AUDIOFOCUS_LOSS))
  }
}
