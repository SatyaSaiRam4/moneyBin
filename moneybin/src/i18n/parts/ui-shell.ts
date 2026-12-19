/**
 * UI v3 strings (white "Pearl" look): five tabs, app bar, Reports hub, Home, Settings pages,
 * "Set up tracking" wizard, welcome / sign-in. Each row is [English, Telugu, Hindi] so the three
 * languages cannot drift apart. Plain, spoken words; short sentences.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  // ---- tabs + app bar
  'tab.shopping': ['Shopping', 'షాపింగ్', 'शॉपिंग'],
  'tab.reports': ['Reports', 'రిపోర్టులు', 'रिपोर्ट'],
  'tab.maya': ['Maya', 'మాయ', 'माया'],
  'shell.openSettings': ['Open settings', 'సెట్టింగ్స్ తెరవండి', 'सेटिंग्स खोलें'],
  'shell.you': ['You', 'మీరు', 'आप'],
  'shell.search': ['Search', 'వెతకండి', 'खोजें'],

  // ---- Reports hub (temporary list until the full Reports screen replaces it)
  'shell.rep.sub': [
    'See where your money went and plan ahead.',
    'మీ డబ్బు ఎటు వెళ్లిందో చూడండి, ముందే ప్లాన్ చేయండి.',
    'देखिए पैसा कहाँ गया और आगे की योजना बनाइए।',
  ],
  'shell.rep.where': ['Where did my money go?', 'నా డబ్బు ఎటు వెళ్లింది?', 'मेरा पैसा कहाँ गया?'],
  'shell.rep.plan': ['Plan: budgets and goals', 'ప్లాన్: బడ్జెట్లు, లక్ష్యాలు', 'योजना: बजट और लक्ष्य'],
  'shell.rep.forecast': ['What is coming next', 'ముందు ఏం రాబోతోంది', 'आगे क्या आने वाला है'],
  'shell.rep.health': ['Is my record complete?', 'నా రికార్డ్ పూర్తిగా ఉందా?', 'क्या मेरा रिकॉर्ड पूरा है?'],
} as const satisfies Record<string, Row>;

export type UiShellKey = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<UiShellKey, string>;

export const uiShell = { en: pick(0), te: pick(1), hi: pick(2) };
