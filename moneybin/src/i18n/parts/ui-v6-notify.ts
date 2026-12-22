/**
 * The payment notification is text + ONE Maya button; Maya does the rest. Strings for the Maya card's "Contacts" chip.
 * Each row is [English, Telugu, Hindi]. Registered LAST in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'nfy.contacts': ['Contacts', 'కాంటాక్ట్స్', 'संपर्क'],
  'nfy.contactsHint': ['Pick from contacts', 'కాంటాక్ట్స్ నుండి ఎంచుకోండి', 'संपर्कों से चुनें'],
} as const satisfies Record<string, Row>;

export type UiV6NotifyKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6NotifyKey, string> {
  const out = {} as Record<UiV6NotifyKey, string>;
  (Object.keys(ROWS) as UiV6NotifyKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Notify = { en: col(0), te: col(1), hi: col(2) };
