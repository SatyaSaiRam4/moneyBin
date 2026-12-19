/**
 * Maya voice strings: the talking loop, errors, Settings → Maya. Each row is [English, Telugu, Hindi].
 * Plain, spoken words. The `mv.say.*` rows are also SPOKEN by Maya, so they are short and friendly.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'mv.appbarMic': ['Talk to Maya', 'మాయతో మాట్లాడండి', 'माया से बात करें'],

  // states
  'mv.state.idle': ['Tap the mic and talk', 'మైక్ నొక్కి మాట్లాడండి', 'माइक दबाकर बोलिए'],
  'mv.state.listening': ['Listening… speak now', 'వింటున్నాను… చెప్పండి', 'सुन रही हूँ… बोलिए'],
  'mv.state.thinking': ['Thinking…', 'ఆలోచిస్తున్నాను…', 'सोच रही हूँ…'],
  'mv.state.speaking': ['Speaking… tap to interrupt', 'చెబుతున్నాను… ఆపడానికి నొక్కండి', 'बोल रही हूँ… रोकने के लिए दबाएँ'],
  'mv.state.confirm': ['Waiting for your Yes or No', 'మీ అవును లేదా కాదు కోసం చూస్తున్నాను', 'आपकी हाँ या ना का इंतज़ार है'],
  'mv.state.follow': ['I am still listening', 'ఇంకా వింటున్నాను', 'मैं अभी सुन रही हूँ'],
  'mv.mic.on': ['🎤 Microphone is on', '🎤 మైక్ ఆన్‌లో ఉంది', '🎤 माइक चालू है'],
  'mv.mic.stopTalk': ['Stop', 'ఆపు', 'रोकें'],
  'mv.mic.stopA11y': ['Stop Maya now', 'మాయను ఇప్పుడే ఆపండి', 'माया को अभी रोकें'],
  'mv.conv.on': ['Talking mode: I keep listening after each answer', 'మాట్లాడే మోడ్: ప్రతి జవాబు తర్వాత వింటూనే ఉంటాను', 'बातचीत मोड: हर जवाब के बाद सुनती रहूँगी'],
  'mv.conv.hint': ['Say “stop” or “thanks” to end', '“ఆపు” లేదా “థాంక్స్” అనండి, ముగుస్తుంది', '“बस” या “थैंक्स” बोलिए, खत्म हो जाएगा'],

  // things Maya says
  'mv.say.ack': ['Yes, tell me.', 'చెప్పండి.', 'जी, बोलिए।'],
  'mv.say.reprompt': ['I did not hear you. Please say it again.', 'నాకు వినపడలేదు. మళ్ళీ చెప్పండి.', 'मुझे सुनाई नहीं दिया। फिर से बोलिए।'],
  'mv.say.requireTap': ['Please tap Yes or No on the card.', 'కార్డ్ మీద అవును లేదా కాదు నొక్కండి.', 'कार्ड पर हाँ या ना दबाइए।'],
  'mv.say.okay': ['Okay.', 'సరే.', 'ठीक है।'],
  'mv.say.cancelled': ['Okay, cancelled.', 'సరే, రద్దు చేశాను.', 'ठीक है, रद्द कर दिया।'],

  // errors
  'mv.err.micBlocked': ['Microphone is off for MoneyTrack.', 'MoneyTrack కి మైక్ ఆఫ్ లో ఉంది.', 'MoneyTrack के लिए माइक बंद है।'],
  'mv.err.micDenied': ['I need the microphone to hear you. You can type.', 'వినడానికి మైక్ కావాలి. టైప్ చేయవచ్చు.', 'सुनने के लिए माइक चाहिए। आप टाइप कर सकते हैं।'],
  'mv.err.noPack': ['I need internet to hear this language.', 'ఈ భాష వినడానికి ఇంటర్నెట్ కావాలి.', 'यह भाषा सुनने के लिए इंटरनेट चाहिए।'],
  'mv.err.network': ['I could not reach the internet to listen. Check your connection or type.', 'వినడానికి ఇంటర్నెట్ దొరకలేదు. కనెక్షన్ చూడండి లేదా టైప్ చేయండి.', 'सुनने के लिए इंटरनेट नहीं मिला। कनेक्शन देखिए या टाइप कीजिए।'],
  'mv.err.busy': ['The phone’s listener is busy. Please try again.', 'ఫోన్ వినే సర్వీస్ బిజీగా ఉంది. మళ్ళీ ప్రయత్నించండి.', 'फ़ोन का सुनने वाला बिज़ी है। फिर कोशिश कीजिए।'],
  'mv.err.failed': ['I could not listen just now. Please try again or type.', 'ఇప్పుడు వినలేకపోయాను. మళ్ళీ ప్రయత్నించండి లేదా టైప్ చేయండి.', 'अभी सुन नहीं पाई। फिर कोशिश कीजिए या टाइप कीजिए।'],
  'mv.err.noRecognizer': ['This phone has no speech listener. You can type to Maya.', 'ఈ ఫోన్ లో వినే సదుపాయం లేదు. మాయకు టైప్ చేయండి.', 'इस फ़ोन में सुनने की सुविधा नहीं है। माया को टाइप कीजिए।'],
  'mv.err.paused': ['Paused. A call or another app is using the audio.', 'ఆగింది. కాల్ లేదా వేరే యాప్ ఆడియో వాడుతోంది.', 'रुक गया। कॉल या दूसरा ऐप ऑडियो इस्तेमाल कर रहा है।'],
  'mv.err.noVoice': ['This phone has no voice for this language, so I will only show the words.', 'ఈ ఫోన్ లో ఈ భాషకు వాయిస్ లేదు, అందుకే అక్షరాల్లోనే చూపిస్తాను.', 'इस फ़ोन में इस भाषा की आवाज़ नहीं है, इसलिए सिर्फ़ लिखकर दिखाऊँगी।'],
  'mv.err.installVoice': ['Install voice', 'వాయిస్ ఇన్‌స్టాల్ చేయండి', 'आवाज़ इंस्टॉल करें'],
  'mv.err.openSettings': ['Open phone settings', 'ఫోన్ సెట్టింగ్స్ తెరవండి', 'फ़ोन सेटिंग खोलें'],
  'mv.err.locked': ['App is locked, so I will not read anything aloud.', 'యాప్ లాక్ లో ఉంది, అందుకే ఏమీ చదవను.', 'ऐप लॉक है, इसलिए कुछ नहीं पढ़ूँगी।'],

  // Settings → Maya
  'mv.set.title': ['Maya (voice)', 'మాయ (వాయిస్)', 'माया (आवाज़)'],
  'mv.set.sub': ['How Maya listens and talks', 'మాయ ఎలా వింటుంది, ఎలా మాట్లాడుతుంది', 'माया कैसे सुनती और बोलती है'],
  'mv.set.row': ['Maya voice', 'మాయ వాయిస్', 'माया की आवाज़'],
  'mv.set.rowSub': ['Talking, “Hey Maya”, voice', 'మాట్లాడటం, “హే మాయ”, వాయిస్', 'बोलना, “हे माया”, आवाज़'],
  'mv.set.enable': ['Use Maya', 'మాయను వాడండి', 'माया इस्तेमाल करें'],
  'mv.set.speak': ['Speak the answers', 'జవాబులు చదివి వినిపించు', 'जवाब बोलकर सुनाओ'],
  'mv.set.conv': ['Keep listening after each answer', 'ప్రతి జవాబు తర్వాత వింటూ ఉండు', 'हर जवाब के बाद सुनती रहो'],
  'mv.set.convSub': ['Like a phone call. Say “stop” to end.', 'ఫోన్ కాల్ లా. “ఆపు” అంటే ముగుస్తుంది.', 'फ़ोन कॉल जैसा। “बस” बोलने पर खत्म।'],
  'mv.set.hey': ['Say “Hey Maya” inside the app', 'యాప్ లో “హే మాయ” అనండి', 'ऐप में “हे माया” बोलिए'],
  'mv.set.heySub': ['Works while Maya is open', 'మాయ తెరిచి ఉన్నప్పుడు పనిచేస్తుంది', 'माया खुली हो तब काम करता है'],
  'mv.set.lang': ['Language I listen in', 'నేను వినే భాష', 'मैं किस भाषा में सुनूँ'],
  'mv.set.langApp': ['Same as the app', 'యాప్ భాషే', 'ऐप वाली भाषा'],
  'mv.set.langAuto': ['Find it by listening (Android 13+)', 'వింటూనే గుర్తించు (Android 13+)', 'सुनकर पहचानो (Android 13+)'],
  'mv.set.voice': ['Maya’s voice', 'మాయ గొంతు', 'माया की आवाज़'],
  'mv.set.voiceAuto': ['Best voice (automatic)', 'ఉత్తమ గొంతు (ఆటోమేటిక్)', 'सबसे अच्छी आवाज़ (अपने आप)'],
  'mv.set.voiceN': ['Voice {n}', 'గొంతు {n}', 'आवाज़ {n}'],
  'mv.set.voiceNet': ['needs internet', 'ఇంటర్నెట్ కావాలి', 'इंटरनेट चाहिए'],
  'mv.set.preview': ['▶ Hear this voice', '▶ ఈ గొంతు వినండి', '▶ यह आवाज़ सुनें'],
  'mv.set.previewText': ['Hello, I am Maya. I can tell you what you spent today.', 'నమస్కారం, నేను మాయ. ఈ రోజు మీరు ఎంత ఖర్చు చేశారో చెప్పగలను.', 'नमस्ते, मैं माया हूँ। आज आपने कितना खर्च किया, बता सकती हूँ।'],
  'mv.set.noVoices': ['No voice found for this language.', 'ఈ భాషకు గొంతు దొరకలేదు.', 'इस भाषा की आवाज़ नहीं मिली।'],
  'mv.set.speed': ['Speed', 'వేగం', 'रफ़्तार'],
  'mv.set.pitch': ['Voice tone', 'గొంతు స్వరం', 'आवाज़ का सुर'],
  'mv.set.slower': ['Slower', 'నెమ్మదిగా', 'धीमा'],
  'mv.set.faster': ['Faster', 'వేగంగా', 'तेज़'],
  'mv.set.lower': ['Lower', 'తక్కువ', 'कम'],
  'mv.set.higher': ['Higher', 'ఎక్కువ', 'ज़्यादा'],
  'mv.set.offlineVoice': ['Read money words only with offline voices', 'డబ్బు విషయాలు ఆఫ్‌లైన్ గొంతుతోనే చదువు', 'पैसे की बातें सिर्फ़ ऑफ़लाइन आवाज़ से पढ़ो'],
  'mv.set.offlineVoiceSub': ['Your amounts are never sent to the internet to be spoken.', 'మీ మొత్తాలు చదవడానికి ఇంటర్నెట్ కి వెళ్ళవు.', 'आपकी रकम बोलने के लिए इंटरनेट पर नहीं जाती।'],
  'mv.set.online': ['Listen online if the phone has no offline pack', 'ఆఫ్‌లైన్ ప్యాక్ లేకపోతే ఆన్‌లైన్‌లో వినండి', 'ऑफ़लाइन पैक न हो तो ऑनलाइन सुनो'],
  'mv.set.onlineSub': ['Your voice then goes to Google’s listener, only while you speak. Off is safest.', 'అప్పుడు మీ గొంతు మీరు మాట్లాడేటప్పుడు మాత్రమే Google కి వెళ్తుంది. ఆఫ్ లో ఉంచడం సురక్షితం.', 'तब आपकी आवाज़ सिर्फ़ बोलते समय Google के पास जाती है। बंद रखना सबसे सुरक्षित।'],
  'mv.set.mic': ['Microphone permission', 'మైక్ అనుమతి', 'माइक की अनुमति'],
  'mv.set.micOn': ['Allowed', 'అనుమతి ఉంది', 'अनुमति है'],
  'mv.set.micOff': ['Not allowed yet', 'ఇంకా అనుమతి లేదు', 'अभी अनुमति नहीं'],
  'mv.set.micAllow': ['Allow', 'అనుమతించు', 'अनुमति दें'],
  'mv.set.wake': ['Say “Hey Maya” anytime', 'ఎప్పుడైనా “హే మాయ” అనండి', 'कभी भी “हे माया” बोलिए'],
  'mv.set.wakeSub': ['Listens on this phone only. Shows a notification while on.', 'ఈ ఫోన్ లోనే వింటుంది. ఆన్ లో ఉన్నప్పుడు నోటిఫికేషన్ కనిపిస్తుంది.', 'सिर्फ़ इसी फ़ोन में सुनती है। चालू रहने पर नोटिफ़िकेशन दिखता है।'],
  'mv.set.wakeOn': ['On', 'ఆన్', 'चालू'],
  'mv.set.wakeUnavailable': ['Not available on this phone', 'ఈ ఫోన్ లో లేదు', 'इस फ़ोन में उपलब्ध नहीं'],
  'mv.set.quiet': ['Not at night ({from} to {to})', 'రాత్రి వద్దు ({from} నుండి {to})', 'रात में नहीं ({from} से {to})'],
  'mv.set.assistant': ['Use Maya as my phone assistant', 'మాయను ఫోన్ అసిస్టెంట్ గా వాడండి', 'माया को फ़ोन असिस्टेंट बनाइए'],
  'mv.set.assistantSub': ['Long-press the power or home button to open Maya', 'పవర్ లేదా హోమ్ బటన్ ఎక్కువసేపు నొక్కితే మాయ తెరుచుకుంటుంది', 'पावर या होम बटन देर तक दबाने पर माया खुलेगी'],
  'mv.set.assistantOn': ['Maya is your phone assistant', 'మాయ మీ ఫోన్ అసిస్టెంట్', 'माया आपकी फ़ोन असिस्टेंट है'],
  'mv.set.assistantOpen': ['Choose in phone settings', 'ఫోన్ సెట్టింగ్స్ లో ఎంచుకోండి', 'फ़ोन सेटिंग में चुनें'],
  'mv.set.test': ['Test Maya', 'మాయను పరీక్షించండి', 'माया को टेस्ट करें'],
  'mv.set.testSub': ['Hear her say hello', 'హలో చెప్పడం వినండి', 'उसे नमस्ते बोलते सुनें'],
  'mv.set.restore': ['Restore defaults', 'మొదటి సెట్టింగ్స్ కి తిరిగి', 'शुरुआती सेटिंग वापस'],
  'mv.set.restored': ['Maya settings restored', 'మాయ సెట్టింగ్స్ తిరిగి వచ్చాయి', 'माया की सेटिंग वापस आ गईं'],
  'mv.set.installVoice': ['Install a Telugu / Hindi voice', 'తెలుగు / హిందీ గొంతు ఇన్‌స్టాల్ చేయండి', 'तेलुगु / हिंदी आवाज़ इंस्टॉल करें'],

  // "Hey Maya anytime" disclosure
  'mv.wake.title': ['Turn on “Hey Maya” anytime?', '“హే మాయ” ఎప్పుడైనా ఆన్ చేయాలా?', '“हे माया” कभी भी चालू करें?'],
  'mv.wake.what': ['Maya will keep the microphone on in the background to hear only the words “Hey Maya”.', 'నేపథ్యంలో మైక్ ఆన్ లో ఉంచి “హే మాయ” మాత్రమే వింటుంది.', 'माया बैकग्राउंड में माइक चालू रखकर सिर्फ़ “हे माया” सुनेगी।'],
  'mv.wake.stays': ['Sound is checked on this phone and thrown away at once. Nothing is recorded or sent anywhere.', 'శబ్దం ఈ ఫోన్ లోనే చూసి వెంటనే వదిలేస్తుంది. ఏదీ రికార్డ్ అవదు, ఎక్కడికీ వెళ్ళదు.', 'आवाज़ इसी फ़ोन में जाँचकर तुरंत हटा दी जाती है। कुछ रिकॉर्ड या भेजा नहीं जाता।'],
  'mv.wake.cost': ['A one-time download of about {mb} MB. It uses a little battery. A notification shows while it is on.', 'సుమారు {mb} MB ఒక్కసారి డౌన్‌లోడ్ అవుతుంది. కొంచెం బ్యాటరీ వాడుతుంది. ఆన్ లో ఉన్నప్పుడు నోటిఫికేషన్ కనిపిస్తుంది.', 'लगभग {mb} MB एक बार डाउनलोड होगा। थोड़ी बैटरी लगेगी। चालू रहने पर नोटिफ़िकेशन दिखेगा।'],
  'mv.wake.off': ['Turn it off any time here, or with “Turn off” in the notification. It also stops when you sign out or when a call comes.', 'ఇక్కడ లేదా నోటిఫికేషన్ లో “ఆఫ్” తో ఎప్పుడైనా ఆపవచ్చు. సైన్ అవుట్ చేసినప్పుడు లేదా కాల్ వచ్చినప్పుడు కూడా ఆగుతుంది.', 'यहाँ या नोटिफ़िकेशन के “बंद करें” से कभी भी बंद करें। साइन आउट या कॉल आने पर भी रुक जाती है।'],
  'mv.wake.agree': ['Download and turn on', 'డౌన్‌లోడ్ చేసి ఆన్ చేయండి', 'डाउनलोड करके चालू करें'],
  'mv.wake.downloading': ['Downloading… {n}%', 'డౌన్‌లోడ్ అవుతోంది… {n}%', 'डाउनलोड हो रहा है… {n}%'],
  'mv.wake.failed': ['Could not turn it on. Check your internet and try again.', 'ఆన్ చేయలేకపోయాను. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి.', 'चालू नहीं हो सका। इंटरनेट देखकर फिर कोशिश कीजिए।'],
  'mv.wake.refused': ['Android did not allow it now. Open MoneyTrack and try again.', 'ఇప్పుడు Android అనుమతించలేదు. MoneyTrack తెరిచి మళ్ళీ ప్రయత్నించండి.', 'अभी Android ने अनुमति नहीं दी। MoneyTrack खोलकर फिर कोशिश कीजिए।'],
  'mv.wake.heard': ['Maya is listening', 'మాయ వింటోంది', 'माया सुन रही है'],
  // first-open polish (premium Maya screen)
  'mq.empty': ['Ask me anything about your money', 'మీ డబ్బు గురించి ఏదైనా అడగండి', 'अपने पैसों के बारे में कुछ भी पूछिए'],
  'mq.chip.spent': ['Spent today?', 'ఈరోజు ఖర్చు?', 'आज का खर्च?'],
  'mq.chip.owe': ['Who owes me?', 'నాకు ఎవరు ఇవ్వాలి?', 'मुझे कौन देगा?'],
  'mq.chip.add': ['Add ₹200 food', '₹200 భోజనం రాయి', '₹200 खाना जोड़ो'],
  'mq.chip.reports': ['Open reports', 'రిపోర్టులు తెరువు', 'रिपोर्ट खोलो'],
  'mq.placeholder': ['Ask Maya…', 'మాయను అడగండి…', 'माया से पूछिए…'],
  'mq.st.listening': ['Listening', 'వింటున్నాను', 'सुन रही हूँ'],
  'mq.st.thinking': ['Thinking', 'ఆలోచిస్తున్నాను', 'सोच रही हूँ'],
  'mq.st.speaking': ['Speaking', 'చెబుతున్నాను', 'बोल रही हूँ'],
  'mq.st.moment': ['One moment…', 'ఒక్క క్షణం…', 'एक पल…'],
  'mq.consent.title': ['Allow Maya’s AI for this?', 'దీనికి మాయ AI వాడొచ్చా?', 'इसके लिए माया का AI चलाएँ?'],
  'mq.consent.body': ['Only your question and a few totals are sent. Never bank details. Turn it off any time in Settings › Maya.', 'మీ ప్రశ్న, కొన్ని మొత్తాలు మాత్రమే వెళ్తాయి. బ్యాంక్ వివరాలు కాదు. సెట్టింగ్స్ › మాయలో ఎప్పుడైనా ఆపవచ్చు.', 'सिर्फ़ आपका सवाल और कुछ कुल रकमें जाती हैं। बैंक की जानकारी कभी नहीं। सेटिंग › माया में कभी भी बंद करें।'],
  'mq.consent.free': ['On Google’s free plan, Google may use what is sent to improve its products.', 'Google ఉచిత ప్లాన్‌లో, పంపినది Google తన సేవలు మెరుగుపరచడానికి వాడవచ్చు.', 'Google के मुफ़्त प्लान पर, भेजी गई जानकारी Google अपनी सेवाएँ सुधारने में इस्तेमाल कर सकता है।'],
  'mq.consent.allow': ['Allow', 'అనుమతించు', 'अनुमति दें'],
  'mq.change': ['Change', 'మార్చు', 'बदलें'],
  'mq.yes': ['Yes', 'అవును', 'हाँ'],
  'mq.no': ['No', 'వద్దు', 'नहीं'],
  'mq.cantDo': ['I can’t do that yet.', 'అది ఇంకా చేయలేను.', 'यह मैं अभी नहीं कर सकती।'],
  'mq.openSettings': ['Open settings', 'సెట్టింగ్స్ తెరువు', 'सेटिंग खोलें'],
  'mq.allowOnline': ['Allow online listening', 'ఆన్‌లైన్‌లో వినడానికి అనుమతించు', 'ऑनलाइन सुनने दें'],
  'mq.retry': ['Try again', 'మళ్ళీ ప్రయత్నించు', 'फिर कोशिश करें'],
} as const satisfies Record<string, Row>;

export type MayaVoiceKey = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<MayaVoiceKey, string>;

export const mayaVoice = { en: pick(0), te: pick(1), hi: pick(2) };
