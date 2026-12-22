/**
 * Multi-source capture: "Email alerts" switch + guide, shared receipts, source names, the review-item alert.
 * Each row is [English, Telugu, Hindi]; the parity tests check {placeholders}.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'cap6.email.row': ['Email alerts', 'ఈమెయిల్ అలర్ట్‌లు', 'ईमेल अलर्ट'],
  'cap6.email.title': ['Email alerts', 'ఈమెయిల్ అలర్ట్‌లు', 'ईमेल अलर्ट'],
  'cap6.email.switch': ['Read bank email alerts', 'బ్యాంక్ ఈమెయిల్ అలర్ట్‌లు చదువు', 'बैंक ईमेल अलर्ट पढ़ें'],
  'cap6.email.intro': [
    'Banks also email you about payments. When your mail app shows such an email as a notification, Money Bin notes the payment. This is on by default, and your mail app\'s bank alerts are read too. You can switch it off any time here.',
    'బ్యాంకులు చెల్లింపుల గురించి ఈమెయిల్ కూడా పంపుతాయి. మీ మెయిల్ యాప్ అలాంటి ఈమెయిల్‌ను నోటిఫికేషన్‌గా చూపినప్పుడు Money Bin ఆ చెల్లింపును నమోదు చేస్తుంది. ఇది మొదటి నుంచే ఆన్‌లో ఉంటుంది, మీ మెయిల్ యాప్‌లోని బ్యాంక్ అలర్ట్‌లు కూడా చదువుతాం. ఎప్పుడైనా ఇక్కడ ఆఫ్ చేయవచ్చు.',
    'बैंक भुगतान के बारे में ईमेल भी भेजते हैं। जब आपका मेल ऐप ऐसा ईमेल नोटिफ़िकेशन में दिखाए, Money Bin भुगतान दर्ज करता है। यह पहले से चालू है, और आपके मेल ऐप के बैंक अलर्ट भी पढ़े जाते हैं। आप इसे यहाँ कभी भी बंद कर सकते हैं।',
  ],
  'cap6.email.privacy': [
    'Only emails from banks that look like a payment alert are used. Other emails are ignored at once. Email text is never saved or sent: only the amount, bank and reference.',
    'చెల్లింపు అలర్ట్‌లా కనిపించే బ్యాంక్ ఈమెయిల్‌లు మాత్రమే వాడతాం. ఇతర ఈమెయిల్‌లు వెంటనే వదిలేస్తాం. ఈమెయిల్ పాఠ్యం సేవ్ చేయం, పంపం: మొత్తం, బ్యాంక్, రిఫరెన్స్ మాత్రమే.',
    'सिर्फ़ बैंक के वे ईमेल लिए जाते हैं जो भुगतान अलर्ट जैसे दिखें। बाकी ईमेल तुरंत छोड़ दिए जाते हैं। ईमेल का टेक्स्ट न सेव होता है न भेजा जाता: सिर्फ़ रकम, बैंक और रेफ़रेंस।',
  ],
  'cap6.email.limit': [
    'On by default; turn it off any time. This reads notifications only, not your mailbox. It cannot catch every payment: your mail app must show the email as a notification, and some phones shorten them.',
    'మొదటి నుంచే ఆన్‌లో ఉంటుంది, ఎప్పుడైనా ఆఫ్ చేయవచ్చు. ఇది నోటిఫికేషన్‌లను మాత్రమే చదువుతుంది, మీ మెయిల్‌బాక్స్‌ను కాదు. ప్రతి చెల్లింపును పట్టుకోలేదు: మీ మెయిల్ యాప్ ఆ ఈమెయిల్‌ను నోటిఫికేషన్‌గా చూపాలి, కొన్ని ఫోన్లు వాటిని కుదిస్తాయి.',
    'पहले से चालू है, कभी भी बंद कर सकते हैं। यह सिर्फ़ नोटिफ़िकेशन पढ़ता है, आपका मेलबॉक्स नहीं। हर भुगतान पकड़ना संभव नहीं: मेल ऐप को ईमेल नोटिफ़िकेशन में दिखाना होगा, और कुछ फ़ोन उन्हें छोटा कर देते हैं।',
  ],
  'cap6.email.needAccess': [
    'Turn on notification access first',
    'ముందుగా నోటిఫికేషన్ యాక్సెస్ ఆన్ చేయండి',
    'पहले नोटिफ़िकेशन एक्सेस चालू करें',
  ],
  'cap6.email.openAccess': ['Open phone settings', 'ఫోన్ సెట్టింగ్స్ తెరవండి', 'फ़ोन सेटिंग खोलें'],
  'cap6.email.last': ['Last email payment', 'చివరి ఈమెయిల్ చెల్లింపు', 'आखिरी ईमेल भुगतान'],
  'cap6.email.never': ['None yet', 'ఇంకా లేదు', 'अभी तक नहीं'],
  'cap6.email.saved': ['Saved', 'సేవ్ అయింది', 'सेव हो गया'],
  'cap6.email.guide': ['How to set it up', 'ఎలా సెట్ చేయాలి', 'कैसे सेट करें'],

  'cap6.guide.title': ['Set up email alerts', 'ఈమెయిల్ అలర్ట్‌లు సెట్ చేయండి', 'ईमेल अलर्ट सेट करें'],
  'cap6.guide.gmail': ['Gmail', 'Gmail', 'Gmail'],
  'cap6.guide.gmail1': [
    'Open Gmail > menu > Settings > your account > Notifications > choose "All" or "High priority only".',
    'Gmail తెరవండి > మెనూ > సెట్టింగ్స్ > మీ ఖాతా > నోటిఫికేషన్‌లు > "All" లేదా "High priority only" ఎంచుకోండి.',
    'Gmail खोलें > मेन्यू > सेटिंग > अपना खाता > नोटिफ़िकेशन > "All" या "High priority only" चुनें।',
  ],
  'cap6.guide.gmail2': [
    'On a computer, open Gmail > Settings > Filters > Create a filter. In "From" put your bank\'s email address (for example alerts@yourbank.com).',
    'కంప్యూటర్‌లో Gmail > సెట్టింగ్స్ > Filters > Create a filter తెరవండి. "From"లో మీ బ్యాంక్ ఈమెయిల్ చిరునామా ఉంచండి (ఉదా. alerts@yourbank.com).',
    'कंप्यूटर पर Gmail > सेटिंग > Filters > Create a filter खोलें। "From" में अपने बैंक का ईमेल पता डालें (जैसे alerts@yourbank.com)।',
  ],
  'cap6.guide.gmail3': [
    'Tick "Apply the label" (make a label such as Bank) and "Never send it to Spam". Then in Gmail on the phone: menu > Settings > your account > Manage labels > Bank > Label notifications on.',
    '"Apply the label" (ఉదా. Bank లేబుల్) మరియు "Never send it to Spam" టిక్ చేయండి. తర్వాత ఫోన్‌లో Gmail: మెనూ > సెట్టింగ్స్ > మీ ఖాతా > Manage labels > Bank > Label notifications ఆన్.',
    '"Apply the label" (जैसे Bank लेबल) और "Never send it to Spam" चुनें। फिर फ़ोन के Gmail में: मेन्यू > सेटिंग > अपना खाता > Manage labels > Bank > Label notifications चालू।',
  ],
  'cap6.guide.outlook': ['Outlook', 'Outlook', 'Outlook'],
  'cap6.guide.outlook1': [
    'Open Outlook > Settings > your account > Notifications > turn on notifications for Focused Inbox (or All mail).',
    'Outlook తెరవండి > సెట్టింగ్స్ > మీ ఖాతా > Notifications > Focused Inbox (లేదా All mail) కోసం నోటిఫికేషన్‌లు ఆన్ చేయండి.',
    'Outlook खोलें > सेटिंग > अपना खाता > Notifications > Focused Inbox (या All mail) के लिए नोटिफ़िकेशन चालू करें।',
  ],
  'cap6.guide.outlook2': [
    'Add a rule: Settings > your account > Rules (on outlook.com) > "From" your bank > Move to Inbox and mark as important, so it shows a notification.',
    'రూల్ జోడించండి: సెట్టింగ్స్ > మీ ఖాతా > Rules (outlook.comలో) > "From" మీ బ్యాంక్ > Inbox కి మార్చి important గా గుర్తించండి, అప్పుడు నోటిఫికేషన్ వస్తుంది.',
    'नियम जोड़ें: सेटिंग > अपना खाता > Rules (outlook.com पर) > "From" अपना बैंक > Inbox में रखें और important चिह्नित करें, ताकि नोटिफ़िकेशन आए।',
  ],
  'cap6.guide.other': [
    'Other mail apps (Yahoo, Samsung, Proton…): turn notifications on for the account that gets your bank emails.',
    'ఇతర మెయిల్ యాప్‌లు (Yahoo, Samsung, Proton…): మీ బ్యాంక్ ఈమెయిల్‌లు వచ్చే ఖాతాకు నోటిఫికేషన్‌లు ఆన్ చేయండి.',
    'अन्य मेल ऐप (Yahoo, Samsung, Proton…): जिस खाते में बैंक के ईमेल आते हैं उसके नोटिफ़िकेशन चालू करें।',
  ],
  'cap6.guide.honest': [
    'Not every payment will be caught. If one is missing, tell Maya or add it yourself.',
    'ప్రతి చెల్లింపు పట్టుబడదు. ఒకటి తప్పితే Mayaకి చెప్పండి లేదా మీరే జోడించండి.',
    'हर भुगतान पकड़ में नहीं आएगा। कोई छूटे तो Maya को बताएँ या खुद जोड़ें।',
  ],

  // source names (payment detail > "Seen in")
  'ui.source.email': ['Bank email', 'బ్యాంక్ ఈమెయిల్', 'बैंक ईमेल'],
  'ui.source.receipt': ['Shared receipt', 'షేర్ చేసిన రసీదు', 'शेयर की रसीद'],

  // the alert for an email that was about a payment but showed no amount
  'notif.email_review.title': [
    'A bank email needs a look',
    'ఒక బ్యాంక్ ఈమెయిల్‌ను చూడాలి',
    'एक बैंक ईमेल देखना है',
  ],
  'notif.email_review.body': [
    'A bank email mentioned a payment but not the amount. Check your email, or tell Maya the amount.',
    'ఒక బ్యాంక్ ఈమెయిల్ చెల్లింపు గురించి చెప్పింది కానీ మొత్తం లేదు. మీ ఈమెయిల్ చూడండి, లేదా మొత్తాన్ని Mayaకి చెప్పండి.',
    'एक बैंक ईमेल में भुगतान का ज़िक्र था पर रकम नहीं थी। अपना ईमेल देखें, या रकम Maya को बताएँ।',
  ],
} as const satisfies Record<string, Row>;

export type UiV6CaptureKey = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<UiV6CaptureKey, string>;

export const uiV6Capture = { en: pick(0), te: pick(1), hi: pick(2) };
