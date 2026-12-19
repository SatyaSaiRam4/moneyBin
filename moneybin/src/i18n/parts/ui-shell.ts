/**
 * UI v3 strings (white "Pearl" look): five tabs, app bar, Reports hub, Home, Settings pages,
 * "Set up tracking" wizard, welcome / sign-in. Each row is [English, Telugu, Hindi] so the three
 * languages cannot drift apart. Plain, spoken words; short sentences.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  // ---- tabs + app bar
  'tab.shopping': ['Shopping', 'షాపింగ్', 'शॉपिंग'],
  'tab.reports': ['Reports', 'రిపోర్టులు', 'रिपोर्ट'],
  'tab.maya': ['Maya', 'మాయ', 'माया'],
  'shell.openSettings': ['Open settings', 'సెట్టింగ్స్ తెరవండి', 'सेटिंग्स खोलें'],
  'shell.you': ['You', 'మీరు', 'आप'],
  'shell.search': ['Search', 'వెతకండి', 'खोजें'],

  // ---- Reports hub (temporary list until the full Reports screen replaces it)
  'shell.rep.sub': [
    'See where your money went and plan ahead.',
    'మీ డబ్బు ఎటు వెళ్లిందో చూడండి, ముందే ప్లాన్ చేయండి.',
    'देखिए पैसा कहाँ गया और आगे की योजना बनाइए।',
  ],
  'shell.rep.where': ['Where did my money go?', 'నా డబ్బు ఎటు వెళ్లింది?', 'मेरा पैसा कहाँ गया?'],
  'shell.rep.plan': ['Plan: budgets and goals', 'ప్లాన్: బడ్జెట్లు, లక్ష్యాలు', 'योजना: बजट और लक्ष्य'],
  'shell.rep.forecast': ['What is coming next', 'ముందు ఏం రాబోతోంది', 'आगे क्या आने वाला है'],
  'shell.rep.health': ['Is my record complete?', 'నా రికార్డ్ పూర్తిగా ఉందా?', 'क्या मेरा रिकॉर्ड पूरा है?'],

  // ---- Home
  'h3.got': ['Got', 'వచ్చింది', 'मिले'],
  'h3.paid': ['Paid', 'ఇచ్చింది', 'दिए'],
  'h3.left': ['Left', 'మిగిలింది', 'बचे'],
  'h3.allAccounts': ['All accounts', 'అన్ని ఖాతాలు', 'सभी खाते'],
  'h3.pickAccount': ['Show payments from', 'ఏ ఖాతా పేమెంట్లు చూపాలి', 'किस खाते के पेमेंट दिखाएँ'],
  'h3.prevMonth': ['Earlier month', 'ముందు నెల', 'पिछला महीना'],
  'h3.nextMonth': ['Next month', 'తర్వాత నెల', 'अगला महीना'],
  'h3.summaryA11y': [
    'This month: got {got}, paid {paid}, left {left}',
    'ఈ నెల: వచ్చింది {got}, ఇచ్చింది {paid}, మిగిలింది {left}',
    'इस महीने: मिले {got}, दिए {paid}, बचे {left}',
  ],
  'h3.act.add': ['Add payment', 'పేమెంట్ చేర్చండి', 'पेमेंट जोड़ें'],
  'h3.act.shop': ['Scan & shop', 'స్కాన్ & షాప్', 'स्कैन और खरीदें'],
  'h3.act.owes': ['Who owes', 'ఎవరు ఇవ్వాలి', 'किसको देना है'],
  'h3.act.maya': ['Ask Maya', 'మాయను అడగండి', 'माया से पूछें'],
  'h3.answer.one': [
    '1 payment needs your answer',
    '1 పేమెంట్‌కు మీ జవాబు కావాలి',
    '1 पेमेंट में आपका जवाब चाहिए',
  ],
  'h3.answer.other': [
    '{n} payments need your answer',
    '{n} పేమెంట్లకు మీ జవాబు కావాలి',
    '{n} पेमेंट में आपका जवाब चाहिए',
  ],
  'h3.answer.btn': ['Answer now', 'ఇప్పుడు జవాబు ఇవ్వండి', 'अभी जवाब दें'],
  'h3.fab': ['Add payment', 'పేమెంట్ చేర్చండి', 'पेमेंट जोड़ें'],
  'h3.noneThisMonth': [
    'No payments in this month yet.',
    'ఈ నెలలో ఇంకా పేమెంట్లు లేవు.',
    'इस महीने अभी कोई पेमेंट नहीं।',
  ],
  'h3.accountNote': [
    'Showing only this account. Payments with no account are not counted.',
    'ఈ ఖాతా మాత్రమే చూపిస్తున్నాము. ఖాతా లేని పేమెంట్లు లెక్కలోకి రావు.',
    'सिर्फ़ यही खाता दिख रहा है। बिना खाते वाले पेमेंट गिने नहीं जाते।',
  ],

  // ---- Set up tracking (wizard)
  'setup.title': ['Set up tracking', 'ట్రాకింగ్ సెటప్', 'ट्रैकिंग सेटअप'],
  'setup.sub': [
    'Turn on 4 things once. Then MoneyTrack notes your payments for you.',
    'ఒక్కసారి 4 విషయాలు ఆన్ చేయండి. తర్వాత MoneyTrack మీ పేమెంట్లను తానే రాస్తుంది.',
    'एक बार 4 चीज़ें चालू करें। फिर MoneyTrack आपके पेमेंट खुद लिख लेगा।',
  ],
  'setup.why1': [
    'MoneyTrack reads bank messages and payment alerts on your phone to note your payments for you.',
    'MoneyTrack మీ ఫోన్‌లోని బ్యాంక్ మెసేజ్‌లు, పేమెంట్ అలర్ట్‌లు చదివి మీ పేమెంట్లను రాస్తుంది.',
    'MoneyTrack आपके फ़ोन के बैंक मैसेज और पेमेंट अलर्ट पढ़कर आपके पेमेंट लिख लेता है।',
  ],
  'setup.why2': [
    'It never reads personal chats or OTP codes. Your messages stay safe.',
    'పర్సనల్ చాట్‌లు, OTP కోడ్‌లు అస్సలు చదవదు. మీ మెసేజ్‌లు సురక్షితం.',
    'यह निजी चैट या OTP कभी नहीं पढ़ता। आपके मैसेज सुरक्षित रहते हैं।',
  ],
  'setup.btn': ['Turn everything on', 'అన్నీ ఆన్ చేయండి', 'सब कुछ चालू करें'],
  'setup.btnLeft': ['Turn on what is left', 'మిగిలినవి ఆన్ చేయండి', 'जो बचा है वो चालू करें'],
  'setup.btnHint': [
    'A few phone screens will open. Tap Allow on each one.',
    'కొన్ని ఫోన్ స్క్రీన్లు తెరుచుకుంటాయి. ప్రతిదానిలో Allow నొక్కండి.',
    'फ़ोन की कुछ स्क्रीन खुलेंगी। हर एक में Allow दबाइए।',
  ],
  'setup.working': [
    'Working… follow the phone screen',
    'జరుగుతోంది… ఫోన్ స్క్రీన్ చూడండి',
    'चल रहा है… फ़ोन की स्क्रीन देखिए',
  ],
  'setup.step.alerts': ['Alerts from MoneyTrack', 'MoneyTrack అలర్ట్‌లు', 'MoneyTrack के अलर्ट'],
  'setup.step.alertsSub': [
    'So we can tell you about new payments.',
    'కొత్త పేమెంట్ల గురించి చెప్పడానికి.',
    'नए पेमेंट के बारे में बताने के लिए।',
  ],
  'setup.step.sms': ['Bank messages (SMS)', 'బ్యాంక్ మెసేజ్‌లు (SMS)', 'बैंक मैसेज (SMS)'],
  'setup.step.smsSub': [
    'To note the payments your bank texts you about.',
    'బ్యాంక్ పంపే మెసేజ్‌ల నుండి పేమెంట్లు రాయడానికి.',
    'बैंक के मैसेज से पेमेंट लिखने के लिए।',
  ],
  'setup.step.access': ['Payment alerts from apps', 'యాప్‌ల పేమెంట్ అలర్ట్‌లు', 'ऐप के पेमेंट अलर्ट'],
  'setup.step.accessSub': [
    'GPay, PhonePe, Paytm and bank apps.',
    'GPay, PhonePe, Paytm, బ్యాంక్ యాప్‌లు.',
    'GPay, PhonePe, Paytm और बैंक ऐप।',
  ],
  'setup.step.battery': ['Keep MoneyTrack running', 'MoneyTrack ఆగిపోకుండా ఉంచండి', 'MoneyTrack को चलते रहने दें'],
  'setup.step.batterySub': [
    'So the phone does not switch it off in the background.',
    'ఫోన్ బ్యాక్‌గ్రౌండ్‌లో దాన్ని ఆపకుండా ఉండడానికి.',
    'ताकि फ़ोन इसे बैकग्राउंड में बंद न करे।',
  ],
  'setup.isOn': ['On', 'ఆన్', 'चालू'],
  'setup.notYet': ['Not yet', 'ఇంకా లేదు', 'अभी नहीं'],
  'setup.waiting': ['Waiting for you…', 'మీ కోసం ఎదురుచూస్తోంది…', 'आपका इंतज़ार…'],
  'setup.turnOn': ['Turn on', 'ఆన్ చేయండి', 'चालू करें'],
  'setup.allOn': ['All on', 'అన్నీ ఆన్‌లో ఉన్నాయి', 'सब चालू है'],
  'setup.allOnSub': [
    'MoneyTrack is noting your payments for you.',
    'MoneyTrack మీ పేమెంట్లను రాస్తోంది.',
    'MoneyTrack आपके पेमेंट लिख रहा है।',
  ],
  'setup.needs': ['Needs setup', 'సెటప్ కావాలి', 'सेटअप चाहिए'],
  'setup.restrictedTitle': [
    'Phone says “Restricted setting”?',
    'ఫోన్ “Restricted setting” అంటోందా?',
    'फ़ोन “Restricted setting” बोल रहा है?',
  ],
  'setup.restrictedBody': [
    'This happens when an app is not installed from the Play Store. Open App info, tap the ⋮ menu, choose “Allow restricted settings”, then come back and try again.',
    'Play Store నుండి కాకుండా ఇన్‌స్టాల్ చేసిన యాప్‌లకు ఇలా జరుగుతుంది. యాప్ ఇన్ఫో తెరిచి, ⋮ మెనూ నొక్కి, “Allow restricted settings” ఎంచుకుని, తిరిగి వచ్చి మళ్లీ ప్రయత్నించండి.',
    'Play Store के बाहर से इंस्टॉल किए ऐप में ऐसा होता है। ऐप इन्फो खोलिए, ⋮ मेन्यू दबाइए, “Allow restricted settings” चुनिए, फिर लौटकर दोबारा कोशिश कीजिए।',
  ],
  'setup.openAppInfo': ['Open app info', 'యాప్ ఇన్ఫో తెరవండి', 'ऐप इन्फो खोलें'],
  'setup.mic': [
    'The microphone for Maya is asked the first time you talk to Maya.',
    'మాయతో మొదటిసారి మాట్లాడినప్పుడు మైక్ అడుగుతాము.',
    'माया से पहली बार बात करते समय माइक पूछा जाएगा।',
  ],
  'setup.notAndroid': [
    'Automatic tracking works on Android phones. You can still add payments by hand.',
    'ఆటోమేటిక్ ట్రాకింగ్ Android ఫోన్లలో పని చేస్తుంది. మీరు చేతితో పేమెంట్లు చేర్చవచ్చు.',
    'ऑटोमैटिक ट्रैकिंग Android फ़ोन पर चलती है। आप हाथ से पेमेंट जोड़ सकते हैं।',
  ],
  'setup.later': ['Do this later', 'తర్వాత చేస్తాను', 'बाद में करूँगा'],
  'setup.details': ['Details: is tracking working?', 'వివరాలు: ట్రాకింగ్ పని చేస్తోందా?', 'ब्योरा: क्या ट्रैकिंग चल रही है?'],
  'setup.stepA11y': ['{title}. {state}', '{title}. {state}', '{title}. {state}'],

  // ---- Settings (short list)
  'set3.sub': ['Your account and how the app works for you.', 'మీ ఖాతా, యాప్ మీకు ఎలా పని చేయాలో.', 'आपका खाता और ऐप आपके लिए कैसे चले।'],
  'set3.row.tracking': ['Set up tracking', 'ట్రాకింగ్ సెటప్', 'ट्रैकिंग सेटअप'],
  'set3.row.bank': ['Bank accounts', 'బ్యాంక్ ఖాతాలు', 'बैंक खाते'],
  'set3.row.bankSub': ['Your banks, cash and cards', 'మీ బ్యాంకులు, నగదు, కార్డులు', 'आपके बैंक, नकद और कार्ड'],
  'set3.row.signin': ['Sign-in & phones', 'సైన్-ఇన్ & ఫోన్లు', 'साइन-इन और फ़ोन'],
  'set3.row.signinSub': ['How you sign in, password, your phones', 'సైన్-ఇన్ విధానం, పాస్‌వర్డ్, ఫోన్లు', 'साइन-इन का तरीका, पासवर्ड, फ़ोन'],
  'set3.row.appearance': ['Appearance', 'రూపం', 'रूप'],
  'set3.row.appearanceSub': ['Light or dark, and language', 'లైట్ లేదా డార్క్, భాష', 'लाइट या डार्क, और भाषा'],
  'set3.row.privacy': ['Privacy & lock', 'ప్రైవసీ & లాక్', 'प्राइवेसी और लॉक'],
  'set3.row.privacySub': ['App lock, hide amounts, your data', 'యాప్ లాక్, అమౌంట్లు దాచడం, మీ డేటా', 'ऐप लॉक, रकम छुपाना, आपका डेटा'],
  'set3.row.alerts': ['Alerts', 'అలర్ట్‌లు', 'अलर्ट'],
  'set3.row.alertsSub': ['What we tell you, and when', 'మేము ఏం చెప్పాలి, ఎప్పుడు', 'हम क्या बताएँ, और कब'],
  'set3.row.help': ['Help & feedback', 'సహాయం & అభిప్రాయం', 'मदद और सुझाव'],
  'set3.row.helpSub': ['Questions, missing payment, feedback', 'ప్రశ్నలు, రాని పేమెంట్, అభిప్రాయం', 'सवाल, छूटा पेमेंट, सुझाव'],
  'set3.more': ['More', 'ఇంకా', 'और'],
  'set3.openProfile': ['Open my profile', 'నా ప్రొఫైల్ తెరవండి', 'मेरी प्रोफ़ाइल खोलें'],
  'set3.light': ['☀️ Light', '☀️ లైట్', '☀️ लाइट'],
  'set3.dark': ['🌙 Dark', '🌙 డార్క్', '🌙 डार्क'],
  'set3.system': ['📱 Match phone', '📱 ఫోన్‌లాగే', '📱 फ़ोन जैसा'],
  'set3.look': ['How the app looks', 'యాప్ ఎలా కనిపించాలి', 'ऐप कैसा दिखे'],
  'set3.password': ['Name and password', 'పేరు, పాస్‌వర్డ్', 'नाम और पासवर्ड'],
  'set3.sec.lock': ['Lock and amounts', 'లాక్, అమౌంట్లు', 'लॉक और रकम'],
  'set3.sec.ai': ['Maya and your data', 'మాయ, మీ డేటా', 'माया और आपका डेटा'],
  'set3.sec.danger': ['Leave', 'వెళ్లిపోవడం', 'छोड़ना'],
  'set3.alerts.phone': ['Alerts on this phone', 'ఈ ఫోన్‌లో అలర్ట్‌లు', 'इस फ़ोन के अलर्ट'],
  'set3.alerts.quietTimes': ['Quiet from {from} to {to}', '{from} నుండి {to} వరకు నిశ్శబ్దం', '{from} से {to} तक शांत'],
  'set3.alerts.types': ['Kinds of alerts', 'అలర్ట్‌ల రకాలు', 'अलर्ट के प्रकार'],
  'set3.alerts.typesSub': ['Choose which alerts you get', 'ఏ అలర్ట్‌లు కావాలో ఎంచుకోండి', 'कौन से अलर्ट चाहिए चुनें'],
  'set3.alerts.all': ['All alert settings', 'అన్ని అలర్ట్ సెట్టింగ్‌లు', 'सारी अलर्ट सेटिंग'],
  'set3.bank.more': ['More money settings', 'ఇంకా డబ్బు సెట్టింగ్‌లు', 'पैसे की और सेटिंग'],
  'set3.help.about': ['About this app', 'ఈ యాప్ గురించి', 'इस ऐप के बारे में'],
  'set3.demoName': ['Sample data', 'నమూనా డేటా', 'नमूना डेटा'],

  // ---- Welcome and sign-in
  'welcome3.title': ['MoneyTrack', 'MoneyTrack', 'MoneyTrack'],
  'welcome3.p1': ['Your payments are noted for you.', 'మీ పేమెంట్లు తానే రాస్తుంది.', 'आपके पेमेंट अपने आप लिखे जाते हैं।'],
  'welcome3.p2': ['See who owes you and whom you owe.', 'ఎవరు మీకు ఇవ్వాలో, మీరు ఎవరికి ఇవ్వాలో చూడండి.', 'देखिए किसने आपको देना है और आपने किसको।'],
  'welcome3.p3': ['Private. Your messages stay on your phone.', 'ప్రైవేట్. మీ మెసేజ్‌లు మీ ఫోన్‌లోనే ఉంటాయి.', 'निजी। आपके मैसेज आपके फ़ोन में रहते हैं।'],
  'welcome3.cta': ['Get started', 'ప్రారంభించండి', 'शुरू करें'],
  'login3.demo': ['Try with sample data', 'నమూనా డేటాతో చూడండి', 'नमूना डेटा के साथ देखें'],
} as const satisfies Record<string, Row>;

export type UiShellKey = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<UiShellKey, string>;

export const uiShell = { en: pick(0), te: pick(1), hi: pick(2) };
