/**
 * Reports tab strings (Savings · Where my money went · Download). Each row is [English, Telugu, Hindi]
 * so the three languages cannot drift apart; the parity test checks the {placeholders}.
 * Plain, spoken words (see DESIGN_SIMPLE.md): "Left over", "Money got", "Money spent".
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'rep.title': ['Reports', 'రిపోర్టులు', 'रिपोर्ट'],
  'rep.sub': [
    'See how much you saved and where your money went.',
    'ఎంత మిగిలిందో, డబ్బు ఎక్కడికి పోయిందో చూడండి.',
    'देखिए कितना बचा और पैसा कहाँ गया।',
  ],
  'rep.tab.save': ['Savings', 'పొదుపు', 'बचत'],
  'rep.tab.spent': ['Where my money went', 'డబ్బు ఎక్కడికి పోయింది', 'पैसा कहाँ गया'],
  'rep.tabA11y': ['Choose a report', 'రిపోర్టు ఎంచుకోండి', 'रिपोर्ट चुनिए'],
  'rep.offline': [
    'No internet. Showing what we saw last time.',
    'ఇంటర్నెట్ లేదు. చివరిసారి చూసినది చూపిస్తున్నాం.',
    'इंटरनेट नहीं है। पिछली बार जो दिखा वही दिखा रहे हैं।',
  ],

  // guides
  'rep.s.guide.1': [
    'Look at the big “Left over” number. It is money you got minus money you spent.',
    'పెద్ద “మిగిలింది” అంకె చూడండి. వచ్చిన డబ్బు నుంచి ఖర్చు తీసేస్తే వచ్చేది అదే.',
    'बड़ा “बचा” नंबर देखिए। मिला हुआ पैसा घटाकर खर्चा, वही बचा है।',
  ],
  'rep.s.guide.2': [
    'Tap the date or account button to look at other days or one bank.',
    'ఇతర రోజులు లేదా ఒక బ్యాంకు చూడాలంటే తేదీ లేదా ఖాతా బటన్ నొక్కండి.',
    'दूसरे दिन या एक बैंक देखने के लिए तारीख या खाते का बटन दबाइए।',
  ],
  'rep.s.guide.3': [
    'Make a savings goal and tap “Add money” each time you put money aside.',
    'పొదుపు లక్ష్యం పెట్టి, డబ్బు పక్కన పెట్టిన ప్రతిసారి “డబ్బు జోడించండి” నొక్కండి.',
    'बचत का लक्ष्य बनाइए और हर बार पैसा अलग रखने पर “पैसा जोड़ें” दबाइए।',
  ],
  'rep.w.guide.1': [
    'Pick a month with ‹ Earlier and Later ›.',
    '‹ ముందు, తర్వాత › తో నెల ఎంచుకోండి.',
    '‹ पहले और बाद › से महीना चुनिए।',
  ],
  'rep.w.guide.2': [
    'Choose how to see it: by type, person, bank or app.',
    'ఎలా చూడాలో ఎంచుకోండి: రకం, వ్యక్తి, బ్యాంకు లేదా యాప్.',
    'कैसे देखना है चुनिए: किस्म, व्यक्ति, बैंक या ऐप।',
  ],
  'rep.w.guide.3': [
    'Tap a line to see those payments. Set a spending limit at the bottom.',
    'ఆ పేమెంట్లు చూడాలంటే ఒక లైన్ నొక్కండి. కింద ఖర్చు పరిమితి పెట్టుకోండి.',
    'वो पेमेंट देखने के लिए लाइन दबाइए। नीचे खर्च की सीमा तय कीजिए।',
  ],

  // filters
  'rep.f.date': ['Dates', 'తేదీలు', 'तारीख'],
  'rep.f.dateA11y': ['Dates: {label}. Tap to change', 'తేదీలు: {label}. మార్చడానికి నొక్కండి', 'तारीख: {label}। बदलने के लिए दबाइए'],
  'rep.f.account': ['Account', 'ఖాతా', 'खाता'],
  'rep.f.accountA11y': ['Account: {label}. Tap to change', 'ఖాతా: {label}. మార్చడానికి నొక్కండి', 'खाता: {label}। बदलने के लिए दबाइए'],
  'rep.d.today': ['Today', 'ఈ రోజు', 'आज'],
  'rep.d.yesterday': ['Yesterday', 'నిన్న', 'कल'],
  'rep.d.week': ['This week', 'ఈ వారం', 'इस हफ़्ते'],
  'rep.d.month': ['This month', 'ఈ నెల', 'इस महीने'],
  'rep.d.lastMonth': ['Last month', 'గత నెల', 'पिछला महीना'],
  'rep.d.last3': ['Last 3 months', 'గత 3 నెలలు', 'पिछले 3 महीने'],
  'rep.d.last6': ['Last 6 months', 'గత 6 నెలలు', 'पिछले 6 महीने'],
  'rep.d.year': ['This year', 'ఈ సంవత్సరం', 'इस साल'],
  'rep.d.lastYear': ['Last year', 'గత సంవత్సరం', 'पिछला साल'],
  'rep.d.day': ['Pick a date', 'ఒక తేదీ ఎంచుకోండి', 'एक तारीख चुनिए'],
  'rep.d.custom': ['Choose from – to', 'ఎప్పటి నుంచి – ఎప్పటి వరకు', 'कब से – कब तक'],
  'rep.d.title': ['Which dates?', 'ఏ తేదీలు?', 'कौन सी तारीखें?'],
  'rep.d.from': ['From (YYYY-MM-DD)', 'ఎప్పటి నుంచి (YYYY-MM-DD)', 'कब से (YYYY-MM-DD)'],
  'rep.d.to': ['To (YYYY-MM-DD)', 'ఎప్పటి వరకు (YYYY-MM-DD)', 'कब तक (YYYY-MM-DD)'],
  'rep.d.date': ['Date (YYYY-MM-DD)', 'తేదీ (YYYY-MM-DD)', 'तारीख (YYYY-MM-DD)'],
  'rep.d.bad': ['Write the date like 2026-12-31.', 'తేదీని 2026-12-31 లాగా రాయండి.', 'तारीख 2026-12-31 जैसे लिखिए।'],
  'rep.d.use': ['Show these dates', 'ఈ తేదీలు చూపించు', 'ये तारीखें दिखाइए'],
  'rep.a.title': ['Which account?', 'ఏ ఖాతా?', 'कौन सा खाता?'],
  'rep.a.all': ['All accounts', 'అన్ని ఖాతాలు', 'सभी खाते'],
  'rep.a.cash': ['Cash', 'నగదు', 'नकद'],
  'rep.close': ['✕ Close', '✕ మూసివేయి', '✕ बंद करें'],

  // savings tab
  'rep.s.left': ['Left over', 'మిగిలింది', 'बचा'],
  'rep.s.leftSub': ['Money you got minus money you spent', 'వచ్చిన డబ్బు నుంచి ఖర్చు తీసేస్తే', 'मिला हुआ पैसा घटा खर्चा'],
  'rep.s.leftNeg': ['You spent {amount} more than you got.', 'మీకు వచ్చిన దానికంటే {amount} ఎక్కువ ఖర్చు చేశారు.', 'आपने मिले पैसे से {amount} ज़्यादा खर्च किया।'],
  'rep.s.leftA11y': ['{label}: {amount}', '{label}: {amount}', '{label}: {amount}'],
  'rep.s.got': ['Money got', 'వచ్చిన డబ్బు', 'मिला पैसा'],
  'rep.s.spent': ['Money spent', 'ఖర్చు చేసిన డబ్బు', 'खर्च किया पैसा'],
  'rep.s.pct': ['You kept {pct}% of the money you got.', 'వచ్చిన డబ్బులో {pct}% మిగుల్చుకున్నారు.', 'मिले पैसे का {pct}% आपने बचाया।'],
  'rep.s.pctNone': ['No money came in on these dates, so there is no percent yet.', 'ఈ తేదీల్లో డబ్బు రాలేదు, అందుకే శాతం లేదు.', 'इन तारीखों में पैसा नहीं आया, इसलिए प्रतिशत नहीं है।'],
  'rep.s.months': ['Money got and spent, month by month', 'నెల నెలా వచ్చిన, ఖర్చైన డబ్బు', 'महीने-दर-महीने मिला और खर्च हुआ पैसा'],
  'rep.s.monthsSub': ['The last 6 months.', 'గత 6 నెలలు.', 'पिछले 6 महीने।'],
  'rep.s.monthRow': ['{month}: got {got}, spent {spent}', '{month}: వచ్చింది {got}, ఖర్చు {spent}', '{month}: मिला {got}, खर्च {spent}'],
  'rep.s.separate': ['Do not mix these up', 'వీటిని కలపకండి', 'इन्हें मिलाइए मत'],
  'rep.s.saved': ['Saved in your goals', 'మీ లక్ష్యాల్లో దాచినది', 'आपके लक्ष्यों में जमा'],
  'rep.s.savedHint': ['Money you wrote down as saved.', 'మీరు దాచినట్లు రాసుకున్న డబ్బు.', 'जो पैसा आपने बचत में लिखा।'],
  'rep.s.expected': ['Money still to come to you', 'ఇంకా మీకు రావాల్సిన డబ్బు', 'जो पैसा अभी आना बाकी है'],
  'rep.s.expectedHint': ['People have to pay you back. It is not in “Left over”.', 'వాళ్లు మీకు తిరిగి ఇవ్వాలి. ఇది “మిగిలింది”లో లేదు.', 'लोगों को आपको लौटाना है। यह “बचा” में नहीं गिना।'],
  'rep.s.banks': ['Bank balance from the bank message', 'బ్యాంకు మెసేజ్‌లోని బ్యాలెన్స్', 'बैंक मैसेज वाला बैलेंस'],
  'rep.s.banksHint': ['Copied from your bank’s message. It is not live, so it may be old.', 'మీ బ్యాంకు మెసేజ్ నుంచి తీసుకున్నది. ఇది ఇప్పటిది కాకపోవచ్చు.', 'आपके बैंक के मैसेज से लिया है। यह लाइव नहीं है, पुराना हो सकता है।'],
  'rep.s.bankRow': ['{label}: {amount} (as reported on {date})', '{label}: {amount} ({date}న చెప్పినట్లు)', '{label}: {amount} ({date} को बताए अनुसार)'],
  'rep.s.noBanks': ['No bank message with a balance yet.', 'బ్యాలెన్స్ ఉన్న బ్యాంకు మెసేజ్ ఇంకా రాలేదు.', 'बैलेंस वाला बैंक मैसेज अभी नहीं आया।'],

  // goals
  'rep.g.title': ['Savings goals', 'పొదుపు లక్ష్యాలు', 'बचत के लक्ष्य'],
  'rep.g.done': ['{done} of {n} goals reached', '{n} లక్ష్యాల్లో {done} చేరుకున్నారు', '{n} में से {done} लक्ष्य पूरे'],
  'rep.g.none': ['No savings goal yet', 'పొదుపు లక్ష్యం ఇంకా లేదు', 'अभी कोई बचत लक्ष्य नहीं'],
  'rep.g.noneBody': ['Pick something to save for, like a phone or a trip.', 'ఫోన్ లేదా ప్రయాణం లాంటిది ఎంచుకోండి.', 'फ़ोन या सफ़र जैसा कुछ चुनिए।'],
  'rep.g.new': ['New goal', 'కొత్త లక్ష్యం', 'नया लक्ष्य'],
  'rep.g.of': ['{saved} of {target} ({pct}%)', '{target}లో {saved} ({pct}%)', '{target} में से {saved} ({pct}%)'],
  'rep.g.reached': ['✓ Goal reached', '✓ లక్ష్యం చేరారు', '✓ लक्ष्य पूरा'],
  'rep.g.add': ['Add money', 'డబ్బు జోడించండి', 'पैसा जोड़ें'],
  'rep.g.addA11y': ['Add money to {name}', '{name}కి డబ్బు జోడించండి', '{name} में पैसा जोड़ें'],
  'rep.g.change': ['Change', 'మార్చండి', 'बदलें'],
  'rep.g.changeA11y': ['Change the goal {name}', '{name} లక్ష్యాన్ని మార్చండి', 'लक्ष्य {name} बदलें'],
  'rep.g.edit': ['Change this goal', 'ఈ లక్ష్యాన్ని మార్చండి', 'यह लक्ष्य बदलें'],
  'rep.g.name': ['Name of the goal', 'లక్ష్యం పేరు', 'लक्ष्य का नाम'],
  'rep.g.target': ['How much do you want to save? (₹)', 'ఎంత పొదుపు చేయాలి? (₹)', 'कितना बचाना है? (₹)'],
  'rep.g.save': ['Save changes', 'మార్పులు సేవ్ చేయండి', 'बदलाव सेव करें'],
  'rep.g.saved': ['Goal changed', 'లక్ష్యం మార్చాం', 'लक्ष्य बदल दिया'],
  'rep.g.del': ['Delete this goal', 'ఈ లక్ష్యాన్ని తొలగించండి', 'यह लक्ष्य हटाइए'],

  // where my money went
  'rep.m.earlier': ['‹ Earlier', '‹ ముందు', '‹ पहले'],
  'rep.m.later': ['Later ›', 'తర్వాత ›', 'बाद ›'],
  'rep.m.earlierA11y': ['Go to the month before', 'ముందు నెలకు వెళ్లండి', 'पिछले महीने पर जाइए'],
  'rep.m.laterA11y': ['Go to the next month', 'తర్వాత నెలకు వెళ్లండి', 'अगले महीने पर जाइए'],
  'rep.v.category': ['By type', 'రకం వారీగా', 'किस्म के हिसाब से'],
  'rep.v.person': ['By person', 'వ్యక్తి వారీగా', 'व्यक्ति के हिसाब से'],
  'rep.v.bank': ['By bank', 'బ్యాంకు వారీగా', 'बैंक के हिसाब से'],
  'rep.v.app': ['By app', 'యాప్ వారీగా', 'ऐप के हिसाब से'],
  'rep.w.total': ['You spent', 'మీరు ఖర్చు చేసింది', 'आपने खर्च किया'],
  'rep.w.more': ['You spent {amount} more than the time before ({prev}).', 'ముందు సారి ({prev}) కంటే {amount} ఎక్కువ ఖర్చు చేశారు.', 'पिछली बार ({prev}) से {amount} ज़्यादा खर्च किया।'],
  'rep.w.less': ['You spent {amount} less than the time before ({prev}).', 'ముందు సారి ({prev}) కంటే {amount} తక్కువ ఖర్చు చేశారు.', 'पिछली बार ({prev}) से {amount} कम खर्च किया।'],
  'rep.w.same': ['You spent the same as the time before.', 'ముందు సారి అంతే ఖర్చు చేశారు.', 'पिछली बार जितना ही खर्च किया।'],
  'rep.w.noPrev': ['Nothing to compare with yet.', 'పోల్చడానికి ఇంకా ఏమీ లేదు.', 'तुलना के लिए अभी कुछ नहीं।'],
  'rep.w.count': ['{n} payments', '{n} పేమెంట్లు', '{n} पेमेंट'],
  'rep.w.count1': ['1 payment', '1 పేమెంట్', '1 पेमेंट'],
  'rep.w.rowA11y': ['{label}: {amount}, {pct} percent. Tap to see these payments.', '{label}: {amount}, {pct} శాతం. ఆ పేమెంట్లు చూడటానికి నొక్కండి.', '{label}: {amount}, {pct} प्रतिशत। ये पेमेंट देखने के लिए दबाइए।'],
  'rep.w.biggest': ['Biggest payments', 'అతి పెద్ద పేమెంట్లు', 'सबसे बड़े पेमेंट'],
  'rep.w.none': ['No spending on these dates', 'ఈ తేదీల్లో ఖర్చు లేదు', 'इन तारीखों में खर्चा नहीं'],
  'rep.w.noneBody': ['Try other dates or all accounts.', 'వేరే తేదీలు లేదా అన్ని ఖాతాలు చూడండి.', 'दूसरी तारीखें या सभी खाते देखिए।'],
  'rep.w.seeAll': ['See these payments', 'ఈ పేమెంట్లు చూడండి', 'ये पेमेंट देखिए'],

  // spending limits
  'rep.b.title': ['Monthly spending limit', 'నెలవారీ ఖర్చు పరిమితి', 'महीने की खर्च सीमा'],
  'rep.b.sub': ['We warn you before you spend too much.', 'ఎక్కువ ఖర్చు చేసే ముందే హెచ్చరిస్తాం.', 'ज़्यादा खर्च से पहले हम बता देंगे।'],
  'rep.b.set': ['Set a spending limit', 'ఖర్చు పరిమితి పెట్టండి', 'खर्च की सीमा तय कीजिए'],
  'rep.b.none': ['No spending limit yet', 'ఖర్చు పరిమితి ఇంకా లేదు', 'अभी कोई खर्च सीमा नहीं'],
  'rep.b.noneBody': ['Set one for everything, or one for a type like food.', 'అన్నిటికీ ఒకటి లేదా ఆహారం లాంటి రకానికి ఒకటి పెట్టండి.', 'सबके लिए एक, या खाने जैसी किस्म के लिए एक तय कीजिए।'],
  'rep.b.of': ['{spent} of {limit}', '{limit}లో {spent}', '{limit} में से {spent}'],
  'rep.b.ok': ['Going well', 'బాగానే ఉంది', 'ठीक चल रहा है'],
  'rep.b.near': ['⚠ Close to the limit', '⚠ పరిమితికి దగ్గరలో ఉంది', '⚠ सीमा के पास'],
  'rep.b.over': ['⛔ Over the limit by {amount}', '⛔ పరిమితి దాటింది, {amount} ఎక్కువ', '⛔ सीमा से {amount} ज़्यादा'],
  'rep.b.rowA11y': ['{name}: {spent} of {limit}. {state}. Tap to change.', '{name}: {limit}లో {spent}. {state}. మార్చడానికి నొక్కండి.', '{name}: {limit} में से {spent}। {state}। बदलने के लिए दबाइए।'],
  'rep.b.week': ['every week', 'ప్రతి వారం', 'हर हफ़्ते'],
  'rep.b.all': ['All my spending', 'నా ఖర్చు అంతా', 'मेरा सारा खर्च'],
  'rep.b.note': ['Limits are counted for the current month.', 'పరిమితులు ఈ నెలకే లెక్కిస్తాం.', 'सीमाएँ मौजूदा महीने की गिनी जाती हैं।'],

  // download
  'rep.dl.button': ['Download report', 'రిపోర్టు డౌన్‌లోడ్ చేయండి', 'रिपोर्ट डाउनलोड करें'],
  'rep.dl.hint': ['Save a PDF or a file to keep or share', 'ఉంచుకోవడానికి లేదా పంపడానికి PDF లేదా ఫైల్', 'रखने या भेजने के लिए PDF या फ़ाइल'],
  'rep.dl.title': ['Download a report', 'రిపోర్టు డౌన్‌లోడ్', 'रिपोर्ट डाउनलोड'],
  'rep.dl.note': ['MoneyTrack report (not a bank statement)', 'MoneyTrack రిపోర్టు (బ్యాంకు స్టేట్‌మెంట్ కాదు)', 'MoneyTrack रिपोर्ट (बैंक स्टेटमेंट नहीं)'],
  'rep.dl.when': ['1. Which dates?', '1. ఏ తేదీలు?', '1. कौन सी तारीखें?'],
  'rep.dl.what': ['2. What should be in it?', '2. అందులో ఏమి ఉండాలి?', '2. उसमें क्या हो?'],
  'rep.dl.how': ['3. Which kind of file?', '3. ఏ రకం ఫైల్?', '3. कौन सी फ़ाइल?'],
  'rep.dl.all': ['Everything', 'అన్నీ', 'सब कुछ'],
  'rep.dl.person': ['One person', 'ఒక వ్యక్తి', 'एक व्यक्ति'],
  'rep.dl.account': ['One bank account', 'ఒక బ్యాంకు ఖాతా', 'एक बैंक खाता'],
  'rep.dl.app': ['One app', 'ఒక యాప్', 'एक ऐप'],
  'rep.dl.pickPerson': ['Choose the person', 'వ్యక్తిని ఎంచుకోండి', 'व्यक्ति चुनिए'],
  'rep.dl.pickAccount': ['Choose the account', 'ఖాతాను ఎంచుకోండి', 'खाता चुनिए'],
  'rep.dl.pickApp': ['Choose the app', 'యాప్‌ను ఎంచుకోండి', 'ऐप चुनिए'],
  'rep.dl.pdf': ['PDF (to read or print)', 'PDF (చదవడానికి లేదా ప్రింట్‌కి)', 'PDF (पढ़ने या प्रिंट के लिए)'],
  'rep.dl.csv': ['CSV (for Excel)', 'CSV (Excel కోసం)', 'CSV (Excel के लिए)'],
  'rep.dl.make': ['Make my report', 'నా రిపోర్టు తయారు చేయండి', 'मेरी रिपोर्ट बनाइए'],
  'rep.dl.open': ['Open it', 'తెరవండి', 'खोलिए'],
  'rep.dl.share': ['Send it to someone', 'ఎవరికైనా పంపండి', 'किसी को भेजिए'],
  'rep.dl.ready': ['Your report is ready', 'మీ రిపోర్టు సిద్ధం', 'आपकी रिपोर्ट तैयार है'],
  'rep.dl.has': ['{n} payments are in it.', 'అందులో {n} పేమెంట్లు ఉన్నాయి.', 'इसमें {n} पेमेंट हैं।'],
  'rep.dl.included': ['What is in it', 'అందులో ఉన్నవి', 'इसमें क्या है'],
  'rep.dl.linkNote': ['The link works for 10 minutes.', 'ఈ లింక్ 10 నిమిషాలు పనిచేస్తుంది.', 'यह लिंक 10 मिनट चलेगा।'],
  'rep.dl.demo': ['This is sample data, so nothing can be downloaded. With your own account the report opens here.', 'ఇది నమూనా డేటా, అందుకే డౌన్‌లోడ్ కాదు. మీ సొంత ఖాతాలో రిపోర్టు ఇక్కడ తెరుచుకుంటుంది.', 'यह नमूना डेटा है, इसलिए डाउनलोड नहीं होगा। आपके अपने खाते में रिपोर्ट यहीं खुलेगी।'],
  'rep.dl.shareMsg': ['My MoneyTrack report: {url}', 'నా MoneyTrack రిపోర్టు: {url}', 'मेरी MoneyTrack रिपोर्ट: {url}'],

  // more tools
  'rep.more': ['More tools', 'మరిన్ని సాధనాలు', 'और टूल'],
  'rep.moreSub': ['Less used things', 'తక్కువగా వాడేవి', 'कम इस्तेमाल होने वाली चीज़ें'],
  'rep.more.rules': ['Auto-sort rules', 'ఆటో-సార్ట్ నియమాలు', 'ऑटो-सॉर्ट नियम'],
  'rep.more.rulesSub': ['Types of spending we learned from you', 'మీ నుంచి నేర్చుకున్న ఖర్చు రకాలు', 'आपसे सीखी गई खर्च की किस्में'],
  'rep.more.safe': ['Daily spending money', 'రోజుకి ఖర్చు చేయగల డబ్బు', 'रोज़ का खर्च'],
  'rep.more.safeSub': ['How much can I spend each day?', 'రోజుకి ఎంత ఖర్చు చేయవచ్చు?', 'रोज़ कितना खर्च कर सकता हूँ?'],
  'rep.more.fund': ['Emergency money', 'అత్యవసర డబ్బు', 'इमरजेंसी पैसा'],
  'rep.more.worth': ['What I own and owe', 'నా దగ్గర ఉన్నది, ఇవ్వాల్సినది', 'मेरे पास क्या है, क्या देना है'],
  'rep.more.last': ['Will my money last?', 'నా డబ్బు సరిపోతుందా?', 'क्या मेरा पैसा चलेगा?'],
  'rep.more.compare': ['Compare months', 'నెలలను పోల్చండి', 'महीनों की तुलना'],
  'rep.more.year': ['My year in money', 'ఈ సంవత్సరం నా డబ్బు', 'साल भर का हिसाब'],
  'rep.more.leaks': ['Small spends that add up', 'కలిసి పెద్దవయ్యే చిన్న ఖర్చులు', 'छोटे खर्च जो जुड़ जाते हैं'],
  'rep.more.refunds': ['Money coming back', 'తిరిగి వచ్చే డబ్బు', 'वापस आने वाला पैसा'],
} as const satisfies Record<string, Row>;

export type ReportsKey = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<ReportsKey, string>;

export const reportsEn = pick(0);
export const reportsTe = pick(1);
export const reportsHi = pick(2);
export const uiReports = { en: reportsEn, te: reportsTe, hi: reportsHi };
