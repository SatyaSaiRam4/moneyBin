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
# Smart Cart scanner (CameraX + ML Kit barcode via Play services).
-keep class com.moneybin.scan.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_barcode.** { *; }
