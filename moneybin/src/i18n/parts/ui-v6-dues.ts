/**
 * Dues as a compact list, required permissions in onboarding, duplicate-people banner.
 * Each row is [English, Telugu, Hindi]. Registered LAST in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'dd.line': [
    "You or Maya add these. SMS payments don't create them.",
    'వీటిని మీరు లేదా మాయ జోడిస్తారు. SMS పేమెంట్లు వీటిని సృష్టించవు.',
    'इन्हें आप या माया जोड़ते हैं। SMS पेमेंट इन्हें नहीं बनाते।',
  ],
  'dd.empty': [
    'No dues yet · Tell Maya “Ravi borrowed 500”',
    'ఇంకా బాకీలు లేవు · మాయకు చెప్పండి “రవి 500 అప్పు తీసుకున్నాడు”',
    'अभी कोई उधार नहीं · माया से कहें “रवि ने 500 उधार लिए”',
  ],
  'dd.src.you': ['from you', 'మీ నుండి', 'आपसे'],
  'dd.src.maya': ['from Maya', 'మాయ నుండి', 'माया से'],
  'dd.src.loan': ['loan payment', 'లోన్ పేమెంట్', 'लोन पेमेंट'],
  'dd.due': ['due {d}', 'గడువు {d}', 'देय {d}'],
  'pp.dup': ['{n} people look the same', '{n} మంది ఒకేలా ఉన్నారు', '{n} लोग एक जैसे दिखते हैं'],
  'pp.merge': ['Merge', 'కలపండి', 'मिलाएँ'],
  'perm.required': ['Required', 'తప్పనిసరి', 'ज़रूरी'],
  'perm.optional': ['Optional', 'ఐచ్ఛికం', 'वैकल्पिक'],
  'perm.allow': ['Allow', 'అనుమతించండి', 'अनुमति दें'],
  'perm.openSettings': ['Open settings', 'సెట్టింగ్స్ తెరవండి', 'सेटिंग खोलें'],
  'perm.needAll': [
    'Allow the required ones to continue.',
    'కొనసాగడానికి తప్పనిసరి వాటిని అనుమతించండి.',
    'आगे बढ़ने के लिए ज़रूरी अनुमति दें।',
  ],
  'perm.why.alerts': [
    'Needed to tell you about new payments',
    'కొత్త పేమెంట్ల గురించి చెప్పడానికి అవసరం',
    'नए पेमेंट बताने के लिए ज़रूरी',
  ],
  'perm.why.sms': [
    'Needed to read your bank SMS',
    'మీ బ్యాంక్ SMS చదవడానికి అవసరం',
    'आपके बैंक SMS पढ़ने के लिए ज़रूरी',
  ],
  'perm.why.access': [
    'Needed for GPay, PhonePe and bank-app alerts',
    'GPay, PhonePe, బ్యాంక్ యాప్ అలర్ట్‌ల కోసం అవసరం',
    'GPay, PhonePe और बैंक ऐप अलर्ट के लिए ज़रूरी',
  ],
  'perm.why.battery': [
    'Keeps tracking alive in the background',
    'బ్యాక్‌గ్రౌండ్‌లో ట్రాకింగ్ ఆగకుండా ఉంచుతుంది',
    'बैकग्राउंड में ट्रैकिंग चालू रखता है',
  ],
} as const satisfies Record<string, Row>;

export type UiV6DuesKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6DuesKey, string> {
  const out = {} as Record<UiV6DuesKey, string>;
  (Object.keys(ROWS) as UiV6DuesKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Dues = { en: col(0), te: col(1), hi: col(2) };
