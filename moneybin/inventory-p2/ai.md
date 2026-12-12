# Feature inventory — Ask (AI) (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Ask — before it is switched on (`AskScreen.tsx` › ConsentGate)

| # | Feature (before) | Now lives |
|---|---|---|
| A1 | Loading skeleton while checking if allowed | ✅ |
| A2 | Title "Ask MoneyTrack", eyebrow "Before you start", back | ✅ Title "Ask a question" + plain subtitle (sample-data version in demo) + "How does this work?" guide |
| A3 | Intro card: answers from your records, example question, uses Google Gemini; demo note "nothing leaves your phone" | ✅ "Answers from your own payments" + example + "the app uses Google’s AI (Gemini)"; demo line kept |
| A4 | "Sent to Google Gemini" list (question, needed figures, notes only when asked) | ✅ "What we send to Google’s AI" (plain words) |
| A5 | "Never sent" list (email/login/account numbers, UTR, full UPI IDs / phones) | ✅ "What we never send" |
| A6 | "How it behaves" list (read-only, figures from MoneyTrack, says unknown, 40 messages / 30 days) | 🔽 "Good to know" (More options, 1 tap, `ask-facts`) |
| A7 | "Allow AI assistant" → setConsent(ai, granted, version) → toast | ✅ Big main button "✓ Yes, turn on questions" (`ai-allow`) — same setConsent call (glossary: no "consent") |
| A8 | "Not now" → back | ✅ Big secondary "Not now" (`ai-not-now`) |
| A9 | Fine print: withdraw any time in Settings → AI assistant | ✅ Plain fine print "You can turn this off any time in Settings › Ask questions (AI)…" |

## Ask — chat (`AskScreen.tsx` › Chat)

| # | Feature (before) | Now lives |
|---|---|---|
| C1 | Title, eyebrow "Assistant · Google Gemini" / "demo answers" | ✅ Title "Ask a question" + subtitle (sample answers note in demo); guide opens by itself the first time (`ask`) |
| C2 | "New chat" (only when there are messages) clears the conversation | ✅ "＋ New question" with words (`ask-new`) |
| C3 | Resumes the last conversation from history | ✅ |
| C4 | Opening with a question (route param) asks it once history is loaded | ✅ |
| C5 | Warning when the assistant is not switched on for the server | ✅ Plain warning |
| C6 | Insights (when no messages): cards with title, body (amounts masked), tone colour, tap → person / review / bills / reports; empty "No insights yet" | ✅ "Things we noticed" (same cards, masking, taps); plain empty state |
| C7 | Your question bubbles (amounts masked in privacy mode) | ✅ |
| C8 | Answer card: "From your records" / "Couldn’t answer", text (masked), selectable | ✅ "From your payments" / "⚠ Couldn’t answer" |
| C9 | Answer "Evidence" chips (person / payment / report, amount masked) → open person, payment, budgets, bills, safe-to-spend or reports | ✅ "Where this comes from (tap to open)"; chips taller (44 dp), 2 lines; spoken "Open person / payment: …" |
| C10 | Answer disclaimer | ✅ |
| C11 | "Checking your records…" while waiting | ✅ "Looking at your payments…" |
| C12 | History loading skeleton | ✅ |
| C13 | "Try asking" suggestion chips (when empty or < 2 messages, not while sending) → ask; error state with retry | ✅ "Tap a question to ask it" — bigger text with 💬 |
| C14 | Errors as answers: offline / daily limit / unavailable / not allowed (reloads) / other | ✅ Plain words in en/te/hi |
| C15 | Offline line "questions need a connection" | ✅ "No internet. Questions need internet." |
| C16 | Question box (max 500, multiline, send on enter, not while sending) `ai-input` | ✅ "Type your question here…" (`ai-input`) |
| C17 | Send button (icon only; disabled when empty / sending / offline) | ✅ Send button now icon + word "Ask" (`ai-send`, spoken "Send my question"); same disabled rules |
| C18 | Auto-scroll to the newest message | ✅ |

## Settings › AI assistant (`AiSettingsScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| S1 | Back, title "AI assistant", eyebrow, pull to refresh, loading / error | ✅ Title "Ask questions (AI)" + subtitle + guide (not auto) |
| S2 | Status: "Assistant allowed" / "Assistant off" + ✓ On / Off badge | ✅ "Questions are on / off" + "✓ On / Off" |
| S3 | "Allow AI assistant" switch → setConsent on/off (toast), last changed date | ✅ "Let me ask questions" switch, plain explainer, "Last changed {date}" |
| S4 | "Open assistant" → Ask | ✅ Big "💬 Ask a question" (`ai-open`) |
| S5 | Sent / Never sent / How it behaves lists | ✅ Sent / Never sent shown; "Good to know" 🔽 More options (`aiset-facts`) |
| S6 | "Clear AI history" with saved count / Nothing saved / Unavailable offline / Loading | ✅ "🗑 Delete saved questions" with "n messages saved" / "Nothing saved" / "Can’t check without internet" / "Checking…" |
| S7 | Clear → confirm "Clear AI history?" → clearAiHistory → toast "Deleted n messages" / "already empty", error toast | ✅ Plain confirm "Delete saved questions?" / "Yes, delete them" → same call → "Deleted n messages" / "There was nothing to delete" |
| S8 | Caption: up to 50 questions a day; insights never sent to Google | ✅ Plain caption |

**Result:** 35 / 35 rows ticked. Nothing removed. 2 rows ("Good to know" facts on the Ask start page and
in AI settings) moved behind "More options" (1 tap).
