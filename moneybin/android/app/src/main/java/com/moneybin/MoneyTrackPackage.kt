package com.moneybin

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.moneybin.lock.AppLockModule
import com.moneybin.notify.LocalNotifyModule
import com.moneybin.pickers.ContactPickerModule
import com.moneybin.pickers.DocumentPickerModule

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
