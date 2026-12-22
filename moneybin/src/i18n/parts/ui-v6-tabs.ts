/**
 * One tab toolbar pattern (People, Reports, Maya, Home) and the real-user audit fixes.
 * Each row is [English, Telugu, Hindi]. Registered LAST in parts/index.ts.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  'tb.mayaSettings': ['Maya settings', 'మాయా సెట్టింగ్‌లు', 'माया सेटिंग्स'],
} as const satisfies Record<string, Row>;

export type UiV6TabsKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiV6TabsKey, string> {
  const out = {} as Record<UiV6TabsKey, string>;
  (Object.keys(ROWS) as UiV6TabsKey[]).forEach(k => {
    out[k] = ROWS[k][i];
  });
  return out;
}

export const uiV6Tabs = { en: col(0), te: col(1), hi: col(2) };
