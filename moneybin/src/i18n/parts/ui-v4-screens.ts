/**
 * Premium (v4) screen strings: shorter labels for Home, People, Payments, Reports and friends.
 * Each row is [English, Telugu, Hindi]. Keys here may override older base keys (parts win).
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  // ---- People
  'v4.mn.get': ["You'll get", 'మీకు రావాలి', 'आपको मिलेगा'],
  'v4.mn.owe': ['You owe', 'మీరు ఇవ్వాలి', 'आपको देना है'],
  'v4.mn.a11y': [
    "You'll get {a}. You owe {b}. Open money to receive and pay.",
    'మీకు రావాలి {a}. మీరు ఇవ్వాలి {b}. తెరవండి.',
    'आपको मिलेगा {a}। आपको देना {b}। खोलें।',
  ],
  'v4.pd.activity': ['Activity', 'పేమెంట్లు', 'गतिविधि'],
  'v4.pd.details': ['Details', 'వివరాలు', 'विवरण'],
  'v4.pd.tabs': ['Person sections', 'విభాగాలు', 'हिस्से'],
  'v4.pd.clear': ['All settled', 'లెక్క సరిపోయింది', 'हिसाब बराबर'],
  'v4.pd.owesYou': ['Owes you {a}', 'మీకు {a} ఇవ్వాలి', 'आपको {a} देने हैं'],
  'v4.pd.youOwe': ['You owe {a}', 'మీరు {a} ఇవ్వాలి', 'आपको {a} देना है'],
  'v4.pd.pay': ['Pay', 'చెల్లించు', 'भेजें'],
  'v4.pd.remind': ['Remind', 'గుర్తు చేయి', 'याद दिलाएँ'],
  'v4.pd.add': ['Add', 'చేర్చు', 'जोड़ें'],

  // ---- Home
  'v4.home.add': ['Add', 'చేర్చండి', 'जोड़ें'],
  'v4.home.owes': ['Who owes', 'ఎవరు ఇవ్వాలి', 'किसे देना है'],
  'v4.home.maya': ['Maya', 'మాయ', 'माया'],
  'v4.home.answer': [
    '{n} to answer',
    '{n} జవాబులు కావాలి',
    '{n} जवाब बाकी',
  ],
  'v4.home.left': ['Left over', 'మిగిలింది', 'बचा'],

  // ---- Payments
  'v4.tx.totals': ['{n} payments', '{n} పేమెంట్లు', '{n} पेमेंट'],
  'v4.tx.more': ['More', 'మరిన్ని', 'और'],
} as const satisfies Record<string, Row>;

export type UiV4ScreensKey = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<UiV4ScreensKey, string>;

export const uiV4Screens = { en: pick(0), te: pick(1), hi: pick(2) };
