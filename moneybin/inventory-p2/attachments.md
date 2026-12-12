# Feature inventory — Bill photos and voice notes (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Vault (`src/screens/attachments/VaultScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| VA1 | Back, title "Receipts & voice notes", eyebrow "Your encrypted vault"; loading / error | ✅ Title "Bill photos and voice notes" + plain subtitle + guide |
| VA2 | Storage card: used of quota, progress bar (warning colour > 90 %), counts of receipts / voice notes | ✅ "Storage used", "of {quota}", spoken "Storage used: …", counts "n bill photos · n voice notes" |
| VA3 | Privacy note (encrypted, read on phone) | ✅ Plain "🔒" note |
| VA4 | Auto-delete chips: 3/6/12/24 months… / Never → confirm → setAttachmentRetention, toast | ✅ "Auto-delete after": n months / "Keep forever" → same plain confirm |
| VA5 | Filter: All / Receipts / Voice notes | ✅ "My files": All / Bill photos / Voice notes |
| VA6 | File row: receipt thumbnail (opens viewer), title (shop or transcript), date · size · length · "deletes on" | ✅ "auto-deletes {date}" |
| VA7 | Row tap → payment detail (when linked) | ✅ |
| VA8 | Row "Delete" → confirm → deleteAttachment, forget cache, toast | ✅ "🗑 Delete" (full-size button with a spoken hint) → same confirm |
| VA9 | Voice row: play chip | ✅ |
| VA10 | Empty: "No files yet" | ✅ Plain empty state + big "📋 Go to my payments" (switches to the Payments tab) |
| VA11 | "Delete all files" (when any) → confirm → deleteAllAttachments, clear cache | 🔽 More options (`vault-more`, 1 tap) → big "🗑 Delete all files" (`vault-delete-all`) → same confirm |
| VA12 | Receipt viewer delete → same confirm | ✅ |
| VA13 | Exported `formatBytes` | ✅ unchanged |

## On a payment (`src/screens/attachments/AttachmentsSection.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AS1 | Section "Receipts & voice notes"; empty sentence | ✅ "Bill photos and voice notes"; plain empty sentence |
| AS2 | "We read this receipt" cards (dismissed ones hidden this session) | ✅ "We read this bill" |
| AS3 | Receipt thumbnails (server + waiting-to-upload), tap → viewer | ✅ |
| AS4 | Voice chips (server + waiting); long press → delete (server: confirm; waiting: removed) | ✅ Long press still works; **plus a visible "🗑 Delete" under each voice note** ("✕ Remove" for one still waiting to upload) |
| AS5 | Busy note: reading receipt / uploading | ✅ "Reading the bill on your phone…" / "Saving safely…" |
| AS6 | "Add receipt" (`add-receipt`) → camera / gallery / sample sheet → read on phone → upload or queue offline; toasts; "couldn't read" toast | ✅ Big "📷 Add bill photo" (`add-receipt`); same flow and toasts in plain words |
| AS7 | "Voice note" (`add-voice-note`) → recorder → upload / queue; transcript as purpose | ✅ Big "🎙️ Voice note" (`add-voice-note`) |
| AS8 | Local (offline) payment: no server list | ✅ |

## Widgets (`src/screens/attachments/AttachmentWidgets.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AW1 | Add receipt sheet: Take a photo / Choose from gallery / (demo) sample; unsupported text; camera / pick errors | ✅ "📷 Take a photo" / "🖼️ Choose from my photos" / "🧾 Try a sample bill", spoken labels include the hint |
| AW2 | Receipt thumb: image, loading, error icon, "Pending upload" badge | ✅ Badge "Waiting for internet" |
| AW3 | Voice chip: play / stop, time, progress, transcript, pending badge, play-failed toast, long press hint | ✅ Bigger chip (56 dp), larger time text, 3-line transcript |
| AW4 | Receipt viewer: close (icon only), title, tap to zoom 1× / 2.5×, load error, "Read again" (optional), "Delete" | ✅ Close now shows **"✕ Close"** with words (`receipt-viewer-close`); "🔄 Read again", "🗑 Delete" full size; zoom hint in plain words, brighter |

## Receipt read card (`src/screens/attachments/ReceiptReadCard.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| RC1 | Header "We read this receipt" + close (icon only) | ✅ "We read this bill" + close now with the words "✕ Not now" |
| RC2 | Fields with Sure / Likely / Check badges: Amount (masked), Date, Merchant, Items; GSTIN | ✅ Amount / Date / Shop / items; badges "✓ Sure" / "Likely" / "⚠ Please check"; GSTIN |
| RC3 | Warning when receipt total ≠ payment amount | ✅ Plain warning |
| RC4 | "Use merchant & date" → confirm sheet (lines) → applyReceipt | ✅ Big "✓ Use the shop name and date" → same confirm ("Change this payment?", "Yes, change it") |
| RC5 | "Split by items" → split sheet | ✅ "✂️ Split into parts by item" |
| RC6 | "Ignore" | ✅ "✕ Not now" |
| RC7 | Split sheet: rows (name, category, amount, remove icon-only), left / over / exact line, "Add {amount} as taxes", "Add item", "Save split" → applyReceipt(items) | ✅ Labelled Item / Amount boxes, "🏷 type of spending", "✕ Remove" with words (56 dp), "＋ Add … as taxes and charges", "Add an item", big "✓ Save the parts" |

## Voice recorder (`src/screens/attachments/VoiceRecorderSheet.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| VR1 | Sheet "Voice note" + subtitle (≤ 60 s) | ✅ Plain subtitle |
| VR2 | Waveform, timer / max, big round record / stop (`voice-record-button`), hint text | ✅ Hint "Tap the big button and start talking" |
| VR3 | Demo simulation without a microphone; auto stop at 60 s | ✅ |
| VR4 | After recording: playback progress, Play / Stop, Re-record | ✅ "▶ Play" / "■ Stop" / "🔄 Record again" full size |
| VR5 | Errors: mic denied, unsupported, too short, failed, play failed | ✅ Plain words |
| VR6 | Note field (dictate or type), "Dictate note" / "Listening… tap to finish", dictation errors | ✅ "Note (speak or type)", "🎤 Speak to type" / "👂 Listening… tap when done" |
| VR7 | "Also use as the payment's purpose" switch (on when the payment has no purpose) | ✅ "Also use this as what the payment was for" |
| VR8 | Privacy caption | ✅ |
| VR9 | "Save voice note" (`voice-save`), Cancel; unsaved recording deleted on close | ✅ Big "✓ Save voice note" (`voice-save`), "✕ Cancel" |

Result: 41 / 41 features kept. 0 removed. 1 moved behind “More options” (1 tap). New: visible delete for voice notes (long press no longer the only way); close buttons now have words.
