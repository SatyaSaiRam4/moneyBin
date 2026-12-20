/**
 * "What was it for?" on a payment notification (Add note / Maya card, no app screen) and its Settings switch.
 * Each row is [English, Telugu, Hindi]; the parity tests check {placeholders}.
 * Keys `qp.n.*` are mirrored to the Android notification (src/quickpay/words.ts).
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  // the notification itself (native)
  'qp.n.askPurpose': ['what for?', 'దేనికి?', 'किसलिए?'],
  'qp.n.nameIn': ['{name} paid {amount}', '{name} {amount} ఇచ్చారు', '{name} ने {amount} दिए'],
  'qp.n.nameOut': ['Paid {amount} to {name}', '{name} కు {amount} ఇచ్చారు', '{name} को {amount} दिए'],
  'qp.n.addNote': ['Type', 'రాయండి', 'लिखें'],
  'qp.n.paid': ['Paid', 'చెల్లించారు', 'भुगतान'],
  'qp.n.got': ['Got', 'వచ్చింది', 'मिले'],
  'qp.n.askIn': ['who sent it?', 'ఎవరు పంపారు?', 'किसने भेजा?'],
  'qp.n.askOut': ['who was it?', 'ఎవరికి?', 'किसे दिया?'],
  'qp.n.public': ['Payment noted', 'చెల్లింపు నమోదైంది', 'भुगतान दर्ज हुआ'],
  'qp.n.addName': ['Name', 'పేరు', 'नाम'],
  'qp.n.contact': ['Contact', 'కాంటాక్ట్', 'संपर्क'],
  'qp.n.maya': ['Maya', 'Maya', 'Maya'],
  'qp.n.hint': ['Name', 'పేరు', 'नाम'],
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
    '{n} payments need a name',
    '{n} చెల్లింపులకు పేరు కావాలి',
    '{n} भुगतान का नाम चाहिए',
  ],

  // Notification Centre: ONE line per item
  'nc.line.got': ['Got {amount} · {who}', '{amount} వచ్చింది · {who}', '{amount} मिले · {who}'],
  'nc.line.paid': ['Paid {amount} · {who}', '{amount} ఇచ్చారు · {who}', '{amount} दिए · {who}'],
  'nc.line.askIn': ['Got {amount} · who sent it?', '{amount} వచ్చింది · ఎవరు పంపారు?', '{amount} मिले · किसने भेजा?'],
  'nc.line.askOut': ['Paid {amount} · who was it?', '{amount} ఇచ్చారు · ఎవరికి?', '{amount} दिए · किसे?'],
  'nc.name': ['Name', 'పేరు', 'नाम'],
  'nc.yes': ['Yes', 'అవును', 'हाँ'],
  'nc.no': ['No', 'కాదు', 'नहीं'],

  // the small Maya card
  'qp.listening': ['Listening…', 'వింటున్నాను…', 'सुन रही हूँ…'],
  'qp.sayIt': [
    'Say a name, like “Munawar for food”',
    '“మునవర్ భోజనం కోసం” లాగా పేరు చెప్పండి',
    'नाम बोलिए, जैसे “मुनव्वर खाने के लिए”',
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
  'qp.typeHint': ['Name', 'పేరు', 'नाम'],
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
    'Sign in to Money Bin first',
    'ముందు Money Bin లో సైన్ ఇన్ చేయండి',
    'पहले Money Bin में साइन इन करें',
  ],
  'qp.openApp': ['Open Money Bin', 'Money Bin తెరవండి', 'Money Bin खोलें'],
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
