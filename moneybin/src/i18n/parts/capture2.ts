/**
 * Bank SMS catch-up strings ("Set up tracking" wizard + "Is tracking working?"). Each row is
 * [English, Telugu, Hindi]. Some keys override the older ones (the part tables win over the base).
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  // wizard
  'setup.step.smsSub2': [
    'Reads only bank messages, including the last 3 months. Personal chats are never read.',
    'బ్యాంక్ మెసేజ్‌లు మాత్రమే చదువుతుంది, గత 3 నెలలవి కూడా. పర్సనల్ చాట్‌లు చదవదు.',
    'सिर्फ़ बैंक के मैसेज पढ़ता है, पिछले 3 महीने के भी। निजी चैट कभी नहीं।',
  ],
  'setup.smsWhy': [
    'Why: your bank texts you every payment. MoneyTrack reads those texts, and only those, to note them for you. The phone asks for “receive” and “read” SMS together.',
    'ఎందుకు: బ్యాంక్ ప్రతి పేమెంట్‌ను మెసేజ్‌గా పంపుతుంది. ఆ మెసేజ్‌లను మాత్రమే MoneyTrack చదివి రాస్తుంది. ఫోన్ “receive”, “read” SMS అనుమతులు కలిపి అడుగుతుంది.',
    'क्यों: बैंक हर पेमेंट का मैसेज भेजता है। MoneyTrack सिर्फ़ वही मैसेज पढ़कर लिखता है। फ़ोन “receive” और “read” SMS की अनुमति साथ में माँगेगा।',
  ],
  'setup.found': [
    'Found {n} bank messages from the last 3 months. Saving them now.',
    'గత 3 నెలల్లో {n} బ్యాంక్ మెసేజ్‌లు దొరికాయి. ఇప్పుడు సేవ్ చేస్తున్నాం.',
    'पिछले 3 महीने के {n} बैंक मैसेज मिले। अभी सेव कर रहे हैं।',
  ],
  'setup.foundNone': [
    'No bank messages found yet. New ones will show up on their own.',
    'ఇంకా బ్యాంక్ మెసేజ్‌లు దొరకలేదు. కొత్తవి వాటంతట అవే వస్తాయి.',
    'अभी कोई बैंक मैसेज नहीं मिला। नए अपने आप आ जाएँगे।',
  ],
  'setup.restrictedBody2': [
    'This happens when an app is not installed from the Play Store. Open App info, tap the ⋮ menu, choose “Allow restricted settings”, then come back and tap “Turn on” for bank messages again.',
    'Play Store నుండి కాకుండా ఇన్‌స్టాల్ చేసిన యాప్‌లకు ఇలా జరుగుతుంది. యాప్ ఇన్ఫో తెరిచి, ⋮ మెనూ నొక్కి, “Allow restricted settings” ఎంచుకుని, తిరిగి వచ్చి బ్యాంక్ మెసేజ్‌ల కోసం మళ్లీ “ఆన్ చేయండి” నొక్కండి.',
    'Play Store के बाहर से इंस्टॉल किए ऐप में ऐसा होता है। ऐप इन्फो खोलिए, ⋮ मेन्यू दबाइए, “Allow restricted settings” चुनिए, फिर लौटकर बैंक मैसेज के लिए फिर से “चालू करें” दबाइए।',
  ],

  // "Is tracking working?"
  'track.smsPerm2': ['Bank SMS permission', 'బ్యాంక్ SMS అనుమతి', 'बैंक SMS अनुमति'],
  'track.smsPermOn2': [
    'Allowed. New bank SMS are saved the moment they arrive, and older ones are picked up when you open the app.',
    'అనుమతి ఉంది. కొత్త బ్యాంక్ SMS వచ్చిన వెంటనే సేవ్ అవుతాయి, పాతవి యాప్ తెరిచినప్పుడు వస్తాయి.',
    'अनुमति है। नए बैंक SMS आते ही सेव होते हैं, पुराने ऐप खोलने पर आ जाते हैं।',
  ],
  'track.smsPermOff2': [
    'Needed to note your bank payments. Tap the button, then Allow.',
    'బ్యాంక్ పేమెంట్లు రాయడానికి అవసరం. బటన్ నొక్కి, Allow చేయండి.',
    'बैंक पेमेंट लिखने के लिए ज़रूरी। बटन दबाइए, फिर Allow।',
  ],
  'track.lastInbox': [
    'Last bank SMS read from your inbox',
    'ఇన్‌బాక్స్ నుండి చివరిగా చదివిన బ్యాంక్ SMS',
    'इनबॉक्स से आख़िरी बार पढ़ा बैंक SMS',
  ],
  'track.lastInboxAt': [
    'Checked {when}. Payment messages found at that time: {n}.',
    'చివరి తనిఖీ {when}. అప్పుడు దొరికిన పేమెంట్ మెసేజ్‌లు: {n}.',
    'आख़िरी जाँच {when}। तब मिले पेमेंट मैसेज: {n}।',
  ],
  'track.lastInboxNever': [
    'Not checked yet. It runs when you open the app, once SMS is allowed.',
    'ఇంకా తనిఖీ చేయలేదు. SMS అనుమతి ఇచ్చాక యాప్ తెరిచినప్పుడు జరుగుతుంది.',
    'अभी जाँच नहीं हुई। SMS की अनुमति के बाद ऐप खोलने पर होगी।',
  ],
  'track.pending': [
    'Messages waiting to be saved: {n}',
    'సేవ్ కావాల్సిన మెసేజ్‌లు: {n}',
    'सेव होने का इंतज़ार कर रहे मैसेज: {n}',
  ],
  'track.pendingNone': [
    'Nothing is waiting. Everything found is already saved.',
    'ఏదీ వేచి లేదు. దొరికినవన్నీ సేవ్ అయ్యాయి.',
    'कुछ भी बाकी नहीं है। जो मिला वह सब सेव हो चुका है।',
  ],
  'track.pendingSome': [
    'They are saved to your account as soon as you are online.',
    'ఇంటర్నెట్ ఉన్న వెంటనే మీ ఖాతాలో సేవ్ అవుతాయి.',
    'इंटरनेट मिलते ही आपके खाते में सेव हो जाएँगे।',
  ],
  'track.smsUnknown2': [
    'We could not name your SMS app, but bank SMS are still read.',
    'మీ SMS యాప్ పేరు తెలియలేదు, అయినా బ్యాంక్ SMS చదువుతాం.',
    'आपके SMS ऐप का नाम नहीं मिला, फिर भी बैंक SMS पढ़े जाते हैं।',
  ],
  // account added from a bank SMS without asking
  'notif.account_added.title': ['Added {label}', '{label} చేర్చాము', '{label} जोड़ा गया'],
  'notif.account_added.body': [
    'Your bank sent a message about this account, so we added it. Not yours? Tap “Not mine”.',
    'మీ బ్యాంక్ ఈ ఖాతా గురించి మెసేజ్ పంపింది, అందుకే చేర్చాము. మీది కాకపోతే “నాది కాదు” నొక్కండి.',
    'आपके बैंक ने इस खाते के बारे में मैसेज भेजा, इसलिए जोड़ दिया। आपका नहीं है? “मेरा नहीं” दबाइए।',
  ],
  'nc.notMine': ['Not mine', 'నాది కాదు', 'मेरा नहीं'],
  'nc.notMineDone': [
    'OK. We removed it from your accounts.',
    'సరే. మీ ఖాతాల నుండి తీసేశాము.',
    'ठीक है। आपके खातों से हटा दिया।',
  ],
} as const satisfies Record<string, Row>;

export type Capture2Key = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<Capture2Key, string>;

export const capture2 = { en: pick(0), te: pick(1), hi: pick(2) };
