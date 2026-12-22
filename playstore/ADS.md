# Ads (App content → Ads)

**Does your app contain ads? → No.**

Verified 22 Dec 2026: no ad SDK in `moneybin/package.json` or `moneybin/android/app/build.gradle`; the merged
release manifest has **no `com.google.android.gms.permission.AD_ID`** permission (no dependency adds it).

## Advertising ID declaration (App content → Advertising ID)
- "Does your app use advertising ID?" → **No**.
- If a future dependency adds AD_ID, remove it in `AndroidManifest.xml`:
  `<uses-permission android:name="com.google.android.gms.permission.AD_ID" tools:node="remove"/>`
  (add `xmlns:tools="http://schemas.android.com/tools"` to `<manifest>`). Check with:
  `grep -n AD_ID moneybin/android/app/build/intermediates/merged_manifests/release/processReleaseManifest/AndroidManifest.xml`
