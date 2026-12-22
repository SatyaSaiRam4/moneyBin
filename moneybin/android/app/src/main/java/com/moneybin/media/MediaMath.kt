package com.moneybin.media

import java.io.File
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.roundToInt

/** Pure helpers for receipt-photo processing and voice-note metering (JVM unit-tested). */
object MediaMath {
  // Receipt photos: ≤ 1600 px, JPEG 70 stepping down to 50 until ≤ 250 KB; a very busy photo is then made
  // smaller (down to 1024 px). Bitmap.compress writes no EXIF, so GPS/camera data never leaves the phone.
  const val MAX_SIDE = 1600
  const val MIN_SIDE = 1024
  const val TARGET_BYTES = 250 * 1024
  const val START_QUALITY = 70
  const val MIN_QUALITY = 50
  const val QUALITY_STEP = 10

  // Voice notes: mono AAC-LC in .m4a at 16 kHz / 32 kbps ≈ 240 KB a minute (speech stays clear; it was
  // 44.1 kHz / 64 kbps ≈ 480 KB a minute). The server refuses files over 640 KB / 60 s.
  const val AUDIO_SAMPLE_RATE = 16_000
  const val AUDIO_BITRATE = 32_000
  const val AUDIO_CHANNELS = 1

  /** Expected voice-note size in bytes for [durationMs] (AAC payload; the MP4 header adds ~1-2 KB). */
  fun audioBytes(durationMs: Long, bitrate: Int = AUDIO_BITRATE): Long = durationMs * bitrate / 8 / 1000

  /** Next (smaller) longest side when a photo is still over target at the lowest quality, or null. */
  fun nextSide(currentLongest: Int, sizeBytes: Int, target: Int = TARGET_BYTES, minSide: Int = MIN_SIDE): Int? {
    if (sizeBytes <= target || currentLongest <= minSide) return null
    return max(minSide, (currentLongest * 0.8).toInt())
  }

  /** Largest power-of-two sample size that keeps the decoded image's longest side >= maxSide. */
  fun sampleSize(width: Int, height: Int, maxSide: Int = MAX_SIDE): Int {
    if (width <= 0 || height <= 0) return 1
    var sample = 1
    val longest = max(width, height)
    while (longest / (sample * 2) >= maxSide) sample *= 2
    return sample
  }

  /** Dimensions scaled (aspect kept) so the longest side is at most maxSide. Never upscales. */
  fun targetSize(width: Int, height: Int, maxSide: Int = MAX_SIDE): Pair<Int, Int> {
    val longest = max(width, height)
    if (longest <= maxSide || longest <= 0) return width to height
    val scale = maxSide.toDouble() / longest
    return max(1, (width * scale).roundToInt()) to max(1, (height * scale).roundToInt())
  }

  /** Next JPEG quality to try, or null when the current output is acceptable / can't go lower. */
  fun nextQuality(currentQuality: Int, sizeBytes: Int, target: Int = TARGET_BYTES): Int? {
    if (sizeBytes <= target) return null
    if (currentQuality <= MIN_QUALITY) return null
    return max(MIN_QUALITY, currentQuality - QUALITY_STEP)
  }

  /** MediaRecorder.getMaxAmplitude() (0..32767) → 0..1 on a ~60 dB log scale (nicer waveform). */
  fun amplitudeToLevel(amplitude: Int): Double {
    if (amplitude <= 0) return 0.0
    val db = 20 * log10(amplitude / 32767.0) // <= 0
    return ((db + 60.0) / 60.0).coerceIn(0.0, 1.0)
  }

  /** SpeechRecognizer onRmsChanged dB (≈ -2..10) → 0..1. */
  fun rmsToLevel(rmsDb: Float): Double = ((rmsDb + 2.0) / 12.0).coerceIn(0.0, 1.0)

  /** ExifInterface ORIENTATION_* → clockwise rotation degrees and horizontal flip. */
  fun exifRotation(orientation: Int): Pair<Int, Boolean> =
      when (orientation) {
        2 -> 0 to true // FLIP_HORIZONTAL
        3 -> 180 to false // ROTATE_180
        4 -> 180 to true // FLIP_VERTICAL
        5 -> 90 to true // TRANSPOSE
        6 -> 90 to false // ROTATE_90
        7 -> 270 to true // TRANSVERSE
        8 -> 270 to false // ROTATE_270
        else -> 0 to false
      }

  /** True only for an existing-or-not file strictly inside [mediaDir] (no ../ escapes). */
  fun isInsideMediaDir(path: String, mediaDir: File): Boolean {
    val raw = path.removePrefix("file://")
    if (raw.isBlank()) return false
    return try {
      val f = File(raw).canonicalFile
      val dir = mediaDir.canonicalFile
      f.path.startsWith(dir.path + File.separator)
    } catch (_: Exception) {
      false
    }
  }
}
