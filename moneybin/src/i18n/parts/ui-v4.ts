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

  // ---- Tracking
  'v4.privacyLine': ['Only bank messages are read. Never chats.', 'బ్యాంక్ మెసేజ్‌లు మాత్రమే చదువుతాం. చాట్‌లు కాదు.', 'सिर्फ़ बैंक मैसेज पढ़े जाते हैं। चैट नहीं।'],
  'v4.troubleshooting': ['Troubleshooting', 'సమస్య పరిష్కారం', 'समस्या सुधार'],
  'v4.access': ['Notification access', 'నోటిఫికేషన్ యాక్సెస్', 'नोटिफ़िकेशन एक्सेस'],
  'v4.smsPerm': ['Bank SMS', 'బ్యాంక్ SMS', 'बैंक SMS'],
  'v4.background': ['Background', 'బ్యాక్‌గ్రౌండ్', 'बैकग्राउंड'],
  'v4.reader': ['Reader', 'రీడర్', 'रीडर'],
  'v4.lastRead': ['Last inbox read', 'చివరి ఇన్‌బాక్స్ చదివింది', 'आख़िरी इनबॉक्स पढ़ा'],
  'v4.lastSms': ['Last bank SMS', 'చివరి బ్యాంక్ SMS', 'आख़िरी बैंक SMS'],
  'v4.lastApp': ['Last app alert', 'చివరి యాప్ అలర్ట్', 'आख़िरी ऐप अलर्ट'],
  'v4.lastPayment': ['Last payment', 'చివరి పేమెంట్', 'आख़िरी पेमेंट'],
  'v4.waiting': ['Waiting', 'వేచి ఉన్నవి', 'इंतज़ार में'],
  'v4.skipped': ['Skipped', 'వదిలేసినవి', 'छोड़े गए'],
  'v4.smsApp': ['SMS app', 'SMS యాప్', 'SMS ऐप'],
  'v4.never': ['Never', 'ఎప్పుడూ లేదు', 'कभी नहीं'],
  'v4.allow': ['Allow', 'అనుమతించు', 'अनुमति दें'],
  'v4.restart': ['Restart', 'రీస్టార్ట్', 'रीस्टार्ट'],
  'v4.sendNow': ['Send now', 'ఇప్పుడే పంపు', 'अभी भेजें'],
  'v4.phoneSettings': ['Phone settings', 'ఫోన్ సెట్టింగ్స్', 'फ़ोन सेटिंग'],
  'v4.checkAgain': ['Check again', 'మళ్లీ చూడు', 'फिर देखें'],
  'v4.notMine': ['Not mine', 'నావి కావు', 'मेरे नहीं'],
  'v4.add': ['Add', 'జోడించు', 'जोड़ें'],
  'v4.faq': ['FAQ', 'తరచు ప్రశ్నలు', 'सवाल-जवाब'],
  'v4.listen': ['Listening', 'వినడం', 'सुनना'],
  'v4.voice': ['Voice', 'గొంతు', 'आवाज़'],
} as const satisfies Record<string, Row>;

export type UiV4Key = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<UiV4Key, string>;

export const uiV4 = { en: pick(0), te: pick(1), hi: pick(2) };
