package com.moneybin.pickers

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import java.io.ByteArrayOutputStream

/**
 * Statement file picker (CSV / PDF / text) via the system document UI (ACTION_OPEN_DOCUMENT).
 * No storage permission is needed: the system grants read access to the one chosen file.
 *
 * pick({maxBytes}) resolves {uri, name, mimeType, size, base64, text|null}; `text` is set for
 * text-like files. Rejects CANCELLED, TOO_LARGE, NO_ACTIVITY, BUSY, FAILED.
 */
class DocumentPickerModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx), ActivityEventListener {

  private var pending: Promise? = null
  private var maxBytes: Long = DEFAULT_MAX

  init {
    ctx.addActivityEventListener(this)
  }

  override fun getName(): String = NAME

  @ReactMethod
  fun pick(options: ReadableMap?, promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    if (pending != null) {
      promise.reject("BUSY", "A file picker is already open")
      return
    }
    maxBytes =
        if (options != null && options.hasKey("maxBytes")) options.getDouble("maxBytes").toLong()
        else DEFAULT_MAX
    val intent =
        Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
          addCategory(Intent.CATEGORY_OPENABLE)
          type = "*/*"
          putExtra(Intent.EXTRA_MIME_TYPES, MIME_TYPES)
        }
    pending = promise
    try {
      activity.startActivityForResult(intent, REQUEST_CODE)
    } catch (e: Exception) {
      pending = null
      promise.reject("FAILED", e.message ?: "Could not open the file picker", e)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQUEST_CODE) return
    val promise = pending ?: return
    pending = null
    val uri = data?.data
    if (resultCode != Activity.RESULT_OK || uri == null) {
      promise.reject("CANCELLED", "No file chosen")
      return
    }
    Thread { read(uri, promise) }.start()
  }

  override fun onNewIntent(intent: Intent) = Unit

  private fun read(uri: Uri, promise: Promise) {
    try {
      val resolver = ctx.contentResolver
      var name = "statement"
      var size = -1L
      resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
          ?.use { c ->
            if (c.moveToFirst()) {
              val ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
              val si = c.getColumnIndex(OpenableColumns.SIZE)
              if (ni >= 0 && !c.isNull(ni)) name = c.getString(ni)
              if (si >= 0 && !c.isNull(si)) size = c.getLong(si)
            }
          }
      if (size > maxBytes) {
        promise.reject("TOO_LARGE", "File is larger than ${maxBytes / (1024 * 1024)} MB")
        return
      }
      val bytes =
          resolver.openInputStream(uri)?.use { input ->
            val out = ByteArrayOutputStream()
            val buf = ByteArray(16 * 1024)
            var total = 0L
            while (true) {
              val n = input.read(buf)
              if (n < 0) break
              total += n
              if (total > maxBytes) {
                promise.reject("TOO_LARGE", "File is larger than ${maxBytes / (1024 * 1024)} MB")
                return
              }
              out.write(buf, 0, n)
            }
            out.toByteArray()
          } ?: throw IllegalStateException("Could not open the file")
      val mime = resolver.getType(uri) ?: guessMime(name)
      val textLike = isTextLike(mime, name)
      val result = Arguments.createMap()
      result.putString("uri", uri.toString())
      result.putString("name", name)
      result.putString("mimeType", if (mime == "application/octet-stream") guessMime(name) else mime)
      result.putDouble("size", bytes.size.toDouble())
      result.putString("base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
      if (textLike) {
        result.putString("text", decodeText(bytes))
      } else {
        result.putNull("text")
      }
      promise.resolve(result)
    } catch (e: Exception) {
      promise.reject("FAILED", e.message ?: "Could not read the file", e)
    }
  }

  companion object {
    const val NAME = "DocumentPickerModule"
    private const val REQUEST_CODE = 0x4D54 // "MT"
    private const val DEFAULT_MAX = 5L * 1024 * 1024
    private val MIME_TYPES =
        arrayOf(
            "text/csv",
            "text/comma-separated-values",
            "application/csv",
            "text/x-csv",
            "application/vnd.ms-excel",
            "application/pdf",
            "text/plain",
        )

    fun guessMime(name: String): String {
      val n = name.lowercase()
      return when {
        n.endsWith(".pdf") -> "application/pdf"
        n.endsWith(".csv") -> "text/csv"
        n.endsWith(".txt") -> "text/plain"
        else -> "application/octet-stream"
      }
    }

    fun isTextLike(mime: String, name: String): Boolean {
      if (mime == "application/pdf" || name.lowercase().endsWith(".pdf")) return false
      return mime.startsWith("text/") ||
          mime.contains("csv") ||
          mime == "application/vnd.ms-excel" ||
          name.lowercase().let { it.endsWith(".csv") || it.endsWith(".txt") }
    }

    /** UTF-8 (BOM stripped); falls back to Windows-1252 when the bytes are not valid UTF-8. */
    fun decodeText(bytes: ByteArray): String {
      val start =
          if (bytes.size >= 3 &&
              bytes[0] == 0xEF.toByte() &&
              bytes[1] == 0xBB.toByte() &&
              bytes[2] == 0xBF.toByte())
              3
          else 0
      val decoder =
          Charsets.UTF_8.newDecoder()
              .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
              .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
      return try {
        decoder.decode(java.nio.ByteBuffer.wrap(bytes, start, bytes.size - start)).toString()
      } catch (_: java.nio.charset.CharacterCodingException) {
        String(bytes, start, bytes.size - start, charset("windows-1252"))
      }
    }
  }
}
