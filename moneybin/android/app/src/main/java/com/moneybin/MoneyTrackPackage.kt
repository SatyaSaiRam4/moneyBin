package com.moneybin

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/** Registers MoneyTrack's legacy (interop-layer) native modules. */
class MoneyTrackPackage : BaseReactPackage() {

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      when (name) {
        NotificationCaptureModule.NAME -> NotificationCaptureModule(reactContext)
        SecureStoreModule.NAME -> SecureStoreModule(reactContext)
        GoogleSignInModule.NAME -> GoogleSignInModule(reactContext)
        else -> null
      }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    listOf(
            NotificationCaptureModule.NAME to NotificationCaptureModule::class.java.name,
            SecureStoreModule.NAME to SecureStoreModule::class.java.name,
            GoogleSignInModule.NAME to GoogleSignInModule::class.java.name,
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
