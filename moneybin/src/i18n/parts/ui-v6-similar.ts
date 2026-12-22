/**
 * "Is it Gangadhar?": a payment's name is only SIMILAR to one of the user's people (the notification and the
 * small Maya card ask before attaching). Each row is [English, Telugu, Hindi]. Registered LAST in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'qp.n.askPerson': ['Is it {name}?', '{name} నా?', 'क्या यह {name} है?'],
  'qp.isIt': ['Is it {name}?', '{name} నా?', 'क्या यह {name} है?'],
  'qp.printedAs': ['On the alert: {name}', 'అలర్ట్‌లో: {name}', 'अलर्ट पर: {name}'],
  'qp.someoneNew': ['Someone new', 'కొత్త వ్యక్తి', 'कोई नया'],
  'qp.yesIsIt': ['Yes, {name}', 'అవును, {name}', 'हाँ, {name}'],
} as const satisfies Record<string, Row>;

export type UiV6SimilarKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6SimilarKey, string> {
  const out = {} as Record<UiV6SimilarKey, string>;
  (Object.keys(ROWS) as UiV6SimilarKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Similar = { en: col(0), te: col(1), hi: col(2) };
