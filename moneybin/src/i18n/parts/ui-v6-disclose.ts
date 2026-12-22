/** Prominent disclosure sheets shown right before the SMS dialog and the Notification-access page. [en, te, hi] */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'dc.sms.title': ['Read bank SMS?', 'బ్యాంక్ SMS చదవాలా?', 'बैंक SMS पढ़ें?'],
  'dc.sms.body1': [
    'Money Bin reads SMS from banks and payment services to record your payments by itself. Messages from people and OTPs are never read.',
    'మీ పేమెంట్‌లను ఆటోమేటిక్‌గా నమోదు చేయడానికి Money Bin బ్యాంకులు, పేమెంట్ సేవల SMS మాత్రమే చదువుతుంది. వ్యక్తుల మెసేజ్‌లు, OTPలు ఎప్పుడూ చదవదు.',
    'आपके पेमेंट अपने आप दर्ज करने के लिए Money Bin सिर्फ़ बैंक और पेमेंट सेवाओं के SMS पढ़ता है। लोगों के मैसेज और OTP कभी नहीं पढ़े जाते।',
  ],
  'dc.sms.body2': [
    'The message is read on this phone. Only the payment details (amount, paid or received, date, name, UPI ID, bank, last 4 digits and reference) are saved to your Money Bin account on our server. The message text is never uploaded.',
    'మెసేజ్ ఈ ఫోన్‌లోనే చదవబడుతుంది. పేమెంట్ వివరాలు మాత్రమే (మొత్తం, ఇచ్చారా/వచ్చిందా, తేదీ, పేరు, UPI ID, బ్యాంక్, చివరి 4 అంకెలు, రిఫరెన్స్) మా సర్వర్‌లోని మీ Money Bin ఖాతాలో సేవ్ అవుతాయి. మెసేజ్ టెక్స్ట్ ఎప్పుడూ అప్‌లోడ్ కాదు.',
    'मैसेज इसी फ़ोन पर पढ़ा जाता है। सिर्फ़ पेमेंट की जानकारी (रकम, दिया या मिला, तारीख़, नाम, UPI ID, बैंक, आख़िरी 4 अंक और रेफ़रेंस) हमारे सर्वर पर आपके Money Bin खाते में सेव होती है। मैसेज का टेक्स्ट कभी अपलोड नहीं होता।',
  ],
  'dc.sms.allow': ['Allow SMS access', 'SMS అనుమతించు', 'SMS की अनुमति दें'],
  'dc.access.title': [
    'Read payment alerts?',
    'పేమెంట్ అలర్ట్‌లు చదవాలా?',
    'पेमेंट अलर्ट पढ़ें?',
  ],
  'dc.access.body1': [
    'Money Bin reads notifications from UPI, bank and wallet apps (like PhonePe, Google Pay, Paytm, BHIM) and bank alert emails in your email app, to record payments. Other notifications are ignored.',
    'పేమెంట్‌లు నమోదు చేయడానికి Money Bin UPI, బ్యాంక్, వాలెట్ యాప్‌ల (PhonePe, Google Pay, Paytm, BHIM వంటివి) నోటిఫికేషన్‌లు, మీ ఈమెయిల్ యాప్‌లోని బ్యాంక్ అలర్ట్ ఈమెయిల్‌లు చదువుతుంది. ఇతర నోటిఫికేషన్‌లను పట్టించుకోదు.',
    'पेमेंट दर्ज करने के लिए Money Bin UPI, बैंक और वॉलेट ऐप (जैसे PhonePe, Google Pay, Paytm, BHIM) की सूचनाएँ और आपके ईमेल ऐप में बैंक अलर्ट ईमेल पढ़ता है। बाक़ी सूचनाएँ अनदेखी की जाती हैं।',
  ],
  'dc.access.body2': [
    'Only the payment details are saved to your Money Bin account on our server, never the notification or email text. On the next screen, find Money Bin and switch it on. You can turn it off any time.',
    'పేమెంట్ వివరాలు మాత్రమే మా సర్వర్‌లోని మీ Money Bin ఖాతాలో సేవ్ అవుతాయి, నోటిఫికేషన్ లేదా ఈమెయిల్ టెక్స్ట్ ఎప్పుడూ కాదు. తర్వాతి స్క్రీన్‌లో Money Bin ని వెతికి ఆన్ చేయండి. ఎప్పుడైనా ఆపివేయవచ్చు.',
    'सिर्फ़ पेमेंट की जानकारी हमारे सर्वर पर आपके Money Bin खाते में सेव होती है, सूचना या ईमेल का टेक्स्ट कभी नहीं। अगली स्क्रीन पर Money Bin ढूँढकर चालू करें। आप इसे कभी भी बंद कर सकते हैं।',
  ],
  'dc.access.allow': ['Continue', 'కొనసాగించు', 'आगे बढ़ें'],
  'dc.later': ['Not now', 'ఇప్పుడు కాదు', 'अभी नहीं'],
  'dc.off': [
    'You can turn this off any time in Settings › Tracking.',
    'సెట్టింగ్స్ › ట్రాకింగ్‌లో ఎప్పుడైనా ఆపివేయవచ్చు.',
    'सेटिंग्स › ट्रैकिंग में इसे कभी भी बंद कर सकते हैं।',
  ],
} satisfies Record<string, Row>;

export type UiV6DiscloseKey = keyof typeof ROWS;
const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(Object.entries(ROWS).map(([k, v]) => [k, v[i]])) as Record<
    UiV6DiscloseKey,
    string
  >;
export const uiV6Disclose = { en: pick(0), te: pick(1), hi: pick(2) };
