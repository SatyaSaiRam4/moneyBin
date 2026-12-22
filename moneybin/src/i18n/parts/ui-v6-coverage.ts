/**
 * Bank Tracking Coverage: "Banks you use", the Tracking coverage card and its notes. Each row is
 * [English, Telugu, Hindi]. Plain words. A bank's limit only says when it is expected to send an SMS: the
 * wording never promises delivery and never calls an upcoming rule "active". Registered LAST in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'cov2.out': ['Out', 'వెళ్ళేవి', 'जाने वाले'],
  'cov2.in': ['In', 'వచ్చేవి', 'आने वाले'],
  'cov2.above': ['above {amt}', '{amt} పైన', '{amt} से ऊपर'],
  'cov2.manual': [
    'No SMS? Add it yourself',
    'SMS రాలేదా? మీరే జోడించండి',
    'SMS नहीं आया? खुद जोड़ें',
  ],
  'cov2.missTitle': ['Missed a payment?', 'పేమెంట్ మిస్ అయిందా?', 'पेमेंट छूट गया?'],
  'cov2.missSub': [
    "If your bank doesn't send an SMS, add the payment by hand.",
    'బ్యాంక్ SMS పంపకపోతే, పేమెంట్‌ను మీరే జోడించండి.',
    'अगर बैंक SMS नहीं भेजता, तो पेमेंट खुद जोड़ें।',
  ],
  'cov2.add': ['Add payment', 'పేమెంట్ జోడించు', 'पेमेंट जोड़ें'],
  'cov.title': ['Banks you use', 'మీరు వాడే బ్యాంకులు', 'आप जो बैंक इस्तेमाल करते हैं'],
  'cov.sub': [
    'Pick your banks to see when they send SMS alerts.',
    'బ్యాంక్ SMS అలర్ట్ ఎప్పుడు పంపుతుందో చూడటానికి మీ బ్యాంకులను ఎంచుకోండి.',
    'बैंक SMS अलर्ट कब भेजता है, यह देखने के लिए अपने बैंक चुनें।',
  ],
  'cov.search': ['Search bank name or short name', 'బ్యాంక్ పేరు వెతకండి', 'बैंक का नाम खोजें'],
  'cov.skip': ['Skip', 'తర్వాత', 'छोड़ें'],
  'cov.save': ['Save', 'సేవ్', 'सेव'],
  'cov.continue': ['Continue', 'కొనసాగించు', 'आगे बढ़ें'],
  'cov.selected': ['{n} chosen', '{n} ఎంచుకున్నవి', '{n} चुने गए'],
  'cov.noMatch': ['No bank found', 'బ్యాంక్ దొరకలేదు', 'बैंक नहीं मिला'],
  'cov.out': ['Out: above {amt}', 'వెళ్ళేవి: {amt} పైన', 'जाने वाले: {amt} से ऊपर'],
  'cov.in': ['In: above {amt}', 'వచ్చేవి: {amt} పైన', 'आने वाले: {amt} से ऊपर'],
  'cov.from': ['From {date}', '{date} నుండి', '{date} से'],
  'cov.since': ['Since {date}', '{date} నుండి', '{date} से'],
  'cov.dateUnknown': ['Start date not confirmed', 'ప్రారంభ తేదీ నిర్ధారణ కాలేదు', 'शुरू होने की तारीख़ पक्की नहीं'],
  'cov.badge.verified': ['Verified', 'ధృవీకరించబడింది', 'सत्यापित'],
  'cov.badge.rbi': ['RBI rule', 'RBI నియమం', 'RBI नियम'],
  'cov.badge.unconfirmed': ['Not confirmed', 'నిర్ధారణ కాలేదు', 'पक्का नहीं'],
  'cov.rbiNote': [
    'RBI rule (not bank-specific)',
    'RBI నియమం (బ్యాంక్‌కు ప్రత్యేకం కాదు)',
    'RBI नियम (बैंक का अपना नहीं)',
  ],
  'cov.rbiExplain': [
    'The RBI rule: from 1 Jan 2027 banks must send an SMS above ₹500. At or below that it depends on the bank.',
    'RBI నియమం: 2027 జనవరి 1 నుండి ₹500 పైన బ్యాంకులు SMS పంపాలి. అంతకంటే తక్కువకు బ్యాంక్ ఇష్టం.',
    'RBI नियम: 1 जनवरी 2027 से ₹500 से ऊपर बैंक को SMS भेजना होगा। इससे कम पर यह बैंक पर निर्भर है।',
  ],
  'cov.only': ['{p} only', 'కేవలం {p}', 'सिर्फ़ {p}'],
  'cov.prod.debit': ['Debit', 'డెబిట్', 'डेबिट'],
  'cov.prod.credit': ['Credit', 'క్రెడిట్', 'क्रेडिट'],
  'cov.prod.upi': ['UPI', 'UPI', 'UPI'],
  'cov.prod.card': ['Card', 'కార్డ్', 'कार्ड'],
  'cov.prodLine': ['{p}: above {amt}', '{p}: {amt} పైన', '{p}: {amt} से ऊपर'],
  'cov.small': [
    'Smaller payments may still be captured from PhonePe, Google Pay, Paytm or email alerts.',
    'చిన్న చెల్లింపులు PhonePe, Google Pay, Paytm లేదా ఈమెయిల్ అలర్ట్‌ల నుండి కూడా రావచ్చు.',
    'छोटे भुगतान PhonePe, Google Pay, Paytm या ईमेल अलर्ट से भी पकड़े जा सकते हैं।',
  ],
  'cov.honest': [
    'Tracking reads alerts that arrive on this phone. It cannot read your whole mailbox or catch every payment.',
    'ట్రాకింగ్ ఈ ఫోన్‌కు వచ్చే అలర్ట్‌లను చదువుతుంది. మీ మొత్తం మెయిల్‌బాక్స్‌ను చదవలేదు, ప్రతి చెల్లింపునూ పట్టుకోలేదు.',
    'ट्रैकिंग इस फ़ोन पर आने वाले अलर्ट पढ़ती है। यह पूरा मेलबॉक्स नहीं पढ़ सकती और हर भुगतान नहीं पकड़ सकती।',
  ],
  'cov.saveLater': [
    'Saved on this phone. It will go online when you are connected.',
    'ఈ ఫోన్‌లో సేవ్ అయింది. ఇంటర్నెట్ వచ్చాక పంపుతాము.',
    'इस फ़ोन में सेव हुआ। इंटरनेट आने पर भेज देंगे।',
  ],
  'cov.offlineCopy': ['Showing the saved list', 'సేవ్ చేసిన జాబితా చూపిస్తున్నాం', 'सेव की हुई सूची दिख रही है'],
  // dashboard
  'cov.dash': ['Tracking coverage', 'ట్రాకింగ్ కవరేజ్', 'ट्रैकिंग कवरेज'],
  'cov.src.sms': ['Bank SMS', 'బ్యాంక్ SMS', 'बैंक SMS'],
  'cov.src.payments': ['Payment apps', 'పేమెంట్ యాప్‌లు', 'पेमेंट ऐप'],
  'cov.src.email': ['Email alerts', 'ఈమెయిల్ అలర్ట్‌లు', 'ईमेल अलर्ट'],
  'cov.on': ['On', 'ఆన్', 'चालू'],
  'cov.off': ['Off', 'ఆఫ్', 'बंद'],
  'cov.turnOn': ['Turn on', 'ఆన్ చేయి', 'चालू करें'],
  'cov.needsAllow': ['Not allowed', 'అనుమతి లేదు', 'अनुमति नहीं'],
  'cov.lastPayment': ['Last payment saved', 'చివరి పేమెంట్ సేవ్ అయింది', 'आखिरी पेमेंट सेव हुआ'],
  'cov.lastSync': ['Last sync', 'చివరి సింక్', 'आखिरी सिंक'],
  'cov.none': ['None yet', 'ఇంకా లేదు', 'अभी नहीं'],
  'cov.banks': ['Banks', 'బ్యాంకులు', 'बैंक'],
  'cov.banksNone': ['None chosen', 'ఏదీ ఎంచుకోలేదు', 'कोई नहीं चुना'],
  'cov.banksN': ['{n} chosen', '{n} ఎంచుకున్నవి', '{n} चुने'],
  'cov.limits': ['Alert limits', 'అలర్ట్ పరిమితులు', 'अलर्ट सीमाएँ'],
  'cov.smallIn': ['Smallest seen · in', 'చిన్నది · వచ్చినవి', 'सबसे छोटा · आया'],
  'cov.smallOut': ['Smallest seen · out', 'చిన్నది · వెళ్ళినవి', 'सबसे छोटा · गया'],
  'cov.smallNote': [
    'Smallest seen is only what was captured so far. It is not a bank limit.',
    'చిన్నది అంటే ఇప్పటివరకు పట్టుకున్నది మాత్రమే. ఇది బ్యాంక్ పరిమితి కాదు.',
    'सबसे छोटा यानी अब तक पकड़ा गया। यह बैंक की सीमा नहीं है।',
  ],
  'cov.change': ['Change', 'మార్చు', 'बदलें'],
} as const satisfies Record<string, Row>;

export type UiV6CoverageKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6CoverageKey, string> {
  const out = {} as Record<UiV6CoverageKey, string>;
  (Object.keys(ROWS) as UiV6CoverageKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Coverage = { en: col(0), te: col(1), hi: col(2) };
