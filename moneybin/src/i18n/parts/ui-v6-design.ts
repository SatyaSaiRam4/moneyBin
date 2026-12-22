/**
 * Design v6 strings: header, source tags, payment detail sections.
 * Each row is [English, Telugu, Hindi]. Registered last in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'd6.searchHint': ['Search payments, people', 'చెల్లింపులు, వ్యక్తులను వెతకండి', 'भुगतान, लोग खोजें'],
  'd6.logoA11y': ['Money Bin', 'మనీ బిన్', 'मनी बिन'],
  'd6.profileA11y': ['Your profile and settings', 'మీ ప్రొఫైల్, సెట్టింగ్స్', 'आपकी प्रोफ़ाइल और सेटिंग्स'],
  'd6.src.sms': ['SMS', 'SMS', 'SMS'],
  'd6.src.email': ['Email', 'ఈమెయిల్', 'ईमेल'],
  'd6.src.receipt': ['Receipt', 'రసీదు', 'रसीद'],
  'd6.src.bank': ['Bank', 'బ్యాంక్', 'बैंक'],
  'd6.src.cash': ['Cash', 'నగదు', 'नकद'],
  'd6.detail.name': ['Name', 'పేరు', 'नाम'],
  'd6.detail.whatFor': ['What for', 'దేనికోసం', 'किस लिए'],
  'd6.detail.whatForEmpty': ['Tap to add what it was for', 'దేనికోసమో జోడించడానికి నొక్కండి', 'किस लिए था, जोड़ने के लिए दबाएँ'],
  'd6.detail.nameEmpty': ['Tap to add a name', 'పేరు జోడించడానికి నొక్కండి', 'नाम जोड़ने के लिए दबाएँ'],
  'd6.detail.when': ['When', 'ఎప్పుడు', 'कब'],
  'd6.detail.from': ['Where it came from', 'ఎక్కడినుంచి వచ్చింది', 'कहाँ से आया'],
  'd6.detail.fromSms': ['Saved automatically from your bank SMS', 'మీ బ్యాంక్ SMS నుంచి ఆటోమేటిక్‌గా సేవ్ అయింది', 'आपके बैंक SMS से अपने आप सेव हुआ'],
  'd6.detail.fromEmail': ['Saved automatically from your bank email', 'మీ బ్యాంక్ ఈమెయిల్ నుంచి ఆటోమేటిక్‌గా సేవ్ అయింది', 'आपके बैंक ईमेल से अपने आप सेव हुआ'],
  'd6.detail.fromApp': ['Saved automatically from your payment app', 'మీ పేమెంట్ యాప్ నుంచి ఆటోమేటిక్‌గా సేవ్ అయింది', 'आपके पेमेंट ऐप से अपने आप सेव हुआ'],
  'd6.detail.fromReceipt': ['Saved from a receipt you shared', 'మీరు పంపిన రసీదు నుంచి సేవ్ అయింది', 'आपकी भेजी रसीद से सेव हुआ'],
  'd6.detail.fromImport': ['Added from a statement you imported', 'మీరు దిగుమతి చేసిన స్టేట్‌మెంట్ నుంచి వచ్చింది', 'आपके इम्पोर्ट किए स्टेटमेंट से जुड़ा'],
  'd6.detail.fromManual': ['Added by you', 'మీరు జోడించారు', 'आपने जोड़ा'],
} as const satisfies Record<string, Row>;

export type UiV6DesignKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6DesignKey, string> {
  const out = {} as Record<UiV6DesignKey, string>;
  (Object.keys(ROWS) as UiV6DesignKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Design = { en: col(0), te: col(1), hi: col(2) };
