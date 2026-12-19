package com.moneybin.scan

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.moneybin.lock.AppFlags
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Full-screen Smart Cart scanner (Noir & Champagne). CameraX preview + ML Kit barcode analyzer
 * (EAN-13/8, UPC-A/E, Code 128, QR) in "barcode" mode; a shutter that saves a still JPEG for on-device
 * OCR in "mrp" mode. Returns exactly one result per launch through setResult; never opens URLs or
 * acts on QR contents (the raw value is handed back to JS, which only classifies and displays it).
 *
 * Batch ("continuous") mode ([EXTRA_BATCH]): the camera stays open and keeps scanning. Each stable read
 * passes [BatchDebouncer] (a pack held in view is added once) and lands in an on-camera tray
 * ([BatchTray]: "code ×n", "＋ One more", "✕ Remove"). "🏷 Read price / offer label" takes a still and
 * runs on-device ML Kit text recognition; the raw text is added to the tray (JS parses MRP / offers).
 * "✓ Done (n)" returns the whole tray as JSON ([RES_BATCH]); a barcode is never treated as a price.
 */
class ScannerActivity : AppCompatActivity() {

  private lateinit var previewView: PreviewView
  private lateinit var overlay: ViewfinderView
  private lateinit var hint: TextView
  private lateinit var torchButton: TextView
  private lateinit var shutter: View
  private var barcodeTab: TextView? = null
  private var mrpTab: TextView? = null

  private var mode = MODE_BARCODE
  private var allowSwitch = true
  private var labels: Map<String, String> = emptyMap()

  private var camera: Camera? = null
  private var provider: ProcessCameraProvider? = null
  private var imageCapture: ImageCapture? = null
  private var analysis: ImageAnalysis? = null
  private var scanner: BarcodeScanner? = null
  private var analyzerExecutor: ExecutorService? = null
  private val ioExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private val filter = StableReadFilter(requiredHits = 2, windowMs = 1500)
  private val done = AtomicBoolean(false)
  private var torchOn = false
  private var capturing = false

  // batch (continuous) mode
  private var batch = false
  private val tray = BatchTray()
  private val debouncer = BatchDebouncer(windowMs = 2500)
  private var trayList: LinearLayout? = null
  private var doneButton: TextView? = null
  private var labelButton: TextView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    AppFlags.applySecureWindow(this, AppFlags.isSecureWindow(this))
    super.onCreate(savedInstanceState)
    mode = if (intent.getStringExtra(EXTRA_MODE) == MODE_MRP) MODE_MRP else MODE_BARCODE
    batch = intent.getBooleanExtra(EXTRA_BATCH, false)
    allowSwitch = intent.getBooleanExtra(EXTRA_ALLOW_SWITCH, true) && !batch
    @Suppress("UNCHECKED_CAST")
    labels = (intent.getSerializableExtra(EXTRA_LABELS) as? HashMap<String, String>) ?: emptyMap()

    window.statusBarColor = Color.TRANSPARENT
    window.navigationBarColor = Color.TRANSPARENT
    onBackPressedDispatcher.addCallback(
        this,
        object : OnBackPressedCallback(true) {
          override fun handleOnBackPressed() = finishCancelled()
        })

    if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      finishError("PERMISSION_DENIED", label("permissionDenied"))
      return
    }
    if (!packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) {
      finishError("NO_CAMERA", "No camera on this device")
      return
    }
    buildUi()
    applyMode()
    startCamera()
  }

  private fun label(key: String): String = labels[key]?.takeIf { it.isNotBlank() } ?: DEFAULT_LABELS[key] ?: key

  private fun dp(v: Int): Int =
      TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

  // ---------------- UI ----------------
  private fun pill(text: String, filled: Boolean): TextView =
      TextView(this).apply {
        this.text = text
        setTextColor(if (filled) BG else TEXT)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
        typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.CENTER
        minHeight = dp(44)
        minWidth = dp(44)
        setPadding(dp(18), dp(8), dp(18), dp(8))
        background =
            GradientDrawable().apply {
              cornerRadius = dp(22).toFloat()
              if (filled) setColor(GOLD) else {
                setColor(0x991C1C21.toInt())
                setStroke(dp(1), 0x47D4B483)
              }
            }
        isClickable = true
        isFocusable = true
      }

  private fun buildUi() {
    val root = FrameLayout(this).apply { setBackgroundColor(BG) }
    previewView =
        PreviewView(this).apply {
          implementationMode = PreviewView.ImplementationMode.COMPATIBLE
          scaleType = PreviewView.ScaleType.FILL_CENTER
        }
    root.addView(previewView, FrameLayout.LayoutParams(MATCH, MATCH))
    overlay = ViewfinderView(this)
    root.addView(overlay, FrameLayout.LayoutParams(MATCH, MATCH))

    // top bar: close · title · torch
    val top =
        LinearLayout(this).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          setPadding(dp(16), dp(8), dp(16), dp(8))
        }
    val close =
        pill("✕ " + label(if (batch) "cancel" else "close"), false).apply {
          contentDescription = label(if (batch) "cancel" else "close")
          setOnClickListener { finishCancelled() }
        }
    val title =
        TextView(this).apply {
          text = label(if (batch) "titleBatch" else "title")
          setTextColor(TEXT)
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
          typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD)
          gravity = Gravity.CENTER
        }
    torchButton =
        pill(label("torch"), false).apply {
          contentDescription = label("torch")
          setOnClickListener { toggleTorch() }
        }
    top.addView(close)
    top.addView(title, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    top.addView(torchButton)
    root.addView(top, FrameLayout.LayoutParams(MATCH, WRAP, Gravity.TOP))

    // bottom: hint, shutter (MRP), mode switch
    val bottom =
        LinearLayout(this).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER_HORIZONTAL
          setPadding(dp(16), dp(12), dp(16), dp(20))
        }
    hint =
        TextView(this).apply {
          setTextColor(TEXT)
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
          gravity = Gravity.CENTER
          setPadding(dp(16), dp(8), dp(16), dp(8))
          background = GradientDrawable().apply {
            cornerRadius = dp(12).toFloat()
            setColor(0xB30B0B0D.toInt())
          }
        }
    bottom.addView(hint, LinearLayout.LayoutParams(WRAP, WRAP).apply { bottomMargin = dp(16) })
    if (batch) buildBatchUi(bottom)
    shutter =
        View(this).apply {
          contentDescription = label("capture")
          background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(GOLD)
            setStroke(dp(4), TEXT)
          }
          isClickable = true
          isFocusable = true
          setOnClickListener { capturePhoto() }
        }
    if (!batch) bottom.addView(shutter, LinearLayout.LayoutParams(dp(72), dp(72)).apply { bottomMargin = dp(16) })
    if (allowSwitch) {
      val tabs = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
      }
      barcodeTab = pill(label("barcode"), true).apply {
        setOnClickListener { setMode(MODE_BARCODE) }
      }
      mrpTab = pill(label("mrp"), false).apply {
        setOnClickListener { setMode(MODE_MRP) }
      }
      tabs.addView(barcodeTab, LinearLayout.LayoutParams(WRAP, WRAP).apply { rightMargin = dp(8) })
      tabs.addView(mrpTab)
      bottom.addView(tabs)
    }
    root.addView(bottom, FrameLayout.LayoutParams(MATCH, WRAP, Gravity.BOTTOM))

    ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      top.setPadding(dp(16), dp(8) + bars.top, dp(16), dp(8))
      bottom.setPadding(dp(16), dp(12), dp(16), dp(20) + bars.bottom)
      insets
    }
    setContentView(root)
  }

  private fun bigButton(text: String, filled: Boolean): TextView =
      pill(text, filled).apply {
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f)
        minHeight = dp(64)
        setPadding(dp(20), dp(10), dp(20), dp(10))
        background =
            GradientDrawable().apply {
              cornerRadius = dp(18).toFloat()
              if (filled) setColor(GOLD) else {
                setColor(0xE61C1C21.toInt())
                setStroke(dp(2), GOLD)
              }
            }
      }

  private fun buildBatchUi(bottom: LinearLayout) {
    val scroll =
        ScrollView(this).apply {
          isFillViewport = false
          background = GradientDrawable().apply {
            cornerRadius = dp(16).toFloat()
            setColor(0xE60B0B0D.toInt())
          }
        }
    val list = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(12), dp(8), dp(12), dp(8))
    }
    scroll.addView(list)
    trayList = list
    val maxTray = (resources.displayMetrics.heightPixels * 0.32f).toInt()
    bottom.addView(
        scroll,
        LinearLayout.LayoutParams(MATCH, WRAP).apply { bottomMargin = dp(12) })
    scroll.viewTreeObserver.addOnGlobalLayoutListener {
      if (scroll.height > maxTray) {
        scroll.layoutParams = scroll.layoutParams.apply { height = maxTray }
      }
    }
    labelButton =
        bigButton("🏷 " + label("readLabel"), false).apply {
          contentDescription = label("readLabel")
          setOnClickListener { readLabel() }
        }
    bottom.addView(labelButton, LinearLayout.LayoutParams(MATCH, WRAP).apply { bottomMargin = dp(10) })
    doneButton =
        bigButton("", true).apply { setOnClickListener { deliverBatch() } }
    bottom.addView(doneButton, LinearLayout.LayoutParams(MATCH, WRAP))
    renderTray()
  }

  private fun renderTray() {
    val list = trayList ?: return
    list.removeAllViews()
    val rows = tray.entries
    if (rows.isEmpty()) {
      list.addView(
          TextView(this).apply {
            text = label("emptyTray")
            setTextColor(TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
            setPadding(dp(4), dp(8), dp(4), dp(8))
          })
    }
    // newest first, so the last pick-up is always visible
    for (i in rows.indices.reversed()) {
      val e = rows[i]
      val row = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(4), dp(8), dp(4), dp(8))
      }
      val title =
          when (e) {
            is TrayEntry.Code -> if (e.count > 1) "▦ ${e.value}  ×${e.count}" else "▦ ${e.value}"
            is TrayEntry.Label -> "🏷 " + BatchTray.labelPreview(e.text).take(60)
          }
      row.addView(
          TextView(this).apply {
            text = title
            setTextColor(TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 2
          })
      val actions = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        setPadding(0, dp(6), 0, 0)
      }
      if (e is TrayEntry.Code) {
        actions.addView(
            pill("＋ " + label("oneMore"), false).apply {
              minHeight = dp(56)
              setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
              contentDescription = label("oneMore") + " " + e.value
              setOnClickListener {
                debouncer.allowAgain("${e.format}:${e.value}")
                tray.addCode(e.value, e.format, e.checksumValid)
                renderTray()
              }
            },
            LinearLayout.LayoutParams(WRAP, WRAP).apply { rightMargin = dp(8) })
      }
      actions.addView(
          pill("✕ " + label("remove"), false).apply {
            minHeight = dp(56)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
            contentDescription = label("remove") + " " + title
            setOnClickListener {
              val gone = tray.remove(i)
              if (gone is TrayEntry.Code) debouncer.forget("${gone.format}:${gone.value}")
              renderTray()
            }
          })
      row.addView(actions)
      list.addView(row)
    }
    val n = tray.itemCount()
    doneButton?.apply {
      text = "✓ " + label("done").replace("{n}", n.toString())
      contentDescription = text
    }
  }

  private fun feedback() {
    try {
      window.decorView.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
    } catch (_: Exception) {}
  }

  private fun addBatchCode(value: String, format: String, checksumValid: Boolean) {
    if (done.get()) return
    tray.addCode(value, format, checksumValid)
    feedback()
    hint.text = label("added").replace("{code}", value)
    renderTray()
  }

  /** Still photo → on-device text recognition → raw text into the tray (parsed in JS). */
  private fun readLabel() {
    val capture = imageCapture ?: return
    if (capturing || done.get()) return
    capturing = true
    labelButton?.apply {
      alpha = 0.6f
      text = "⏳ " + label("readingLabel")
    }
    fun restore(msg: String?) {
      capturing = false
      labelButton?.apply {
        alpha = 1f
        text = "🏷 " + label("readLabel")
      }
      msg?.let { hint.text = it }
    }
    capture.takePicture(
        ioExecutor,
        object : ImageCapture.OnImageCapturedCallback() {
          override fun onCaptureSuccess(image: ImageProxy) {
            val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            try {
              val rotation = image.imageInfo.rotationDegrees
              val bmp = image.toBitmap()
              image.close()
              recognizer
                  .process(InputImage.fromBitmap(bmp, rotation))
                  .addOnSuccessListener { t ->
                    val text = t.text.trim()
                    runOnUiThread {
                      if (text.isEmpty()) {
                        restore(label("labelFailed"))
                      } else {
                        tray.addLabel(text)
                        feedback()
                        restore(label("labelAdded"))
                        renderTray()
                      }
                    }
                  }
                  .addOnFailureListener { runOnUiThread { restore(label("labelFailed")) } }
                  .addOnCompleteListener {
                    bmp.recycle()
                    try {
                      recognizer.close()
                    } catch (_: Exception) {}
                  }
            } catch (e: Exception) {
              try {
                image.close()
              } catch (_: Exception) {}
              try {
                recognizer.close()
              } catch (_: Exception) {}
              runOnUiThread { restore(label("labelFailed")) }
            }
          }

          override fun onError(exception: ImageCaptureException) {
            runOnUiThread { restore(label("labelFailed")) }
          }
        })
  }

  private fun deliverBatch() {
    if (!done.compareAndSet(false, true)) return
    setResult(
        RESULT_OK,
        Intent().apply {
          putExtra(RES_KIND, "batch")
          putExtra(RES_BATCH, tray.toJson())
        })
    finish()
  }

  private fun setMode(m: String) {
    if (m == mode || capturing) return
    mode = m
    filter.reset()
    applyMode()
  }

  private fun styleTab(tab: TextView?, active: Boolean) {
    tab ?: return
    tab.setTextColor(if (active) BG else TEXT)
    (tab.background as? GradientDrawable)?.apply {
      if (active) {
        setColor(GOLD)
        setStroke(0, Color.TRANSPARENT)
      } else {
        setColor(0x991C1C21.toInt())
        setStroke(dp(1), 0x47D4B483)
      }
    }
    tab.isSelected = active
  }

  private fun applyMode() {
    val mrp = mode == MODE_MRP
    hint.text = label(if (batch) "hintBatch" else if (mrp) "hintMrp" else "hintBarcode")
    shutter.visibility = if (mrp && !batch) View.VISIBLE else View.GONE
    overlay.tall = mrp
    overlay.invalidate()
    styleTab(barcodeTab, !mrp)
    styleTab(mrpTab, mrp)
  }

  private fun toggleTorch() {
    val cam = camera ?: return
    if (!cam.cameraInfo.hasFlashUnit()) return
    torchOn = !torchOn
    cam.cameraControl.enableTorch(torchOn)
    torchButton.setTextColor(if (torchOn) BG else TEXT)
    (torchButton.background as? GradientDrawable)?.setColor(if (torchOn) GOLD else 0x991C1C21.toInt())
  }

  // ---------------- camera ----------------
  private fun startCamera() {
    val future = ProcessCameraProvider.getInstance(this)
    future.addListener(
        {
          try {
            val p = future.get()
            provider = p
            val preview = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
            val capture = ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).build()
            val opts = BarcodeScannerOptions.Builder().setBarcodeFormats(ScanLogic.SUPPORTED_FORMATS).build()
            val client = BarcodeScanning.getClient(opts)
            scanner = client
            val exec = Executors.newSingleThreadExecutor()
            analyzerExecutor = exec
            val an =
                ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                    .also { it.setAnalyzer(exec) { img -> analyze(img, client) } }
            analysis = an
            imageCapture = capture
            p.unbindAll()
            camera = p.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, preview, capture, an)
            if (camera?.cameraInfo?.hasFlashUnit() != true) torchButton.visibility = View.INVISIBLE
          } catch (e: Exception) {
            finishError("FAILED", e.message ?: "Could not start the camera")
          }
        },
        ContextCompat.getMainExecutor(this))
  }

  @androidx.annotation.OptIn(ExperimentalGetImage::class)
  private fun analyze(proxy: ImageProxy, client: BarcodeScanner) {
    val media = proxy.image
    if (media == null || mode != MODE_BARCODE || done.get() || capturing) {
      proxy.close()
      return
    }
    val input = InputImage.fromMediaImage(media, proxy.imageInfo.rotationDegrees)
    client
        .process(input)
        .addOnSuccessListener { codes ->
          if (mode != MODE_BARCODE || done.get()) return@addOnSuccessListener
          // prefer a read whose check digit is valid; never accept an EAN/UPC with a bad one
          val pick =
              codes.mapNotNull { c ->
                    val value = c.rawValue ?: return@mapNotNull null
                    val format = ScanLogic.formatName(c.format)
                    if (format == "unknown") return@mapNotNull null
                    val ok = ScanLogic.checksumValid(value, format)
                    if (ScanLogic.needsChecksum(format) && !ok) null else Triple(value, format, ok)
                  }
                  .firstOrNull()
          if (pick == null) return@addOnSuccessListener
          val key = "${pick.second}:${pick.first}"
          if (batch) {
            // continuous: stable read first, then the duplicate guard (a pack in view is added once)
            // (every stable read refreshes the guard, so holding a pack in view never re-adds it)
            if (filter.offer(key) && debouncer.offer(key)) {
              runOnUiThread { addBatchCode(pick.first, pick.second, pick.third) }
            }
          } else if (filter.offer(key)) {
            runOnUiThread { deliverBarcode(pick.first, pick.second, pick.third) }
          }
        }
        .addOnCompleteListener { proxy.close() }
  }

  private fun deliverBarcode(value: String, format: String, checksumValid: Boolean) {
    if (!done.compareAndSet(false, true)) return
    try {
      window.decorView.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
    } catch (_: Exception) {}
    setResult(
        RESULT_OK,
        Intent().apply {
          putExtra(RES_KIND, "barcode")
          putExtra(RES_VALUE, value)
          putExtra(RES_FORMAT, format)
          putExtra(RES_CHECKSUM, checksumValid)
        })
    finish()
  }

  private fun capturePhoto() {
    val capture = imageCapture ?: return
    if (capturing || done.get()) return
    capturing = true
    shutter.alpha = 0.5f
    capture.takePicture(
        ioExecutor,
        object : ImageCapture.OnImageCapturedCallback() {
          override fun onCaptureSuccess(image: ImageProxy) {
            try {
              val rotation = image.imageInfo.rotationDegrees
              val bmp = image.toBitmap()
              image.close()
              val saved = savePhoto(bmp, rotation)
              runOnUiThread { deliverPhoto(saved) }
            } catch (e: Exception) {
              try {
                image.close()
              } catch (_: Exception) {}
              runOnUiThread { finishError("FAILED", e.message ?: "Could not save the photo") }
            }
          }

          override fun onError(exception: ImageCaptureException) {
            runOnUiThread {
              capturing = false
              shutter.alpha = 1f
              hint.text = exception.message ?: label("hintMrp")
            }
          }
        })
  }

  private data class Saved(val uri: String, val width: Int, val height: Int)

  /** Rotate upright, scale longest side to ≤ 1600 px, JPEG < ~400 KB into cache/media (no metadata). */
  private fun savePhoto(src: Bitmap, rotation: Int): Saved {
    val longest = maxOf(src.width, src.height)
    val scale = if (longest > MAX_SIDE) MAX_SIDE.toFloat() / longest else 1f
    val m = Matrix()
    if (scale != 1f) m.postScale(scale, scale)
    if (rotation != 0) m.postRotate(rotation.toFloat())
    var bmp = src
    if (!m.isIdentity) {
      bmp = Bitmap.createBitmap(src, 0, 0, src.width, src.height, m, true)
      if (bmp !== src) src.recycle()
    }
    var quality = 85
    var bytes: ByteArray
    while (true) {
      val buf = ByteArrayOutputStream()
      bmp.compress(Bitmap.CompressFormat.JPEG, quality, buf)
      bytes = buf.toByteArray()
      if (bytes.size <= 400 * 1024 || quality <= 55) break
      quality -= 10
    }
    val dir = File(cacheDir, "media").apply { mkdirs() }
    val file = File(dir, "scan-${UUID.randomUUID()}.jpg")
    FileOutputStream(file).use { it.write(bytes) }
    val out = Saved(Uri.fromFile(file).toString(), bmp.width, bmp.height)
    bmp.recycle()
    return out
  }

  private fun deliverPhoto(s: Saved) {
    if (!done.compareAndSet(false, true)) return
    setResult(
        RESULT_OK,
        Intent().apply {
          putExtra(RES_KIND, "photo")
          putExtra(RES_MODE, MODE_MRP)
          putExtra(RES_URI, s.uri)
          putExtra(RES_WIDTH, s.width)
          putExtra(RES_HEIGHT, s.height)
        })
    finish()
  }

  private fun finishCancelled() {
    if (!done.compareAndSet(false, true)) return
    setResult(RESULT_CANCELED)
    finish()
  }

  private fun finishError(code: String, message: String) {
    if (!done.compareAndSet(false, true)) return
    setResult(
        RESULT_CANCELED,
        Intent().apply {
          putExtra(RES_ERROR, code)
          putExtra(RES_MESSAGE, message)
        })
    finish()
  }

  override fun onDestroy() {
    try {
      analysis?.clearAnalyzer()
      provider?.unbindAll()
    } catch (_: Exception) {}
    try {
      scanner?.close()
    } catch (_: Exception) {}
    analyzerExecutor?.shutdown()
    ioExecutor.shutdown()
    super.onDestroy()
  }

  /** Dims everything outside the viewfinder and draws champagne corners. */
  private class ViewfinderView(context: Context) : View(context) {
    var tall = false
    private val dim = Paint().apply { color = 0x8C0B0B0D.toInt() }
    private val corner =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = GOLD
          style = Paint.Style.STROKE
          strokeCap = Paint.Cap.ROUND
          strokeWidth = context.resources.displayMetrics.density * 4
        }
    private val path = Path()
    private val rect = RectF()

    @SuppressLint("DrawAllocation")
    override fun onDraw(canvas: Canvas) {
      super.onDraw(canvas)
      val w = width.toFloat()
      val h = height.toFloat()
      val fw = w * 0.82f
      val fh = if (tall) minOf(h * 0.5f, fw * 1.1f) else fw * 0.55f
      rect.set((w - fw) / 2, (h - fh) / 2 - h * 0.04f, (w + fw) / 2, (h + fh) / 2 - h * 0.04f)
      val r = context.resources.displayMetrics.density * 18
      path.reset()
      path.addRect(0f, 0f, w, h, Path.Direction.CW)
      path.addRoundRect(rect, r, r, Path.Direction.CCW)
      canvas.drawPath(path, dim)
      val len = context.resources.displayMetrics.density * 28
      val l = rect.left
      val t = rect.top
      val rr = rect.right
      val b = rect.bottom
      canvas.drawLine(l, t + len, l, t + r / 2, corner)
      canvas.drawLine(l + r / 2, t, l + len, t, corner)
      canvas.drawLine(rr - len, t, rr - r / 2, t, corner)
      canvas.drawLine(rr, t + r / 2, rr, t + len, corner)
      canvas.drawLine(l, b - len, l, b - r / 2, corner)
      canvas.drawLine(l + r / 2, b, l + len, b, corner)
      canvas.drawLine(rr - len, b, rr - r / 2, b, corner)
      canvas.drawLine(rr, b - r / 2, rr, b - len, corner)
    }
  }

  companion object {
    const val MODE_BARCODE = "barcode"
    const val MODE_MRP = "mrp"
    const val EXTRA_MODE = "mode"
    const val EXTRA_ALLOW_SWITCH = "allowModeSwitch"
    const val EXTRA_LABELS = "labels"
    const val EXTRA_BATCH = "batch"
    const val RES_BATCH = "batch"
    const val RES_KIND = "kind"
    const val RES_VALUE = "value"
    const val RES_FORMAT = "format"
    const val RES_CHECKSUM = "checksumValid"
    const val RES_MODE = "mode"
    const val RES_URI = "uri"
    const val RES_WIDTH = "width"
    const val RES_HEIGHT = "height"
    const val RES_ERROR = "error"
    const val RES_MESSAGE = "message"
    private const val MAX_SIDE = 1600
    private const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
    private const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
    private val BG = 0xFF0B0B0D.toInt()
    private val GOLD = 0xFFD4B483.toInt()
    private val TEXT = 0xFFF4EFE6.toInt()

    val DEFAULT_LABELS =
        mapOf(
            "title" to "Scan",
            "barcode" to "Barcode",
            "mrp" to "MRP",
            "hintBarcode" to "Point at the barcode or QR code",
            "hintMrp" to "Fit the MRP / price label in the frame, then tap the button",
            "capture" to "Take photo",
            "torch" to "Light",
            "close" to "Close",
            "permissionDenied" to "Camera permission is needed to scan",
            "titleBatch" to "Scan products",
            "hintBatch" to "Point at each barcode. Keep scanning — tap Done when finished",
            "cancel" to "Cancel",
            "done" to "Done ({n})",
            "readLabel" to "Read price / offer label",
            "readingLabel" to "Reading the label…",
            "labelAdded" to "Label read. Keep scanning",
            "labelFailed" to "Could not read the label. Try again closer",
            "remove" to "Remove",
            "oneMore" to "One more",
            "emptyTray" to "Nothing scanned yet",
            "added" to "Added {code}",
        )
  }
}
