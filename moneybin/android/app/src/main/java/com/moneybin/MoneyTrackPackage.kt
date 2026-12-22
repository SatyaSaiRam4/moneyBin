package com.moneybin

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.moneybin.assistant.AssistantModule
import com.moneybin.lock.AppLockModule
import com.moneybin.voice.WakeWordModule
import com.moneybin.media.MediaCaptureModule
import com.moneybin.media.ReceiptOcrModule
import com.moneybin.media.SpeechToTextModule
import com.moneybin.media.TextToSpeechModule
import com.moneybin.notify.LocalNotifyModule
import com.moneybin.pickers.ContactPickerModule
import com.moneybin.pickers.DocumentPickerModule
import com.moneybin.quickpay.QuickPayModule

/** Registers MoneyTrack's legacy (interop-layer) native modules. */
class MoneyTrackPackage : BaseReactPackage() {

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      when (name) {
        NotificationCaptureModule.NAME -> NotificationCaptureModule(reactContext)
        SecureStoreModule.NAME -> SecureStoreModule(reactContext)
        GoogleSignInModule.NAME -> GoogleSignInModule(reactContext)
        AppLockModule.NAME -> AppLockModule(reactContext)
        DocumentPickerModule.NAME -> DocumentPickerModule(reactContext)
        ContactPickerModule.NAME -> ContactPickerModule(reactContext)
        LocalNotifyModule.NAME -> LocalNotifyModule(reactContext)
        MediaCaptureModule.NAME -> MediaCaptureModule(reactContext)
        SpeechToTextModule.NAME -> SpeechToTextModule(reactContext)
        TextToSpeechModule.NAME -> TextToSpeechModule(reactContext)
        ReceiptOcrModule.NAME -> ReceiptOcrModule(reactContext)
        WakeWordModule.NAME -> WakeWordModule(reactContext)
        AssistantModule.NAME -> AssistantModule(reactContext)
        QuickPayModule.NAME -> QuickPayModule(reactContext)
        CaptureSourcesModule.NAME -> CaptureSourcesModule(reactContext)
        else -> null
      }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    listOf(
            NotificationCaptureModule.NAME to NotificationCaptureModule::class.java.name,
            SecureStoreModule.NAME to SecureStoreModule::class.java.name,
            GoogleSignInModule.NAME to GoogleSignInModule::class.java.name,
            AppLockModule.NAME to AppLockModule::class.java.name,
            DocumentPickerModule.NAME to DocumentPickerModule::class.java.name,
            ContactPickerModule.NAME to ContactPickerModule::class.java.name,
            LocalNotifyModule.NAME to LocalNotifyModule::class.java.name,
            MediaCaptureModule.NAME to MediaCaptureModule::class.java.name,
            SpeechToTextModule.NAME to SpeechToTextModule::class.java.name,
            TextToSpeechModule.NAME to TextToSpeechModule::class.java.name,
            ReceiptOcrModule.NAME to ReceiptOcrModule::class.java.name,
            WakeWordModule.NAME to WakeWordModule::class.java.name,
            AssistantModule.NAME to AssistantModule::class.java.name,
            QuickPayModule.NAME to QuickPayModule::class.java.name,
            CaptureSourcesModule.NAME to CaptureSourcesModule::class.java.name,
        )
        .associate { (name, cls) ->
          name to
              ReactModuleInfo(
                  name,
                  cls,
                  canOverrideExistingModule = false,
                  needsEagerInit = false,
                  isCxxModule = false,
                  isTurboModule = false,
              )
        }
  }
}
