/**
 * Accounts, tracking owner, sign-out and first-run strings. Each row is [English, Telugu, Hindi].
 * Short plain words. {placeholders} must match in all three languages.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  // ---- sign-in methods
  'acc.primary': ['Primary', 'ప్రధాన', 'मुख्य'],
  'acc.linked': ['Linked', 'లింక్ చేశారు', 'जुड़ा हुआ'],
  'acc.primaryNote': [
    'Primary is the first way you signed in.',
    'ప్రధాన అంటే మీరు మొదట సైన్ ఇన్ అయిన పద్ధతి.',
    'मुख्य वह तरीका है जिससे आपने पहली बार साइन इन किया।',
  ],

  // ---- who tracks payments on this phone
  'acc.trackingFor': ['Tracking for: {who}', 'ట్రాకింగ్: {who}', 'ट्रैकिंग: {who}'],
  'acc.thisPhone': ['This phone', 'ఈ ఫోన్', 'यह फ़ोन'],
  'acc.notTrackingHere': [
    'Not tracking payments from this phone',
    'ఈ ఫోన్ నుండి పేమెంట్‌లు ట్రాక్ కావడం లేదు',
    'इस फ़ोन से पेमेंट ट्रैक नहीं हो रहे',
  ],
  'acc.ownerTitle': [
    'Payments on this phone are tracked for {who}.',
    'ఈ ఫోన్‌లో పేమెంట్‌లు {who} కోసం ట్రాక్ అవుతున్నాయి.',
    'इस फ़ोन के पेमेंट {who} के लिए ट्रैक हो रहे हैं।',
  ],
  'acc.keep': ['Keep it there', 'అక్కడే ఉంచు', 'वहीं रहने दें'],
  'acc.keepNote': [
    "This account works as usual, but won't track payments from this phone.",
    'ఈ ఖాతా మామూలుగా పనిచేస్తుంది, కానీ ఈ ఫోన్ పేమెంట్‌లను ట్రాక్ చేయదు.',
    'यह खाता सामान्य चलेगा, पर इस फ़ोन के पेमेंट ट्रैक नहीं करेगा।',
  ],
  'acc.moveHere': ['Track for this account', 'ఈ ఖాతా కోసం ట్రాక్ చేయి', 'इस खाते के लिए ट्रैक करें'],
  'acc.alsoMove': [
    'Also move {n} waiting payments here',
    '{n} వేచి ఉన్న పేమెంట్‌లను కూడా ఇక్కడికి తీసుకురా',
    '{n} इंतज़ार वाले पेमेंट भी यहाँ लाएँ',
  ],
  'acc.moveWarn': [
    'They will leave the other account.',
    'అవి ఆ ఇతర ఖాతా నుండి వెళ్లిపోతాయి.',
    'वे दूसरे खाते से हट जाएँगे।',
  ],
  'acc.moved': ['Tracking moved to this account', 'ట్రాకింగ్ ఈ ఖాతాకు మారింది', 'ट्रैकिंग इस खाते में आ गई'],
  'acc.movedN': ['Moved {n} waiting payments', '{n} వేచి ఉన్న పేమెంట్‌లు మారాయి', '{n} इंतज़ार वाले पेमेंट आ गए'],
  'acc.moveFail': [
    "Couldn't move tracking. Try again.",
    'ట్రాకింగ్ మార్చలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
    'ट्रैकिंग नहीं बदल पाए। फिर कोशिश करें।',
  ],

  // ---- sign out / delete
  'acc.outTitle': ['Sign out of {who}?', '{who} నుండి సైన్ అవుట్ చేయాలా?', '{who} से साइन आउट करें?'],
  'acc.out1': [
    'Your payments stay safe in this account.',
    'మీ పేమెంట్‌లు ఈ ఖాతాలో భద్రంగా ఉంటాయి.',
    'आपके पेमेंट इस खाते में सुरक्षित रहते हैं।',
  ],
  'acc.out2': [
    'Payment tracking on this phone pauses until you sign in again; new payments are kept on the phone and added when you do.',
    'మళ్లీ సైన్ ఇన్ అయ్యే వరకు ఈ ఫోన్‌లో పేమెంట్ ట్రాకింగ్ ఆగుతుంది; కొత్త పేమెంట్‌లు ఫోన్‌లో ఉంటాయి, మీరు సైన్ ఇన్ అయ్యాక జోడిస్తాం.',
    'दोबारा साइन इन करने तक इस फ़ोन पर ट्रैकिंग रुकेगी; नए पेमेंट फ़ोन पर रखे जाएँगे और साइन इन करने पर जुड़ेंगे।',
  ],
  'acc.out3': [
    'If you sign in with a different account, tracking stays with {who} unless you choose to move it.',
    'వేరే ఖాతాతో సైన్ ఇన్ అయితే, మీరు మార్చాలనుకునే వరకు ట్రాకింగ్ {who} తోనే ఉంటుంది.',
    'अगर आप दूसरे खाते से साइन इन करते हैं, तो ट्रैकिंग {who} के साथ ही रहेगी, जब तक आप उसे बदलें नहीं।',
  ],
  'acc.outWaiting': [
    '{n} payments are waiting on this phone.',
    '{n} పేమెంట్‌లు ఈ ఫోన్‌లో వేచి ఉన్నాయి.',
    '{n} पेमेंट इस फ़ोन पर इंतज़ार में हैं।',
  ],
  'acc.outNotOwner': [
    'Payment tracking on this phone stays with {who}.',
    'ఈ ఫోన్‌లో పేమెంట్ ట్రాకింగ్ {who} తోనే ఉంటుంది.',
    'इस फ़ोन की पेमेंट ट्रैकिंग {who} के साथ ही रहेगी।',
  ],
  'acc.signOut': ['Sign out', 'సైన్ అవుట్', 'साइन आउट'],
  'acc.delTitle': ['Delete {who}?', '{who} ను తొలగించాలా?', '{who} मिटाएँ?'],
  'acc.del1': [
    'All payments and people in this account are erased for good.',
    'ఈ ఖాతాలోని అన్ని పేమెంట్‌లు, వ్యక్తులు శాశ్వతంగా తొలగిపోతాయి.',
    'इस खाते के सभी पेमेंट और लोग हमेशा के लिए मिट जाएँगे।',
  ],
  'acc.del2': [
    'Payment tracking on this phone stops for this account.',
    'ఈ ఫోన్‌లో ఈ ఖాతా కోసం పేమెంట్ ట్రాకింగ్ ఆగుతుంది.',
    'इस फ़ोन पर इस खाते की ट्रैकिंग बंद हो जाएगी।',
  ],
  'acc.del3': [
    'Another account you sign in with starts empty.',
    'మీరు సైన్ ఇన్ అయ్యే వేరే ఖాతా ఖాళీగా మొదలవుతుంది.',
    'आप जिस दूसरे खाते से साइन इन करेंगे वह खाली शुरू होगा।',
  ],
  'acc.thisAccount': ['this account', 'ఈ ఖాతా', 'यह खाता'],

  // ---- session ended
  'acc.signInAgain': ['Please sign in again', 'దయచేసి మళ్లీ సైన్ ఇన్ అవ్వండి', 'कृपया फिर साइन इन करें'],
  'acc.signInAgainSub': [
    'Your payments are safe on this phone.',
    'మీ పేమెంట్‌లు ఈ ఫోన్‌లో భద్రంగా ఉన్నాయి.',
    'आपके पेमेंट इस फ़ोन पर सुरक्षित हैं।',
  ],

  // ---- payments waiting
  'acc.waiting1': ['1 payment waiting to be saved', '1 పేమెంట్ సేవ్ కావడానికి వేచి ఉంది', '1 पेमेंट सेव होने के इंतज़ार में'],
  'acc.waitingN': [
    '{n} payments waiting to be saved',
    '{n} పేమెంట్‌లు సేవ్ కావడానికి వేచి ఉన్నాయి',
    '{n} पेमेंट सेव होने के इंतज़ार में',
  ],
  'acc.why.offline': ['No connection. Trying again soon.', 'కనెక్షన్ లేదు. త్వరలో మళ్లీ ప్రయత్నిస్తాం.', 'कनेक्शन नहीं। जल्द फिर कोशिश होगी।'],
  'acc.why.server': ['Server is busy. Trying again soon.', 'సర్వర్ బిజీగా ఉంది. త్వరలో మళ్లీ ప్రయత్నిస్తాం.', 'सर्वर व्यस्त है। जल्द फिर कोशिश होगी।'],
  'acc.why.sign_in_again': ['Please sign in again.', 'దయచేసి మళ్లీ సైన్ ఇన్ అవ్వండి.', 'कृपया फिर साइन इन करें।'],
  'acc.why.signed_out': ['Sign in to save them.', 'సేవ్ చేయడానికి సైన్ ఇన్ అవ్వండి.', 'सेव करने के लिए साइन इन करें।'],
  'acc.why.other_account': [
    'They belong to another account on this phone.',
    'అవి ఈ ఫోన్‌లోని వేరే ఖాతావి.',
    'वे इस फ़ोन के दूसरे खाते के हैं।',
  ],
  'acc.why.phone_not_allowed': [
    'This phone was removed from your account.',
    'ఈ ఫోన్‌ను మీ ఖాతా నుండి తొలగించారు.',
    'इस फ़ोन को आपके खाते से हटा दिया गया है।',
  ],
  'acc.why.refused': ['Some messages need a look.', 'కొన్ని మెసేజ్‌లను చూడాలి.', 'कुछ मैसेज देखने ज़रूरी हैं।'],
  'acc.why.none': ['Saving soon.', 'త్వరలో సేవ్ అవుతాయి.', 'जल्द सेव होंगे।'],
  'acc.overflow': [
    '{n} older payments could not be kept on this phone.',
    '{n} పాత పేమెంట్‌లు ఈ ఫోన్‌లో ఉంచలేకపోయాం.',
    '{n} पुराने पेमेंट इस फ़ोन पर नहीं रखे जा सके।',
  ],

  // ---- history import (opt-in)
  'acc.histTitle': [
    'Add my last 3 months of bank messages',
    'గత 3 నెలల బ్యాంక్ మెసేజ్‌లను జోడించు',
    'पिछले 3 महीने के बैंक मैसेज जोड़ें',
  ],
  'acc.histBody': [
    "Reads your bank messages from the last 3 months and adds payments you don't have yet.",
    'గత 3 నెలల బ్యాంక్ మెసేజ్‌లు చదివి, మీకు లేని పేమెంట్‌లను జోడిస్తుంది.',
    'पिछले 3 महीने के बैंक मैसेज पढ़कर वे पेमेंट जोड़ता है जो आपके पास नहीं हैं।',
  ],
  'acc.histGo': ['Add them', 'జోడించు', 'जोड़ें'],
  'acc.histNotNow': ['Not now', 'ఇప్పుడు వద్దు', 'अभी नहीं'],
  'acc.histFound': ['{n} payments found', '{n} పేమెంట్‌లు దొరికాయి', '{n} पेमेंट मिले'],
  'acc.histNone': ['No new payments found', 'కొత్త పేమెంట్‌లు దొరకలేదు', 'कोई नया पेमेंट नहीं मिला'],
  'acc.histAllow': ['Allow bank messages first', 'ముందు బ్యాంక్ మెసేజ్‌లను అనుమతించండి', 'पहले बैंक मैसेज की अनुमति दें'],
  'acc.histDone': ['Done', 'అయింది', 'हो गया'],

  // ---- first run
  'acc.emptyHome': [
    'Your payments will appear here as they happen.',
    'మీ పేమెంట్‌లు జరిగినప్పుడు ఇక్కడ కనిపిస్తాయి.',
    'आपके पेमेंट होते ही यहाँ दिखेंगे।',
  ],
} as const satisfies Record<string, Row>;

export type UiV5AccountsKey = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<UiV5AccountsKey, string>;

export const uiV5Accounts = { en: pick(0), te: pick(1), hi: pick(2) };
