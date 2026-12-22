# Building the upload bundle (AAB)

## Version
`moneybin/android/app/build.gradle` → `versionCode 2`, `versionName "1.0.0"`.
**Raise `versionCode` by 1 for every upload** (Play rejects a code it has already seen, even on a closed track).

## Target SDK
`targetSdkVersion 37` / `compileSdkVersion 37` (`android/build.gradle`). Play currently requires new apps and
updates to target **API 35+** (API 36 from Aug 2026): met.

## Build
```bash
cd moneybin/android
./gradlew bundleRelease        # -> app/build/outputs/bundle/release/app-release.aab
```
It must be signed with the **upload key** from `android/keystore.properties` (gitignored). Without that file the
build falls back to the debug key and prints a WARNING — a debug-signed AAB is refused by Play.

Measured 22 Dec 2026 (build from this branch): `app-release.aab` **48.9 MB**. Download size per device
(`bundletool get-size total`, Play compresses further):

| ABI | Android 10+ | Android 7–9 |
|---|---|---|
| arm64-v8a (almost all current phones) | **16.2 MB** | 16.2 MB |
| armeabi-v7a (old 32-bit phones) | 15.6 MB | 15.5 MB |
| x86_64 / x86 (emulators, Chromebooks) | 13.2 MB / 13.5 MB | 13.2 / 13.4 MB |

(The "Hey Maya" model, ~38 MB, is downloaded only when the user turns that feature on.)

## 16 KB memory pages (Play requirement for apps targeting Android 15+)
Checked every `.so` in the release APK with `llvm-objdump -p` (LOAD segment alignment) and
`zipalign -c -P 16 -v 4`:
- Before: `arm64-v8a/libvosk.so` (Vosk 0.3.47) **4 KB aligned — would be rejected**, and
  `x86_64/libjnidispatch.so` (JNA 5.13.0) 4 KB.
- Fix applied: `com.alphacephei:vosk-android:0.3.75` and `net.java.dev.jna:jna:5.18.1@aar` — all arm64-v8a and
  x86_64 libraries now **16 KB aligned**; `zipalign -P 16` verification successful. The AAB's bundle config has
  `uncompressNativeLibraries: PAGE_ALIGNMENT_16K` (AGP default).
- To re-check after adding a native library:
  ```bash
  OD=$(ls ~/Android/Sdk/ndk/*/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-objdump | head -1)
  unzip -o -q app/build/outputs/apk/release/app-release.apk 'lib/*' -d /tmp/so
  for f in /tmp/so/lib/{arm64-v8a,x86_64}/*.so; do echo "$f $($OD -p $f | grep LOAD | awk '{print $NF}' | sort -u)"; done
  # every line must say 2**14 or higher (2**12 = 4 KB = fail)
  ~/Android/Sdk/build-tools/37.0.0/zipalign -c -P 16 -v 4 app/build/outputs/apk/release/app-release.apk | tail -1
  ```
- Test the wake word ("Hey Maya") on a real phone once after this Vosk upgrade (API unchanged; build is green).

## Play App Signing (first upload)
1. Play Console → your app → Test and release → Setup → **App signing**: accept "Let Google manage and protect your
   app signing key" (default for new apps).
2. The key you sign the AAB with becomes the **upload key**. Current release keystore (upload key) SHA-1:
   `f9:65:95:ef:e9:c2:3e:a7:88:d8:62:55:a2:d8:68:6a:e2:00:13:9f`
   (`f96595efe9c23ea788d86255a2d8686ae200139f`). Keep the keystore and its passwords backed up offline; if lost,
   Play support can reset the upload key, but only you can request it.
3. After the first upload, copy the **App signing key certificate SHA-1 and SHA-256** from that page and:
   - add an **Android OAuth client** in Google Cloud Console (package `com.moneybin` + that SHA-1), in the same
     project as the web client id the app uses for Google sign-in — otherwise **"Sign in with Google" fails for
     installs from Play** (they are signed with Google's key, not yours);
   - keep the existing upload-key SHA-1 client too (for your own side-loaded release builds).
4. Do not change the package name (`com.moneybin`) — it is permanent once uploaded.

## Deep links (optional)
`https://moneybin*.onrender.com/j/…` intent filters are `autoVerify="false"`, so no `assetlinks.json` is needed.
