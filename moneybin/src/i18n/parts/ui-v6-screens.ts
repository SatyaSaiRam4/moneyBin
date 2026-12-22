/**
 * Screens v6 (design builder D2): banks search-first, To get / To give explainer, people tags, settings status.
 * Each row is [English, Telugu, Hindi]. Registered last in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'v6s.bank.hint': [
    'Type your bank name to find it',
    'మీ బ్యాంక్ పేరు రాసి వెతకండి',
    'अपने बैंक का नाम लिखकर खोजें',
  ],
  'v6s.bank.yours': [
    'Your banks',
    'మీ బ్యాంకులు',
    'आपके बैंक',
  ],
  'v6s.bank.emptyTitle': [
    'No bank chosen yet',
    'ఇంకా బ్యాంక్ ఎంచుకోలేదు',
    'अभी कोई बैंक नहीं चुना',
  ],
  'v6s.bank.emptyBody': [
    'Search above and tap your bank to add it.',
    'పైన వెతికి, మీ బ్యాంక్ మీద నొక్కి జోడించండి.',
    'ऊपर खोजें और अपने बैंक पर टैप करके जोड़ें।',
  ],
  'v6s.bank.more': [
    'Keep typing to narrow the list',
    'జాబితా తగ్గించడానికి ఇంకా రాయండి',
    'सूची छोटी करने के लिए और लिखें',
  ],
  'v6s.bank.remove': [
    'Remove {bank}',
    '{bank} తీసివేయండి',
    '{bank} हटाएँ',
  ],
  'v6s.bank.added': [
    'Added',
    'జోడించారు',
    'जोड़ा गया',
  ],
  'v6s.due.title': [
    'How this works',
    'ఇది ఎలా పని చేస్తుంది',
    'यह कैसे काम करता है',
  ],
  'v6s.due.get': [
    'To get = money someone has to give you.',
    'రావాలి = ఎవరైనా మీకు ఇవ్వాల్సిన డబ్బు.',
    'मिलना है = किसी को आपके जो पैसे देने हैं।',
  ],
  'v6s.due.give': [
    'To give = money you have to give someone.',
    'ఇవ్వాలి = మీరు ఎవరికైనా ఇవ్వాల్సిన డబ్బు.',
    'देना है = आपको किसी को जो पैसे देने हैं।',
  ],
  'v6s.due.auto': [
    'Payments that arrive by SMS or app are saved automatically as Got or Paid. They do NOT become To get or To give by themselves.',
    'SMS లేదా యాప్ ద్వారా వచ్చే పేమెంట్లు ఆటోమేటిక్‌గా వచ్చినవి లేదా ఇచ్చినవి గా సేవ్ అవుతాయి. అవి వాటంతట అవే రావాలి లేదా ఇవ్వాలి కావు.',
    'SMS या ऐप से आने वाले पेमेंट अपने आप मिले या दिए के रूप में सेव होते हैं। वे अपने आप मिलना है या देना है नहीं बनते।',
  ],
  'v6s.due.how': [
    'Add a due yourself (Add due), or tell Maya: “Ravi borrowed 500”. When Ravi pays back, tap Paid back.',
    'మీరే బాకీ జోడించండి (బాకీ జోడించు), లేదా మాయకు చెప్పండి: “రవి 500 అప్పు తీసుకున్నాడు”. రవి తిరిగి ఇచ్చినప్పుడు తిరిగి ఇచ్చారు నొక్కండి.',
    'खुद उधार जोड़ें (उधार जोड़ें), या माया से कहें: “रवि ने 500 उधार लिए”। रवि लौटाए तो वापस मिला दबाएँ।',
  ],
  'v6s.due.gotIt': [
    'Got it',
    'అర్థమైంది',
    'समझ गया',
  ],
  'v6s.due.add': [
    'Add due',
    'బాకీ జోడించు',
    'उधार जोड़ें',
  ],
  'v6s.due.link': [
    'How this works',
    'ఇది ఎలా పని చేస్తుంది',
    'यह कैसे काम करता है',
  ],
  'v6s.due.line': [
    'A due is added by you or by Maya, never from an SMS.',
    'బాకీని మీరు లేదా మాయ జోడిస్తారు, SMS నుండి కాదు.',
    'उधार आप या माया जोड़ते हैं, SMS से नहीं।',
  ],
  'v6s.src.you': [
    'added by you',
    'మీరు జోడించారు',
    'आपने जोड़ा',
  ],
  'v6s.src.maya': [
    'from Maya',
    'మాయ నుండి',
    'माया से',
  ],
  'v6s.src.loan': [
    'from a loan payment',
    'లోన్ పేమెంట్ నుండి',
    'लोन पेमेंट से',
  ],
  'v6s.tag.get': [
    'To get {a}',
    'రావాలి {a}',
    'मिलना है {a}',
  ],
  'v6s.tag.give': [
    'To give {a}',
    'ఇవ్వాలి {a}',
    'देना है {a}',
  ],
  'v6s.tag.get.a': [
    'To get',
    'రావాలి',
    'मिलना है',
  ],
  'v6s.tag.give.a': [
    'To give',
    'ఇవ్వాలి',
    'देना है',
  ],
  'v6s.set.primary': [
    'Primary account',
    'ప్రధాన ఖాతా',
    'मुख्य खाता',
  ],
  'v6s.track.working': [
    'Working',
    'పని చేస్తోంది',
    'चालू है',
  ],
  'v6s.track.needs': [
    'Needs a permission',
    'అనుమతి కావాలి',
    'अनुमति चाहिए',
  ],
  'v6s.track.workingSub': [
    'Payments are saved on their own.',
    'పేమెంట్లు వాటంతట అవే సేవ్ అవుతున్నాయి.',
    'पेमेंट अपने आप सेव हो रहे हैं।',
  ],
  'v6s.track.needsSub': [
    'Tap Turn on to finish.',
    'పూర్తి చేయడానికి ఆన్ చేయి నొక్కండి.',
    'पूरा करने के लिए चालू करें दबाएँ।',
  ],
  'v6s.pp.addPerson': [
    'Add person',
    'వ్యక్తిని జోడించు',
    'व्यक्ति जोड़ें',
  ],
  'v6s.pp.sectionPeople': [
    'People',
    'వ్యక్తులు',
    'लोग',
  ],
  'v6s.set.sec.track': [
    'Tracking and banks',
    'ట్రాకింగ్, బ్యాంకులు',
    'ट्रैकिंग और बैंक',
  ],
  'v6s.set.sec.look': [
    'Maya and look',
    'మాయ, రూపం',
    'माया और रूप',
  ],
  'v6s.set.sec.safe': [
    'Safety and account',
    'భద్రత, ఖాతా',
    'सुरक्षा और खाता',
  ],
  'v6s.set.sec.help': [
    'Help',
    'సహాయం',
    'मदद',
  ],
} as const satisfies Record<string, Row>;

export type UiV6ScreensKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6ScreensKey, string> {
  const out = {} as Record<UiV6ScreensKey, string>;
  (Object.keys(ROWS) as UiV6ScreensKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Screens = { en: col(0), te: col(1), hi: col(2) };
