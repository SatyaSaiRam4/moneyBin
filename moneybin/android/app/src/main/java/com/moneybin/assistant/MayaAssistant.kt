package com.moneybin.assistant

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.service.quicksettings.TileService
import android.service.voice.VoiceInteractionService
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.speech.RecognitionService
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.moneybin.MainActivity

/** Link that opens Maya already listening. */
fun mayaListenIntent(ctx: Context, src: String): Intent =
    Intent(ctx, MainActivity::class.java)
        .setAction(Intent.ACTION_VIEW)
        .setData(Uri.parse("moneytrack://maya?listen=1&src=$src"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)

/** Makes MoneyTrack selectable as the phone's default digital assistant (long-press power / home). */
class MayaVoiceInteractionService : VoiceInteractionService()

class MayaSessionService : VoiceInteractionSessionService() {
  override fun onNewSession(args: Bundle?): VoiceInteractionSession = MayaSession(this)
}

class MayaSession(private val c: Context) : VoiceInteractionSession(c) {
  override fun onShow(args: Bundle?, showFlags: Int) {
    super.onShow(args, showFlags)
    startAssistantActivity(mayaListenIntent(c, "assist"))
    hide()
  }
}

/** The system asks every assistant for a recogniser entry; ours is a stub that never recognises anything. */
class MayaRecognitionStub : RecognitionService() {
  override fun onStartListening(recognizerIntent: Intent?, listener: Callback?) {
    try {
      listener?.error(android.speech.SpeechRecognizer.ERROR_CLIENT)
    } catch (_: Exception) {}
  }

  override fun onCancel(listener: Callback?) = Unit

  override fun onStopListening(listener: Callback?) = Unit
}

/** Quick Settings tile "Ask Maya". */
class AskMayaTileService : TileService() {
  override fun onClick() {
    super.onClick()
    val i = mayaListenIntent(this, "tile")
    if (Build.VERSION.SDK_INT >= 34) {
      startActivityAndCollapse(PendingIntent.getActivity(this, 5, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    } else {
      @Suppress("DEPRECATION") startActivityAndCollapse(i)
    }
  }
}

class AssistantModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = NAME

  /** Is MoneyTrack the phone's chosen assistant? */
  @ReactMethod
  fun isDefault(promise: Promise) {
    val v = try { Settings.Secure.getString(ctx.contentResolver, "assistant") } catch (_: Exception) { null }
    val me = ComponentName(ctx, MayaVoiceInteractionService::class.java).flattenToString()
    promise.resolve(v == me)
  }

  @ReactMethod
  fun openSettings(promise: Promise) {
    val tries = listOf(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS), Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS), Intent(Settings.ACTION_SETTINGS))
    for (i in tries) {
      try {
        ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        promise.resolve(true)
        return
      } catch (_: Exception) {}
    }
    promise.resolve(false)
  }

  companion object {
    const val NAME = "AssistantModule"
  }
}
