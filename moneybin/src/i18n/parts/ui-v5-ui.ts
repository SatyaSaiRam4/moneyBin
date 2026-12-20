/**
 * Final UI pass: the one short descriptor line under each Settings row, section headings and
 * the plain Tracking sentence. Each row is [English, Telugu, Hindi]. Plain words, no sentences
 * (except the Tracking intro). Registered LAST in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'v6.home.total': ['Total', 'మొత్తం', 'कुल'],
  'set5.tracking.sub': ['Saves your payments by itself', 'మీ పేమెంట్‌లు ఆటోమేటిక్‌గా సేవ్ అవుతాయి', 'आपके पेमेंट अपने आप सेव होते हैं'],
  'set5.bank.sub': ['Your banks and cash', 'మీ బ్యాంకులు, నగదు', 'आपके बैंक और नकद'],
  'set5.alerts.sub': ['Payment and bill reminders', 'పేమెంట్, బిల్ రిమైండర్లు', 'पेमेंट और बिल रिमाइंडर'],
  'set5.maya.sub': ['Voice and language', 'వాయిస్, భాష', 'आवाज़ और भाषा'],
  'set5.appearance.sub': ['Light, dark, language', 'లైట్, డార్క్, భాష', 'लाइट, डार्क, भाषा'],
  'set5.privacy.sub': ['App lock, hide amounts', 'యాప్ లాక్, అమౌంట్ దాచండి', 'ऐप लॉक, रकम छुपाएँ'],
  'set5.account.sub': ['Sign-in and phones', 'సైన్-ఇన్, ఫోన్లు', 'साइन-इन और फ़ोन'],
  'set5.help.sub': ['Contact us, FAQ', 'మమ్మల్ని సంప్రదించండి, FAQ', 'हमसे संपर्क, FAQ'],
  'set5.tracking.intro': [
    'Money Bin saves payments from bank SMS and PhonePe, Paytm, GPay alerts.',
    'బ్యాంక్ SMS, PhonePe, Paytm, GPay అలర్ట్‌ల నుండి Money Bin పేమెంట్‌లు సేవ్ చేస్తుంది.',
    'Money Bin बैंक SMS और PhonePe, Paytm, GPay अलर्ट से पेमेंट सेव करता है।',
  ],
  'set5.sec.payments': ['Payments', 'పేమెంట్‌లు', 'पेमेंट'],
  'set5.sec.reminders': ['Reminders', 'రిమైండర్లు', 'रिमाइंडर'],
  'set5.sec.protect': ['Protect', 'రక్షణ', 'सुरक्षा'],
  'set5.sec.data': ['Your data', 'మీ డేటా', 'आपका डेटा'],
  'set5.ask': ['Ask Maya', 'మాయను అడగండి', 'माया से पूछें'],
  'set5.split': ['Split', 'విభజించు', 'बाँटें'],
  'set5.more': ['More', 'మరిన్ని', 'और'],
  'set5.addPhoto': ['Bill photo', 'బిల్ ఫోటో', 'बिल फ़ोटो'],
  'set5.addVoice': ['Voice note', 'వాయిస్ నోట్', 'वॉइस नोट'],
  'set5.paidBack': ['Paid back', 'తిరిగి చెల్లించారు', 'वापस दिया'],
  'set5.invite': ['Invite', 'ఆహ్వానించు', 'बुलाएँ'],
  'set5.sec.talk': ['Talking', 'మాట్లాడటం', 'बोलना'],
} as const satisfies Record<string, Row>;

export type UiV5UiKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV5UiKey, string> {
  const out = {} as Record<UiV5UiKey, string>;
  (Object.keys(ROWS) as UiV5UiKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV5Ui = { en: col(0), te: col(1), hi: col(2) };
