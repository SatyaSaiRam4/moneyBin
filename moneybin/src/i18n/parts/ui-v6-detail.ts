/**
 * Design v6 (density pass): the one-screen payment detail, history card, bill photo + voice note.
 * Each row is [English, Telugu, Hindi]. Registered last in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'dt.from': ['From', 'ఎక్కడినుంచి', 'कहाँ से'],
  'dt.change': ['Change', 'మార్చు', 'बदलें'],
  'dt.whatForPh': ['What was it for? e.g. books', 'దేనికోసం? ఉదా. పుస్తకాలు', 'किस लिए? जैसे किताबें'],
  'dt.save': ['Save', 'సేవ్', 'सेव'],
  'dt.chip.food': ['Food', 'భోజనం', 'खाना'],
  'dt.chip.groceries': ['Groceries', 'కిరాణా', 'किराना'],
  'dt.chip.bills': ['Bills', 'బిల్లులు', 'बिल'],
  'dt.chip.travel': ['Travel', 'ప్రయాణం', 'यात्रा'],
  'dt.chip.shopping': ['Shopping', 'షాపింగ్', 'शॉपिंग'],
  'dt.chip.medical': ['Medical', 'వైద్యం', 'दवाई'],
  'dt.chip.rent': ['Rent', 'అద్దె', 'किराया'],
  'dt.chip.family': ['Family', 'కుటుంబం', 'परिवार'],
  'dt.from.sms': ['Bank SMS', 'బ్యాంక్ SMS', 'बैंक SMS'],
  'dt.from.email': ['Email', 'ఈమెయిల్', 'ईमेल'],
  'dt.from.app': ['Payment app', 'పేమెంట్ యాప్', 'पेमेंट ऐप'],
  'dt.from.receipt': ['Receipt', 'రసీదు', 'रसीद'],
  'dt.from.import': ['Statement', 'స్టేట్‌మెంట్', 'स्टेटमेंट'],
  'dt.from.manual': ['You added it', 'మీరు జోడించారు', 'आपने जोड़ा'],
  'dt.history': ['With {name}', '{name} తో', '{name} के साथ'],
  'dt.seeAll': ['See all with {name}', '{name} తో అన్నీ చూడండి', '{name} के साथ सब देखें'],
  'dt.photo': ['Photo', 'ఫోటో', 'फ़ोटो'],
  'dt.voice': ['Voice note', 'వాయిస్ నోట్', 'वॉइस नोट'],
  'dt.attach': ['Bill and voice', 'బిల్, వాయిస్', 'बिल और वॉइस'],
  'dt.recording': ['Recording', 'రికార్డ్ అవుతోంది', 'रिकॉर्ड हो रहा है'],
  'dt.tapStop': ['Tap to stop', 'ఆపడానికి నొక్కండి', 'रोकने के लिए दबाएँ'],
  'dt.saved': ['Saved', 'సేవ్ అయింది', 'सेव हुआ'],
  'dt.play': ['Play', 'ప్లే', 'चलाएँ'],
  'dt.stop': ['Stop', 'ఆపు', 'रोकें'],
  'dt.type': ['Type of spending', 'ఖర్చు రకం', 'खर्च का प्रकार'],
} as const satisfies Record<string, Row>;

export type UiV6DetailKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6DetailKey, string> {
  const out = {} as Record<UiV6DetailKey, string>;
  (Object.keys(ROWS) as UiV6DetailKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Detail = { en: col(0), te: col(1), hi: col(2) };
