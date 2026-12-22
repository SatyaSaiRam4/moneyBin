package com.moneybin.voice

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.DigestInputStream
import java.security.MessageDigest
import java.util.zip.ZipInputStream

/**
 * The Vosk model for wake-word spotting is NOT inside the APK (it would add ~38 MB to every
 * install, also for people who never switch the feature on). It is downloaded once, after the user
 * agrees in the disclosure dialog, over HTTPS from the Vosk project, into private app storage.
 * Only the model comes down; no audio ever goes up.
 */
object WakeModel {
  const val NAME = "vosk-model-small-en-in-0.4"
  const val URL_ZIP = "https://alphacephei.com/vosk/models/$NAME.zip"

  /** Fast CDN copy first (GitHub), the Vosk project's own server as the fallback. Both are SHA-256 checked. */
  val URLS = listOf(
      "https://raw.githubusercontent.com/SatyaSaiRam4/moneyBin/main/cdn/$NAME.zip",
      URL_ZIP,
  )
  const val APPROX_MB = 38

  /**
   * SHA-256 of the official [NAME].zip (37,573,330 bytes), taken from alphacephei.com on 19 Dec 2026.
   * The download is thrown away unless it matches, so a compromised host or a man-in-the-middle cannot
   * hand the native recogniser a tampered model. Update this when [NAME] changes.
   */
  const val SHA256 = "20663dcac4d5cb783a579c54d98339344a688e4ec6e1b4a4b059fd1235454cc7"

  /** Upper bound for everything we unpack (the real model is ~57 MB): a zip-bomb guard. */
  const val MAX_UNPACKED_BYTES = 150L * 1024 * 1024

  fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

  /** Constant-shape comparison of a computed digest with the pinned one (case-insensitive hex). */
  fun matchesPinned(actualHex: String, pinned: String = SHA256): Boolean =
      actualHex.length == pinned.length && actualHex.equals(pinned, ignoreCase = true)

  fun dir(ctx: Context): File = File(File(ctx.filesDir, "wake"), NAME)

  /** Files a usable small Vosk model must have (also guards against a half-finished download). */
  fun looksValid(dir: File): Boolean =
      File(dir, "am/final.mdl").isFile && File(dir, "conf/model.conf").isFile && File(dir, "graph").isDirectory

  fun isInstalled(ctx: Context): Boolean = looksValid(dir(ctx))

  /** Zip entry path must stay inside [root] (zip-slip guard). */
  fun safeTarget(root: File, entry: String): File? {
    val f = File(root, entry)
    return if (f.canonicalPath.startsWith(root.canonicalPath + File.separator)) f else null
  }

  fun delete(ctx: Context) {
    File(ctx.filesDir, "wake").deleteRecursively()
  }

  /** Blocking. [progress] gets 0..100. Throws on any failure (and cleans up). */
  fun download(ctx: Context, progress: (Int) -> Unit) = downloadTo(File(ctx.filesDir, "wake"), progress)

  /** Same as [download], into [root] (testable without an Android Context). */
  fun downloadTo(root: File, progress: (Int) -> Unit) {
    var last: Exception? = null
    for (u in URLS) {
      try {
        downloadFrom(u, root, progress)
        return
      } catch (e: Exception) {
        last = e // try the next mirror
      }
    }
    throw last ?: java.io.IOException("download failed")
  }

  private fun downloadFrom(url: String, root: File, progress: (Int) -> Unit) {
    val tmp = File(root, "$NAME.tmp")
    root.mkdirs()
    tmp.deleteRecursively()
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.connectTimeout = 15000
    conn.readTimeout = 30000
    try {
      if (conn.responseCode != 200) throw java.io.IOException("HTTP ${conn.responseCode}")
      val total = conn.contentLengthLong.coerceAtLeast(1)
      var read = 0L
      var lastPct = -1
      val md = MessageDigest.getInstance("SHA-256")
      // Progress = bytes actually DOWNLOADED (smooth and honest), reported at every new 1%.
      var got = 0L
      val counted = object : java.io.FilterInputStream(conn.inputStream) {
        private fun add(n: Int) {
          if (n <= 0) return
          got += n
          val pct = ((got * 100) / total).toInt().coerceIn(0, 99)
          if (pct != lastPct) {
            lastPct = pct
            progress(pct)
          }
        }
        override fun read(): Int = super.read().also { if (it >= 0) add(1) }
        override fun read(b: ByteArray, off: Int, len: Int): Int = super.read(b, off, len).also { add(it) }
      }
      val hashed = DigestInputStream(counted, md)
      ZipInputStream(hashed.buffered()).use { zin ->
        var e = zin.nextEntry
        val buf = ByteArray(64 * 1024)
        while (e != null) {
          val target = safeTarget(tmp, e.name.substringAfter('/')) // drop the model's top folder
          if (target != null && e.name.contains('/')) {
            if (e.isDirectory) target.mkdirs()
            else {
              target.parentFile?.mkdirs()
              FileOutputStream(target).use { out ->
                while (true) {
                  val n = zin.read(buf)
                  if (n < 0) break
                  out.write(buf, 0, n)
                  read += n
                  if (read > MAX_UNPACKED_BYTES) throw java.io.IOException("model too large")
                }
              }
            }
          }
          e = zin.nextEntry
        }
        // The zip reader stops at the central directory: hash the rest of the file too (BEFORE the
        // stream is closed by `use`), then check the fingerprint below.
        val drain = ByteArray(64 * 1024)
        while (hashed.read(drain) >= 0) {
          // discard: only the digest matters
        }
      }
      if (!matchesPinned(hex(md.digest()))) throw java.io.IOException("model fingerprint mismatch")
      if (!looksValid(tmp)) throw java.io.IOException("model files missing")
      val dest = File(root, NAME)
      dest.deleteRecursively()
      if (!tmp.renameTo(dest)) throw java.io.IOException("could not move model")
      progress(100)
    } catch (e: Exception) {
      tmp.deleteRecursively()
      throw e
    } finally {
      conn.disconnect()
    }
  }
}
