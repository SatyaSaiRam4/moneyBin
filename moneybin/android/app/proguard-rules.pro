# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# ML Kit text recognition (on-device receipt OCR). Minify is currently off; keep release safe if enabled.
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_text_common.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_text_bundled_common.** { *; }
-dontwarn com.google.mlkit.**
# MoneyTrack native modules are looked up by name from JS.
-keep class com.moneybin.media.** { *; }

# ---- R8 (minify + shrinkResources) is ON for release builds: docs/OPTIMISATION.md ----
# All MoneyTrack Kotlin code: native modules/methods are found by name from JS (@ReactMethod), services,
# receivers, tiles and workers are named in the manifest or by WorkManager. The app's own code is small;
# keeping it whole is the safe choice. Shrinking still removes unused library code.
-keep class com.moneybin.** { *; }
# React Native: bridge/TurboModule classes are looked up by reflection or from C++ (JNI).
-keep class com.facebook.react.** { *; }
-keep class com.facebook.hermes.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class com.facebook.soloader.** { *; }
-keep class com.facebook.fbreact.** { *; }
-keep class com.facebook.yoga.** { *; }
-keepclassmembers class * { @com.facebook.proguard.annotations.DoNotStrip *; }
-keepclassmembers class * { @com.facebook.common.internal.DoNotStrip *; }
-keepclassmembers class * { native <methods>; }
-dontwarn com.facebook.**
# Vosk (offline wake word) talks to libvosk.so through JNA: JNA maps classes/fields by reflection.
-keep class com.sun.jna.** { *; }
-keep class * implements com.sun.jna.** { *; }
-keep class org.vosk.** { *; }
-dontwarn java.awt.**
-dontwarn com.sun.jna.**
# Google Sign-In through Credential Manager (classes picked by name at runtime).
-keep class androidx.credentials.playservices.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
-dontwarn com.google.android.libraries.identity.googleid.**
# AndroidX security-crypto (Tink) uses protobuf-lite reflection.
-keep class com.google.crypto.tink.** { *; }
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**
# Tink's optional key downloader (never used by security-crypto) references these.
-dontwarn com.google.api.client.http.**
-dontwarn org.joda.time.**
# WorkManager's Room database is created by reflection (WorkDatabase_Impl.<init>) during app start-up;
# without these the release app crashes at launch (found on the emulator smoke test).
-keep class * extends androidx.room.RoomDatabase { <init>(...); }
-keep class androidx.work.** { *; }
-keep class * implements androidx.startup.Initializer { <init>(); }
-keep class * extends androidx.work.ListenableWorker { <init>(android.content.Context, androidx.work.WorkerParameters); }
