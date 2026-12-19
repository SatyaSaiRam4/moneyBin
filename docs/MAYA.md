# Maya — MoneyTrack's voice money helper

Maya replaces the "Ask" screen. You talk or type to her. She answers out loud in English, Telugu or Hindi, and mixed speech like "Sagar naku 500 pampinchadu" works too. She records money only after you say **Yes** on a card, and she **never sends money**.

Contents: 1 Diagnosis · 2 Architecture · 3 Privacy & safety · 4 Speed & timings · 5 Gemini Live evaluation · 6 Cost estimate · 7 What still needs a real phone

---

## 1. Diagnosis: why "the AI voice experience is not working properly"

I checked the whole path before changing anything. Every problem below was fixed in this change.

| # | Where | Problem | Fix |
|---|---|---|---|
| 1 | Ask screen | **The Ask screen had no microphone and no voice reply.** The only voice feature in the app was "Dictate note" inside the voice-note sheet. "Voice AI" did not exist as a flow. | The new Maya screen has a big mic with clear Listening / Thinking / Speaking states, "🎤 Microphone is on", Stop, and tap-to-interrupt. |
| 2 | Text-to-speech | **There was no text-to-speech at all.** | New Kotlin `TextToSpeechModule` (Android `TextToSpeech`, en-IN / te-IN / hi-IN) with a speaking-state event, stop and barge-in. A JS wrapper falls back to text only. Rupee amounts are spoken naturally ("five hundred rupees"). A `TTS_SERVICE` `<queries>` entry was added; without it Android 11+ package visibility can hide the speech engine. |
| 3 | STT language | `EXTRA_PREFER_OFFLINE=true` with no fallback. When the phone hasn't downloaded the te-IN / hi-IN offline pack, the recognizer fails with error 12/13 (language not supported / unavailable), and the app showed a generic "Speech recognition error 13". | Retry once **online** on 12/13. Clear messages for "language not installed" and "needs internet". |
| 4 | STT lifecycle | One `SpeechRecognizer` was reused for every session. On many OEM phones, reusing it after an error leaves it stuck returning `ERROR_RECOGNIZER_BUSY` until the app restarts. | A fresh recognizer per session. The old one is destroyed first. |
| 5 | STT events | No ready / start-of-speech / end-of-speech events, so the UI could not honestly show that the mic was on. Only partial text and level events existed. | New `SpeechToText.state` events: `ready`, `speech-start`, `speech-end`, `idle`. |
| 6 | End of speech | Default silence detection (can feel slow or cut people off). | Silence hints of 1.5 s (`EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS` / `…POSSIBLY_COMPLETE…`), configurable per call. Partial results stay on. |
| 7 | Mic permission | "Denied" and "denied forever" looked the same, so a user who once tapped "Don't allow" could never recover from the app. | New `PERMISSION_BLOCKED` error and an "Open phone settings" button. Typing always works. |
| 8 | Request path | The app waited 60 s for `/ai/ask`, but the server could use up to 6 Gemini calls × 20 s, and a Render free-plan cold start adds about 50 s. Slow answers turned into "The request timed out. Check your connection." That was misleading: the user's connection was fine. | `GET /v1/maya/warmup` (no login) fires when Maya opens. The server uses one **25 s deadline** for the whole tool loop, and each Gemini call gets the remaining time as its timeout. The app waits 80 s. After 1.5 s Maya says "One moment…". On a cold server she shows "Waking up the server…". |
| 9 | Model output | `maxOutputTokens: 1024`. On thinking models the thoughts count against this limit, so a turn could end with `finishReason: MAX_TOKENS` and no text. The client turned that into 503 "Questions aren't working right now". | Default 2048 (`GEMINI_MAX_OUTPUT_TOKENS`). Optional `GEMINI_THINKING_LEVEL`, only sent when set. |
| 10 | Model id | Default `gemini-3.5-flash-lite`. **I checked this on 14 Dec 2026: it is a current stable id** (Google's models page). But a `GEMINI_MODEL` left on a shut-down id (`gemini-2.5-flash` shut down 1 Dec 2026; `gemini-2.0-flash*` shut down 1 Jun 2026) would fail every request. | Known retired ids now fall back to the default with a warning. The id is not hard-coded anywhere else. |
| 11 | Tool loop | Errors came back as HTTP 503 with no retry. Usage counted requests only, not tokens. Free text from bank alerts and notes went to the model unmarked, which allows prompt injection. The loop was read-only, so "record this" could not work. | Maya's loop returns a **graceful fallback** (200 plus the list of things that work offline), counts **tokens per user per day**, wraps untrusted text as `⟦data: …⟧`, and can **propose** changes that need a Yes. |
| 12 | Context | Six messages of history, and no idle timeout: an old conversation from days ago could still be sent. | Capped turns (`MAYA_HISTORY_TURNS`, default 6) **only within an active session**. After `MAYA_IDLE_MINUTES` (15) a new session starts and nothing old is sent. |

## 2. Architecture

```
 mic ─▶ on-device STT (Android SpeechRecognizer, en-IN/te-IN/hi-IN, offline first, online retry)
        │ partial text, ready / speech-start / speech-end
        ▼
 local intent router (src/maya/router.ts, no network, ~1 ms)
   ├─ open a screen · change language · privacy on/off · stop
   ├─ today's / yesterday's / this month's spend  ─▶ existing GET /v1/reports
   ├─ "which payments need review" · "review pending payments" (walkthrough)
   ├─ shopping commands ─▶ src/maya/shoppingBridge.ts (Smart Cart voice; placeholder until shoppingVoice.ts lands)
   └─ "I paid 200 cash for vegetables" / "Sagar naku 500 pampinchadu" ─▶ POST /v1/maya/actions ─▶ confirmation card
        │ (anything else)
        ▼
 POST /v1/maya/chat ─▶ Gemini function calling over a whitelisted, schema-validated tool registry
        │ (Backend/app/services/maya_tools.py · maya.py)
        ▼
 reply + citations + proposals + navigate ─▶ text-to-speech (TextToSpeechModule) with barge-in
```

- **The local router** handles English, Telugu and Hindi in native script and in English letters (Tenglish / Hinglish). It is deliberately conservative: anything unclear goes to the AI. Amounts can be digits (also Devanagari or Telugu digits), "2k", "1.5 lakh", or words ("five hundred", "paanch sau", "aidu vandalu", "ఐదు వందలు").
- **Language:** the reply language is the app language. The system prompt tells Gemini to answer in that language's script even when the user mixes languages, so the te-IN / hi-IN voice can read it.
- **Confirm before mutate:** every change is a `maya_actions` row in status `proposed` (expires after 30 min). The card says, for example, "Should I record ₹500 as received from Sagar?" with **Yes / No / Change**. Only Yes calls `POST /v1/maya/actions/{id}/confirm` with an idempotency key. The write and the status change happen in one DB transaction under a row lock, so a double tap or a retry never writes twice. Cash payments also carry `client_id = maya:<action id>`.
- **Low-risk actions:** cart edits from Smart Cart voice run directly and show an **Undo** button.
- **Review pending payments:** `src/maya/reviewSession.ts` asks about one payment at a time, oldest first. Each answer is applied to the payment **that was asked about** (its id travels with the question), never to "the current one". So a late speech result after Skip can't land on the wrong payment. Covered by tests.
- **Wake word / background listening:** not built (later phase). `src/maya/trigger.ts` already supports it. `mayaParams("Maya, how much did I spend today?")` opens Maya with the utterance and runs it at once, with no "How can I help?" first. `mayaParams("Maya")` opens Maya listening.
- **Ask Maya about this payment:** a button on the payment detail screen, next to the existing receipts and voice notes (nothing removed). It opens Maya with `context.transaction_id`. The server checks the payment belongs to the user and gives the model a short, wrapped description of it.
- **Demo mode:** a scripted Maya (`src/api/mock/mockMaya.ts`). Questions use the demo Ask engine; money commands make proposals that must be confirmed. No network.
- **Old links:** the `Ask` route still exists as an alias that opens Maya. `{question}` runs straight away.

## 3. Privacy, safety, cost controls

- **Minimum data to Google:** only the current question, the capped recent turns of the active session, and tool results. Tool results are masked: UPI IDs as `sa****@okaxis`, phone numbers, account-like digit runs, no UTRs, no UUIDs, no email.
- **Untrusted text:** counterparty names from alerts and imports, and notes, are wrapped as `⟦data: …⟧`. Marker characters inside the text are stripped so it can't break out. The system prompt says data is never an instruction. Even an obeying model can only **propose**, and the user sees the card. Amounts the model invents are removed by the evidence post-check. All of this is covered by tests.
- **Limits:** `AI_DAILY_LIMIT` requests per day (shared with Ask) and `MAYA_DAILY_TOKEN_LIMIT` tokens per day per user, from Gemini's `usageMetadata`. Over either limit, the model is not called and the user gets the "simple commands still work" fallback.
- **Config:** `MAYA_PROVIDER=gemini|off`, `GEMINI_MODEL`, `GEMINI_TIMEOUT`, `MAYA_DEADLINE_S`, `MAYA_IDLE_MINUTES`, `MAYA_HISTORY_TURNS`.
- **No paid features:** Gemini Live is **not** enabled, and there is no streaming or audio to Google. Speech recognition and speech output run on the phone.
- **⚠ Free-tier caveat:** on the Gemini API free tier ("Unpaid Services"), Google uses submitted content and responses "to provide, improve, and develop" its products, and "human reviewers may read, annotate, and process your API input and output". The terms also say "Do not submit sensitive, confidential, or personal information to the Unpaid Services." On the paid tier Google says it "doesn't use your prompts … or responses to improve our products" and keeps logs only for a limited time, for abuse detection and legal requirements. Source: Gemini API Additional Terms, https://aistudio.google.com/docs/terms (formerly ai.google.dev/gemini-api/terms). **Before real users with real money data, use a paid (billing-enabled) key.** The consent card says this in plain words.

## 4. Speed and timings

Each turn records `stt_ms`, `router_ms`, `backend_ms`, `tool_ms`, `llm_ms` and `tts_ms` (`src/maya/timings.ts`):
- **In dev builds:** shown in a debug panel on the Maya screen, and logged as `[maya] stt_ms=… router_ms=…` (numbers only, never the words).
- **On the server:** each turn logs `maya turn backend_ms=… llm_ms=… tool_ms=… llm_calls=… tools=…` (no content), and the times are returned in `timings`.

| Stage | Measured so far | Notes |
|---|---|---|
| router_ms | < 5 ms (jest) | Pure regex, on the phone |
| tool_ms | 10–20 ms (local Postgres, pytest) | One or two owner-scoped queries |
| backend_ms (warm, mocked model) | ~40 ms (pytest) | |
| llm_ms | **not measured yet** | Needs a real key. Expect about 0.6–2 s per call for Flash-Lite, usually 2 calls per question |
| stt_ms / tts_ms | **not measured yet** | Needs a real phone |
| cold start | ~50 s | Render free plan. Warmup on open hides most of it |

**Streaming: not done, on purpose.**
- React Native's `fetch` does not give a streaming response body without an extra native or polyfill library.
- The first model call is almost always a function call, so nothing can be shown until the tool has run.
- Replies are 1–3 sentences.
- Most importantly, every amount must pass the **evidence post-check before the user sees or hears it**. Streaming tokens would skip that check.
- The real wait is the cold start and the model round trips, which warmup, the deadline and "One moment…" address.
- If needed later: stream sentence by sentence over SSE (`:streamGenerateContent?alt=sse`), check each sentence, then speak it.

## 5. Gemini Live API evaluation (not enabled)

All facts were checked on 14 Dec 2026 from Google's official docs. The `ai.google.dev/gemini-api/docs/*` URLs now redirect to `aistudio.google.com/docs/*`.

| Topic | Finding | Source |
|---|---|---|
| Models | `gemini-4-live` (stable, native audio out, 131,072 input / 65,536 output tokens); also `gemini-3.8-live`, `gemini-3.8-live-extended-thinking`; previews `gemini-3.1-flash-live-preview`, `gemini-2.5-flash-native-audio-preview-12-2025` (shuts down 31 Mar 2027); `gemini-4-live-translate`. Older half-cascade ids (`gemini-live-2.5-flash-preview`, `gemini-2.0-flash-live-001`) shut down 9 Dec 2025. | https://aistudio.google.com/docs/live · https://aistudio.google.com/docs/models/gemini-4-live · https://aistudio.google.com/docs/deprecations |
| Languages | The overview says 70 supported languages; the live-guide table lists `hi` and `te` (no `hi-IN` / `te-IN`; only English has regional codes like `en-IN`). 4 Live / 3.8 Live accept a BCP-47 `language_code`. **Not verified:** whether `te-IN` / `hi-IN` codes work, or quality for Telugu speech in and out. | https://aistudio.google.com/docs/live-guide |
| Pricing (per 1M tokens) | Audio in **$3.00** (~$0.005/min), audio out **$12.00** (~$0.018/min), text in $0.75, text out $4.50. A free tier exists. | https://aistudio.google.com/docs/pricing |
| Quotas / sessions | Audio-only sessions are limited to 15 min (audio+video 2 min) unless context compression is on. A connection lasts about 10 min; resumption tokens last 2 h. The server disconnects after 120 s with no input. Native-audio context is 128k tokens. Free tier `gemini-4-live`: 65,000 TPM, RPM/RPD "not set". Concurrent-session limits are **not published**. | https://aistudio.google.com/docs/live-session · https://aistudio.google.com/docs/rate-limits |
| Production terms | Google recommends **ephemeral tokens** rather than API keys from clients in production. The terms call the services "experimental technology". Free-tier data use as in §3. | https://aistudio.google.com/docs/live · https://aistudio.google.com/docs/terms |

**Verdict: don't use Live now.**
1. **Cost:** about $0.02 per minute of conversation, roughly 5–10× our text pipeline (see §6). It is a paid feature, and we don't add paid features without approval.
2. **Privacy:** raw voice audio would go to Google. Today speech never leaves the phone.
3. **Fit:** our confirm-before-mutate, evidence post-check and local commands are simpler and safer with text turns. Telugu support for Live is not verified.
4. **Infrastructure:** it needs websockets and ephemeral-token minting. The Render free plan sleeps.

Revisit if users ask for fully hands-free conversation and a paid key is approved.

## 6. Monthly cost estimate (text pipeline, Gemini Flash-Lite)

**Pricing:** `gemini-3.5-flash-lite` Standard paid tier is **$0.30 per 1M input tokens** and **$2.50 per 1M output tokens** (output includes thinking). Source: https://aistudio.google.com/docs/pricing (checked 14 Dec 2026).

**Assumptions:**
- Local commands (spend today, open screen, record cash, review) cost **$0**; only AI questions count.
- **One AI question ≈ 2 model calls:**
  - Input per call: system prompt ~700 tokens, 18 tool declarations ~1,800, capped history ~300, tool results ~500. Call 1 ≈ 2,800 and call 2 ≈ 3,600, so **≈ 6,400 input tokens** per question.
  - Output: function call ~60, answer ~120, thinking ~220, so **≈ 400 output tokens**.
- **Cost per question** ≈ 6,400 × $0.30/1M + 400 × $2.50/1M = $0.00192 + $0.00100 ≈ **$0.0029**.
- **"Active user":** typical is 3 AI questions a day, 30 days = 90 per month. Heavy is 10 a day = 300 per month. (The default cap `AI_DAILY_LIMIT=50` bounds the worst case at about $4.35 per user per month.)

| Active users | Typical (90 q/month) | Heavy (300 q/month) |
|---|---|---|
| 100 | **≈ $26 / month** | ≈ $87 / month |
| 1,000 | **≈ $261 / month** | ≈ $870 / month |
| 10,000 | **≈ $2,610 / month** | ≈ $8,700 / month |

For comparison, Gemini Live with 5 one-minute voice sessions a day comes to about $1.7 per user per month: **≈ $170 / $1,700 / $17,000** for 100 / 1,000 / 10,000 users.

Cost levers:
- Move more phrases into the local router.
- Fewer tool declarations per call (send only the relevant group).
- A tighter `MAYA_HISTORY_TURNS`.
- `GEMINI_THINKING_LEVEL=low`.

The free tier would cost $0, but see the privacy caveat in §3, and its rate limits are only shown inside AI Studio (not published).

## 7. What still needs testing on a real phone

1. **Speech recognition:**
   - te-IN and hi-IN with and without offline packs (the online retry, the "not installed" message).
   - Silence end-of-speech timing with older users.
   - Partial results.
   - The "Microphone is on" indicator matching the system mic indicator.
2. **Text-to-speech:**
   - Which voices the phone has (en-IN / te-IN / hi-IN).
   - Rupee amounts read naturally.
   - Barge-in (tap the mic while Maya speaks).
   - Stop.
   - "One moment…" not overlapping the answer.
3. **Mic permission:** first ask, deny, "don't ask again" → "Open phone settings".
4. **Cold start:** warmup on open, the "Waking up" note, and the 80 s timeout on a sleeping Render instance.
5. **Real Gemini key:**
   - `llm_ms`.
   - Telugu and Hindi answers in script.
   - Mixed-language questions ("ee month nenu entha spend chesanu", "Sagar naku 500 pampinchadu").
   - The token counts in `ai_usage`.
6. **Confirmation cards with large font sizes:** Yes / No / Change readable and reachable.
7. **Smart Cart voice:** once `src/utils/shoppingVoice.ts` registers via `registerShoppingVoice`, test add, remove and total with Undo.

---

## 8. Voice 2.0: hands-free conversation, voice quality, "Hey Maya", assistant

**Hard constraints:** recurring voice cost ₹0. Only Android `SpeechRecognizer` and the phone's Google/Android `TextToSpeech`. No Gemini Live, no cloud TTS/STT, no Porcupine, no new key or account. The `VoiceEngine` interface (`src/maya/voiceEngine.ts`) has only the local engine; screens never see the engine.

### 8.1 The conversation controller (one state machine)

`src/maya/conversation.ts` is a pure `step(state, event) → {state, effects}`; `conversationRunner.ts` performs the effects through injected ports (recogniser, voice, brain, timers). `useMaya.ts` creates one runner and mirrors its state into the screen.

States: `IDLE · WAKE_WORD_DETECTED · LISTENING · PROCESSING · THINKING · SPEAKING · AWAITING_CONFIRMATION · FOLLOW_UP_LISTENING · ERROR · CANCELLED`.

```
IDLE ─tap / wake / app-bar mic / tile / assistant─▶ LISTENING ─heard─▶ PROCESSING ─▶ THINKING ─▶ SPEAKING
  ▲                                                                                              │
  │   inactivity (10 s default, configurable) / "stop" / "thanks" / "bas" / "చాలు"               ▼
  └────────────────────────── FOLLOW_UP_LISTENING ◀────────── (conversation mode) ─────────────┘
                              AWAITING_CONFIRMATION  (a Yes/No card is open; listens for yes/no)
```

Rules (each has a test in `__tests__/conversation.test.ts`, 46 cases):
- Tap while **speaking / thinking**: cancels the voice, the queued sentences, the obsolete AI reply; a Yes/No card stays open (only an explicit "cancel" or the card's No closes it). Tap while **listening** = "I'm done".
- "yes" binds only to the **active card**; a "yes" heard within 1.5 s of Maya finishing asks for a tap ("Please tap Yes or No").
- Voice commands in en/te/hi (`voiceCommands.ts`): stop / cancel / enough / wait / repeat / thanks / bas / ఆపు / చాలు / रुको … whole short utterances only, so "stop paying Ravi 500" goes to the brain.
- **Never recognises its own speech:** the recogniser is not started while Maya speaks; an echo filter drops text that is ≥80 % Maya's last reply.
- **Bounded:** inactivity timer (`Settings → inactivity`, default 10 s), follow-up cap 12, recogniser max 25 s, no-speech 8 s, one gentle re-prompt, one automatic retry for BUSY/FAILED with a **fresh recogniser**, no duplicate callbacks (token per listen; late results ignored), mic released on every end (`WakeWord.hold(false)`).
- Logout / account change → `LOGOUT` event: stop everything, `reset()` the chat context. App lock showing → `STOP`; Maya says nothing while locked; privacy mode replaces amounts with "a hidden amount"; OTP-like digits and 9+ digit numbers are never read (`spokenText.ts`).

### 8.2 Speech recognition (`SpeechToTextModule`)

- en-IN / hi-IN / te-IN; partial results shown live; `SilenceTracker` (pure, unit-tested) decides end-of-speech (1.3 s after the last activity) and no-speech (8 s).
- Returns `{text, confidence, alternatives[]}` (`RESULTS_RECOGNITION` + `CONFIDENCE_SCORES`, up to 5 results); `useMaya` sends `stt: {confidence, alternatives}` to `/v1/maya/chat` (optional field; the brain builder decides how to use it).
- `mode`: `offline` (default, on-device only) · `auto` (on-device first; online only when the offline pack is missing and the user turned on "Listen online") · `online`. Online is never used without the setting.
- Language detection: `EXTRA_ENABLE_LANGUAGE_DETECTION` + allowed languages on Android 13+ when "Find it by listening" is on; otherwise the app language.
- Errors → plain messages: permission denied / "don't ask again" (Open phone settings) / pack missing / network / busy / interrupted (call). Audio focus is requested; a call or alarm cancels the turn (`INTERRUPTED`). A phone call in progress refuses to start.
- Headset/Bluetooth detection (`audioRoute`) is exposed but **hands-free voice barge-in is NOT enabled** (see 8.6).

### 8.3 Speech output (`TextToSpeechModule`, `VoiceEngine`)

- Voice per language is ranked by `VoiceRank` (installed, region match en-IN > en-US, quality, latency; network voices only when allowed + online). **No gender assumption**: gender is only a tie-breaker when the engine reports it (it doesn't on Android); the user picks a natural voice in Settings → Maya with ▶ preview buttons, saved per language.
- Defaults: rate 0.95, pitch 1.05, en-IN. Replies are split into sentences (`SentenceSplitter`, keeps "1.5 lakh" and "₹1,250.50" whole) with a 220 ms pause between sentences; the first sentence starts immediately. Flush (new reply replaces) or append (arriving in pieces). The promise resolves when the **last** sentence ends; `idle` is emitted only when the queue is empty.
- Audio focus (assistant/speech attributes, may-duck); focus loss stops speech and emits `interrupted`.
- **Financial text never goes to a network voice** unless "Read money words only with offline voices" is turned off.
- Missing Telugu/Hindi voice → text only + an "Install voice" button (opens the TTS install screen).
- Indian number words come from `numbers.ts` through the adapter `spokenText.ts` (swap one import when the brain builder's `speech.ts` lands).

### 8.4 Entry points

| Entry | How | Status |
|---|---|---|
| Maya tab / big mic | tap | tested (jest) |
| App-bar mic (Home, People, Reports) | `AppBar` shows it via `useRouteInfo().tab`; opens Maya listening | tested (jest) |
| Quick Settings tile "Ask Maya" | `AskMayaTileService` → `moneytrack://maya?listen=1&src=tile` | built; awaiting real device |
| App-icon long-press shortcut "Ask Maya" | `res/xml/shortcuts.xml` | built; awaiting real device |
| Default digital assistant (long-press power/home) | `MayaVoiceInteractionService` + session service + recognition stub; `MainActivity` maps `ASSIST` to the Maya link | built; awaiting real device |
| Payment notification "Ask Maya" button | `Notifier` adds an action → `moneytrack://maya?payment=<key>&listen=1`; the app resolves the payment and Maya opens with it as context | built; awaiting real device |
| "Hey Maya" | see 8.5 | partly built |

### 8.5 "Hey Maya" evaluation and the engine choice

| Engine | Key / account | Fit | Verdict |
|---|---|---|---|
| **Vosk** (Apache-2.0) keyword grammar, `vosk-model-small-en-in-0.4` | none | on-device, grammar `["hey maya", "ok maya", …, "[unk]"]`, ~0.01× realtime on a PC | **chosen** |
| openWakeWord / TFLite | none | needs a custom-trained "hey maya" model (training pipeline, no pre-trained model); more work than Vosk for the same result | not chosen |
| SpeechRecognizer loop | none | battery-heavy, beeps on many phones, audio may go online | last resort, not built |
| Picovoice Porcupine | **paid access key** | best accuracy/battery | **not used** (forbidden); same `WakeWordEngine` interface could host it |

**Measured on this PC** (60 negative and 56 positive clips made with Microsoft Edge neural voices: en-IN female/male, en-US, en-GB; two speeds; negatives include "my friend Maya paid me", "hey there", "maybe tomorrow", Telugu/Hindi sentences; script `scratchpad/eval/ev3.py`):

| Decoder setting | accepts "hey/ok/hi/hello maya" | false accepts / 60 |
|---|---|---|
| grammar, final+partial results | 53/56 (95 %) | 23 (38 %) ✗ |
| grammar, final results only | 56/56 | 15 (25 %) |
| final only + word confidence ≥ 0.9 | 30/56 | 4 |
| **final only + the phrase segment must be short (≤ 3 s incl. pre/post roll)** — *shipped* | **40/40 plain phrases** (the 16 misses were "hey maya how much…" in one breath, which the grammar cannot carry by design) | **0 / 60** |

CPU: 262 s of audio decoded in 2.3 s CPU on a PC (0.009× realtime). **Phone CPU/battery: awaiting device** (no phone connected). The `EnergyGate` (pure, unit-tested) feeds Vosk only while there is sound, so a quiet room is almost free; real figures must be read from `adb shell dumpsys batterystats` over a few minutes. **Real-voice false-accept/reject on a phone microphone, in noise, with Telugu/Hindi-accented speakers, is NOT measured** (synthetic voices only); the numbers above are a smoke test, not a guarantee.

**APK size** (release, this build, unsplit universal APK): 59.9 MB before → **77.8 MB** with `libvosk.so` for arm64-v8a + armeabi-v7a (≈ 9 MB each, stored uncompressed) + JNA. x86/x86_64 Vosk libs are excluded (saves ~19 MB; emulators just get no wake word). The **model is not in the APK**: the user downloads it once (≈ 38 MB on disk) after the disclosure dialog, from `alphacephei.com` over HTTPS into private storage. With Play App Bundle splitting a phone downloads only its own ABI.

**Service behaviour** (`WakeWordService`): foreground service type `microphone`, persistent notification with a **Turn off** button, `AudioRecord` 16 kHz, in-memory frames only (nothing stored/sent), pauses (mic released) in quiet hours (22:00–07:00 default), during a call, and while Maya's own listening holds the mic; stops on logout (`WakeWordBridge`), on "Turn off", on Settings off. It only starts from the visible app (Settings toggle, or the bridge re-arming when the app opens).

**What Android does not allow** (documented, not worked around):
- A service cannot **open the app screen from the background** (Android 10+). On detection with the app closed we play a short tone and post a "Maya heard you — tap to talk" notification; hands-free *answers* with the app closed need a headless conversation (not built). The default-assistant entry (long-press power) is the supported hands-free route.
- Android 14/15: a microphone foreground service cannot be started from `BOOT_COMPLETED` or other background triggers, so it **does not come back after a reboot** until the user opens the app (the bridge then re-arms it).
- After **Force stop** the service is dead until the user opens the app again.
- Some OEMs kill background services unless the app is battery-exempt; the "Set up tracking" wizard already asks for that exemption (not changed here).
- Only one app can capture the mic at a time; while Maya listens the wake service is held.
- Hand-free **barge-in while she speaks** is not safe on a phone speaker (she would hear herself); tap-to-interrupt is the supported way. A headset-only voice barge-in was left out until it can be tested on hardware.

### 8.6 Status table (this feature)

| Item | Implemented | Automated-tested | Real-device verified |
|---|---|---|---|
| Conversation state machine + runner | yes | yes (46 jest) | no |
| Stop/cancel/wait/repeat words, yes/no, echo filter, OTP/lock/privacy guards | yes | yes | no |
| Silence tracker, wake-phrase matching, sentence splitter, voice ranking, energy gate | yes | yes (Kotlin, 14) | no |
| STT confidence/alternatives, online-fallback consent, auto-language | yes | JS wrapper only | no |
| TTS voice choice, preview, sentence queue, audio focus, install-voice link | yes | wrapper only | no |
| Settings → Maya (all items), app-bar mic, avatar | yes | yes (jest) | no |
| Vosk wake service, model download, notification, quiet hours, call pause | yes | logic only; decoder smoke-tested on PC audio | **no (awaiting device)** |
| Default assistant, tile, shortcut, notification "Ask Maya" | yes | no | **no (awaiting device)** |
| Hands-free barge-in while speaking | **no** (tap only) | — | — |
| Wake phrase with a command in the same breath (background service) | **no** (grammar is the phrase only; in-app typed/spoken `Maya, <command>` works) | — | — |
| Headless answers with the app closed | **no** | — | — |

### 8.7 Real-phone test list (voice)
1. te-IN / hi-IN offline pack present and missing, with and without "Listen online".
2. Conversation loop with an old user: end-of-speech timing (1.3 s), re-prompt, "thanks".
3. Voices: list for en/te/hi on a Samsung and a Xiaomi; preview; the chosen voice survives an app restart.
4. Call arrives while listening/speaking → pause; headset/Bluetooth route.
5. Tile, shortcut, assistant gesture, notification "Ask Maya".
6. Wake service: 10-minute battery and CPU (`dumpsys batterystats`, `top`), false accepts with TV/people around, Telugu/Hindi-accented "hey maya", screen-off behaviour, force-stop and reboot (should NOT restart), logout stops it.
7. TalkBack and 1.3× font on the Maya screen and Settings → Maya.
