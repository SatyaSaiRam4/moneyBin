package com.moneybin.voice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.ToneGenerator
import android.net.Uri
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.moneybin.MainActivity
import com.moneybin.R
import com.moneybin.notify.NotifyLogic
import java.util.ArrayDeque
import java.util.Calendar
import kotlin.math.sqrt

/**
 * Optional "Say Hey Maya anytime": a foreground service (type microphone, persistent notification with
 * a Turn off button) that listens for the wake phrase ON THE PHONE (Vosk keyword grammar). Audio is
 * processed frame by frame in memory: never stored, never sent anywhere.
 *
 * Battery: an energy gate feeds the recogniser only while there is sound, so a quiet room costs almost
 * nothing. It pauses itself in quiet hours, during a call, and while the Maya screen is open (hold),
 * because two readers on the microphone fight each other.
 *
 * Android limits (docs/MAYA.md): must be started from the visible app; not restarted after Force stop
 * or reboot; cannot open the app by itself from the background (we post a "tap to talk" notification).
 */
class WakeWordService : Service() {
  @Volatile private var running = false
  @Volatile private var held = false
  private var worker: Thread? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        WakeConfig.write(this, WakeConfig.read(this).copy(enabled = false))
        shutdown()
        return START_NOT_STICKY
      }
      ACTION_HOLD -> {
        held = intent.getBooleanExtra("on", false)
        isHeld = held
        return START_NOT_STICKY
      }
    }
    if (running) return START_NOT_STICKY
    try {
      startForegroundCompat()
    } catch (e: Exception) {
      // Android refused (not started from a visible app / permission missing)
      WakeConfig.write(this, WakeConfig.read(this).copy(enabled = false, lastError = "start-refused"))
      stopSelf()
      return START_NOT_STICKY
    }
    running = true
    isRunning = true
    worker = Thread({ loop() }, "maya-wake").also { it.start() }
    return START_NOT_STICKY
  }

  private fun startForegroundCompat() {
    ensureChannels(this)
    val stop =
        PendingIntent.getService(
            this, 1, Intent(this, WakeWordService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val open =
        PendingIntent.getActivity(
            this, 2, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val n: Notification =
        NotificationCompat.Builder(this, CH_LISTEN)
            .setSmallIcon(R.drawable.ic_stat_moneytrack)
            .setContentTitle(getString(R.string.wake_title))
            .setContentText(getString(R.string.wake_text))
            .setOngoing(true)
            .setContentIntent(open)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .addAction(0, getString(R.string.wake_turn_off), stop)
            .build()
    if (Build.VERSION.SDK_INT >= 29) startForeground(ID_LISTEN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
    else startForeground(ID_LISTEN, n)
  }

  private fun inCall(): Boolean {
    val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
    return am.mode == AudioManager.MODE_IN_CALL || am.mode == AudioManager.MODE_RINGTONE || am.mode == AudioManager.MODE_IN_COMMUNICATION
  }

  private fun quiet(cfg: WakeConfig): Boolean {
    if (!cfg.quietEnabled) return false
    val c = Calendar.getInstance()
    return NotifyLogic.isQuiet(c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE), cfg.quietStart, cfg.quietEnd)
  }

  private fun loop() {
    val engine: WakeWordEngine = VoskWakeEngine(WakeModel.dir(this))
    if (!engine.prepare()) {
      WakeConfig.write(this, WakeConfig.read(this).copy(enabled = false, lastError = "model-missing"))
      shutdown()
      return
    }
    val rate = 16000
    val frame = 480 // 30 ms
    val minBuf = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    var rec: AudioRecord? = null
    val gate = EnergyGate(frameMs = 30)
    val preroll = ArrayDeque<ShortArray>()
    val buf = ShortArray(frame)
    var wasOpen = false
    var segFrames = 0
    var cfg = WakeConfig.read(this)
    var cfgAt = 0L
    var lastWake = 0L
    var pausedLogged = false
    try {
      while (running) {
        val now = System.currentTimeMillis()
        if (now - cfgAt > 15000) {
          cfg = WakeConfig.read(this)
          cfgAt = now
          if (!cfg.enabled) break
        }
        if (held || inCall() || quiet(cfg)) {
          if (rec != null || !pausedLogged) android.util.Log.i("MoneyBinWake", "paused: held=$held call=${inCall()} night=${quiet(cfg)}")
          pausedLogged = true
          // release the microphone completely while paused
          rec?.let { try { it.stop(); it.release() } catch (_: Exception) {} }
          rec = null
          preroll.clear()
          engine.reset()
          Thread.sleep(1000)
          continue
        }
        if (rec == null) {
          rec = AudioRecord(MediaRecorder.AudioSource.MIC, rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, frame * 8))
          if (rec.state != AudioRecord.STATE_INITIALIZED) {
            rec.release(); rec = null
            Thread.sleep(3000)
            continue
          }
          rec.startRecording()
          pausedLogged = false
          android.util.Log.i("MoneyBinWake", "mic open, state=${rec.recordingState}")
        }
        val n = rec.read(buf, 0, frame)
        if (n <= 0) { Thread.sleep(50); continue }
        // Many phones deliver the microphone very quietly (measured peak ~0.02 on the owner's phone):
        // boost it 6x with clipping so the recogniser hears normal-level speech.
        for (i in 0 until n) buf[i] = (buf[i] * GAIN).coerceIn(-32768, 32767).toShort()
        var sum = 0.0
        for (i in 0 until n) { val v = buf[i] / 32768.0; sum += v * v }
        val open = gate.feed(sqrt(sum / n))
        if (!open) {
          if (wasOpen) {
            // the speaker stopped: ask the recogniser for its final answer BEFORE clearing it
            val done = if (segFrames * 30 <= MAX_SEGMENT_MS) engine.finish() else null
            if (done != null && now - lastWake > 4000) {
              android.util.Log.i("MoneyBinWake", "wake phrase heard")
              lastWake = now
              engine.reset(); wasOpen = false; segFrames = 0
              onHeard()
              continue
            }
            engine.reset(); wasOpen = false; segFrames = 0
          }
          preroll.addLast(buf.copyOf(n))
          while (preroll.size > gate.prerollFrames) preroll.removeFirst()
          continue
        }
        var heard: String? = null
        if (!wasOpen) {
          for (p in preroll) heard = heard ?: engine.accept(p, p.size)
          preroll.clear()
          wasOpen = true
          segFrames = 0
        }
        segFrames++
        heard = heard ?: engine.accept(buf, n)
        // a wake phrase is short: a long sentence that merely ends up matching is ignored (false-accept guard)
        if (heard != null && segFrames * 30 > MAX_SEGMENT_MS) heard = null
        if (heard != null) android.util.Log.i("MoneyBinWake", "wake phrase heard")
        if (heard != null && now - lastWake > 4000) {
          lastWake = now
          engine.reset()
          onHeard()
        }
      }
    } catch (_: InterruptedException) {
    } catch (t: Throwable) {
      android.util.Log.w("MoneyBinWake", "listening stopped: ${t.javaClass.simpleName}")
    } finally {
      rec?.let { try { it.stop(); it.release() } catch (_: Exception) {} }
      engine.close()
    }
  }

  private fun onHeard() {
    try {
      ToneGenerator(AudioManager.STREAM_NOTIFICATION, 70).startTone(ToneGenerator.TONE_PROP_ACK, 150)
    } catch (_: Exception) {}
    if (AppVisibility.visible && WakeBridge.deliver != null) {
      WakeBridge.deliver?.invoke()
      return
    }
    // Android does not let a background service open an app screen: post a "tap to talk" notification
    val tap =
        PendingIntent.getActivity(
            this, 3,
            Intent(this, MainActivity::class.java).setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse("moneytrack://maya?listen=1&src=wake"))
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val n =
        NotificationCompat.Builder(this, CH_HEARD)
            .setSmallIcon(R.drawable.ic_stat_moneytrack)
            .setContentTitle(getString(R.string.wake_heard_title))
            .setContentText(getString(R.string.wake_heard_text))
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setTimeoutAfter(20000)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
    try {
      (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(ID_HEARD, n)
    } catch (_: Exception) {}
  }

  private fun shutdown() {
    running = false
    isRunning = false
    worker?.interrupt()
    if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE) else @Suppress("DEPRECATION") stopForeground(true)
    stopSelf()
  }

  override fun onDestroy() {
    running = false
    isRunning = false
    worker?.interrupt()
    super.onDestroy()
  }

  companion object {
    const val ACTION_STOP = "com.moneybin.wake.STOP"
    const val ACTION_HOLD = "com.moneybin.wake.HOLD"
    const val CH_LISTEN = "wake_listening"
    const val CH_HEARD = "wake_heard"
    private const val MAX_SEGMENT_MS = 3000
    private const val GAIN = 6
    private const val ID_LISTEN = 7710
    private const val ID_HEARD = 7711
    @Volatile var isRunning = false
    @Volatile var isHeld = false

    fun ensureChannels(ctx: Context) {
      if (Build.VERSION.SDK_INT < 26) return
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.createNotificationChannel(NotificationChannel(CH_LISTEN, ctx.getString(R.string.wake_channel), NotificationManager.IMPORTANCE_LOW))
      nm.createNotificationChannel(NotificationChannel(CH_HEARD, ctx.getString(R.string.wake_channel_heard), NotificationManager.IMPORTANCE_HIGH))
    }

    /** Only call while the app is visible (Android 14/15 rule for microphone foreground services). */
    fun start(ctx: Context) {
      val i = Intent(ctx, WakeWordService::class.java)
      if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
    }

    fun stop(ctx: Context) {
      WakeConfig.write(ctx, WakeConfig.read(ctx).copy(enabled = false))
      ctx.startService(Intent(ctx, WakeWordService::class.java).setAction(ACTION_STOP))
    }

    fun hold(ctx: Context, on: Boolean) {
      isHeld = on
      if (isRunning) ctx.startService(Intent(ctx, WakeWordService::class.java).setAction(ACTION_HOLD).putExtra("on", on))
    }
  }
}

/** Set by MainActivity onResume / onPause. */
object AppVisibility {
  @Volatile var visible = false
}

/** The React module registers here so a detection while the app is open goes straight to JS. */
object WakeBridge {
  @Volatile var deliver: (() -> Unit)? = null
}
