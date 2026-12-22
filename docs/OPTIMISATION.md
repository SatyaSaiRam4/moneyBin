# Optimisation for the FREE Render + Supabase plans

Goal: everything the app stores or sends is as small as it can be without losing anything the person
needs, so the free plans last: Render FREE (512 MB RAM, sleeps after 15 min idle, two identical services)
and Supabase FREE (500 MB database, a small number of pooler connections, 1 GB Storage).

Measured on 22 Dec 2026 (branch of builder O). "Before" = commit `e5b434f`.

## 1. What changed, with numbers

| Area | Before | After |
|---|---|---|
| Receipt photo stored (typical 12 MP phone photo, 1.2–1.9 MB) | app: 1600 px, JPEG 80→55 until < 400 KB → **257–348 KB**; server kept whatever arrived (other clients: up to 2 MB, EXIF/GPS kept) | app: 1600 px, JPEG 70→50 until ≤ 250 KB, then smaller sides (≥ 1024 px) for a very busy photo → **196–247 KB**; server re-encodes anything still too big / PNG / WebP / with EXIF the same way (**≤ 250 KB, no metadata**) |
| Photo in lists (receipt chips, vault) | the full photo (~250–400 KB) downloaded for every chip | a **320 px thumbnail, 18–22 KB** (made once at upload, encrypted like the photo); the full photo only when it is opened |
| Voice note | AAC 44.1 kHz / 64 kbps mono ≈ **480 KB a minute**; server limit 1 MB | AAC **16 kHz / 32 kbps** mono ≈ **240 KB a minute** (−50 %); server limit 640 KB (old app versions at 64 kbps still fit), 60 s timer unchanged |
| JSON answers | not compressed | **gzip** for ≥ 1 KB: `/v1/transactions?limit=50` 32.2 KB → **2.7 KB**, `/v1/notifications` 30.0 KB → **3.8 KB**, `/v1/dashboard` 6.8 KB → **1.0 KB** |
| Captured payment stored (`source_events.payload`) | every field incl. empty ones ≈ **536 bytes** | only filled fields ≈ **288 bytes** (−46 %). Verified: parsed fields only, never the alert's raw text |
| Cold start (`import main`, median of 5) | **1.87 s**, peak memory **152 MB** | **1.31 s**, peak memory **104 MB** (fpdf loaded only when a PDF is made; the argon2 dummy hash — 64 MB, 80 ms — made on first sign-in, not at import) |
| Startup | expired-files purge ran **before** the server answered (a DB round trip on a cold Supabase pooler) | purge runs in a background thread; `/health` answers at once and never touches the database |
| DB connections per server | `pool_size=5, max_overflow=5` (10 each, 20 for both servers) | **3 + 2 = 5 each (10 for both)**, `pool_pre_ping`, `pool_recycle=300` s, `pool_timeout=20` s — all overridable by env |
| Indexes | foreign keys from `source_events`, `transaction_sources`, `pending_questions`, `transactions` (person, duplicate-of, transfer peer) had none: deleting one payment or person scanned those tables | 12 new indexes (mostly partial `IS NOT NULL`, so tiny) + find-person-by-name expression index + open/unread notification indexes (verified with `EXPLAIN`) |
| App network | every screen that loaded the same list sent its own request | identical GETs in flight share **one** request; dashboard (5 s), people (5 s), accounts (15 s) and categories (30 s) answers are reused briefly; **any change clears the cache**; image downloads shared too |
| Home "one bank account" filter | asked the server for 500 payments → **422 error** (limit is 200) | the client never asks for more than 200 |
| APK (release, all 4 ABIs, Vosk 0.3.75) | **78.8 MB** (R8 off; Java code 6.3 MB) | **74.8 MB** (R8 + shrinkResources; Java code 2.5 MB). Sideload per phone (`-PabiSplits=true`): **arm64-v8a 29.9 MB**, armeabi-v7a 25.0 MB |

## 2. Photos and voice notes

- **Phone** (`MediaCaptureModule.kt`, constants in `MediaMath.kt`, unit-tested): EXIF rotation applied,
  longest side ≤ 1600 px, JPEG 70 → 60 → 50 until ≤ 250 KB, then the side shrinks by 20 % steps (never
  below 1024 px). `Bitmap.compress` writes no EXIF, so GPS / camera data never leave the phone.
  Voice: `MediaRecorder` AAC-LC in .m4a, mono, 16 kHz, 32 kbps, auto-stop at 60 s (timer on screen).
- **Server** (`app/services/image_shrink.py`, Pillow loaded lazily): a JPEG that is already ≤ 300 KB,
  ≤ 1600 px and has no metadata is kept byte for byte; anything else is re-encoded the same way. JPEGs are
  decoded with `draft()` (straight to a smaller scale: little memory). Images over 40 megapixels are
  refused (413) before decoding (decompression-bomb guard). Upload limits: photo 2 MB, voice 640 KB / 60 s.
- **Thumbnails**: `POST /v1/attachments/{id}/link?variant=thumb` → 320 px JPEG. `ReceiptThumb` uses it.
- **Caching**: files never change, so the download sends an `ETag` (content hash) and answers
  `If-None-Match` with 304 without reading the blob. `Cache-Control` stays `no-store` on purpose (receipts
  are private; the app keeps them only in memory — 64 thumbnails + 12 photos, LRU).

## 3. Where files live (Postgres, not Supabase Storage)

Receipts and voice notes are stored **encrypted (AES-256-GCM) as `bytea` in Postgres** (`attachments`).
There is no Supabase Storage URL / service key anywhere in the code or config, so moving them is not
possible without new credentials; they stay in Postgres, now shrunk and capped:

- 100 receipts: before ≈ 30–40 MB, now ≈ 22–27 MB (+ ~2 MB of thumbnails). 10 minutes of voice notes:
  before ≈ 4.7 MB, now ≈ 2.3 MB.
- Per-person quota is now an env var: **set `ATTACHMENTS_QUOTA_MB=50` on Supabase FREE** (default stays
  200 so nobody already over 50 MB is surprised; uploads over the quota are refused, nothing is deleted).
- The vault already has auto-delete (3 / 6 / 12 / 24 months, Settings → Receipts & voice notes).
- Existing photos: `scripts/optimise_storage.py --recompress` (dry run) / `--recompress --apply`
  shrinks old oversize photos in place (same row, same key) and adds missing thumbnails. Unreadable
  files are reported and left alone; nothing is deleted.

If Supabase Storage is wanted later: add `SUPABASE_URL` + a service-role key on Render and move new
uploads there (encrypted the same way); the 1 GB Storage quota is separate from the 500 MB database.

## 4. Database

- **Indexes** (migration `f1a2b3c4d5e6`, non-destructive): `ix_source_events_transaction`,
  `ix_transaction_sources_source_event`, `ix_transaction_sources_original_tx`,
  `ix_pending_questions_transaction`, `ix_pending_questions_source_event`, `ix_transactions_person`,
  `ix_transactions_duplicate_of`, `ix_transactions_transfer_peer` (all partial `IS NOT NULL`),
  `ix_persons_owner_norm_name` (`owner_id, lower(regexp_replace(btrim(display_name), '\s+', ' ', 'g'))` —
  exactly the find-or-create-person query), `ix_notifications_owner_open` (`WHERE resolved_at IS NULL`),
  `ix_notifications_owner_unread` (`WHERE read_at IS NULL`), `ix_maya_actions_expires`.
  Already present and kept: `transactions(owner_id, occurred_at)`, `source_events(owner_id, event_key)` unique.
- **N+1**: transactions / persons / obligations / attachments / notifications / dashboard were measured
  with 2 vs 8 rows per person: the number of SQL statements does not grow (test
  `test_list_query_count_does_not_grow_with_rows`). Relationships already use `selectin` / `joined`.
  Not changed here (owned by the person-matching work): `/v1/questions` builds each item with a few small
  lookups; it is capped at 200 items.
- **Pagination**: every list endpoint caps `limit` at 200 (categories and category rules 500: small rows,
  bounded per person). Requests above the cap get 422 (tested).
- **Housekeeping** — `scripts/optimise_storage.py` (dry run unless `--apply`), also available as
  `MAINTENANCE_ON_STARTUP=true` (background thread; prune + compact only, never photos):
  - resolved one-shot notifications older than 90 days (`--keep-days`); reminders that can re-appear
    (debts `ob:`, bills `rec:`, quiet phone `dev:`) are never pruned;
  - Maya proposals that expired unanswered (7 days grace) and decided ones older than 90 days;
  - JSON nulls removed from old captured-payment payloads (no information lost);
  - prints the 10 largest tables.
- **VACUUM**: deleting rows does not shrink files by itself; Supabase runs autovacuum, which makes the
  space reusable. After a big clean-up run once in the Supabase SQL editor:
  `VACUUM (ANALYZE) attachments; VACUUM (ANALYZE) notifications; VACUUM (ANALYZE) source_events;`
  `VACUUM FULL` returns space to the disk but locks the table — only in a quiet moment, and only if the
  database size page shows it is needed.

## 5. Render FREE settings (owner to set)

| Setting | Value |
|---|---|
| Start command (both services) | `alembic upgrade head && uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1 --timeout-keep-alive 30` |
| Health check path | `/health` (never touches the database; GET and HEAD) |
| `DATABASE_URL` | the Supabase **session pooler** URL (port 5432 on `*.pooler.supabase.com`), not the direct host |
| `DB_POOL_SIZE` / `DB_MAX_OVERFLOW` | leave unset (3 / 2). Two servers × 5 = 10 connections, well inside the free pooler |
| `DB_POOL_RECYCLE` / `DB_POOL_TIMEOUT` | leave unset (300 s / 20 s) |
| `ATTACHMENTS_QUOTA_MB` | `50` on the free database |
| `MAINTENANCE_ON_STARTUP` | `true` (optional): prunes old resolved alerts / expired Maya proposals when a server wakes |
| `WEB_CONCURRENCY` | do not set (one worker: two would double memory and connections) |

UptimeRobot (free) pinging `/health` on both services keeps them awake; that uses Render free hours
(750 h/month per account across services) — two always-on services need ~1,488 h, so keep only the
primary always warm if the hours run out.

## 6. APK size

Measured on the same tree (after merging the Play kit: Vosk 0.3.75 + JNA 5.18.1):

| Build | Size |
|---|---|
| `assembleRelease -Pminify=false` (as before) | 78.8 MB |
| `assembleRelease` (R8 + shrinkResources, now the default) | **74.8 MB** (`classes*.dex` 6.3 → 2.5 MB) |
| `assembleRelease -PabiSplits=true` → `app-arm64-v8a-release.apk` | **29.9 MB** (almost every phone) |
| … `app-armeabi-v7a-release.apk` / `app-x86_64` / `app-x86` | 25.0 / 20.6 / 20.6 MB (+ `app-universal-release.apk` 75.3 MB) |

- Native libraries are ~62 MB of the universal APK (4 ABIs); that is what ABI splits remove. Google Play
  builds per-phone APKs from the AAB by itself (`bundleRelease`), so the split switch is only for sideloading
  and is off by default (the default output stays `app-release.apk`).
- R8 keep rules (`android/app/proguard-rules.pro`): all `com.moneybin.**`, React Native / Hermes / SoLoader /
  Yoga, JNA + Vosk (reflection), Credential Manager + Google ID, Tink, WorkManager's Room database and
  `androidx.startup` initializers. The first R8 build crashed at launch (`WorkDatabase_Impl.<init>` removed);
  with the WorkManager rules the release APK starts and shows the welcome / sign-in screens on the Pixel 8
  emulator with no app errors in logcat. Turn R8 off with `-Pminify=false` if a device shows a
  `ClassNotFoundException` / `NoSuchMethodException`, and add a keep rule for the class it names.
- 🟡 Still to check on a real phone with the R8 build: Google sign-in, "Hey Maya" (Vosk/JNA), receipt
  camera + OCR, fingerprint unlock, payment capture.

## 7. Polling and uploads (checked, unchanged)

- No network polling faster than 60 s: the "payments waiting" counter (20 s) reads the phone's own queue,
  the offline retry (30 s) only runs while something is waiting, captured payments go up in batches
  (`POST /v1/events/batch`).
- Upload bodies are not gzipped: photos/audio are already compressed and JSON uploads are small.
