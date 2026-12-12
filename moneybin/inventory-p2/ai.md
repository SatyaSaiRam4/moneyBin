# Feature inventory — Ask (AI) (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Ask — before it is switched on (`AskScreen.tsx` › ConsentGate)

| # | Feature (before) | Now lives |
|---|---|---|
| A1 | Loading skeleton while checking if allowed | |
| A2 | Title "Ask MoneyTrack", eyebrow "Before you start", back | |
| A3 | Intro card: answers from your records, example question, uses Google Gemini; demo note "nothing leaves your phone" | |
| A4 | "Sent to Google Gemini" list (question, needed figures, notes only when asked) | |
| A5 | "Never sent" list (email/login/account numbers, UTR, full UPI IDs / phones) | |
| A6 | "How it behaves" list (read-only, figures from MoneyTrack, says unknown, 40 messages / 30 days) | |
| A7 | "Allow AI assistant" → setConsent(ai, granted, version) → toast | |
| A8 | "Not now" → back | |
| A9 | Fine print: withdraw any time in Settings → AI assistant | |

## Ask — chat (`AskScreen.tsx` › Chat)

| # | Feature (before) | Now lives |
|---|---|---|
| C1 | Title, eyebrow "Assistant · Google Gemini" / "demo answers" | |
| C2 | "New chat" (only when there are messages) clears the conversation | |
| C3 | Resumes the last conversation from history | |
| C4 | Opening with a question (route param) asks it once history is loaded | |
| C5 | Warning when the assistant is not switched on for the server | |
| C6 | Insights (when no messages): cards with title, body (amounts masked), tone colour, tap → person / review / bills / reports; empty "No insights yet" | |
| C7 | Your question bubbles (amounts masked in privacy mode) | |
| C8 | Answer card: "From your records" / "Couldn’t answer", text (masked), selectable | |
| C9 | Answer "Evidence" chips (person / payment / report, amount masked) → open person, payment, budgets, bills, safe-to-spend or reports | |
| C10 | Answer disclaimer | |
| C11 | "Checking your records…" while waiting | |
| C12 | History loading skeleton | |
| C13 | "Try asking" suggestion chips (when empty or < 2 messages, not while sending) → ask; error state with retry | |
| C14 | Errors as answers: offline / daily limit / unavailable / not allowed (reloads) / other | |
| C15 | Offline line "questions need a connection" | |
| C16 | Question box (max 500, multiline, send on enter, not while sending) `ai-input` | |
| C17 | Send button (icon only; disabled when empty / sending / offline) | |
| C18 | Auto-scroll to the newest message | |

## Settings › AI assistant (`AiSettingsScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| S1 | Back, title "AI assistant", eyebrow, pull to refresh, loading / error | |
| S2 | Status: "Assistant allowed" / "Assistant off" + ✓ On / Off badge | |
| S3 | "Allow AI assistant" switch → setConsent on/off (toast), last changed date | |
| S4 | "Open assistant" → Ask | |
| S5 | Sent / Never sent / How it behaves lists | |
| S6 | "Clear AI history" with saved count / Nothing saved / Unavailable offline / Loading | |
| S7 | Clear → confirm "Clear AI history?" → clearAiHistory → toast "Deleted n messages" / "already empty", error toast | |
| S8 | Caption: up to 50 questions a day; insights never sent to Google | |
