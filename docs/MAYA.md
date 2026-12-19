# Maya — MoneyTrack's voice money helper

Maya replaces the "Ask" screen. You talk or type to her. She answers out loud in English, Telugu or Hindi, and mixed speech like "Sagar naku 500 pampinchadu" works too. She records money only after you say **Yes** on a card, and she **never sends money**.

Contents: **0 Maya 2.0 brain (read this first)** · 1 Diagnosis · 2 Architecture · 3 Privacy & safety · 4 Speed & timings · 5 Gemini Live evaluation (NOT built) · 6 Cost estimate · 7 What still needs a real phone · 8 Understanding accuracy and the corpus · 9 Models · 10 Confirmation safety · 11 Premium / plan · 12 Live eval · 13 Cost, again

## 0. Maya 2.0 brain: what changed (read this first)

**Hard constraints from the owner (still true):** recurring voice cost is ₹0. Speech recognition is the phone's own Android `SpeechRecognizer`, speech output is the phone's own Google Android TTS, and the only paid thing is Gemini **text**, called from the server only (the key is never in the APK). Nothing here adds or scaffolds Gemini Live, Gemini TTS, ElevenLabs, Sarvam, Google Cloud speech or Azure. The earlier "premium voice" scaffold was **dropped on purpose**. Shopping was removed from the product, so every Maya shopping tool, intent, string and test is gone.

**One turn now goes through four stages, cheapest first:**

```
 phone: local router (≤ 1 ms)  ── greetings, stop, open a screen, language, privacy mode, cash record with no person
   │ (anything else) POST /v1/maya/chat   {text, stt:{confidence,alternatives}, client_turn_id, choice?}
   ▼
 server: understanding (Backend/app/services/maya_nlu.py, ≈ 6 ms)
   ├─ follow-up? ("and last month?", "only Union Bank", "change it to 600", "cancel that", "show me those")
   ├─ ambiguous (two Rameshes, "fifteen hundred" vs "fifty hundred", missing amount, low STT confidence)
   │      ─▶ ONE short question + tappable choices, nothing is executed                       route = clarify
   ├─ confident ─▶ whitelisted tools ─▶ answer written from templates in en / te / hi         route = fast   (no model, no quota, no cost)
   └─ otherwise ─▶ Gemini (cheap or strong model by task) over the same tools                 route = llm
```

- **The model is only for what the parser cannot do** (open questions, odd phrasing, multi-step reasoning, advice-like chat). Spend / received / savings / who owes / one person's totals / category and bank filters / compare months / review lists / "record this" / delete / repay / dues are answered by tools and templates. That is faster (≈ 30–60 ms server time, no model round trip), free, and cannot hallucinate a number.
- `MAYA_FAST_PATH=false` is a kill switch that sends everything to the model.
- **Totals always come from backend queries in integer paise.** Templates only paste the tools' preformatted `₹` strings. The evidence check (every sentence's amounts must exist in a tool result) runs on template answers and model answers alike.
- **The phone never guesses.** The local router now only handles a cash record when it has a clear digit amount and **no person**; amounts said in words ("ek hazaar do sau") and anything naming a person go to the server, which knows the user's people (it found two bugs in the old local rules: "do sau" read as ₹2 and "sagar bhai" read as a person called *Bhai*).
- Personality: calm, warm, respectful, short, patient with elderly users, never judging how someone spends, no repeated greetings (see `maya_text.SYSTEM_PROMPT` and the templates).

### Capabilities
See **docs/MAYA_CAPABILITIES.md** (every feature × commands, queries, mutations, confirmation, offline, permissions, languages) and **docs/MAYA_DEVICE_TESTS.md** (a blank 120-command sheet for a real phone).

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

## 5. Gemini Live API evaluation (not enabled, and NOT scaffolded: the owner ruled out any paid voice API)

> Kept only as the record of why. No Live / TTS code, token endpoint or flag exists in the repo.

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



## 8. Understanding accuracy and the regression corpus

**What it handles** (English, Telugu, Hindi, mixed, native script or English letters, with speech-recognition spelling errors): spend / received today, yesterday, day before yesterday, this and last week, this and last month, this year, "last 7 days", a weekday ("last Tuesday"), "Dec 12", "between Dec 1 and Dec 10"; filters by bank ("union", "yoona", "yunion", "యూనియన్"), app ("phone pe", "gpay", "gepay"), person and category; cash income and expense; correct or delete a payment ("the last one" or "the 500 one"); which payments need review / who is an unknown payment; link a payment to a person; add a person; money to receive or pay (create, repayment, overdue, due this week); savings, where money goes, food spend, compare months; open any screen, open / generate / download a report, language, privacy, tracking status, "how does X work"; split a bill; greetings, stop, cancel.

**Entities.** Person names match across scripts and spellings by a phonetic key (`maya_lex.name_score`): Sagar / సాగర్ / सागर / saagar / "sagar bhai" are one person, `Sagar` and `Sagarika` are not. Two people with the same first name ("Ramesh Kumar", "Ramesh Naidu") always produce *"Which one did you mean: Ramesh Kumar or Ramesh Naidu?"*. The same rule protects the model tools and the direct `POST /maya/actions` endpoint (HTTP 409 `ambiguous_person`). Amounts: 500, ₹2,500, Rs.2,500, 5k, 2.5k, 1.5 lakh, five hundred, two thousand five hundred, paanch sau, ek hazaar do sau, dhai sau, dedh sau, ఐదు వందలు, రెండు వేలు, aidondalu, Telugu / Devanagari digits. A bare "do" or "ek" is not an amount.

**Ambiguity rule (implemented and tested).** If an amount, person, payment or intent is unclear, Maya asks one short question with 2–3 tappable choices and executes nothing: *"Did you say ₹1,500 or ₹5,000?"* (sound-alike "fifteen hundred" vs "fifty hundred", or when the recognizer's own alternatives disagree on the amount), *"Which payment?"* (two payments with the same amount), *"Did you pay it or receive it?"*, *"How much was it?"*, *"I heard: …. Is that right?"* (STT confidence below `MAYA_STT_MIN_CONFIDENCE`, default 0.55, for anything that would change data). Tapping a choice re-sends the original text with `choice:{slot,value}`.

**Follow-ups** use the previous assistant turn's stored context (`ai_messages.meta`: intent, tool, filters, period; never text or amounts) with the existing 15-minute idle rule.

### The corpus
- `Backend/tests/fixtures/maya_corpus.json`: **421 labelled utterances**, built by `Backend/scripts/maya_corpus_gen.py` (en 187, te 95, hi 104, mixed 35; 31 with realistic recognizer errors; includes "never by voice" rows: payment requests, app lock, PIN, delete account). Each row: text → expected `{intent, tool, args}` or a clarification slot. Rows marked `local` must also be understood by the phone's TypeScript router (`moneybin/__tests__/mayaCorpus.test.ts`).
- `Backend/tests/fixtures/maya_holdout.json`: **74 utterances written after the parser was tuned** and not used for tuning, to estimate accuracy honestly.
- Tests: `Backend/tests/test_maya_brain.py` (parser accuracy per language ≥ 95 %, schema validity of every expected tool call, end-to-end behaviours below with a fake model and a real database), `moneybin/__tests__/mayaCorpus.test.ts` (local router).

**Results (fake-model tests; no real Gemini was called):**

| Set | Rows | Parser exact match (intent + tool + args) |
|---|---|---|
| Corpus (used while building the parser) | 421 | 421 / 421 (en 187/187, te 95/95, hi 104/104, mixed 35/35, noisy 31/31) |
| **Held-out set (first run, before any fix)** | 74 | **67 / 74 = 90.5 %** (7 misses: "how much did I get today", "show my pending dues" direction, "mujhe kis kis se paise lene hain", "I bought vegetables for 250 cash", "payments that need checking", "where is my money going", and **"mujhe loan chahiye" (I need a loan) wrongly became a dues query**) |
| Held-out set after fixing those 7 | 74 | 74 / 74 (not an unbiased number any more; one "transfer 500 to Ravi" row was relabelled from *general* to *payment_request* when the refusal path was added) |

**Be careful with these numbers.** The corpus was written by the same author as the parser, so 100 % on it only means the regression suite is green. The honest estimate is the **first held-out run, ≈ 90 %**, on quiet, short, clearly worded commands. The goal "≥ 95 % on the quiet supported-command set" is therefore **met on the corpus and not demonstrated on unseen sentences**. Real accuracy with real voices, accents, noise and the real model is **unmeasured**: it needs the owner's key (section 12) and the sheet in `docs/MAYA_DEVICE_TESTS.md`. Sentences the parser is unsure of fall through to Gemini instead of being guessed, which is the safe direction.

## 9. Models (checked 19 Dec 2026)

Source: https://aistudio.google.com/docs/models and https://aistudio.google.com/docs/pricing.

| Role | Env var | Default | Why |
|---|---|---|---|
| Tool-heavy, follow-ups, multi-step | `MAYA_MODEL` (`GEMINI_MODEL` still works) | `gemini-3.8-flash` | Listed **stable**, described for agents; the strongest *confirmed-stable* model. `gemini-4-carbon` / `gemini-4-neon` are described as stronger but the models page does not label them stable, so they are **not** the default (set `MAYA_MODEL` to try them). |
| Simple chat, how-to answers | `MAYA_MODEL_FAST` | `gemini-3.5-flash-lite` | Listed stable, "fastest, most cost-effective 3.5 model". |

- **Routing** (`maya.choose_model`): a turn the parser classes as plain chat / "how does X work", short, no digits and no history → fast model; everything else → strong model. If the first model fails (HTTP error, empty answer), the **other tier is tried once** inside the same 25 s deadline, then the plain-words fallback. Retired ids (`gemini-2.5-flash`, `gemini-2.0-flash*`, …) fall back to the default with a warning; no id is hard-coded outside `gemini.py`.
- **Price warning:** `gemini-3.8-flash` costs **$0.75 / $3.75 per 1M tokens (input / output) through 31 Dec 2026 and $1.50 / $7.50 from 1 Jan 2027**; `gemini-3.5-flash-lite` is $0.30 / $2.50. Set `MAYA_MODEL=gemini-3.5-flash-lite` to keep cost lowest at some accuracy risk (measure with the eval first).

## 10. Confirmation safety (implemented and tested)

- A card is a `maya_actions` row bound to the **authenticated user**, a **10-minute** expiry (was 30) and a conversation. A new turn that creates a card **cancels older waiting cards in that conversation**, so a late "yes" can never apply an old suggestion. Cancelled, expired and already-done cards are rejected (409 / 410); the same idempotency key on a done card returns the same result.
- `POST /v1/maya/actions/{id}/confirm` now **requires** `source: "tap" | "voice"` and `client_turn_id` (8–64 chars). For `source: "voice"` the server answers **409 `needs_tap`** (nothing changes, the user taps Yes instead) when: Maya finished speaking less than `MAYA_VOICE_CONFIRM_GUARD_MS` (default 1500 ms) before the "yes" (`maya_speech_ended_ms_ago`), or the "yes" carries the same `client_turn_id` as the turn that made the card, or `stt_confidence` < 0.8. Taps always pass. So Maya's own speech ("Should I record ₹500? Yes or no") can never confirm anything by being heard back by the microphone.
- **No voice command bypasses the app lock or biometrics.** Maya only ever acts through the signed-in app session. Sensitive requests (app lock, PIN, password, biometrics, delete account, log out, export my data) are not executed: Maya says so and opens **Settings**, which is behind the app lock.
- Maya never starts payments. "Send ₹500 to Sagar on UPI" gets a kind refusal and an offer to record it instead.
- App-side wiring needed in `useMaya` (voice builder): send `source:"voice"`, a new `client_turn_id`, `maya_speech_ended_ms_ago` and `stt_confidence` with a spoken yes; on `needs_tap` show the card and wait for the tap; send `stt` (confidence + alternatives) and a `client_turn_id` with every spoken chat; render `clarification.choices` as buttons and re-send the original text with `choice`; apply `command` (language / privacy / stop). The API client (`src/api/resources/maya.ts`) already carries all of these fields; `mayaConfirm` defaults to `source:"tap"`.

## 11. Plan (free | premium) and limits: scaffolding only

- `users.plan` (`free` default, `premium`) and `ai_messages.meta` come from migration **`e5b81c9a3d44`** (chained from `c7a3e9d5b210`). Nothing sets `premium` yet: **there is no billing**. Google Play Billing needs a Play Console account with a payments profile and an app listing, which the owner does not have yet. When it exists, the backend only needs to verify a purchase token and set `users.plan`.
- Limits per plan: free uses `AI_DAILY_LIMIT` and `MAYA_DAILY_TOKEN_LIMIT`; premium uses `MAYA_DAILY_LIMIT_PREMIUM` (default 6× free) and `MAYA_DAILY_TOKEN_LIMIT_PREMIUM` (default 5× free). Answers that need no model never count.
- `GET /v1/maya/usage` returns `plan`, the limits and `requests_remaining` / `tokens_remaining`; every chat response carries the same `usage`.

## 12. Measuring the real model (owner-run)

`Backend/scripts/maya_eval.py` sends every corpus row to the real model with the production system prompt and tool list, reads the first tool call, and compares tool + arguments with the corpus. It never executes tools and never touches a database. Run it yourself:

```
cd Backend
export GEMINI_API_KEY=<your own key>          # never commit it; never put it in the app
python scripts/maya_eval.py                    # whole corpus with MAYA_MODEL
python scripts/maya_eval.py --model gemini-3.5-flash-lite --lang te --lang hi --sleep 1.5
python scripts/maya_eval.py --fixture tests/fixtures/maya_holdout.json --json out.json
```

It prints pass-rate per language and per intent, noisy-speech rows, latency p50 / p95 per call, and the offline parser's score on the same rows. I have **not** run it (no key, and I was told never to use a production key), so **real Gemini accuracy is unmeasured**.

## 13. Cost, again (voice = ₹0)

- **Voice: ₹0 recurring.** On-phone recognition and on-phone TTS. No audio leaves the phone.
- **Text model** (unchanged in kind): one model question ≈ 7,000 input + 450 output tokens. Strong model `gemini-3.8-flash`: about **$0.007** per question through 31 Dec 2026 and **$0.014** from 1 Jan 2027. Fast model `gemini-3.5-flash-lite`: about **$0.0032**.
- **What changed:** most everyday commands no longer reach the model at all. If (assumption, **not measured**) a third of a typical user's 3 daily commands still need the model, that is ≈ 30 model questions a month ≈ **$0.1–0.4 per active user per month** depending on the tier mix and the January price change. The extra cost of this change is **₹0 for voice** and **lower** for text than the old estimate in section 6, which assumed every question used the model.

## First-open diagnosis and fixes ("Maya was not opening first")

Causes found in code (no phone was connected, so nothing below is measured on a device yet):

1. **Listening waited for the network.** `MayaScreen` started the mic only after `getAiHistory()` and the consent query finished; on a cold Render server that is up to ~50 s. Now the mic starts in the mount effect; history loads in the background and never replaces a new chat.
2. **Consent gate.** A full card blocked the first screen and every server turn was refused client-side. Now no client check: the server answers simple turns without the model and returns 403 only for model turns; the app then shows one compact sheet with one "Allow" button and re-runs that same turn. Privacy text lives in the sheet.
3. **Cold start only warmed when Maya opened.** `warmMaya()` (`src/maya/warm.ts`) now runs when the app opens and on return to foreground (`NativeBridges`): server ping (once per 4 min), `SpeechToTextModule.prepare()` (pre-creates one recogniser, dropped after 90 s), `TextToSpeechModule.init()` (engine started early).
4. **Deep link with a payment waited on the network** before opening Maya; now it races a 1.2 s limit and opens anyway.
5. **No offline speech pack** (default is on-device only) ended in a dead-end message; now one button "Allow online listening" turns it on and retries. A blocked mic is one line + "Open settings". After "Allow" on the permission prompt the native `start()` continues into listening by itself.
6. Opening from a deep link while the app is locked no longer opens the microphone.
7. "One moment…" shows in the status pill after 1.5 s; "Add ₹200 food" now works on the phone.

UI: empty state = Maya + one line + 4 chips; pill composer (field + round mic / Send); 20 px bubbles; compact Yes · No · Change card; quiet status pill; no subtitle, no ⓘ.

Callable by the notification builder: `useMaya(...)` (`startListening(source)`, `handleUtterance`, `confirm`, `decline`), `warmMaya(api)` and `warmServer(api)` from `src/maya/warm.ts`; open Maya with `nav.push('Maya', { listen: true, source })`.
