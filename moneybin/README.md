# MoneyTrack app (React Native, Android-first)

The phone app. Backend: `../Backend` (FastAPI). Status, features, deploy keys, tests and the device-test checklist: `../PROJECT_STATUS.md`.
Release notes for the current build: `RELEASE_REPORT.md`. Security review: `SECURITY_REVIEW.md`.

## Run

```sh
npm ci
npm start                      # Metro
npm run android                # debug build on a connected phone / emulator
npx tsc --noEmit && npx eslint . && npx jest --maxWorkers=3 --testTimeout=60000
cd android && ./gradlew testDebugUnitTest assembleRelease   # Kotlin tests + signed release APK
```

The release APK is signed with `android/keystore.properties` (gitignored; back up the keystore). Without it the build falls back to the debug key.
The app talks to the two Render servers listed in `src/config.ts`; with no login it runs in demo mode on sample data.

## Where things are

- `src/screens`, `src/components`, `src/navigation` (routes: `src/navigation/routes.ts`; 4 tabs Home · People · Reports · Maya)
- `src/maya` (voice assistant logic), `src/api` (real + mock API), `src/services` (capture sync, deep links, offline queue)
- `android/app/src/main/java/com/moneybin` — capture (SMS + notification listeners, parsers), Maya voice, quick "who was it?" notification
- Design: `DESIGN_WHITE.md` (in use), `DESIGN_SIMPLE.md` (plain-words rules). `FEATURE_INVENTORY*.md` are historical.
- Docs: `../docs/CAPTURE.md`, `../docs/MAYA.md`, `../docs/MAYA_CAPABILITIES.md`, `../docs/MAYA_DEVICE_TESTS.md`
