/**
 * Design system v4 strings (premium, minimal): short labels for Settings, tracking, auth and
 * onboarding. Each row is [English, Telugu, Hindi]. ≤ 6 words, no sentences.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  // ---- Settings
  'v4.tracking': ['Tracking', 'ట్రాకింగ్', 'ट्रैकिंग'],
  'v4.maya': ['Maya', 'మాయ', 'माया'],
  'v4.privacy': ['Privacy & security', 'ప్రైవసీ & భద్రత', 'प्राइवेसी और सुरक्षा'],
  'v4.account': ['Account', 'ఖాతా', 'खाता'],
  'v4.help': ['Help', 'సహాయం', 'मदद'],
  'v4.name': ['Name', 'పేరు', 'नाम'],
  'v4.password': ['Password', 'పాస్‌వర్డ్', 'पासवर्ड'],
  'v4.theme': ['Theme', 'థీమ్', 'थीम'],
  'v4.light': ['Light', 'లైట్', 'लाइट'],
  'v4.dark': ['Dark', 'డార్క్', 'डार्क'],
  'v4.phone': ['Phone', 'ఫోన్', 'फ़ोन'],
  'v4.appLock': ['App lock', 'యాప్ లాక్', 'ऐप लॉक'],
  'v4.off': ['Off', 'ఆఫ్', 'बंद'],
  'v4.export': ['Export data', 'డేటా ఎగుమతి', 'डेटा एक्सपोर्ट'],
} as const satisfies Record<string, Row>;

export type UiV4Key = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<UiV4Key, string>;

export const uiV4 = { en: pick(0), te: pick(1), hi: pick(2) };
