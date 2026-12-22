/**
 * Final premium + consistency pass: payment row hint, "All payments with" link, one combined
 * People filter, Home quick tiles. Each row is [English, Telugu, Hindi]. Registered LAST in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'pl.addWhatFor': ['Add what for', 'దేనికో జోడించండి', 'किसलिए, जोड़ें'],
  'pl.allWith': ['All payments with {name}', '{name} తో అన్ని పేమెంట్లు', '{name} के साथ सभी पेमेंट'],
  'pl.renameA11y': [
    'Name: {name}. Tap to change the name',
    'పేరు: {name}. పేరు మార్చడానికి నొక్కండి',
    'नाम: {name}. नाम बदलने के लिए दबाएँ',
  ],
  'pl.filter.all': ['All', 'అన్నీ', 'सभी'],
  'pl.filter.get': ['To get', 'రావాల్సింది', 'लेना है'],
  'pl.filter.give': ['To give', 'ఇవ్వాల్సింది', 'देना है'],
  'pl.filterA11y': ['Show people', 'వ్యక్తులను చూపించు', 'लोग दिखाएँ'],
  'pl.toAnswer': ['{n} to answer', '{n} జవాబులు', '{n} जवाब बाकी'],
  'pl.seeDues': ['All dues', 'అన్ని బాకీలు', 'सभी उधार'],
  'pl.home.addDue': ['Add due', 'బాకీ జోడించండి', 'उधार जोड़ें'],
  'pl.dues.tabsA11y': ['To get or to give', 'రావాల్సింది లేదా ఇవ్వాల్సింది', 'लेना या देना'],
  'pl.more': ['More', 'మరిన్ని', 'और'],
} as const satisfies Record<string, Row>;

export type UiV6PolishKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6PolishKey, string> {
  const out = {} as Record<UiV6PolishKey, string>;
  (Object.keys(ROWS) as UiV6PolishKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Polish = { en: col(0), te: col(1), hi: col(2) };
