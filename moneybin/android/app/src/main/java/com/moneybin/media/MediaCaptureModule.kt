package com.moneybin.media

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.MediaStore
import androidx.core.content.FileProvider
import androidx.exifinterface.media.ExifInterface
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.util.UUID

/**
 * Receipt photos and voice notes.
 *
 * Photos: the system camera app (ACTION_IMAGE_CAPTURE into a FileProvider URI in cache/media) or the
 * Android Photo Picker (ACTION_PICK_IMAGES on 13+, ACTION_GET_CONTENT before). CAMERA is declared in the
 * manifest for the Smart Cart scanner, so the capture intent requires it at runtime: it is requested
 * just before the camera app opens (PERMISSION_DENIED if refused; the photo picker still works). Every image
 * is re-encoded (EXIF rotation applied, longest side ≤ 1600 px, JPEG q80 stepping down to < 400 KB);
 * re-encoding through Bitmap.compress drops all EXIF including GPS location.
 *
 * Voice: MediaRecorder (AAC in MPEG-4, 64 kbps, 44.1 kHz mono, auto-stop at maxMs). Events:
 * MediaCapture.amplitude {level, elapsedMs} ~10/s, MediaCapture.autoStopped {uri,durationMs,size,mimeType},
 * MediaCapture.playbackProgress {positionMs,durationMs}, MediaCapture.playbackEnded {}.
 *
 * All files live in cacheDir/media and are removed by deleteTemp(uri) after a successful upload.
 */
class MediaCaptureModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx), ActivityEventListener {

  private val main = Handler(Looper.getMainLooper())
  private var pendingImage: Promise? = null
  private var cameraFile: File? = null

  private var recorder: MediaRecorder? = null
  private var recordFile: File? = null
  private var recordStartedAt = 0L
  private val meter =
      object : Runnable {
        override fun run() {
          val r = recorder ?: return
          val level =
              try {
                MediaMath.amplitudeToLevel(r.maxAmplitude)
              } catch (_: Exception) {
                0.0
              }
          emit(
              "MediaCapture.amplitude",
              Arguments.createMap().apply {
                putDouble("level", level)
                putDouble("elapsedMs", (SystemClock.elapsedRealtime() - recordStartedAt).toDouble())
              })
          main.postDelayed(this, TICK_MS)
        }
      }

  private var player: MediaPlayer? = null
  private val progress =
      object : Runnable {
        override fun run() {
          val p = player ?: return
          try {
            emit(
                "MediaCapture.playbackProgress",
                Arguments.createMap().apply {
                  putDouble("positionMs", p.currentPosition.toDouble())
                  putDouble("durationMs", p.duration.toDouble())
                })
          } catch (_: Exception) {}
          main.postDelayed(this, TICK_MS)
        }
      }

  init {
    ctx.addActivityEventListener(this)
  }

  override fun getName(): String = NAME

  @ReactMethod fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) = Unit

  @ReactMethod fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Int) = Unit

  private fun mediaDir(): File = File(ctx.cacheDir, "media").apply { mkdirs() }

  private fun emit(event: String, data: WritableMap) {
    try {
      if (ctx.hasActiveReactInstance()) {
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(event, data)
      }
    } catch (_: Exception) {}
  }

  // ---------------- photos ----------------
  @ReactMethod
  fun captureReceiptPhoto(promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    if (pendingImage != null) {
      promise.reject("BUSY", "The camera or picker is already open")
      return
    }
    // CAMERA is declared (Smart Cart scanner), so ACTION_IMAGE_CAPTURE needs it granted at runtime.
    withCameraPermission(promise) { main.post { launchCamera(promise) } }
  }

  private fun withCameraPermission(promise: Promise, granted: () -> Unit) {
    if (ctx.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
      granted()
      return
    }
    val activity = ctx.currentActivity as? PermissionAwareActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    activity.requestPermissions(
        arrayOf(Manifest.permission.CAMERA),
        REQ_CAMERA_PERM,
        PermissionListener { code, _, results ->
          if (code != REQ_CAMERA_PERM) return@PermissionListener false
          if (results.isNotEmpty() && results[0] == PackageManager.PERMISSION_GRANTED) granted()
          else promise.reject("PERMISSION_DENIED", "Camera permission was not granted")
          true
        })
  }

  private fun launchCamera(promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    if (pendingImage != null) {
      promise.reject("BUSY", "The camera or picker is already open")
      return
    }
    try {
      val file = File(mediaDir(), "raw-${UUID.randomUUID()}.jpg")
      val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
      val intent =
          Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
            putExtra(MediaStore.EXTRA_OUTPUT, uri)
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
          }
      if (intent.resolveActivity(ctx.packageManager) == null) {
        promise.reject("NO_CAMERA", "No camera app is available")
        return
      }
      cameraFile = file
      pendingImage = promise
      activity.startActivityForResult(intent, REQ_CAMERA)
    } catch (e: Exception) {
      pendingImage = null
      cameraFile = null
      promise.reject("FAILED", e.message ?: "Could not open the camera", e)
    }
  }

  @ReactMethod
  fun pickReceiptImage(promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    if (pendingImage != null) {
      promise.reject("BUSY", "The camera or picker is already open")
      return
    }
    val intent =
        if (Build.VERSION.SDK_INT >= 33) Intent(MediaStore.ACTION_PICK_IMAGES).apply { type = "image/*" }
        else
            Intent(Intent.ACTION_GET_CONTENT).apply {
              type = "image/*"
              addCategory(Intent.CATEGORY_OPENABLE)
            }
    pendingImage = promise
    try {
      activity.startActivityForResult(intent, REQ_PICK)
    } catch (e: Exception) {
      pendingImage = null
      promise.reject("FAILED", e.message ?: "Could not open the photo picker", e)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQ_CAMERA && requestCode != REQ_PICK) return
    val promise = pendingImage ?: return
    pendingImage = null
    if (requestCode == REQ_CAMERA) {
      val file = cameraFile
      cameraFile = null
      if (resultCode != Activity.RESULT_OK || file == null || !file.exists() || file.length() == 0L) {
        file?.delete()
        promise.reject("CANCELLED", "No photo taken")
        return
      }
      Thread {
            try {
              promise.resolve(process { file.inputStream() })
            } catch (e: Exception) {
              promise.reject("FAILED", e.message ?: "Could not process the photo", e)
            } finally {
              file.delete()
            }
          }
          .start()
    } else {
      val uri = data?.data
      if (resultCode != Activity.RESULT_OK || uri == null) {
        promise.reject("CANCELLED", "No image chosen")
        return
      }
      Thread {
            try {
              promise.resolve(process { ctx.contentResolver.openInputStream(uri) ?: error("Cannot open image") })
            } catch (e: Exception) {
              promise.reject("FAILED", e.message ?: "Could not process the image", e)
            }
          }
          .start()
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  /** Decode (subsampled), rotate per EXIF, scale to ≤ 1600 px, JPEG < 400 KB, no metadata. */
  private fun process(open: () -> InputStream): WritableMap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    open().use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) error("Not an image")
    val orientation =
        try {
          open().use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) }
        } catch (_: Exception) {
          1
        }
    val opts =
        BitmapFactory.Options().apply {
          inSampleSize = MediaMath.sampleSize(bounds.outWidth, bounds.outHeight)
        }
    var bmp = open().use { BitmapFactory.decodeStream(it, null, opts) } ?: error("Could not decode image")
    val (tw, th) = MediaMath.targetSize(bmp.width, bmp.height)
    val (degrees, flip) = MediaMath.exifRotation(orientation)
    val m = Matrix()
    if (tw != bmp.width || th != bmp.height) m.postScale(tw.toFloat() / bmp.width, th.toFloat() / bmp.height)
    if (flip) m.postScale(-1f, 1f)
    if (degrees != 0) m.postRotate(degrees.toFloat())
    if (!m.isIdentity) {
      val out = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
      if (out !== bmp) bmp.recycle()
      bmp = out
    }
    var quality = MediaMath.START_QUALITY
    var bytes: ByteArray
    while (true) {
      val buf = ByteArrayOutputStream()
      bmp.compress(Bitmap.CompressFormat.JPEG, quality, buf)
      bytes = buf.toByteArray()
      quality = MediaMath.nextQuality(quality, bytes.size) ?: break
    }
    val w = bmp.width
    val h = bmp.height
    bmp.recycle()
    val file = File(mediaDir(), "receipt-${UUID.randomUUID()}.jpg")
    FileOutputStream(file).use { it.write(bytes) }
    return Arguments.createMap().apply {
      putString("uri", Uri.fromFile(file).toString())
      putInt("width", w)
      putInt("height", h)
      putDouble("size", bytes.size.toDouble())
    }
  }

  // ---------------- voice ----------------
  @ReactMethod
  fun startRecording(options: ReadableMap?, promise: Promise) {
    if (recorder != null) {
      promise.reject("BUSY", "Already recording")
      return
    }
    val maxMs =
        if (options != null && options.hasKey("maxMs") && !options.isNull("maxMs"))
            options.getDouble("maxMs").toInt()
        else DEFAULT_MAX_MS
    withMicPermission(promise) { main.post { beginRecording(maxMs, promise) } }
  }

  private fun withMicPermission(promise: Promise, granted: () -> Unit) {
    if (ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
      granted()
      return
    }
    val activity = ctx.currentActivity as? PermissionAwareActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    activity.requestPermissions(
        arrayOf(Manifest.permission.RECORD_AUDIO),
        REQ_MIC,
        PermissionListener { code, _, results ->
          if (code != REQ_MIC) return@PermissionListener false
          if (results.isNotEmpty() && results[0] == PackageManager.PERMISSION_GRANTED) granted()
          else promise.reject("PERMISSION_DENIED", "Microphone permission was not granted")
          true
        })
  }

  @Suppress("DEPRECATION")
  private fun beginRecording(maxMs: Int, promise: Promise) {
    if (recorder != null) {
      promise.reject("BUSY", "Already recording")
      return
    }
    val file = File(mediaDir(), "voice-${UUID.randomUUID()}.m4a")
    val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(ctx) else MediaRecorder()
    try {
      r.setAudioSource(MediaRecorder.AudioSource.MIC)
      r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      r.setAudioEncodingBitRate(64_000)
      r.setAudioSamplingRate(44_100)
      r.setAudioChannels(1)
      r.setMaxDuration(maxMs)
      r.setOutputFile(file.absolutePath)
      r.setOnInfoListener { _, what, _ ->
        if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) {
          main.post {
            val result = finishRecording()
            if (result != null) emit("MediaCapture.autoStopped", result)
          }
        }
      }
      r.prepare()
      r.start()
    } catch (e: Exception) {
      try {
        r.release()
      } catch (_: Exception) {}
      file.delete()
      promise.reject("FAILED", e.message ?: "Could not start recording", e)
      return
    }
    recorder = r
    recordFile = file
    recordStartedAt = SystemClock.elapsedRealtime()
    main.post(meter)
    promise.resolve(Arguments.createMap().apply { putString("uri", Uri.fromFile(file).toString()) })
  }

  /** Stops and releases the recorder; returns the result map or null if the file is unusable. */
  private fun finishRecording(): WritableMap? {
    val r = recorder ?: return null
    val file = recordFile
    val duration = SystemClock.elapsedRealtime() - recordStartedAt
    recorder = null
    recordFile = null
    main.removeCallbacks(meter)
    val ok =
        try {
          r.stop()
          true
        } catch (_: Exception) {
          false // stop() throws when nothing was recorded
        }
    try {
      r.release()
    } catch (_: Exception) {}
    if (!ok || file == null || !file.exists() || file.length() == 0L) {
      file?.delete()
      return null
    }
    return Arguments.createMap().apply {
      putString("uri", Uri.fromFile(file).toString())
      putDouble("durationMs", duration.coerceAtMost(DEFAULT_MAX_MS.toLong() + 1000).toDouble())
      putDouble("size", file.length().toDouble())
      putString("mimeType", "audio/mp4")
    }
  }

  @ReactMethod
  fun stopRecording(promise: Promise) {
    main.post {
      if (recorder == null) {
        promise.reject("NOT_RECORDING", "Not recording")
        return@post
      }
      val elapsed = SystemClock.elapsedRealtime() - recordStartedAt
      val file = recordFile
      val result = finishRecording()
      if (result == null || elapsed < MIN_MS) {
        file?.delete()
        promise.reject("TOO_SHORT", "The recording was too short")
      } else {
        promise.resolve(result)
      }
    }
  }

  @ReactMethod
  fun cancelRecording(promise: Promise) {
    main.post {
      val file = recordFile
      finishRecording()
      file?.delete()
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun playAudio(uri: String, promise: Promise) {
    main.post {
      releasePlayer(emitEnded = true)
      val p = MediaPlayer()
      try {
        val parsed = Uri.parse(uri)
        if (parsed.scheme == "file") p.setDataSource(parsed.path) else p.setDataSource(ctx, parsed)
        p.setOnCompletionListener { releasePlayer(emitEnded = true) }
        p.setOnErrorListener { _, _, _ ->
          releasePlayer(emitEnded = true)
          true
        }
        p.setOnPreparedListener {
          try {
            it.start()
            player = it
            main.post(progress)
            promise.resolve(Arguments.createMap().apply { putDouble("durationMs", it.duration.toDouble()) })
          } catch (e: Exception) {
            it.release()
            promise.reject("FAILED", e.message ?: "Could not play", e)
          }
        }
        p.prepareAsync()
      } catch (e: Exception) {
        p.release()
        promise.reject("FAILED", e.message ?: "Could not play this audio", e)
      }
    }
  }

  @ReactMethod
  fun stopAudio(promise: Promise) {
    main.post {
      releasePlayer(emitEnded = true)
      promise.resolve(null)
    }
  }

  private fun releasePlayer(emitEnded: Boolean) {
    val p = player ?: return
    player = null
    main.removeCallbacks(progress)
    try {
      p.stop()
    } catch (_: Exception) {}
    try {
      p.release()
    } catch (_: Exception) {}
    if (emitEnded) emit("MediaCapture.playbackEnded", Arguments.createMap())
  }

  @ReactMethod
  fun deleteTemp(uri: String, promise: Promise) {
    try {
      val path = Uri.parse(uri).path ?: uri.removePrefix("file://")
      if (!MediaMath.isInsideMediaDir(path, mediaDir())) {
        promise.resolve(false)
        return
      }
      promise.resolve(File(path).delete())
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  override fun invalidate() {
    main.post {
      val file = recordFile
      finishRecording()
      file?.delete()
      releasePlayer(emitEnded = false)
    }
    ctx.removeActivityEventListener(this)
    super.invalidate()
  }

  companion object {
    const val NAME = "MediaCaptureModule"
    private const val REQ_CAMERA = 0x4D55
    private const val REQ_PICK = 0x4D56
    private const val REQ_MIC = 0x4D57
    private const val REQ_CAMERA_PERM = 0x4D59
    private const val DEFAULT_MAX_MS = 60_000
    private const val MIN_MS = 500L
    private const val TICK_MS = 100L
  }
}
