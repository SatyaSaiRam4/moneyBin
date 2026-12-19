/**
 * Short help for the small ⓘ icons (see src/components/InfoTip.tsx). Each row is [English, Telugu, Hindi].
 * `tip.<guideKey>` is what a screen's ⓘ says (≤ 2 short lines, lines split by "\n"); the other `tip.*`
 * rows are for inline ⓘ icons beside a label. Plain, spoken words. Examples use the arrow "→".
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'tip.more': ['More about this', 'దీని గురించి మరింత', 'इसके बारे में और'],
  'tip.aboutLabel': ['More about {what}', '{what} గురించి మరింత', '{what} के बारे में और'],
  'tip.close': ['Close', 'మూసివేయి', 'बंद करें'],

  // ---- screen guides (one per Screen `guide.key`)
  'tip.people': [
    'Tap a name to see what you gave and got.\nThe two boxes show who owes you, and whom you owe.',
    'పేరు నొక్కితే ఇచ్చింది, తీసుకుంది కనిపిస్తుంది.\nపైన రెండు బాక్సుల్లో ఎవరు ఇవ్వాలో కనిపిస్తుంది.',
    'नाम दबाइए, दिया-लिया दिखेगा।\nऊपर के दो बॉक्स में दिखता है किसको देना है, किससे लेना है।',
  ],
  'tip.person': [
    'The top box says who owes whom.\nTap the big button when money is paid back or lent.',
    'పై బాక్స్‌లో ఎవరు ఎవరికి ఇవ్వాలో ఉంటుంది.\nడబ్బు తిరిగి ఇచ్చినా, అప్పిచ్చినా పెద్ద బటన్ నొక్కండి.',
    'ऊपर के बॉक्स में लिखा है किसे किसको देना है।\nपैसा लौटे या उधार दें तो बड़ा बटन दबाइए।',
  ],
  'tip.money2': [
    '“To receive” = others owe you. “To pay” = you owe others.\nIf a payment looks like a repayment, we ask you first.',
    '“రావాల్సినవి” = ఇతరులు మీకివ్వాలి. “ఇవ్వాల్సినవి” = మీరు ఇవ్వాలి.\nతిరిగి ఇచ్చినట్లు అనిపిస్తే ముందు అడుగుతాం.',
    '“लेना है” = दूसरों को आपको देना है। “देना है” = आपको देना है।\nलौटाने जैसा लगे तो पहले पूछते हैं।',
  ],
  'tip.needsAnswer': [
    'One payment at a time. Pick a person or say what it was for.\nNot sure? Tap Skip and answer later.',
    'ఒకసారి ఒక పేమెంట్. వ్యక్తిని లేదా కారణాన్ని చెప్పండి.\nతెలియకపోతే Skip నొక్కి తర్వాత చెప్పండి.',
    'एक बार में एक पेमेंट। व्यक्ति या वजह बताइए।\nपता नहीं? Skip दबाइए, बाद में बताइए।',
  ],
  'tip.alerts': [
    'We tell you about every payment we see.\nTap “Mark all as read” when you are done.',
    'మేము చూసిన ప్రతి పేమెంట్ గురించి చెబుతాం.\nఅయ్యాక “అన్నీ చదివాను” నొక్కండి.',
    'हर पेमेंट के बारे में हम बताते हैं।\nहो जाए तो “सब पढ़ लिया” दबाइए।',
  ],
  'tip.notifTypes': [
    'Each alert has its own switch.\nSwitched-off alerts are not made at all.',
    'ప్రతి అలర్ట్‌కు ఒక స్విచ్ ఉంది.\nఆఫ్ చేసినవి అసలు రావు.',
    'हर अलर्ट का अपना स्विच है।\nबंद किए अलर्ट बनते ही नहीं।',
  ],
  'tip.txnDetail': [
    'Tap a line to change who, what or why.\nWrong or a copy? Use “More options”.',
    'ఎవరు, ఏమి, ఎందుకు మార్చాలంటే లైన్ నొక్కండి.\nతప్పు లేదా కాపీ? “మరిన్ని” వాడండి.',
    'किसे, क्या, क्यों बदलने के लिए लाइन दबाइए।\nगलत या दोहरा? “और विकल्प” देखिए।',
  ],
  'tip.transactions': [
    'Search by name, amount or note.\nTap a payment to see or change it.',
    'పేరు, మొత్తం లేదా నోట్‌తో వెతకండి.\nచూడటానికి లేదా మార్చడానికి పేమెంట్ నొక్కండి.',
    'नाम, रकम या नोट से खोजिए।\nदेखने या बदलने के लिए पेमेंट दबाइए।',
  ],
  'tip.add': [
    'Type the amount, say who and why.\nCheck it, then tap Save.',
    'మొత్తం టైప్ చేసి, ఎవరు ఎందుకు చెప్పండి.\nచూసి Save నొక్కండి.',
    'रकम लिखिए, किसे और क्यों बताइए।\nदेखकर Save दबाइए।',
  ],
  'tip.groups': [
    'A group shares costs, like a trip or flat.\nAdd each cost; we work out who pays whom.',
    'గ్రూప్ ఖర్చులు పంచుకుంటుంది, ట్రిప్ లేదా ఫ్లాట్ లాగా.\nఖర్చు చేర్చండి; ఎవరు ఎవరికి ఇవ్వాలో మేము లెక్కిస్తాం.',
    'ग्रुप में खर्च बँटता है, जैसे सफ़र या फ़्लैट।\nखर्च जोड़िए; कौन किसे देगा हम निकालेंगे।',
  ],
  'tip.group': [
    'Add a shared cost each time someone pays.\nThe top box shows who pays whom.',
    'ఎవరైనా చెల్లించిన ప్రతిసారి ఖర్చు చేర్చండి.\nపై బాక్స్‌లో ఎవరు ఎవరికి ఇవ్వాలో ఉంటుంది.',
    'कोई भी भरे तो खर्च जोड़िए।\nऊपर के बॉक्स में दिखता है कौन किसे देगा।',
  ],
  'tip.maya': [
    'Tap the big button and speak, or type below.\nBefore saving anything, Maya asks you “Yes?”.',
    'పెద్ద బటన్ నొక్కి మాట్లాడండి, లేదా కింద టైప్ చేయండి.\nసేవ్ చేసే ముందు మాయ “అవునా?” అని అడుగుతుంది.',
    'बड़ा बटन दबाकर बोलिए, या नीचे लिखिए।\nसेव से पहले माया “हाँ?” पूछती है।',
  ],
  'tip.reports-save': [
    'Left over = money you got − money you spent.\nChange the dates or account with the buttons.',
    'మిగిలింది = వచ్చిన డబ్బు − ఖర్చు.\nబటన్లతో తేదీలు లేదా ఖాతా మార్చండి.',
    'बचा = मिला पैसा − खर्च।\nबटन से तारीख या खाता बदलिए।',
  ],
  'tip.reports-spent': [
    'Pick a month, then see it by type, person, bank or app.\nTap a line to see those payments.',
    'నెల ఎంచుకుని, రకం, వ్యక్తి, బ్యాంకు లేదా యాప్ వారీగా చూడండి.\nలైన్ నొక్కితే ఆ పేమెంట్లు.',
    'महीना चुनिए, फिर किस्म, व्यक्ति, बैंक या ऐप से देखिए।\nलाइन दबाकर वो पेमेंट देखिए।',
  ],
  'tip.plan': [
    'Set limits, make savings goals, check bills.\nWe warn you before you overspend.',
    'పరిమితులు, పొదుపు లక్ష్యాలు, బిల్లులు చూడండి.\nఎక్కువ ఖర్చు చేసే ముందే హెచ్చరిస్తాం.',
    'सीमा, बचत लक्ष्य, बिल देखिए।\nज़्यादा खर्च से पहले हम बता देंगे।',
  ],
  'tip.budgets': [
    'A limit is the most you want to spend in a month.\nWe warn you when you get close.',
    'పరిమితి అంటే నెలలో ఎక్కువగా ఖర్చు చేయదలచింది.\nదగ్గరకు వస్తే హెచ్చరిస్తాం.',
    'सीमा यानी महीने में ज़्यादा से ज़्यादा खर्च।\nपास आने पर बता देंगे।',
  ],
  'tip.goals': [
    'Name what you save for, then tap “Add money” each time.\nExample: Phone ₹20,000 — saved ₹5,000.',
    'దేనికి పొదుపు చేస్తారో పేరు పెట్టి, ప్రతిసారి “డబ్బు జోడించండి” నొక్కండి.\nఉదా: ఫోన్ ₹20,000 — దాచింది ₹5,000.',
    'किसके लिए बचाना है नाम दीजिए, हर बार “पैसा जोड़ें” दबाइए।\nउदा: फ़ोन ₹20,000 — जमा ₹5,000।',
  ],
  'tip.safe': [
    'Type the money you have now.\nWe show how much you can spend each day.',
    'ఇప్పుడు ఉన్న డబ్బు టైప్ చేయండి.\nరోజుకి ఎంత ఖర్చు చేయవచ్చో చూపిస్తాం.',
    'अभी जो पैसा है लिखिए।\nरोज़ कितना खर्च कर सकते हैं हम दिखाएँगे।',
  ],
  'tip.recurring': [
    'Add bills that repeat, like rent or a plan.\nTap one to change, pause or delete it.',
    'అద్దె లేదా ప్లాన్ లాంటి మళ్లీ మళ్లీ వచ్చే బిల్లులు చేర్చండి.\nమార్చడానికి, ఆపడానికి నొక్కండి.',
    'किराया या प्लान जैसे बार-बार वाले बिल जोड़िए।\nबदलने, रोकने के लिए दबाइए।',
  ],
  'tip.refunds': [
    'Money you are waiting to get back shows here.\nTap “I got it back” when it arrives.',
    'తిరిగి రావాల్సిన డబ్బు ఇక్కడ కనిపిస్తుంది.\nవచ్చాక “తిరిగి వచ్చింది” నొక్కండి.',
    'वापस आने वाला पैसा यहाँ दिखता है।\nआ जाए तो “वापस मिल गया” दबाइए।',
  ],
  'tip.reports': [
    'Pick Day, Week, Month or Year.\nTap a list to see what took the most money.',
    'రోజు, వారం, నెల లేదా సంవత్సరం ఎంచుకోండి.\nఎక్కువ డబ్బు ఎక్కడ పోయిందో లిస్ట్‌లో చూడండి.',
    'दिन, हफ़्ता, महीना या साल चुनिए।\nसबसे ज़्यादा पैसा कहाँ गया लिस्ट में देखिए।',
  ],
  'tip.forecast': [
    'Pick “Month end” or “Next salary”.\nWe say if your money lasts, or which day it runs out.',
    '“నెల చివర” లేదా “తర్వాత జీతం” ఎంచుకోండి.\nడబ్బు సరిపోతుందా, ఏ రోజు అయిపోతుందో చెబుతాం.',
    '“महीने का अंत” या “अगली सैलरी” चुनिए।\nपैसा चलेगा या किस दिन खत्म होगा, बताएँगे।',
  ],
  'tip.compare': [
    'Pick a month and compare with the one before.\nSee which spending went up or down.',
    'ఒక నెల ఎంచుకుని ముందు నెలతో పోల్చండి.\nఏ ఖర్చు పెరిగిందో తగ్గిందో చూడండి.',
    'महीना चुनकर पिछले से तुलना कीजिए।\nकौन सा खर्च बढ़ा या घटा देखिए।',
  ],
  'tip.year': [
    'Pick a year. The top shows how much you kept.\nScroll for months, shops and people.',
    'సంవత్సరం ఎంచుకోండి. పైన ఎంత మిగిలిందో ఉంటుంది.\nనెలలు, షాపులు, వ్యక్తుల కోసం కిందకు వెళ్లండి.',
    'साल चुनिए। ऊपर दिखता है कितना बचा।\nमहीने, दुकानें, लोग देखने के लिए नीचे जाइए।',
  ],
  'tip.leaks': [
    'Small spends that repeat add up over a year.\nTap “I can cut this” or “It’s fine”.',
    'మళ్లీ మళ్లీ చేసే చిన్న ఖర్చులు ఏడాదికి పెద్దవుతాయి.\n“తగ్గించగలను” లేదా “పర్వాలేదు” నొక్కండి.',
    'बार-बार के छोटे खर्च साल में बड़े हो जाते हैं।\n“कम कर सकता हूँ” या “ठीक है” दबाइए।',
  ],
  'tip.subscriptions': [
    'We found payments that repeat. Say what each is.\nTap “Add to my bills”, or “Not a repeating bill”.',
    'మళ్లీ మళ్లీ వచ్చే పేమెంట్లు కనుగొన్నాం. ఏంటో చెప్పండి.\n“నా బిల్లులకు చేర్చు” లేదా “కాదు” నొక్కండి.',
    'बार-बार वाले पेमेंट मिले हैं। बताइए ये क्या हैं।\n“मेरे बिलों में जोड़ें” या “नहीं” दबाइए।',
  ],
  'tip.dues': [
    'Pick 30, 60 or 90 days ahead.\n⚠ is late, ⏰ is due soon. Tap a bill to change it.',
    '30, 60 లేదా 90 రోజులు ఎంచుకోండి.\n⚠ ఆలస్యం, ⏰ త్వరలో. మార్చడానికి బిల్లు నొక్కండి.',
    '30, 60 या 90 दिन आगे चुनिए।\n⚠ देर, ⏰ जल्द। बदलने के लिए बिल दबाइए।',
  ],
  'tip.emergency': [
    'Pick how many months of needs to keep aside.\nType what you have saved so far.',
    'ఎన్ని నెలల అవసరాలకు పక్కన పెట్టాలో ఎంచుకోండి.\nఇప్పటివరకు దాచింది టైప్ చేయండి.',
    'कितने महीनों का खर्च अलग रखना है चुनिए।\nअब तक जो जमा है लिखिए।',
  ],
  'tip.networth': [
    'Add accounts and cards with their balance.\nTop = what you own − what you owe.',
    'ఖాతాలు, కార్డులు బ్యాలెన్స్‌తో చేర్చండి.\nపైన = మీ దగ్గర ఉన్నది − ఇవ్వాల్సినది.',
    'खाते, कार्ड बैलेंस के साथ जोड़िए।\nऊपर = आपके पास जो है − जो देना है।',
  ],
  'tip.planSettings': [
    'Type the day your salary usually comes.\nRemove any wrong type of spending we learned.',
    'జీతం సాధారణంగా వచ్చే రోజు టైప్ చేయండి.\nమేము తప్పుగా నేర్చుకున్న రకాలను తీసేయండి.',
    'सैलरी आमतौर पर किस दिन आती है लिखिए।\nहमने गलत सीखी किस्में हटाइए।',
  ],
  'tip.review': [
    'Tap a box to choose what to check.\nWhen a list is empty, all is done.',
    'ఏమి చూడాలో బాక్స్ నొక్కి ఎంచుకోండి.\nలిస్ట్ ఖాళీ అయితే అన్నీ అయినట్లే.',
    'क्या जाँचना है बॉक्स दबाकर चुनिए।\nलिस्ट खाली हो तो सब हो गया।',
  ],
  'tip.import': [
    'Download your bank statement (CSV or PDF) and pick it here.\nNothing is added until you tap Save.',
    'బ్యాంకు స్టేట్‌మెంట్ (CSV లేదా PDF) డౌన్‌లోడ్ చేసి ఇక్కడ ఎంచుకోండి.\nSave నొక్కే వరకు ఏమీ చేరదు.',
    'बैंक स्टेटमेंट (CSV या PDF) डाउनलोड करके यहाँ चुनिए।\nSave दबाने तक कुछ नहीं जुड़ता।',
  ],
  'tip.vault': [
    'Tap a bill photo or voice note to open it.\n“Auto-delete after” clears old files for you.',
    'బిల్ ఫోటో లేదా వాయిస్ నోట్ తెరవడానికి నొక్కండి.\n“ఆటో-డిలీట్” పాత ఫైళ్లను తీసేస్తుంది.',
    'बिल फ़ोटो या वॉइस नोट खोलने के लिए दबाइए।\n“ऑटो-डिलीट” पुरानी फ़ाइलें हटा देता है।',
  ],
  'tip.recon': [
    'We compare the statement with your records.\nTap “Add” for a missing payment.',
    'స్టేట్‌మెంట్‌ను మీ రికార్డ్‌తో పోలుస్తాం.\nలేని పేమెంట్‌కు “చేర్చు” నొక్కండి.',
    'स्टेटमेंट को आपके रिकॉर्ड से मिलाते हैं।\nछूटे पेमेंट के लिए “जोड़ें” दबाइए।',
  ],
  'tip.data': [
    '“Save a copy” downloads all your records.\nDeleting your account waits 7 days first.',
    '“కాపీ సేవ్” మీ రికార్డులన్నీ డౌన్‌లోడ్ చేస్తుంది.\nఖాతా తొలగింపుకు ముందు 7 రోజులు ఆగుతాం.',
    '“कॉपी सेव” सारे रिकॉर्ड डाउनलोड करती है।\nखाता हटाने से पहले 7 दिन रुकते हैं।',
  ],
  'tip.health': [
    '100 means everything is written down.\nTap a line under “Things to fix”.',
    '100 అంటే అన్నీ రాసినట్లే.\n“సరిచేయాల్సినవి”లో లైన్ నొక్కండి.',
    '100 यानी सब लिखा है।\n“ठीक करने की बातें” में लाइन दबाइए।',
  ],
  'tip.account': [
    'See this account’s money history.\nTap a bar to see that day.',
    'ఈ ఖాతా డబ్బు చరిత్ర చూడండి.\nఆ రోజు చూడటానికి బార్ నొక్కండి.',
    'इस खाते का हिसाब देखिए।\nउस दिन के लिए बार दबाइए।',
  ],
  'tip.accounts': [
    'Add each bank or cash you use, with a name you know.\nTap a name to see its history.',
    'మీరు వాడే ప్రతి బ్యాంకు లేదా నగదు చేర్చండి.\nచరిత్ర చూడటానికి పేరు నొక్కండి.',
    'जो बैंक या नकद इस्तेमाल करते हैं जोड़िए।\nहिसाब देखने के लिए नाम दबाइए।',
  ],
  'tip.categories': [
    'A type is like Food or Rent.\nTap “Add a new type” for your own.',
    'రకం అంటే ఆహారం, అద్దె లాంటివి.\nమీ సొంత రకం కోసం “కొత్త రకం” నొక్కండి.',
    'किस्म यानी खाना, किराया जैसी।\nअपनी किस्म के लिए “नई किस्म” दबाइए।',
  ],
  'tip.notifications': [
    'Allow reading payment messages so payments are noted for you.\nSwitch on only the reminders you want.',
    'పేమెంట్ మెసేజ్‌లు చదవడానికి అనుమతిస్తే పేమెంట్లు తమకుతామే నమోదవుతాయి.\nకావాల్సిన రిమైండర్లే ఆన్ చేయండి.',
    'पेमेंट मैसेज पढ़ने दीजिए, पेमेंट अपने आप दर्ज होंगे।\nजो रिमाइंडर चाहिए वही चालू करिए।',
  ],
  'tip.consents': [
    'Each switch is something you allowed.\nSwitch it off to stop it from now on.',
    'ప్రతి స్విచ్ మీరు అనుమతించిన ఒక విషయం.\nఆఫ్ చేస్తే ఇకపై ఆగుతుంది.',
    'हर स्विच आपकी दी हुई एक इजाज़त है।\nबंद करने पर आगे से रुक जाएगा।',
  ],
  'tip.help': [
    'Tap a question to see the answer.\nStill stuck? Write to us at the bottom.',
    'జవాబు చూడటానికి ప్రశ్న నొక్కండి.\nఇంకా సమస్యా? కింద మాకు రాయండి.',
    'जवाब देखने के लिए सवाल दबाइए।\nअटके हैं? नीचे हमें लिखिए।',
  ],
  'tip.about': [
    'The version number helps us when you write to us.\n“Using” shows sample data or your own account.',
    'మాకు రాసినప్పుడు వెర్షన్ నంబర్ సహాయపడుతుంది.\n“Using” నమూనా డేటానా మీ ఖాతానా చూపిస్తుంది.',
    'हमें लिखते समय वर्शन नंबर काम आता है।\n“Using” बताता है नमूना डेटा या आपका खाता।',
  ],
  'tip.trackingCheck': [
    '✓ is fine, ! needs a fix.\nTap the button under a ! line.',
    '✓ బాగుంది, ! సరిచేయాలి.\n! లైన్ కింద బటన్ నొక్కండి.',
    '✓ ठीक, ! ठीक करना है।\n! वाली लाइन के नीचे बटन दबाइए।',
  ],
  'tip.bankAccounts': [
    'These are bank accounts found in your SMS.\nTap “Add to my accounts” for yours.',
    'మీ SMSలలో దొరికిన బ్యాంకు ఖాతాలు ఇవి.\nమీవి అయితే “నా ఖాతాలకు చేర్చు” నొక్కండి.',
    'आपके SMS में मिले बैंक खाते ये हैं।\nआपके हों तो “मेरे खातों में जोड़ें” दबाइए।',
  ],
  'tip.aiSettings': [
    'Turn it on to ask questions about your money.\nYou can delete saved questions any time.',
    'మీ డబ్బు గురించి అడగడానికి ఆన్ చేయండి.\nసేవ్ అయిన ప్రశ్నలను ఎప్పుడైనా తొలగించవచ్చు.',
    'अपने पैसे के बारे में पूछने के लिए चालू करिए।\nसेव सवाल कभी भी हटा सकते हैं।',
  ],
  'tip.security': [
    'Lock the app with a 4 or 6 number PIN.\nForgot it? Tap “Forgot PIN?” and sign in again.',
    '4 లేదా 6 అంకెల PINతో యాప్ లాక్ చేయండి.\nమర్చిపోతే “PIN మర్చిపోయారా?” నొక్కి మళ్లీ సైన్ ఇన్ చేయండి.',
    '4 या 6 अंकों के PIN से ऐप लॉक कीजिए।\nभूल गए? “PIN भूल गए?” दबाकर फिर साइन इन कीजिए।',
  ],
  'tip.signup': [
    'We email you a 6-number code.\nType it to finish making your account.',
    'మీకు 6 అంకెల కోడ్ ఈమెయిల్ చేస్తాం.\nఖాతా పూర్తి చేయడానికి దాన్ని టైప్ చేయండి.',
    'हम आपको 6 अंकों का कोड ईमेल करते हैं।\nखाता पूरा करने के लिए उसे लिखिए।',
  ],
  'tip.signin-ways': [
    'These are the ways you can sign in.\nAdd a second way in case you lose one.',
    'సైన్ ఇన్ చేసే మార్గాలు ఇవి.\nఒకటి పోతే వాడటానికి రెండోది చేర్చండి.',
    'साइन इन के तरीके ये हैं।\nएक खो जाए तो दूसरा जोड़ लीजिए।',
  ],
  'tip.account-recovery': [
    'Add two or more ways to sign in today.\nOnly a mobile number may need a 7-day wait.',
    'ఈరోజే రెండు లేదా ఎక్కువ సైన్ ఇన్ మార్గాలు చేర్చండి.\nమొబైల్ నంబర్ మాత్రమే ఉంటే 7 రోజులు ఆగాలి.',
    'आज ही दो या ज़्यादा साइन इन तरीके जोड़िए।\nसिर्फ़ मोबाइल नंबर हो तो 7 दिन रुकना पड़ सकता है।',
  ],
  'tip.your-phones': [
    'These phones are signed in to your account.\nRemove a phone you lost.',
    'మీ ఖాతాలో సైన్ ఇన్ అయిన ఫోన్లు ఇవి.\nపోయిన ఫోన్‌ను తీసేయండి.',
    'आपके खाते में ये फ़ोन साइन इन हैं।\nखोया हुआ फ़ोन हटा दीजिए।',
  ],

  // ---- inline ⓘ beside a number or term
  'tip.leftOver': [
    'Money you got − money you spent.\nExample: got ₹5,000, paid ₹3,000 → left ₹2,000',
    'వచ్చిన డబ్బు − ఖర్చు.\nఉదా: వచ్చింది ₹5,000, ఇచ్చింది ₹3,000 → మిగిలింది ₹2,000',
    'मिला पैसा − खर्च।\nउदा: मिले ₹5,000, दिए ₹3,000 → बचे ₹2,000',
  ],
  'tip.savePct': [
    'How much of the money you got is still with you.\nExample: got ₹10,000, kept ₹2,000 → 20%',
    'వచ్చిన డబ్బులో ఎంత మీ దగ్గర మిగిలిందో.\nఉదా: వచ్చింది ₹10,000, మిగిలింది ₹2,000 → 20%',
    'मिले पैसे में से कितना आपके पास बचा।\nउदा: मिले ₹10,000, बचे ₹2,000 → 20%',
  ],
  'tip.limit': [
    'The most you want to spend in a month.\nExample: Food ₹5,000 — we warn you near ₹5,000.',
    'నెలలో ఎక్కువగా ఖర్చు చేయదలచిన మొత్తం.\nఉదా: ఆహారం ₹5,000 — ₹5,000 దగ్గరకు వస్తే హెచ్చరిస్తాం.',
    'महीने में ज़्यादा से ज़्यादा जितना खर्च करना है।\nउदा: खाना ₹5,000 — ₹5,000 के पास बता देंगे।',
  ],
  'tip.homeSummary': [
    'Got = money in. Paid = money out. Left = got − paid.\nShows this month only.',
    'వచ్చింది = వచ్చిన డబ్బు. ఇచ్చింది = పోయిన డబ్బు. మిగిలింది = వచ్చింది − ఇచ్చింది.\nఈ నెల మాత్రమే.',
    'मिले = आया पैसा। दिए = गया पैसा। बचे = मिले − दिए।\nसिर्फ़ इस महीने का।',
  ],
  'tip.toReceive': [
    'Money other people owe you.\nExample: you lent Ravi ₹500 → he owes you ₹500.',
    'ఇతరులు మీకు ఇవ్వాల్సిన డబ్బు.\nఉదా: రవికి ₹500 అప్పిచ్చారు → అతను ₹500 ఇవ్వాలి.',
    'दूसरों को आपको जो पैसा देना है।\nउदा: रवि को ₹500 उधार दिए → उसे ₹500 देने हैं।',
  ],
  'tip.toPay': [
    'Money you owe other people.\nExample: Sita paid for your lunch ₹200 → you owe ₹200.',
    'మీరు ఇతరులకు ఇవ్వాల్సిన డబ్బు.\nఉదా: సీత మీ లంచ్ ₹200 కట్టింది → మీరు ₹200 ఇవ్వాలి.',
    'आपको दूसरों को जो पैसा देना है।\nउदा: सीता ने आपका लंच ₹200 भरा → आपको ₹200 देने हैं।',
  ],
  'tip.bankFound': [
    'We read your bank’s SMS and find the account.\nOnly bank messages are read, not personal ones.',
    'మీ బ్యాంకు SMS చదివి ఖాతాను కనుగొంటాం.\nబ్యాంకు మెసేజ్‌లు మాత్రమే, వ్యక్తిగతమైనవి కాదు.',
    'आपके बैंक का SMS पढ़कर खाता ढूँढते हैं।\nसिर्फ़ बैंक के मैसेज, निजी नहीं।',
  ],
  'tip.bankBalance': [
    'Balance copied from your bank’s last message.\nIt may be old.',
    'బ్యాంకు చివరి మెసేజ్ నుంచి తీసుకున్న బ్యాలెన్స్.\nపాతది కావచ్చు.',
    'बैंक के आखिरी मैसेज से लिया बैलेंस।\nपुराना हो सकता है।',
  ],
  'tip.tracking': [
    'Tracking reads payment messages and alerts on this phone.\nPayments then get written down by themselves.',
    'ఈ ఫోన్‌లోని పేమెంట్ మెసేజ్‌లు, అలర్ట్‌లను చదువుతుంది.\nపేమెంట్లు తమకుతామే నమోదవుతాయి.',
    'ट्रैकिंग इस फ़ोन के पेमेंट मैसेज और अलर्ट पढ़ती है।\nफिर पेमेंट अपने आप दर्ज होते हैं।',
  ],
  'tip.goalSaved': [
    'Money you wrote down as saved for this goal.\nIt is not taken from your bank.',
    'ఈ లక్ష్యం కోసం దాచినట్లు రాసుకున్న డబ్బు.\nబ్యాంకు నుంచి తీయదు.',
    'इस लक्ष्य के लिए जो जमा लिखा है।\nयह बैंक से नहीं कटता।',
  ],
  'tip.accountChip': [
    'Choose one bank to see only its payments.',
    'ఒక బ్యాంకు పేమెంట్లు మాత్రమే చూడటానికి దాన్ని ఎంచుకోండి.',
    'सिर्फ़ एक बैंक के पेमेंट देखने के लिए उसे चुनिए।',
  ],
} as const satisfies Record<string, Row>;

export type UiTipsKey = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<UiTipsKey, string>;

export const uiTips = { en: pick(0), te: pick(1), hi: pick(2) };
