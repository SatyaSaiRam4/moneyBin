/**
 * The Maya card's second question ("And what was it for?") after a name, and the "that is not a name" line.
 * Each row is [English, Telugu, Hindi]. Registered after the coverage part in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'qp.askPurpose': ['And what was it for?', 'ఇంతకీ ఇది దేనికోసం?', 'और यह किस लिए था?'],
  'qp.askPurposeNamed': ['What was it for?', 'ఇది దేనికోసం?', 'यह किस लिए था?'],
  'qp.sayPurpose': [
    'Say what it was for, like “books”',
    '“పుస్తకాలు” లాగా దేనికోసమో చెప్పండి',
    'बताइए किस लिए था, जैसे “किताबें”',
  ],
  'qp.typePurposeHint': ['What was it for?', 'దేనికోసం?', 'किस लिए?'],
  'qp.nameTooLong': [
    'That is too long for a name. Say just the name, like “Munawar for books”.',
    'ఇది పేరుకు చాలా పెద్దది. పేరు మాత్రమే చెప్పండి, ఉదా. “మునావర్ పుస్తకాల కోసం”.',
    'यह नाम के लिए बहुत लंबा है। सिर्फ़ नाम बोलिए, जैसे “मुनव्वर किताबों के लिए”।',
  ],
  'qp.skipPurpose': ['Skip', 'తర్వాత', 'छोड़ें'],
} as const satisfies Record<string, Row>;

export type UiV6FlowKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6FlowKey, string> {
  const out = {} as Record<UiV6FlowKey, string>;
  (Object.keys(ROWS) as UiV6FlowKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Flow = { en: col(0), te: col(1), hi: col(2) };
