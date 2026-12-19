/**
 * Maya strings (en / te / hi). Merged ON TOP of the base dictionaries by src/i18n/index.ts, so the
 * few base keys repeated here (Ask -> Maya naming, "it only reads" fact) are overridden.
 * Placeholders: {name}. Every key must exist in all three languages with the same placeholders.
 */
export const mayaEn = {
  // naming overrides (base keys)
  'home.tile.ask': 'Talk to Maya',
  'home.tile.askSub': 'Ask by voice or by typing',
  'ask.title': 'Maya',
  'ask.fact.1':
    'Maya never sends money. Before she saves anything she shows a card and waits for your “Yes”.',
  'ask.fine':
    'You can turn this off any time in Settings › Maya (AI). Simple commands and “Things we noticed” keep working without it.',
  'aiset.title': 'Maya (AI answers)',
  'aiset.open': 'Talk to Maya',
  'aiset.openHint': 'Opens Maya',
  'set.ai': 'Maya (AI helper)',

  // screen
  'maya.sub': 'Talk or type. Maya helps you with your money.',
  'maya.subDemo':
    'Talk or type. These are sample answers — nothing leaves your phone.',
  'maya.greeting':
    'Hello, I am Maya. Ask me about your money, or tell me what you paid or received.',
  'maya.you': 'You',
  'maya.name': 'Maya',
  'maya.new': '＋ New chat',
  'maya.newA11y': 'Clear this chat and start again',
  'maya.guide.1':
    'Tap the big gold button and speak. Maya listens, then answers out loud.',
  'maya.guide.2': 'Or type in the box at the bottom.',
  'maya.guide.3':
    'Before Maya saves anything, she shows a card. Tap “Yes” only if it is right.',

  // mic
  'maya.mic.tap': 'Tap to talk',
  'maya.mic.listening': 'Listening… speak now',
  'maya.mic.thinking': 'Thinking…',
  'maya.mic.speaking': 'Speaking… tap to stop',
  'maya.mic.on': '🎤 Microphone is on',
  'maya.mic.a11yTalk': 'Talk to Maya',
  'maya.mic.a11yStop': 'Stop listening',
  'maya.mic.a11yInterrupt': 'Stop Maya talking and listen to me',
  'maya.stop': '■ Stop',
  'maya.stopA11y': 'Stop Maya',
  'maya.oneMoment': 'One moment…',
  'maya.waking':
    'Waking up the server. The first question of the day can take up to a minute.',

  // suggestions
  'maya.try': 'You can say',
  'maya.sugg.today': 'How much did I spend today?',
  'maya.sugg.month': 'How much did I spend this month?',
  'maya.sugg.review': 'Which payments need review?',
  'maya.sugg.cash': 'I paid 200 cash for vegetables',
  'maya.sugg.owe': 'Who owes me money?',
  'maya.sugg.people': 'Open People',
  'maya.trySay': 'Say: {q}',
  'maya.reviewEntry': '✅ Review pending payments',
  'maya.reviewEntrySub': 'Maya asks about each one. You answer.',

  // local answers
  'maya.spend.today': 'You spent {amount} today.',
  'maya.spend.yesterday': 'You spent {amount} yesterday.',
  'maya.spend.month': 'You have spent {amount} this month so far.',
  'maya.review.count.one':
    '1 payment needs review. Say “review pending payments” to go through it.',
  'maya.review.count.other':
    '{n} payments need review. Say “review pending payments” to go through them one by one.',
  'maya.review.none': 'Nothing needs review. Well done!',
  'maya.lang.changed': 'Okay, I will talk in English now.',
  'maya.privacy.on': 'Privacy mode is on. Amounts are hidden.',
  'maya.privacy.off': 'Privacy mode is off. Amounts are shown.',
  'maya.opening': 'Opening it now.',
  'maya.undo': '↶ Undo',
  'maya.undone': 'Undone.',

  // review walkthrough
  'maya.review.askOut': '{amount} paid to {who} on {date}. What was it for?',
  'maya.review.askIn':
    '{amount} received from {who} on {date}. What was it for?',
  'maya.review.someone': 'someone',
  'maya.review.saved': 'Saved: {purpose}.',
  'maya.review.skipped': 'Skipped.',
  'maya.review.done': 'All done. You answered {n} of {total}.',
  'maya.review.stopped': 'Okay, stopped. The rest are still in Review.',
  'maya.review.progress': 'Payment {i} of {n}',
  'maya.review.skip': 'Skip this one',
  'maya.review.stopBtn': 'Stop review',
  'maya.review.hint': 'Say what it was for, like “groceries”. Or say “skip”.',

  // confirmation cards
  'maya.confirm.cashIn': 'Should I record {amount} as received from {who}?',
  'maya.confirm.cashInNoOne': 'Should I record {amount} as money received?',
  'maya.confirm.cashOut': 'Should I record {amount} as paid to {who}?',
  'maya.confirm.cashOutNoOne': 'Should I record {amount} as money paid?',
  'maya.confirm.dueIn': 'Should I note that {who} will give you {amount}?',
  'maya.confirm.dueOut': 'Should I note that you will give {who} {amount}?',
  'maya.confirm.person': 'Should I add {who} to your people?',
  'maya.confirm.check': 'Please check this change:',
  'maya.confirm.for': 'For: {purpose}',
  'maya.confirm.newPerson': '{who} is new — they will be added to People.',
  'maya.confirm.yes': '✓ Yes, save it',
  'maya.confirm.no': '✕ No',
  'maya.confirm.change': '✎ Change',
  'maya.confirm.amountLabel': 'Amount in rupees',
  'maya.confirm.whoLabel': 'Name',
  'maya.confirm.purposeLabel': 'What was it for?',
  'maya.confirm.saveChanged': '✓ Save with these changes',
  'maya.confirm.saving': 'Saving…',
  'maya.confirm.saved': '✓ Saved',
  'maya.confirm.savedSay': 'Done. I saved it.',
  'maya.confirm.cancelled': 'Not saved',
  'maya.confirm.cancelledSay': 'Okay, I did not save it.',
  'maya.confirm.expired': 'That card is too old. Please ask again.',
  'maya.confirm.failed': 'Could not save. Please try again.',
  'maya.confirm.badAmount': 'Please type an amount, like 500.',
  'maya.confirm.open': 'Open the payment',

  // errors and fallbacks
  'maya.err.offline':
    'You are offline. Opening screens, privacy mode and language still work.',
  'maya.err.limit':
    'You have used today’s AI questions. Simple commands still work.',
  'maya.err.unavailable':
    'I can’t reach the AI right now. Here is what I can still do:',
  'maya.err.timeout': 'That took too long. Please try again.',
  'maya.err.other': 'Something went wrong. Please try again.',
  'maya.err.retry': '↻ Try again',
  'maya.err.noMic':
    'Voice isn’t available on this phone. You can type instead.',
  'maya.err.micDenied':
    'Maya needs the microphone to hear you. You can also type.',
  'maya.err.micBlocked':
    'The microphone is turned off for MoneyTrack. Open phone settings to allow it, or type instead.',
  'maya.err.openSettings': 'Open phone settings',
  'maya.err.noMatch': 'I didn’t catch that. Please try again, a little slower.',
  'maya.err.langStt':
    'Voice typing for this language isn’t installed on this phone. Please type, or install it in Google settings.',
  'maya.err.network':
    'Voice typing for this language needs internet right now.',
  'maya.err.noVoice':
    'This phone has no voice for this language, so Maya will show answers as text.',
  'maya.offline.notice': "You're offline. I can still help with some actions.",
  'maya.offline.stale':
    'Saved on your phone, as of {time}. It may be out of date.',
  'maya.offline.later':
    'That needs internet. I will not guess. Please try again when you are online.',
  'maya.offlineTitle': 'Things I can do without the AI',

  // consent (AI answers)
  'maya.consent.head': 'Let Maya answer questions',
  'maya.consent.body':
    'For questions, Maya uses Google’s AI (Gemini). Simple commands like “open People” work without it.',
  'maya.consent.allow': '✓ Yes, allow',
  'maya.consent.simple': 'Use simple commands only',
  'maya.consent.what': 'What is shared?',
  'maya.consent.needed':
    'To answer that I need your OK to use Google’s AI. Tap “Yes, allow” above.',
  'maya.consent.freeTier':
    'Note: on Google’s free plan, Google may use what is sent to improve its products.',

  // input
  'maya.input.placeholder': 'Or type here…',
  'maya.input.a11y': 'Type a message to Maya',
  'maya.send': 'Send',
  'maya.sendA11y': 'Send to Maya',
  'maya.debug': 'Timings (developer only)',

  // payment entry point
  'maya.payment.ask': '🎙 Ask Maya about this payment',
  'maya.payment.askSub': 'Ask a question or make a change by voice',
  'maya.payment.hello':
    'I am looking at the {amount} payment. What would you like to know or change?',
};

export type MayaKey = keyof typeof mayaEn;

export const mayaTe: Record<MayaKey, string> = {
  'home.tile.ask': 'మాయాతో మాట్లాడండి',
  'home.tile.askSub': 'మాటతో లేదా టైప్ చేసి అడగండి',
  'ask.title': 'మాయా',
  'ask.fact.1':
    'మాయా ఎప్పుడూ డబ్బు పంపదు. ఏదైనా సేవ్ చేసే ముందు ఒక కార్డు చూపించి మీ “అవును” కోసం ఆగుతుంది.',
  'ask.fine':
    'సెట్టింగ్స్ › మాయా (AI) లో ఎప్పుడైనా ఆఫ్ చేయొచ్చు. సాధారణ ఆదేశాలు, “మేము గమనించినవి” అది లేకుండానే పనిచేస్తాయి.',
  'aiset.title': 'మాయా (AI జవాబులు)',
  'aiset.open': 'మాయాతో మాట్లాడండి',
  'aiset.openHint': 'మాయాను తెరుస్తుంది',
  'set.ai': 'మాయా (AI సహాయకురాలు)',

  'maya.sub':
    'మాట్లాడండి లేదా టైప్ చేయండి. మీ డబ్బు విషయంలో మాయా సహాయం చేస్తుంది.',
  'maya.subDemo':
    'మాట్లాడండి లేదా టైప్ చేయండి. ఇవి నమూనా జవాబులు — ఏదీ మీ ఫోన్ బయటకు వెళ్ళదు.',
  'maya.greeting':
    'నమస్కారం, నేను మాయా. మీ డబ్బు గురించి అడగండి, లేదా మీరు ఇచ్చింది, తీసుకున్నది చెప్పండి.',
  'maya.you': 'మీరు',
  'maya.name': 'మాయా',
  'maya.new': '＋ కొత్త మాట',
  'maya.newA11y': 'ఈ మాటలు తీసేసి మళ్ళీ మొదలుపెట్టండి',
  'maya.guide.1':
    'పెద్ద బంగారు బటన్ నొక్కి మాట్లాడండి. మాయా విని, గట్టిగా జవాబు చెబుతుంది.',
  'maya.guide.2': 'లేదా కింద ఉన్న పెట్టెలో టైప్ చేయండి.',
  'maya.guide.3':
    'ఏదైనా సేవ్ చేసే ముందు మాయా ఒక కార్డు చూపిస్తుంది. సరైనదైతేనే “అవును” నొక్కండి.',

  'maya.mic.tap': 'మాట్లాడటానికి నొక్కండి',
  'maya.mic.listening': 'వింటున్నాను… ఇప్పుడు మాట్లాడండి',
  'maya.mic.thinking': 'ఆలోచిస్తున్నాను…',
  'maya.mic.speaking': 'మాట్లాడుతున్నాను… ఆపడానికి నొక్కండి',
  'maya.mic.on': '🎤 మైక్రోఫోన్ ఆన్‌లో ఉంది',
  'maya.mic.a11yTalk': 'మాయాతో మాట్లాడండి',
  'maya.mic.a11yStop': 'వినడం ఆపండి',
  'maya.mic.a11yInterrupt': 'మాయా మాట్లాడటం ఆపి నా మాట వినండి',
  'maya.stop': '■ ఆపు',
  'maya.stopA11y': 'మాయాను ఆపండి',
  'maya.oneMoment': 'ఒక్క క్షణం…',
  'maya.waking':
    'సర్వర్ మేల్కొంటోంది. రోజులో మొదటి ప్రశ్నకు ఒక నిమిషం వరకు పట్టొచ్చు.',

  'maya.try': 'మీరు ఇలా అనొచ్చు',
  'maya.sugg.today': 'ఈరోజు నేను ఎంత ఖర్చు పెట్టాను?',
  'maya.sugg.month': 'ఈ నెల నేను ఎంత ఖర్చు పెట్టాను?',
  'maya.sugg.review': 'ఏ చెల్లింపులు చూడాలి?',
  'maya.sugg.cash': 'కూరగాయల కోసం 200 నగదు ఇచ్చాను',
  'maya.sugg.owe': 'నాకు ఎవరు డబ్బు ఇవ్వాలి?',
  'maya.sugg.people': 'మనుషులు తెరువు',
  'maya.trySay': 'అనండి: {q}',
  'maya.reviewEntry': '✅ పెండింగ్ చెల్లింపులు చూడండి',
  'maya.reviewEntrySub': 'మాయా ఒక్కొక్కటి అడుగుతుంది. మీరు జవాబు చెప్పండి.',

  'maya.spend.today': 'ఈరోజు మీరు {amount} ఖర్చు పెట్టారు.',
  'maya.spend.yesterday': 'నిన్న మీరు {amount} ఖర్చు పెట్టారు.',
  'maya.spend.month': 'ఈ నెల ఇప్పటివరకు మీరు {amount} ఖర్చు పెట్టారు.',
  'maya.review.count.one':
    '1 చెల్లింపు చూడాలి. దాన్ని చూడటానికి “పెండింగ్ చెల్లింపులు చూడండి” అనండి.',
  'maya.review.count.other':
    '{n} చెల్లింపులు చూడాలి. ఒక్కొక్కటి చూడటానికి “పెండింగ్ చెల్లింపులు చూడండి” అనండి.',
  'maya.review.none': 'చూడాల్సినవి ఏమీ లేవు. బాగుంది!',
  'maya.lang.changed': 'సరే, ఇకపై తెలుగులో మాట్లాడతాను.',
  'maya.privacy.on': 'ప్రైవసీ మోడ్ ఆన్. మొత్తాలు దాచబడ్డాయి.',
  'maya.privacy.off': 'ప్రైవసీ మోడ్ ఆఫ్. మొత్తాలు కనిపిస్తాయి.',
  'maya.opening': 'ఇప్పుడే తెరుస్తున్నాను.',
  'maya.undo': '↶ వెనక్కి',
  'maya.undone': 'వెనక్కి తీసుకున్నాను.',

  'maya.review.askOut': '{date} న {who} కి {amount} ఇచ్చారు. అది దేని కోసం?',
  'maya.review.askIn': '{date} న {who} నుండి {amount} వచ్చింది. అది దేని కోసం?',
  'maya.review.someone': 'ఎవరో',
  'maya.review.saved': 'సేవ్ చేశాను: {purpose}.',
  'maya.review.skipped': 'వదిలేశాను.',
  'maya.review.done': 'అయిపోయింది. {total} లో {n} కి జవాబు చెప్పారు.',
  'maya.review.stopped': 'సరే, ఆపాను. మిగిలినవి రివ్యూలో ఉన్నాయి.',
  'maya.review.progress': '{n} లో {i}వ చెల్లింపు',
  'maya.review.skip': 'ఇది వదిలేయండి',
  'maya.review.stopBtn': 'రివ్యూ ఆపండి',
  'maya.review.hint':
    'అది దేని కోసమో చెప్పండి, ఉదా. “కిరాణా”. లేదా “తర్వాత” అనండి.',

  'maya.confirm.cashIn': '{who} నుండి {amount} వచ్చినట్లు నమోదు చేయాలా?',
  'maya.confirm.cashInNoOne': '{amount} వచ్చినట్లు నమోదు చేయాలా?',
  'maya.confirm.cashOut': '{who} కి {amount} ఇచ్చినట్లు నమోదు చేయాలా?',
  'maya.confirm.cashOutNoOne': '{amount} ఖర్చు చేసినట్లు నమోదు చేయాలా?',
  'maya.confirm.dueIn': '{who} మీకు {amount} ఇవ్వాలి అని రాసుకోవాలా?',
  'maya.confirm.dueOut': 'మీరు {who} కి {amount} ఇవ్వాలి అని రాసుకోవాలా?',
  'maya.confirm.person': '{who} ని మీ మనుషుల్లో చేర్చాలా?',
  'maya.confirm.check': 'ఈ మార్పు సరిచూడండి:',
  'maya.confirm.for': 'దేని కోసం: {purpose}',
  'maya.confirm.newPerson': '{who} కొత్త వ్యక్తి — మనుషుల్లో చేరుస్తాను.',
  'maya.confirm.yes': '✓ అవును, సేవ్ చేయి',
  'maya.confirm.no': '✕ వద్దు',
  'maya.confirm.change': '✎ మార్చు',
  'maya.confirm.amountLabel': 'మొత్తం (రూపాయలు)',
  'maya.confirm.whoLabel': 'పేరు',
  'maya.confirm.purposeLabel': 'దేని కోసం?',
  'maya.confirm.saveChanged': '✓ ఈ మార్పులతో సేవ్ చేయి',
  'maya.confirm.saving': 'సేవ్ చేస్తున్నాను…',
  'maya.confirm.saved': '✓ సేవ్ అయింది',
  'maya.confirm.savedSay': 'అయిపోయింది. సేవ్ చేశాను.',
  'maya.confirm.cancelled': 'సేవ్ చేయలేదు',
  'maya.confirm.cancelledSay': 'సరే, సేవ్ చేయలేదు.',
  'maya.confirm.expired': 'ఈ కార్డు పాతది అయిపోయింది. దయచేసి మళ్ళీ అడగండి.',
  'maya.confirm.failed': 'సేవ్ కాలేదు. మళ్ళీ ప్రయత్నించండి.',
  'maya.confirm.badAmount': 'దయచేసి మొత్తం టైప్ చేయండి, ఉదా. 500.',
  'maya.confirm.open': 'చెల్లింపు తెరువు',

  'maya.err.offline':
    'మీరు ఆఫ్‌లైన్‌లో ఉన్నారు. స్క్రీన్లు తెరవడం, ప్రైవసీ మోడ్, భాష మార్చడం పనిచేస్తాయి.',
  'maya.err.limit': 'ఈరోజు AI ప్రశ్నలు అయిపోయాయి. సాధారణ ఆదేశాలు పనిచేస్తాయి.',
  'maya.err.unavailable': 'ఇప్పుడు AI అందుబాటులో లేదు. నేను ఇవి చేయగలను:',
  'maya.err.timeout': 'చాలా సమయం పట్టింది. మళ్ళీ ప్రయత్నించండి.',
  'maya.err.other': 'ఏదో తప్పు జరిగింది. మళ్ళీ ప్రయత్నించండి.',
  'maya.err.retry': '↻ మళ్ళీ ప్రయత్నించు',
  'maya.err.noMic': 'ఈ ఫోన్‌లో మాట వినే సౌకర్యం లేదు. టైప్ చేయవచ్చు.',
  'maya.err.micDenied':
    'మీ మాట వినడానికి మాయాకు మైక్రోఫోన్ కావాలి. టైప్ కూడా చేయవచ్చు.',
  'maya.err.micBlocked':
    'MoneyTrack కి మైక్రోఫోన్ ఆఫ్ చేశారు. ఫోన్ సెట్టింగ్స్ తెరిచి అనుమతించండి, లేదా టైప్ చేయండి.',
  'maya.err.openSettings': 'ఫోన్ సెట్టింగ్స్ తెరువు',
  'maya.err.noMatch':
    'నాకు సరిగా వినిపించలేదు. కొంచెం నెమ్మదిగా మళ్ళీ చెప్పండి.',
  'maya.err.langStt':
    'ఈ భాషకు వాయిస్ టైపింగ్ ఈ ఫోన్‌లో లేదు. టైప్ చేయండి, లేదా Google సెట్టింగ్స్‌లో ఇన్‌స్టాల్ చేయండి.',
  'maya.err.network': 'ఈ భాషలో వాయిస్ టైపింగ్‌కు ఇప్పుడు ఇంటర్నెట్ కావాలి.',
  'maya.err.noVoice':
    'ఈ ఫోన్‌లో ఈ భాష గొంతు లేదు, అందుకే మాయా జవాబులు అక్షరాల్లో చూపిస్తుంది.',
  'maya.offline.notice':
    'మీరు ఆఫ్‌లైన్‌లో ఉన్నారు. కొన్ని పనులకు ఇంకా సహాయం చేయగలను.',
  'maya.offline.stale':
    'ఇది మీ ఫోన్‌లో {time} వరకు సేవ్ అయింది. పాతది కావచ్చు.',
  'maya.offline.later':
    'దీనికి ఇంటర్నెట్ కావాలి. నేను ఊహించి చెప్పను. ఆన్‌లైన్‌లో ఉన్నప్పుడు మళ్ళీ అడగండి.',
  'maya.offlineTitle': 'AI లేకుండా నేను చేయగలిగేవి',

  'maya.consent.head': 'ప్రశ్నలకు జవాబులు ఇవ్వడానికి మాయాకు అనుమతి ఇవ్వండి',
  'maya.consent.body':
    'ప్రశ్నలకు మాయా Google AI (Gemini) వాడుతుంది. “మనుషులు తెరువు” లాంటి సాధారణ ఆదేశాలు అది లేకుండానే పనిచేస్తాయి.',
  'maya.consent.allow': '✓ అవును, అనుమతించు',
  'maya.consent.simple': 'సాధారణ ఆదేశాలు మాత్రమే',
  'maya.consent.what': 'ఏం పంపుతారు?',
  'maya.consent.needed':
    'దానికి జవాబు ఇవ్వడానికి Google AI వాడటానికి మీ అనుమతి కావాలి. పైన “అవును, అనుమతించు” నొక్కండి.',
  'maya.consent.freeTier':
    'గమనిక: Google ఉచిత ప్లాన్‌లో, పంపిన సమాచారాన్ని Google తన సేవలు మెరుగుపరచడానికి వాడవచ్చు.',

  'maya.input.placeholder': 'లేదా ఇక్కడ టైప్ చేయండి…',
  'maya.input.a11y': 'మాయాకు సందేశం టైప్ చేయండి',
  'maya.send': 'పంపు',
  'maya.sendA11y': 'మాయాకు పంపండి',
  'maya.debug': 'సమయాలు (డెవలపర్ కోసం)',

  'maya.payment.ask': '🎙 ఈ చెల్లింపు గురించి మాయాను అడగండి',
  'maya.payment.askSub': 'మాటతో ప్రశ్న అడగండి లేదా మార్పు చేయండి',
  'maya.payment.hello':
    '{amount} చెల్లింపు చూస్తున్నాను. ఏం తెలుసుకోవాలి లేదా మార్చాలి?',
};

export const mayaHi: Record<MayaKey, string> = {
  'home.tile.ask': 'माया से बात करें',
  'home.tile.askSub': 'बोलकर या लिखकर पूछें',
  'ask.title': 'माया',
  'ask.fact.1':
    'माया कभी पैसे नहीं भेजती। कुछ भी सेव करने से पहले वह एक कार्ड दिखाकर आपकी “हाँ” का इंतज़ार करती है।',
  'ask.fine':
    'सेटिंग › माया (AI) में कभी भी बंद कर सकते हैं। आसान कमांड और “हमने क्या देखा” इसके बिना भी चलते रहेंगे।',
  'aiset.title': 'माया (AI जवाब)',
  'aiset.open': 'माया से बात करें',
  'aiset.openHint': 'माया खोलता है',
  'set.ai': 'माया (AI मददगार)',

  'maya.sub': 'बोलिए या लिखिए। माया आपके पैसों में मदद करती है।',
  'maya.subDemo':
    'बोलिए या लिखिए। ये नमूना जवाब हैं — कुछ भी फ़ोन से बाहर नहीं जाता।',
  'maya.greeting':
    'नमस्ते, मैं माया हूँ। अपने पैसों के बारे में पूछिए, या बताइए आपने क्या दिया या लिया।',
  'maya.you': 'आप',
  'maya.name': 'माया',
  'maya.new': '＋ नई बातचीत',
  'maya.newA11y': 'यह बातचीत मिटाकर फिर से शुरू करें',
  'maya.guide.1': 'बड़ा सुनहरा बटन दबाकर बोलिए। माया सुनकर ज़ोर से जवाब देगी।',
  'maya.guide.2': 'या नीचे वाले बॉक्स में लिखिए।',
  'maya.guide.3':
    'कुछ भी सेव करने से पहले माया एक कार्ड दिखाती है। सही हो तभी “हाँ” दबाइए।',

  'maya.mic.tap': 'बोलने के लिए दबाएँ',
  'maya.mic.listening': 'सुन रही हूँ… अब बोलिए',
  'maya.mic.thinking': 'सोच रही हूँ…',
  'maya.mic.speaking': 'बोल रही हूँ… रोकने के लिए दबाएँ',
  'maya.mic.on': '🎤 माइक्रोफ़ोन चालू है',
  'maya.mic.a11yTalk': 'माया से बात करें',
  'maya.mic.a11yStop': 'सुनना बंद करें',
  'maya.mic.a11yInterrupt': 'माया को रोककर मेरी बात सुनें',
  'maya.stop': '■ रोकें',
  'maya.stopA11y': 'माया को रोकें',
  'maya.oneMoment': 'एक पल…',
  'maya.waking':
    'सर्वर जाग रहा है। दिन के पहले सवाल में एक मिनट तक लग सकता है।',

  'maya.try': 'आप ऐसे बोल सकते हैं',
  'maya.sugg.today': 'आज मैंने कितना खर्च किया?',
  'maya.sugg.month': 'इस महीने मैंने कितना खर्च किया?',
  'maya.sugg.review': 'कौन से भुगतान जाँचने हैं?',
  'maya.sugg.cash': 'सब्ज़ी के लिए 200 नकद दिए',
  'maya.sugg.owe': 'मुझे किसे पैसे देने हैं, कौन मुझे देगा?',
  'maya.sugg.people': 'लोग खोलो',
  'maya.trySay': 'बोलें: {q}',
  'maya.reviewEntry': '✅ बाकी भुगतान जाँचें',
  'maya.reviewEntrySub': 'माया एक-एक करके पूछेगी। आप जवाब दें।',

  'maya.spend.today': 'आज आपने {amount} खर्च किए।',
  'maya.spend.yesterday': 'कल आपने {amount} खर्च किए।',
  'maya.spend.month': 'इस महीने अब तक आपने {amount} खर्च किए।',
  'maya.review.count.one':
    '1 भुगतान जाँचना है। उसे देखने के लिए “बाकी भुगतान जाँचें” बोलिए।',
  'maya.review.count.other':
    '{n} भुगतान जाँचने हैं। एक-एक करके देखने के लिए “बाकी भुगतान जाँचें” बोलिए।',
  'maya.review.none': 'जाँचने के लिए कुछ नहीं है। बहुत बढ़िया!',
  'maya.lang.changed': 'ठीक है, अब मैं हिंदी में बात करूँगी।',
  'maya.privacy.on': 'प्राइवेसी मोड चालू है। रकम छिपी हुई है।',
  'maya.privacy.off': 'प्राइवेसी मोड बंद है। रकम दिख रही है।',
  'maya.opening': 'अभी खोल रही हूँ।',
  'maya.undo': '↶ वापस लें',
  'maya.undone': 'वापस ले लिया।',

  'maya.review.askOut': '{date} को {who} को {amount} दिए। यह किसलिए था?',
  'maya.review.askIn': '{date} को {who} से {amount} मिले। यह किसलिए था?',
  'maya.review.someone': 'किसी',
  'maya.review.saved': 'सेव किया: {purpose}।',
  'maya.review.skipped': 'छोड़ दिया।',
  'maya.review.done': 'हो गया। आपने {total} में से {n} का जवाब दिया।',
  'maya.review.stopped': 'ठीक है, रोक दिया। बाकी रिव्यू में हैं।',
  'maya.review.progress': '{n} में से भुगतान {i}',
  'maya.review.skip': 'इसे छोड़ें',
  'maya.review.stopBtn': 'जाँच रोकें',
  'maya.review.hint': 'बताइए किसलिए था, जैसे “राशन”। या “छोड़ो” बोलिए।',

  'maya.confirm.cashIn': 'क्या {who} से {amount} मिले, यह दर्ज करूँ?',
  'maya.confirm.cashInNoOne': 'क्या {amount} मिले, यह दर्ज करूँ?',
  'maya.confirm.cashOut': 'क्या {who} को {amount} दिए, यह दर्ज करूँ?',
  'maya.confirm.cashOutNoOne': 'क्या {amount} खर्च हुए, यह दर्ज करूँ?',
  'maya.confirm.dueIn': 'क्या लिख लूँ कि {who} आपको {amount} देंगे?',
  'maya.confirm.dueOut': 'क्या लिख लूँ कि आप {who} को {amount} देंगे?',
  'maya.confirm.person': 'क्या {who} को आपके लोगों में जोड़ूँ?',
  'maya.confirm.check': 'कृपया यह बदलाव जाँचें:',
  'maya.confirm.for': 'किसलिए: {purpose}',
  'maya.confirm.newPerson': '{who} नए हैं — उन्हें लोगों में जोड़ दिया जाएगा।',
  'maya.confirm.yes': '✓ हाँ, सेव करें',
  'maya.confirm.no': '✕ नहीं',
  'maya.confirm.change': '✎ बदलें',
  'maya.confirm.amountLabel': 'रकम (रुपये)',
  'maya.confirm.whoLabel': 'नाम',
  'maya.confirm.purposeLabel': 'किसलिए था?',
  'maya.confirm.saveChanged': '✓ इन बदलावों के साथ सेव करें',
  'maya.confirm.saving': 'सेव हो रहा है…',
  'maya.confirm.saved': '✓ सेव हो गया',
  'maya.confirm.savedSay': 'हो गया। मैंने सेव कर दिया।',
  'maya.confirm.cancelled': 'सेव नहीं किया',
  'maya.confirm.cancelledSay': 'ठीक है, सेव नहीं किया।',
  'maya.confirm.expired': 'यह कार्ड पुराना हो गया। कृपया फिर से पूछिए।',
  'maya.confirm.failed': 'सेव नहीं हो पाया। फिर से कोशिश करें।',
  'maya.confirm.badAmount': 'कृपया रकम लिखें, जैसे 500।',
  'maya.confirm.open': 'भुगतान खोलें',

  'maya.err.offline':
    'आप ऑफ़लाइन हैं। स्क्रीन खोलना, प्राइवेसी मोड और भाषा बदलना चलता रहेगा।',
  'maya.err.limit': 'आज के AI सवाल पूरे हो गए। आसान कमांड चलते रहेंगे।',
  'maya.err.unavailable': 'अभी AI तक नहीं पहुँच पा रही। मैं ये कर सकती हूँ:',
  'maya.err.timeout': 'बहुत समय लग गया। फिर से कोशिश करें।',
  'maya.err.other': 'कुछ गड़बड़ हो गई। फिर से कोशिश करें।',
  'maya.err.retry': '↻ फिर से कोशिश करें',
  'maya.err.noMic': 'इस फ़ोन पर आवाज़ की सुविधा नहीं है। आप लिख सकते हैं।',
  'maya.err.micDenied':
    'आपको सुनने के लिए माया को माइक्रोफ़ोन चाहिए। आप लिख भी सकते हैं।',
  'maya.err.micBlocked':
    'MoneyTrack के लिए माइक्रोफ़ोन बंद है। फ़ोन सेटिंग खोलकर अनुमति दें, या लिखें।',
  'maya.err.openSettings': 'फ़ोन सेटिंग खोलें',
  'maya.err.noMatch': 'मैं ठीक से सुन नहीं पाई। कृपया थोड़ा धीरे फिर से बोलिए।',
  'maya.err.langStt':
    'इस भाषा की वॉइस टाइपिंग इस फ़ोन पर नहीं है। लिखिए, या Google सेटिंग में इंस्टॉल करें।',
  'maya.err.network': 'इस भाषा में वॉइस टाइपिंग के लिए अभी इंटरनेट चाहिए।',
  'maya.err.noVoice':
    'इस फ़ोन पर इस भाषा की आवाज़ नहीं है, इसलिए माया जवाब लिखकर दिखाएगी।',
  'maya.offline.notice': 'आप ऑफ़लाइन हैं. कुछ काम मैं अभी भी कर सकती हूँ.',
  'maya.offline.stale': 'यह आपके फ़ोन में {time} तक सेव था. पुराना हो सकता है.',
  'maya.offline.later':
    'इसके लिए इंटरनेट चाहिए. मैं अंदाज़ा नहीं लगाऊँगी. ऑनलाइन होने पर फिर पूछिए.',
  'maya.offlineTitle': 'AI के बिना मैं ये कर सकती हूँ',

  'maya.consent.head': 'माया को सवालों के जवाब देने दें',
  'maya.consent.body':
    'सवालों के लिए माया Google का AI (Gemini) इस्तेमाल करती है। “लोग खोलो” जैसे आसान कमांड इसके बिना चलते हैं।',
  'maya.consent.allow': '✓ हाँ, अनुमति दें',
  'maya.consent.simple': 'सिर्फ़ आसान कमांड',
  'maya.consent.what': 'क्या भेजा जाता है?',
  'maya.consent.needed':
    'इसका जवाब देने के लिए Google AI इस्तेमाल करने की आपकी अनुमति चाहिए। ऊपर “हाँ, अनुमति दें” दबाइए।',
  'maya.consent.freeTier':
    'ध्यान दें: Google के मुफ़्त प्लान पर, भेजी गई जानकारी Google अपनी सेवाएँ सुधारने में इस्तेमाल कर सकता है।',

  'maya.input.placeholder': 'या यहाँ लिखें…',
  'maya.input.a11y': 'माया को संदेश लिखें',
  'maya.send': 'भेजें',
  'maya.sendA11y': 'माया को भेजें',
  'maya.debug': 'समय (डेवलपर के लिए)',

  'maya.payment.ask': '🎙 इस भुगतान के बारे में माया से पूछें',
  'maya.payment.askSub': 'बोलकर सवाल पूछें या बदलाव करें',
  'maya.payment.hello':
    'मैं {amount} वाला भुगतान देख रही हूँ। क्या जानना या बदलना है?',
};

export const maya = { en: mayaEn, te: mayaTe, hi: mayaHi };
