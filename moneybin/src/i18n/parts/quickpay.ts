/**
 * "What was it for?" on a payment notification (Add note / Maya card, no app screen) and its Settings switch.
 * Each row is [English, Telugu, Hindi]; the parity tests check {placeholders}.
 * Keys `qp.n.*` are mirrored to the Android notification (src/quickpay/words.ts).
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  // the notification itself (native)
  'qp.n.paid': ['Paid', 'చెల్లించారు', 'भुगतान'],
  'qp.n.got': ['Got', 'వచ్చింది', 'मिले'],
  'qp.n.to': ['To', 'గ్రహీత:', 'किसे:'],
  'qp.n.from': ['From', 'పంపినవారు:', 'किससे:'],
  'qp.n.ask': ['What was it for?', 'దేనికి?', 'किसलिए था?'],
  'qp.n.public': ['Payment noted', 'చెల్లింపు నమోదైంది', 'भुगतान दर्ज हुआ'],
  'qp.n.addNote': ['Add note', 'నోట్ రాయండి', 'नोट जोड़ें'],
  'qp.n.maya': ['🎙 Maya', '🎙 Maya', '🎙 Maya'],
  'qp.n.hint': ['What was it for?', 'దేనికి?', 'किसलिए था?'],
  'qp.n.noted': [
    'Noted: {label} ✓',
    'నోట్ అయింది: {label} ✓',
    'नोट हुआ: {label} ✓',
  ],
  'qp.n.saved': [
    'Saved on this phone',
    'ఈ ఫోన్‌లో సేవ్ అయింది',
    'इस फ़ोन में सेव हो गया',
  ],
  'qp.n.summary': [
    '{n} payments to sort',
    '{n} చెల్లింపులు చూడాలి',
    '{n} भुगतान देखने हैं',
  ],

  // the small Maya card
  'qp.listening': ['Listening…', 'వింటున్నాను…', 'सुन रही हूँ…'],
  'qp.sayIt': [
    'Say what it was for',
    'దేనికో చెప్పండి',
    'बताइए किसलिए था',
  ],
  'qp.thinking': ['One moment…', 'ఒక్క నిమిషం…', 'एक पल…'],
  'qp.record': [
    'Record this as {label}?',
    'దీన్ని {label} గా నమోదు చేయనా?',
    'इसे {label} के रूप में दर्ज करूँ?',
  ],
  'qp.say.record': [
    'Record this as {label}? Say yes, or tap.',
    '{label} గా నమోదు చేయనా? అవును అనండి, లేదా నొక్కండి.',
    '{label} के रूप में दर्ज करूँ? हाँ बोलिए, या दबाइए।',
  ],
  'qp.say.done': ['Done.', 'అయింది.', 'हो गया।'],
  'qp.yes': ['Yes', 'అవును', 'हाँ'],
  'qp.no': ['No', 'వద్దు', 'नहीं'],
  'qp.typeInstead': ['Type instead', 'టైప్ చేయండి', 'लिखकर बताएँ'],
  'qp.speakInstead': ['Use voice', 'వాయిస్ వాడండి', 'आवाज़ से बताएँ'],
  'qp.typeHint': ['What was it for?', 'దేనికి?', 'किसलिए था?'],
  'qp.save': ['Save', 'సేవ్', 'सेव'],
  'qp.retry': ['Try again', 'మళ్ళీ ప్రయత్నించండి', 'फिर कोशिश करें'],
  'qp.close': ['Close', 'మూసివేయి', 'बंद करें'],
  'qp.done': ['Noted: {label} ✓', 'నోట్ అయింది: {label} ✓', 'नोट हुआ: {label} ✓'],
  'qp.savedPhone': [
    'Saved on this phone ✓',
    'ఈ ఫోన్‌లో సేవ్ అయింది ✓',
    'इस फ़ोन में सेव हो गया ✓',
  ],
  'qp.signedOut': [
    'Open MoneyTrack and sign in first.',
    'ముందు MoneyTrack తెరిచి సైన్ ఇన్ చేయండి.',
    'पहले MoneyTrack खोलकर साइन इन करें।',
  ],
  'qp.noMic': [
    'Microphone is off. Type instead.',
    'మైక్ ఆఫ్‌లో ఉంది. టైప్ చేయండి.',
    'माइक बंद है। लिखकर बताएँ।',
  ],
  'qp.didntCatch': [
    'I did not catch that.',
    'నాకు వినపడలేదు.',
    'मैं सुन नहीं पाई।',
  ],
} as const satisfies Record<string, Row>;

export type QuickPayKey = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<QuickPayKey, string>;

export const quickpay = { en: pick(0), te: pick(1), hi: pick(2) };
