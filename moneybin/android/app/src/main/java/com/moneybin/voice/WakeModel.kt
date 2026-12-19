package com.moneybin.voice

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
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
  const val APPROX_MB = 38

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
  fun download(ctx: Context, progress: (Int) -> Unit) {
    val root = File(ctx.filesDir, "wake")
    val tmp = File(root, "$NAME.tmp")
    root.mkdirs()
    tmp.deleteRecursively()
    val conn = URL(URL_ZIP).openConnection() as HttpURLConnection
    conn.connectTimeout = 15000
    conn.readTimeout = 30000
    try {
      if (conn.responseCode != 200) throw java.io.IOException("HTTP ${conn.responseCode}")
      val total = conn.contentLengthLong.coerceAtLeast(1)
      var read = 0L
      ZipInputStream(conn.inputStream.buffered()).use { zin ->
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
                }
              }
              progress(((read * 100) / (total * 13 / 10)).toInt().coerceIn(0, 99))
            }
          }
          e = zin.nextEntry
        }
      }
      if (!looksValid(tmp)) throw java.io.IOException("model files missing")
      val dest = dir(ctx)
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
