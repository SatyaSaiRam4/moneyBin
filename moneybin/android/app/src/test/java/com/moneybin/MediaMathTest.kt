package com.moneybin

import com.moneybin.media.MediaMath
import java.io.File
import java.nio.file.Files
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MediaMathTest {
  @Test
  fun sampleSizeKeepsAtLeastMaxSide() {
    assertEquals(1, MediaMath.sampleSize(1200, 900))
    assertEquals(1, MediaMath.sampleSize(3000, 2000)) // 1500 < 1600 at 2x
    assertEquals(2, MediaMath.sampleSize(4000, 3000))
    assertEquals(4, MediaMath.sampleSize(3000, 8000))
    assertEquals(1, MediaMath.sampleSize(0, 0))
  }

  @Test
  fun targetSizeScalesLongestSide() {
    assertEquals(1600 to 1200, MediaMath.targetSize(4000, 3000))
    assertEquals(900 to 1600, MediaMath.targetSize(2250, 4000))
    assertEquals(800 to 600, MediaMath.targetSize(800, 600)) // never upscale
  }

  @Test
  fun qualitySteppingStopsAtTargetOrFloor() {
    assertEquals(250 * 1024, MediaMath.TARGET_BYTES)
    assertEquals(70, MediaMath.START_QUALITY)
    assertNull(MediaMath.nextQuality(70, 200 * 1024))
    assertNull(MediaMath.nextQuality(70, 250 * 1024))
    assertEquals(60, MediaMath.nextQuality(70, 300 * 1024))
    assertEquals(50, MediaMath.nextQuality(55, 500 * 1024))
    assertNull(MediaMath.nextQuality(50, 900 * 1024))
  }

  @Test
  fun busyPhotoShrinksSideButNotBelowMinimum() {
    assertNull(MediaMath.nextSide(1600, 200 * 1024))
    assertEquals(1280, MediaMath.nextSide(1600, 300 * 1024))
    assertEquals(1024, MediaMath.nextSide(1200, 300 * 1024))
    assertNull(MediaMath.nextSide(1024, 300 * 1024))
  }

  @Test
  fun voiceNoteSettingsFitTheServerLimit() {
    assertEquals(16_000, MediaMath.AUDIO_SAMPLE_RATE)
    assertEquals(32_000, MediaMath.AUDIO_BITRATE)
    assertEquals(1, MediaMath.AUDIO_CHANNELS)
    val perMinute = MediaMath.audioBytes(60_000)
    assertEquals(240_000L, perMinute) // ≈ 234 KB a minute, target ≤ 250 KB
    assertTrue(perMinute + 4 * 1024 < 640 * 1024) // server limit for a 60 s note, with MP4 header room
  }

  @Test
  fun amplitudeLevels() {
    assertEquals(0.0, MediaMath.amplitudeToLevel(0), 0.0)
    assertEquals(1.0, MediaMath.amplitudeToLevel(32767), 1e-9)
    val mid = MediaMath.amplitudeToLevel(1000)
    assertTrue(mid > 0.3 && mid < 0.6)
    assertEquals(0.0, MediaMath.amplitudeToLevel(10), 1e-9)
    assertEquals(0.0, MediaMath.rmsToLevel(-5f), 0.0)
    assertEquals(1.0, MediaMath.rmsToLevel(12f), 0.0)
  }

  @Test
  fun exifOrientation() {
    assertEquals(0 to false, MediaMath.exifRotation(1))
    assertEquals(90 to false, MediaMath.exifRotation(6))
    assertEquals(180 to false, MediaMath.exifRotation(3))
    assertEquals(270 to false, MediaMath.exifRotation(8))
    assertEquals(0 to true, MediaMath.exifRotation(2))
    assertEquals(0 to false, MediaMath.exifRotation(0))
  }

  @Test
  fun mediaDirCheck() {
    val cache = Files.createTempDirectory("mt").toFile()
    val media = File(cache, "media").apply { mkdirs() }
    assertTrue(MediaMath.isInsideMediaDir("file://${media.path}/a.jpg", media))
    assertTrue(MediaMath.isInsideMediaDir("${media.path}/v.m4a", media))
    assertFalse(MediaMath.isInsideMediaDir("file://${media.path}/../secret.db", media))
    assertFalse(MediaMath.isInsideMediaDir("file://${cache.path}/x", media))
    assertFalse(MediaMath.isInsideMediaDir(media.path, media))
    assertFalse(MediaMath.isInsideMediaDir("", media))
  }
}
