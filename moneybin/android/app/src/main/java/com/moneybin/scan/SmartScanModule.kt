package com.moneybin.scan

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.TimeUnit

/**
 * Smart Cart scanning bridge.
 *
 * - isAvailable() → true when the device has a camera.
 * - scan({mode: "barcode"|"mrp", allowModeSwitch?: boolean, labels?: {...}}) opens [ScannerActivity]
 *   and resolves ONE result: {kind:"barcode", value, format, checksumValid} or
 *   {kind:"photo", mode:"mrp", uri, width, height} (JPEG in cache/media for ReceiptOcrModule).
 *   Rejects CANCELLED | PERMISSION_DENIED | NO_CAMERA | NO_ACTIVITY | BUSY | FAILED. The CAMERA runtime
 *   permission must be requested by JS first (PermissionsAndroid) – the activity refuses without it.
 * - scanBatch({labels?}) opens the scanner in continuous mode and resolves
 *   {kind:"batch", json:"[...]"} with every tray entry ({kind:"barcode", value, format, checksumValid,
 *   count} | {kind:"label", text}); rejects like scan().
 * - decodeImage(uri) → [{value, format, checksumValid}] from a still image (fallback when the camera
 *   permission is denied). EAN/UPC reads with a bad check digit are dropped.
 *
 * Barcode decoding uses the Play-services (unbundled) ML Kit model; nothing leaves the phone and QR
 * contents are never opened or acted upon.
 */
class SmartScanModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx), ActivityEventListener {

  private var pending: Promise? = null

  init {
    ctx.addActivityEventListener(this)
  }

  override fun getName(): String = NAME

  @ReactMethod
  fun isAvailable(promise: Promise) {
    promise.resolve(ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY))
  }

  @ReactMethod
  fun scan(options: ReadableMap?, promise: Promise) = launch(options, promise, batch = false)

  @ReactMethod
  fun scanBatch(options: ReadableMap?, promise: Promise) = launch(options, promise, batch = true)

  private fun launch(options: ReadableMap?, promise: Promise, batch: Boolean) {
    val activity = ctx.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity")
      return
    }
    if (pending != null) {
      promise.reject("BUSY", "The scanner is already open")
      return
    }
    if (!ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) {
      promise.reject("NO_CAMERA", "No camera on this device")
      return
    }
    val mode =
        if (options != null && options.hasKey("mode") && !options.isNull("mode") &&
            options.getString("mode") == ScannerActivity.MODE_MRP)
            ScannerActivity.MODE_MRP
        else ScannerActivity.MODE_BARCODE
    val allowSwitch =
        if (options != null && options.hasKey("allowModeSwitch") && !options.isNull("allowModeSwitch"))
            options.getBoolean("allowModeSwitch")
        else true
    val labels = HashMap<String, String>()
    if (options != null && options.hasKey("labels") && options.getType("labels") == ReadableType.Map) {
      val map = options.getMap("labels")
      val it = map?.keySetIterator()
      while (it != null && it.hasNextKey()) {
        val k = it.nextKey()
        if (map.getType(k) == ReadableType.String) map.getString(k)?.let { v -> labels[k] = v.take(200) }
      }
    }
    val intent =
        Intent(activity, ScannerActivity::class.java).apply {
          putExtra(ScannerActivity.EXTRA_MODE, mode)
          putExtra(ScannerActivity.EXTRA_ALLOW_SWITCH, allowSwitch)
          putExtra(ScannerActivity.EXTRA_LABELS, labels)
          putExtra(ScannerActivity.EXTRA_BATCH, batch)
        }
    pending = promise
    try {
      activity.startActivityForResult(intent, REQ_SCAN)
    } catch (e: Exception) {
      pending = null
      promise.reject("FAILED", e.message ?: "Could not open the scanner", e)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQ_SCAN) return
    val promise = pending ?: return
    pending = null
    val error = data?.getStringExtra(ScannerActivity.RES_ERROR)
    if (error != null) {
      promise.reject(error, data.getStringExtra(ScannerActivity.RES_MESSAGE) ?: error)
      return
    }
    if (resultCode != Activity.RESULT_OK || data == null) {
      promise.reject("CANCELLED", "Scan cancelled")
      return
    }
    when (data.getStringExtra(ScannerActivity.RES_KIND)) {
      "barcode" ->
          promise.resolve(
              Arguments.createMap().apply {
                putString("kind", "barcode")
                putString("value", data.getStringExtra(ScannerActivity.RES_VALUE))
                putString("format", data.getStringExtra(ScannerActivity.RES_FORMAT) ?: "unknown")
                putBoolean("checksumValid", data.getBooleanExtra(ScannerActivity.RES_CHECKSUM, false))
              })
      "photo" ->
          promise.resolve(
              Arguments.createMap().apply {
                putString("kind", "photo")
                putString("mode", ScannerActivity.MODE_MRP)
                putString("uri", data.getStringExtra(ScannerActivity.RES_URI))
                putInt("width", data.getIntExtra(ScannerActivity.RES_WIDTH, 0))
                putInt("height", data.getIntExtra(ScannerActivity.RES_HEIGHT, 0))
              })
      "batch" ->
          promise.resolve(
              Arguments.createMap().apply {
                putString("kind", "batch")
                putString("json", data.getStringExtra(ScannerActivity.RES_BATCH) ?: "[]")
              })
      else -> promise.reject("FAILED", "The scanner returned nothing")
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  @ReactMethod
  fun decodeImage(uri: String, promise: Promise) {
    Thread {
          val client =
              BarcodeScanning.getClient(
                  BarcodeScannerOptions.Builder().setBarcodeFormats(ScanLogic.SUPPORTED_FORMATS).build())
          try {
            val image = InputImage.fromFilePath(ctx, Uri.parse(uri))
            val codes = Tasks.await(client.process(image), 30, TimeUnit.SECONDS)
            val out = Arguments.createArray()
            val seen = HashSet<String>()
            for (c in codes) {
              val value = c.rawValue ?: continue
              val format = ScanLogic.formatName(c.format)
              if (format == "unknown") continue
              val ok = ScanLogic.checksumValid(value, format)
              if (ScanLogic.needsChecksum(format) && !ok) continue
              if (!seen.add("$format:$value")) continue
              out.pushMap(
                  Arguments.createMap().apply {
                    putString("value", value)
                    putString("format", format)
                    putBoolean("checksumValid", ok)
                  })
            }
            promise.resolve(out)
          } catch (e: Exception) {
            promise.reject("FAILED", e.message ?: "Could not read a barcode from the image", e)
          } finally {
            try {
              client.close()
            } catch (_: Exception) {}
          }
        }
        .start()
  }

  companion object {
    const val NAME = "SmartScanModule"
    private const val REQ_SCAN = 0x4D60
  }
}
