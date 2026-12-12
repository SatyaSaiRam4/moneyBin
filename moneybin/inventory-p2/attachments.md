# Feature inventory — Bill photos and voice notes (pass 2)

Written **before** the redesign, ticked after it. Legend: ✅ same screen · ➡️ moved · 🔽 behind More options / a sheet.

## Vault (`src/screens/attachments/VaultScreen.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| VA1 | Back, title "Receipts & voice notes", eyebrow "Your encrypted vault"; loading / error | ⬜ |
| VA2 | Storage card: used of quota, progress bar (warning colour > 90 %), counts of receipts / voice notes | ⬜ |
| VA3 | Privacy note (encrypted, read on phone) | ⬜ |
| VA4 | Auto-delete chips: 3/6/12/24 months… / Never → confirm → setAttachmentRetention, toast | ⬜ |
| VA5 | Filter: All / Receipts / Voice notes | ⬜ |
| VA6 | File row: receipt thumbnail (opens viewer), title (shop or transcript), date · size · length · "deletes on" | ⬜ |
| VA7 | Row tap → payment detail (when linked) | ⬜ |
| VA8 | Row "Delete" → confirm → deleteAttachment, forget cache, toast | ⬜ |
| VA9 | Voice row: play chip | ⬜ |
| VA10 | Empty: "No files yet" | ⬜ |
| VA11 | "Delete all files" (when any) → confirm → deleteAllAttachments, clear cache | ⬜ |
| VA12 | Receipt viewer delete → same confirm | ⬜ |
| VA13 | Exported `formatBytes` | ⬜ |

## On a payment (`src/screens/attachments/AttachmentsSection.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AS1 | Section "Receipts & voice notes"; empty sentence | ⬜ |
| AS2 | "We read this receipt" cards (dismissed ones hidden this session) | ⬜ |
| AS3 | Receipt thumbnails (server + waiting-to-upload), tap → viewer | ⬜ |
| AS4 | Voice chips (server + waiting); long press → delete (server: confirm; waiting: removed) | ⬜ |
| AS5 | Busy note: reading receipt / uploading | ⬜ |
| AS6 | "Add receipt" (`add-receipt`) → camera / gallery / sample sheet → read on phone → upload or queue offline; toasts; "couldn't read" toast | ⬜ |
| AS7 | "Voice note" (`add-voice-note`) → recorder → upload / queue; transcript as purpose | ⬜ |
| AS8 | Local (offline) payment: no server list | ⬜ |

## Widgets (`src/screens/attachments/AttachmentWidgets.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| AW1 | Add receipt sheet: Take a photo / Choose from gallery / (demo) sample; unsupported text; camera / pick errors | ⬜ |
| AW2 | Receipt thumb: image, loading, error icon, "Pending upload" badge | ⬜ |
| AW3 | Voice chip: play / stop, time, progress, transcript, pending badge, play-failed toast, long press hint | ⬜ |
| AW4 | Receipt viewer: close (icon only), title, tap to zoom 1× / 2.5×, load error, "Read again" (optional), "Delete" | ⬜ |

## Receipt read card (`src/screens/attachments/ReceiptReadCard.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| RC1 | Header "We read this receipt" + close (icon only) | ⬜ |
| RC2 | Fields with Sure / Likely / Check badges: Amount (masked), Date, Merchant, Items; GSTIN | ⬜ |
| RC3 | Warning when receipt total ≠ payment amount | ⬜ |
| RC4 | "Use merchant & date" → confirm sheet (lines) → applyReceipt | ⬜ |
| RC5 | "Split by items" → split sheet | ⬜ |
| RC6 | "Ignore" | ⬜ |
| RC7 | Split sheet: rows (name, category, amount, remove icon-only), left / over / exact line, "Add {amount} as taxes", "Add item", "Save split" → applyReceipt(items) | ⬜ |

## Voice recorder (`src/screens/attachments/VoiceRecorderSheet.tsx`)

| # | Feature (before) | Now lives |
|---|---|---|
| VR1 | Sheet "Voice note" + subtitle (≤ 60 s) | ⬜ |
| VR2 | Waveform, timer / max, big round record / stop (`voice-record-button`), hint text | ⬜ |
| VR3 | Demo simulation without a microphone; auto stop at 60 s | ⬜ |
| VR4 | After recording: playback progress, Play / Stop, Re-record | ⬜ |
| VR5 | Errors: mic denied, unsupported, too short, failed, play failed | ⬜ |
| VR6 | Note field (dictate or type), "Dictate note" / "Listening… tap to finish", dictation errors | ⬜ |
| VR7 | "Also use as the payment's purpose" switch (on when the payment has no purpose) | ⬜ |
| VR8 | Privacy caption | ⬜ |
| VR9 | "Save voice note" (`voice-save`), Cancel; unsaved recording deleted on close | ⬜ |
