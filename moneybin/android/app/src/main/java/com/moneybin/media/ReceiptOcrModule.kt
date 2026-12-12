package com.moneybin.media

import android.net.Uri
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.util.concurrent.TimeUnit

/**
 * On-device receipt OCR with Google ML Kit text recognition (A16). Nothing leaves the phone; the
 * app parses the returned lines (total, date, merchant, items, GSTIN) in TypeScript.
 *
 * Models:
 * - Latin: BUNDLED (`com.google.mlkit:text-recognition`) so English receipts work offline on first
 *   use, with no Play-services download.
 * - Devanagari (Hindi receipts, "कुल"): the THIN Play-services variant
 *   (`com.google.android.gms:play-services-mlkit-text-recognition-devanagari`). The bundled
 *   Devanagari model adds several MB per ABI to the APK for a minority of receipts (most Indian
 *   receipts, including Telugu-state ones, print totals in Latin script); the thin variant costs
 *   ~100 KB and Play services downloads the model on first use. If it's not ready yet, Devanagari
 *   recognition fails quietly and the Latin result is still returned. (ML Kit has no Telugu model.)
 *
 * recognize(uri, {devanagari?}) → {text, width, height, blocks:[{text, lines:[{text,top,left,bottom,right}]}]},
 * lines sorted top-to-bottom.
 */
class ReceiptOcrModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

  private val latinLazy = lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }
  private val devanagariLazy = lazy { TextRecognition.getClient(DevanagariTextRecognizerOptions.Builder().build()) }
  private val latin: TextRecognizer by latinLazy
  private val devanagari: TextRecognizer by devanagariLazy

  override fun getName(): String = NAME

  @ReactMethod
  fun isAvailable(promise: Promise) {
    promise.resolve(true)
  }

  private data class Line(val text: String, val top: Int, val left: Int, val bottom: Int, val right: Int)

  private data class Block(val text: String, val lines: List<Line>) {
    val top: Int get() = lines.minOfOrNull { it.top } ?: 0
  }

  private fun blocksOf(t: Text): List<Block> =
      t.textBlocks.map { b ->
        Block(
            b.text,
            b.lines
                .map { l ->
                  val r = l.boundingBox
                  Line(l.text, r?.top ?: 0, r?.left ?: 0, r?.bottom ?: 0, r?.right ?: 0)
                }
                .sortedWith(compareBy({ it.top }, { it.left })))
      }

  @ReactMethod
  fun recognize(uri: String, options: ReadableMap?, promise: Promise) {
    val wantDeva =
        options != null && options.hasKey("devanagari") && !options.isNull("devanagari") &&
            options.getBoolean("devanagari")
    Thread {
          try {
            val image = InputImage.fromFilePath(ctx, Uri.parse(uri))
            val blocks = blocksOf(Tasks.await(latin.process(image), 30, TimeUnit.SECONDS)).toMutableList()
            if (wantDeva) {
              try {
                val seen = blocks.flatMap { b -> b.lines.map { it.text.trim() } }.toHashSet()
                for (b in blocksOf(Tasks.await(devanagari.process(image), 30, TimeUnit.SECONDS))) {
                  val fresh = b.lines.filter { it.text.trim().isNotEmpty() && seen.add(it.text.trim()) }
                  if (fresh.isNotEmpty()) blocks.add(Block(fresh.joinToString("\n") { it.text }, fresh))
                }
              } catch (_: Exception) {
                // model not downloaded yet / unsupported: keep the Latin result
              }
            }
            blocks.sortWith(compareBy({ it.top }, { it.lines.firstOrNull()?.left ?: 0 }))
            val out = Arguments.createArray()
            for (b in blocks) {
              val lines = Arguments.createArray()
              for (l in b.lines) {
                lines.pushMap(
                    Arguments.createMap().apply {
                      putString("text", l.text)
                      putInt("top", l.top)
                      putInt("left", l.left)
                      putInt("bottom", l.bottom)
                      putInt("right", l.right)
                    })
              }
              out.pushMap(
                  Arguments.createMap().apply {
                    putString("text", b.text)
                    putArray("lines", lines)
                  })
            }
            promise.resolve(
                Arguments.createMap().apply {
                  putString("text", blocks.joinToString("\n") { b -> b.lines.joinToString("\n") { it.text } })
                  putInt("width", image.width)
                  putInt("height", image.height)
                  putArray("blocks", out)
                })
          } catch (e: Exception) {
            promise.reject("FAILED", e.message ?: "Could not read the receipt", e)
          }
        }
        .start()
  }

  override fun invalidate() {
    try {
      if (latinLazy.isInitialized()) latin.close()
      if (devanagariLazy.isInitialized()) devanagari.close()
    } catch (_: Exception) {}
    super.invalidate()
  }

  companion object {
    const val NAME = "ReceiptOcrModule"
  }
}
