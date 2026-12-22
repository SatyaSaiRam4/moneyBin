/**
 * Fingerprint unlock: lock screen (touch the sensor / Use PIN), Settings → Privacy & security row, and
 * the Maya card's "show it's you" step. Each row is [English, Telugu, Hindi]. Registered LAST in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'lk.touch': [
    'Touch the fingerprint sensor',
    'వేలిముద్ర సెన్సార్‌ను తాకండి',
    'फ़िंगरप्रिंट सेंसर को छुएँ',
  ],
  'lk.touchA11y': [
    'Open with fingerprint',
    'వేలిముద్రతో తెరవండి',
    'फ़िंगरप्रिंट से खोलें',
  ],
  'lk.usePin': ['Use PIN', 'PIN వాడండి', 'PIN इस्तेमाल करें'],
  'lk.lockout': [
    'Fingerprint is paused for a while. Type your PIN.',
    'వేలిముద్ర కొంతసేపు ఆగింది. మీ PIN టైప్ చేయండి.',
    'फ़िंगरप्रिंट थोड़ी देर के लिए रुका है। अपना PIN लिखें।',
  ],
  'lk.lockoutNoPin': [
    'Fingerprint is paused for a while. Use your phone’s screen lock.',
    'వేలిముద్ర కొంతసేపు ఆగింది. మీ ఫోన్ స్క్రీన్ లాక్ వాడండి.',
    'फ़िंगरप्रिंट थोड़ी देर के लिए रुका है। फ़ोन का स्क्रीन लॉक इस्तेमाल करें।',
  ],
  'lk.notDone': [
    'Not opened. Touch the sensor to try again.',
    'తెరవలేదు. మళ్ళీ ప్రయత్నించడానికి సెన్సార్ తాకండి.',
    'नहीं खुला। फिर से कोशिश के लिए सेंसर छुएँ।',
  ],
  'lk.cantOpen': ['Can’t open?', 'తెరవలేకపోతున్నారా?', 'खुल नहीं रहा?'],
  'lk.fp': ['Fingerprint unlock', 'వేలిముద్రతో తెరవడం', 'फ़िंगरप्रिंट से खोलना'],
  'lk.fpSetup': [
    'Set up fingerprint in phone settings',
    'ఫోన్ సెట్టింగ్స్‌లో వేలిముద్ర సెట్ చేయండి',
    'फ़ोन सेटिंग में फ़िंगरप्रिंट सेट करें',
  ],
  'lk.fpCheckTitle': [
    'Turn on fingerprint',
    'వేలిముద్ర ఆన్ చేయండి',
    'फ़िंगरप्रिंट चालू करें',
  ],
  'lk.fpCheckSub': [
    'Touch the sensor to check it works',
    'పని చేస్తుందో చూడడానికి సెన్సార్ తాకండి',
    'काम करता है या नहीं, देखने के लिए सेंसर छुएँ',
  ],
  'lk.fpOffSub': [
    'Show it’s you to turn off fingerprint',
    'వేలిముద్ర ఆపడానికి మీరేనని చూపించండి',
    'फ़िंगरप्रिंट बंद करने के लिए दिखाएँ कि आप ही हैं',
  ],
  'lk.fpOn': [
    'Fingerprint unlock is on',
    'వేలిముద్రతో తెరవడం ఆన్ అయింది',
    'फ़िंगरप्रिंट से खोलना चालू है',
  ],
  'lk.fpOff': [
    'Fingerprint unlock is off',
    'వేలిముద్రతో తెరవడం ఆఫ్ అయింది',
    'फ़िंगरप्रिंट से खोलना बंद है',
  ],
  'lk.fpNotOn': [
    'Fingerprint was not checked, so it stays off',
    'వేలిముద్ర చెక్ కాలేదు, కాబట్టి ఆఫ్‌లోనే ఉంది',
    'फ़िंगरप्रिंट जाँचा नहीं गया, इसलिए बंद है',
  ],
  'lk.fpBusy': [
    'Too many tries. Try again in a little while.',
    'చాలా ప్రయత్నాలు. కొంతసేపటి తర్వాత ప్రయత్నించండి.',
    'बहुत कोशिशें हुईं। थोड़ी देर बाद फिर कोशिश करें।',
  ],
  'lk.makePin': [
    'Make a PIN too',
    'PIN కూడా చేయండి',
    'PIN भी बनाएँ',
  ],
  'lk.card.title': [
    'Show it’s you',
    'మీరేనని చూపించండి',
    'दिखाएँ कि आप ही हैं',
  ],
  'lk.card.body': [
    'Your app lock is on. Unlock to see this payment.',
    'మీ యాప్ లాక్ ఆన్‌లో ఉంది. ఈ పేమెంట్ చూడడానికి అన్‌లాక్ చేయండి.',
    'आपका ऐप लॉक चालू है। यह पेमेंट देखने के लिए अनलॉक करें।',
  ],
  'lk.card.unlock': ['Unlock', 'అన్‌లాక్', 'अनलॉक'],
  'lk.card.prompt': ['Open Maya', 'మాయాను తెరవండి', 'माया खोलें'],
  'lk.card.wrongPin': [
    'That PIN is not right.',
    'ఆ PIN సరైనది కాదు.',
    'यह PIN सही नहीं है।',
  ],
} as const satisfies Record<string, Row>;

export type UiV6LockKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6LockKey, string> {
  const out = {} as Record<UiV6LockKey, string>;
  (Object.keys(ROWS) as UiV6LockKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Lock = { en: col(0), te: col(1), hi: col(2) };
