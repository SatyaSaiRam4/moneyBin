export type Lang = 'en' | 'te' | 'hi';

export const LANGUAGES: { code: Lang; label: string; native: string }[] = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
];

const en = {
  'brand.tagline': 'Every rupee. Every person. Every reason.',
  'welcome.cta': 'Begin',
  'welcome.sub':
    'A private ledger for the money that moves between you and the people in your life.',
  'language.title': 'Choose your language',
  'language.sub': 'You can change this any time in Settings.',
  'login.title': 'Sign in',
  'login.signup': 'Create account',
  'login.demo': 'Explore demo',
  'login.demoSub': 'Realistic sample data. Nothing leaves your phone.',
  'privacy.title': 'Your privacy, plainly',
  'notif.title': 'Capture payments automatically',
  'notif.skip': "Skip, I'll add manually",
  'start.title': 'How would you like to start?',
  'common.continue': 'Continue',
  'common.back': 'Back',
  'tab.home': 'Home',
  'tab.transactions': 'Transactions',
  'tab.people': 'People',
  'tab.plan': 'Plan',
  'tab.settings': 'Settings',
};

export type StringKey = keyof typeof en;

const te: Partial<Record<StringKey, string>> = {
  'brand.tagline': 'ప్రతి రూపాయి. ప్రతి వ్యక్తి. ప్రతి కారణం.',
  'welcome.cta': 'ప్రారంభించండి',
  'welcome.sub':
    'మీకు మరియు మీ వ్యక్తుల మధ్య కదిలే డబ్బు కోసం ఒక ప్రైవేట్ లెడ్జర్.',
  'language.title': 'మీ భాషను ఎంచుకోండి',
  'language.sub': 'సెట్టింగ్‌లలో ఎప్పుడైనా మార్చవచ్చు.',
  'login.title': 'సైన్ ఇన్',
  'login.signup': 'ఖాతా సృష్టించండి',
  'login.demo': 'డెమో చూడండి',
  'privacy.title': 'మీ గోప్యత, స్పష్టంగా',
  'notif.title': 'చెల్లింపులను స్వయంచాలకంగా నమోదు చేయండి',
  'notif.skip': 'వద్దు, నేనే జోడిస్తాను',
  'start.title': 'ఎలా ప్రారంభించాలి?',
  'common.continue': 'కొనసాగించు',
  'common.back': 'వెనుకకు',
  'tab.home': 'హోమ్',
  'tab.transactions': 'లావాదేవీలు',
  'tab.people': 'వ్యక్తులు',
  'tab.plan': 'ప్లాన్',
  'tab.settings': 'సెట్టింగ్‌లు',
};

const hi: Partial<Record<StringKey, string>> = {
  'brand.tagline': 'हर रुपया। हर व्यक्ति। हर कारण।',
  'welcome.cta': 'शुरू करें',
  'welcome.sub': 'आपके और आपके लोगों के बीच चलने वाले पैसे का निजी हिसाब।',
  'language.title': 'अपनी भाषा चुनें',
  'language.sub': 'इसे सेटिंग्स में कभी भी बदल सकते हैं।',
  'login.title': 'साइन इन',
  'login.signup': 'खाता बनाएं',
  'login.demo': 'डेमो देखें',
  'privacy.title': 'आपकी निजता, साफ़ शब्दों में',
  'notif.title': 'भुगतान अपने आप दर्ज करें',
  'notif.skip': 'छोड़ें, मैं खुद जोड़ूँगा',
  'start.title': 'कैसे शुरू करना चाहेंगे?',
  'common.continue': 'आगे बढ़ें',
  'common.back': 'पीछे',
  'tab.home': 'होम',
  'tab.transactions': 'लेन-देन',
  'tab.people': 'लोग',
  'tab.plan': 'योजना',
  'tab.settings': 'सेटिंग्स',
};

const TABLES: Record<Lang, Partial<Record<StringKey, string>>> = { en, te, hi };

export function translate(lang: Lang, key: StringKey): string {
  return TABLES[lang][key] ?? en[key];
}
