/**
 * Maya's local intent router: simple commands understood ON THE PHONE, with no network and no AI.
 * English, Telugu, Hindi and mixed (Telugu-English / Hindi-English, in English letters or native script).
 *
 * Returns null when the sentence is not a simple command; the caller then sends it to the backend
 * (Gemini with a strict tool set). Keep patterns conservative: a wrong local match is worse than
 * letting the AI handle it.
 */
import type { Lang } from '../i18n';
import { asciiDigits, parseAmountPaise } from './numbers';

/** Screens Maya can open (subset of RouteParams; must match backend maya_tools.SCREENS). */
export type MayaScreenName =
  | 'Home'
  | 'Transactions'
  | 'People'
  | 'Plan'
  | 'Budgets'
  | 'Goals'
  | 'SafeToSpend'
  | 'Recurring'
  | 'Reports'
  | 'Review'
  | 'Settings'
  | 'Money'
  | 'Accounts'
  | 'Categories'
  | 'Help'
  | 'TrackingCheck'
  | 'Vault'
  | 'Import'
  | 'Health'
  | 'AiSettings'
  | 'UpcomingDues';

export type SpendPeriod = 'today' | 'yesterday' | 'month';

export type MayaIntent =
  | { type: 'navigate'; screen: MayaScreenName }
  | { type: 'language'; lang: Lang }
  | { type: 'privacy'; on: boolean }
  | { type: 'spend'; period: SpendPeriod }
  | {
      type: 'addCash';
      direction: 'in' | 'out';
      amountPaise: number;
      person?: string;
      purpose?: string;
    }
  | { type: 'needsReview' }
  | { type: 'reviewWalkthrough' }
  | { type: 'greeting' }
  | { type: 'stop' };

/** Lowercase, ASCII digits, no punctuation except ₹ and digits' commas. */
export function normalize(text: string): string {
  return asciiDigits(text)
    .toLowerCase()
    .replace(/[“”"'!?।|]/g, ' ')
    .replace(/(\D)[.,](\D|$)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

const has = (s: string, re: RegExp) => re.test(s);

// ---------------- vocabulary ----------------
const STOP_RE =
  /^(stop|stop it|stop talking|be quiet|quiet|cancel|aagu|aapu|aapandi|ఆపు|ఆగు|ఆపండి|ruko|ruk jao|bas|bas karo|रुको|बस|चुप)$/;

const GREETING_RE =
  /^(hi|hii|hello|hey|namaste|namaskaram|hi maya|hello maya|hey maya|maya|నమస్కారం|నమస్తే|మాయ|नमस्ते|माया)$/;

/**
 * Words that make a sentence more than a simple local command: a bank or app, a category, a period other than
 * today / yesterday / this month, "received", repayments, dues. Anything with these goes to the backend (which
 * understands it properly and still answers without the AI model). A wrong local answer is worse than a hop.
 */
const COMPLEX_RE =
  /\b(union|yoona|yunion|sbi|hdfc|icici|axis|canara|pnb|baroda|kotak|phonepe|phone pe|phone pay|phonepay|gpay|gepay|google pay|paytm|income|came in|overdue|week|weekly|weeks|last|previous|pichle|pichhle|gata|vaaram|hafte|days?|din|between|compare|category|categories|savings?|bachat|owe|owes|baki|udhar|wapas|vapas|tirigi|returned|repaid|back|parson|monna|history|sent|send|vachindi|vachayi|mila|aaya|aaye)\b|day before|యూనియన్|ఫోన్|గూగుల్|మొన్న|గత|వారం|परसों|पिछले|हफ्ते|यूनियन|उधार|वापस|वచ్చింది|वचिंदि/;
const CATEGORY_RE =
  /\b(food|groceries|grocery|petrol|fuel|diesel|rent|medicine|medicines|travel|bills?|tea|coffee|vegetables|sabzi|khana|dawa|kiraya|kuragayalu|tindi|clothes|movie|fees|school)\b|తిండి|ఆహారం|కూరగాయ|खाने|खाना|किराया|दवा|पेट्रोल|పెట్రోల్/;
const LIST_RE =
  /\b(show|list|display|dikhao|dikha|chupinchu|choopinchu)\b|చూపించు|दिखाओ|दिखा/;
const REPORT_RE = /\b(reports?)\b|రిపోర్ట్|रिपोर्ट/;
const REPORT_ACT_RE =
  /\b(generate|create|download|export|pdf|banao|cheyyi|karo|prepare|make)\b|बनाओ|डाउनलोड|డౌన్లోడ్|తయారు/;
const HONORIFIC_NAMES = new Set([
  'bhai',
  'bhaiya',
  'anna',
  'garu',
  'ji',
  'sir',
  'akka',
  'amma',
  'babu',
  'uncle',
  'aunty',
]);

const OPEN_RE =
  /\b(open|show|go to|goto|take me to|display|chupinchu|choopinchu|teruvu|tiruvu|kholo|khol do|dikhao|dikha do|le chalo)\b|చూపించు|చూపు|తెరువు|తెరవండి|ఓపెన్|खोलो|खोलें|दिखाओ|दिखाएं|ओपन/;

const SCREEN_WORDS: [RegExp, MayaScreenName][] = [
  [/\b(dues|udhar|money to receive|money to pay)\b|ఉద్దెర|उधार/, 'Money'],
  [/\b(accounts?|banks?)\b|ఖాతాలు|खाते/, 'Accounts'],
  [/\b(categories)\b|వర్గాలు|कैटेगरी/, 'Categories'],
  [/\b(help|support)\b|సహాయం|मदद/, 'Help'],
  [/\b(tracking( check)?)\b|ట్రాకింగ్|ट्रैकिंग/, 'TrackingCheck'],
  [
    /\b(people|persons|contacts|friends|manushulu|log)\b|మనుషులు|వ్యక్తులు|लोग|लोगों/,
    'People',
  ],
  [
    /\b(payments|transactions|payment list|lenden|chellimpulu)\b|చెల్లింపులు|లావాదేవీలు|लेनदेन|पेमेंट्स|भुगतान/,
    'Transactions',
  ],
  [/\b(budgets?)\b|బడ్జెట్|बजट/, 'Budgets'],
  [/\b(goals?|savings goals?)\b|లక్ష్యాలు|लक्ष्य/, 'Goals'],
  [/\b(reports?|charts?)\b|రిపోర్ట్|रिपोर्ट/, 'Reports'],
  [
    /\b(settings|setting)\b|సెట్టింగ్స్|సెట్టింగులు|सेटिंग्स|सेटिंग/,
    'Settings',
  ],
  [
    /\b(bills?|receipts?|vault|voice notes)\b|బిల్లులు|రసీదులు|बिल|रसीद/,
    'Vault',
  ],
  [/\b(safe to spend)\b/, 'SafeToSpend'],
  [/\b(recurring|subscriptions?)\b/, 'Recurring'],
  [/\b(dues|upcoming dues)\b/, 'UpcomingDues'],
  [/\b(plan|planning)\b|ప్లాన్|प्लान/, 'Plan'],
  [/\b(import|statement)\b/, 'Import'],
  [/\b(health|record health)\b/, 'Health'],
  [/\b(review|check list)\b/, 'Review'],
  [/\b(home|home screen|main screen)\b|హోమ్|होम/, 'Home'],
];

const LANG_WORD_RE = /\b(language|bhasha|bhaasha|basha)\b|భాష|भाषा/;
const LANGS: [RegExp, Lang][] = [
  [/\b(telugu)\b|తెలుగు|तेलुगु/, 'te'],
  [/\b(hindi)\b|హిందీ|हिंदी|हिन्दी/, 'hi'],
  [
    /\b(english|inglish|angrezi)\b|ఇంగ్లీష్|ఇంగ్లిష్|अंग्रेज़ी|अंग्रेजी|इंग्लिश/,
    'en',
  ],
];
const SPEAK_IN_RE =
  /\b(speak|talk|reply|answer|matladu|matlaadu|maatlaadu|bolo|baat karo)\b|మాట్లాడు|మాట్లాడండి|बोलो|बात करो/;

const PRIVACY_RE =
  /\b(privacy( mode)?|hide (my )?amounts?|amounts? hide|private mode)\b|ప్రైవసీ|గోప్యత|प्राइवेसी|गोपनीयता/;
const ON_RE =
  /\b(on|enable|turn on|switch on|start|chalu|chaalu|pettu|karo on|laga do)\b|ఆన్|చాలు|పెట్టు|ऑन|चालू|शुरू/;
const OFF_RE =
  /\b(off|disable|turn off|switch off|band|bandh|teeyi|tiseyi|hatao)\b|ఆఫ్|తీసేయి|ऑफ|बंद|हटाओ/;

const SPEND_RE =
  /\b(spend|spent|spending|expense|expenses|kharcha|kharch|kharchu|karchu|kharchulu|kharchupettanu|spend chesanu|spend chesa|kharch kiya|kharcha hua|kharche)\b|ఖర్చు|ఖర్చులు|ఖర్చుపెట్టాను|खर्च|खर्चा/;
const TODAY_RE =
  /\b(today|todays|aaj|eeroju|ivvala|ivala|ee roju)\b|ఈరోజు|ఈ రోజు|ఇవాళ|आज/;
const YESTERDAY_RE = /\b(yesterday|ninna|kal|kal ka)\b|నిన్న|कल/;
const MONTH_RE =
  /\b(this month|ee month|ee nela|is month|is mahine|iss mahine|is maheene|this months)\b|ఈ నెల|ఈ నెలలో|ఈ మంత్|इस महीने|इस महीना|इस मंथ/;

const REVIEW_RE =
  /\b(needs? review|need(s)? (a )?check|pending review|to review|review cheyali|review karna|review chey|review pending|unchecked)\b|రివ్యూ|रिव्यू|जांच/;
const WALK_RE =
  /\b(review pending payments|one by one|start review|walk me through|okkokkati|ek ek karke|ek-ek)\b|ఒక్కొక్కటి|एक एक करके|एक-एक/;

// ---------------- money in / out ----------------
const RECEIVED_PATTERNS: RegExp[] = [
  // English
  /\b(?:received|got)\b.*?\bfrom ([a-z\u0C00-\u0C7F\u0900-\u097F]+)/,
  /\b([a-z\u0C00-\u0C7F\u0900-\u097F]+) (?:gave|sent|paid|transferred) me\b/,
  // Telugu-English: "Sagar naku 500 pampinchadu / ichadu / vesadu"
  /\b([a-z\u0C00-\u0C7F]+) (?:naaku|naku|నాకు)\b.*?\b(?:pampinchadu|pampinchindi|pampadu|ichadu|ichhadu|ichindi|vesadu|icharu|pampincharu)\b/,
  /([\u0C00-\u0C7F]+) నాకు .*?(?:పంపించాడు|పంపాడు|ఇచ్చాడు|ఇచ్చింది|పంపింది|వేశాడు)/,
  // Hindi-English: "Sagar ne mujhe 500 bheje / diye"
  /\b([a-z\u0900-\u097F]+) ne (?:mujhe|muje|मुझे)\b.*?\b(?:bheje|bheja|diye|diya|bhejaa)\b/,
  /([\u0900-\u097F]+) ने मुझे .*?(?:भेजे|भेजा|दिए|दिये|दिया)/,
  /\b(?:mila|mile|मिले|मिला)\b.*?\b([a-z\u0900-\u097F]+) se\b/,
  /\b([a-z\u0900-\u097F]+) से .*?(?:मिले|मिला)/,
];
const RECEIVED_NO_PERSON_RE =
  /\b(received|got|i got|vachindi|vachayi|mile|mila)\b|వచ్చింది|వచ్చాయి|मिले|मिला/;

const PAID_PATTERNS: RegExp[] = [
  /\b(?:paid|gave|sent|give)\b.*?\bto ([a-z\u0C00-\u0C7F\u0900-\u097F]+)/,
  // Telugu-English: "nenu Ravi ki 300 ichanu / pampanu"
  /\b([a-z\u0C00-\u0C7F]+) (?:ki|ku|కి|కు)\b.*?\b(?:ichanu|ichaanu|pampanu|pampinchanu|kattanu|ichchanu)\b/,
  /([\u0C00-\u0C7F]+) ?(?:కి|కు) .*?(?:ఇచ్చాను|పంపాను|పంపించాను|కట్టాను)/,
  // Hindi-English: "maine Ravi ko 300 diye"
  /\b([a-z\u0900-\u097F]+) ko\b.*?\b(?:diye|diya|bheje|bheja|de diye|pay kiya|paid)\b/,
  /([\u0900-\u097F]+) को .*?(?:दिए|दिये|दिया|भेजे|भेजा)/,
];
const PAID_NO_PERSON_RE =
  /\b(paid|spent|i spent|i paid|gave|bought|kharch kiye|kharcha kiya|kharchu pettanu|kharchupettanu|karchu chesanu|ichanu|kattanu|diye)\b|ఖర్చుపెట్టాను|ఇచ్చాను|కట్టాను|खर्च किए|दिए|दिये/;
const CASH_HINT_RE = /\b(cash|nagadu|nakad|naqad)\b|నగదు|క్యాష్|नकद|कैश/;

const PURPOSE_PATTERNS: RegExp[] = [
  /\bfor ([a-z][a-z ]{1,40}?)(?: in cash| cash| today| yesterday|$)/,
  /\bon ([a-z][a-z ]{1,40}?)(?: in cash| cash| today| yesterday|$)/,
  /([a-z\u0C00-\u0C7F ]{2,40}?) (?:kosam|కోసం)/,
  /([a-z\u0900-\u097F ]{2,40}?) (?:ke liye|के लिए)/,
];

const NOT_NAMES = new Set([
  'me',
  'i',
  'my',
  'you',
  'him',
  'her',
  'them',
  'the',
  'a',
  'an',
  'cash',
  'nenu',
  'maine',
  'mujhe',
  'naku',
  'naaku',
  'meeku',
  'aap',
  'tum',
  'rs',
  'rupees',
  'bank',
  'account',
  'it',
  'nagadu',
]);

function cleanName(raw?: string): string | undefined {
  if (!raw) {
    return undefined;
  }
  const n = raw.trim();
  if (!n || NOT_NAMES.has(n) || HONORIFIC_NAMES.has(n) || /^\d/.test(n)) {
    return undefined;
  }
  return n.charAt(0).toUpperCase() + n.slice(1);
}

function purposeOf(s: string): string | undefined {
  for (const re of PURPOSE_PATTERNS) {
    const m = s.match(re);
    if (m?.[1]) {
      const p = m[1]
        .replace(/\b\d[\d,]*\b/g, '')
        .replace(/\b(rs|rupees|cash|nenu|maine|i)\b/g, '')
        .trim();
      if (p.length >= 2) {
        return p;
      }
    }
  }
  return undefined;
}

function moneyIntent(s: string, withPeople: boolean): MayaIntent | null {
  // Local recording only for clear digit amounts ("500", "₹2,500", "2k"). Amounts said in words, repayments,
  // banks and periods go to the backend, which parses them properly (never guess an amount).
  if (
    !/\d/.test(s) ||
    COMPLEX_RE.test(s) ||
    /\b(received|got) (back|from the bank)\b/.test(s)
  ) {
    return null;
  }
  const amountPaise = parseAmountPaise(s);
  if (!amountPaise) {
    return null;
  }
  for (const re of RECEIVED_PATTERNS) {
    const m = s.match(re);
    if (m) {
      if (!withPeople && cleanName(m[1])) {
        return null; // a person: the backend knows the user's people (two Ramesh? it asks which)
      }
      return {
        type: 'addCash',
        direction: 'in',
        amountPaise,
        person: cleanName(m[1]),
        purpose: purposeOf(s),
      };
    }
  }
  for (const re of PAID_PATTERNS) {
    const m = s.match(re);
    if (m) {
      if (!withPeople && cleanName(m[1])) {
        return null;
      }
      return {
        type: 'addCash',
        direction: 'out',
        amountPaise,
        person: cleanName(m[1]),
        purpose: purposeOf(s),
      };
    }
  }
  // "I paid 200 cash for vegetables", "500 rupees vachindi" (no person)
  const isQuestion =
    /\b(how much|entha|kitna|kitne|evaru|who|which)\b|ఎంత|कितना|कितने/.test(s);
  if (!isQuestion && PAID_NO_PERSON_RE.test(s)) {
    const purpose = purposeOf(s);
    if (purpose || CASH_HINT_RE.test(s)) {
      return { type: 'addCash', direction: 'out', amountPaise, purpose };
    }
  }
  if (!isQuestion && RECEIVED_NO_PERSON_RE.test(s) && CASH_HINT_RE.test(s)) {
    return {
      type: 'addCash',
      direction: 'in',
      amountPaise,
      purpose: purposeOf(s),
    };
  }
  // "Add ₹200 food", "add 200 for petrol" (a short note-style command, no person)
  const add = s.match(
    /^(?:add|note|log) (?:₹ ?|rs\.? ?)?\d[\d,]*(?:\.\d+)? ?(?:rs|rupees?)? ?(?:for |on )?([a-z][a-z ]{1,28})$/,
  );
  if (add && !isQuestion) {
    return {
      type: 'addCash',
      direction: 'out',
      amountPaise,
      purpose: add[1].trim(),
    };
  }
  return null;
}

/** Route one utterance. null = not a simple command (ask the backend). */
/**
 * `opts.withPeople` is only for the offline DEMO backend (src/api/mock), which has no person resolution of its own.
 * The real app leaves it off: commands that name a person go to the server, which knows the user's people.
 */
export function routeIntent(
  text: string,
  opts?: { withPeople?: boolean },
): MayaIntent | null {
  const s = normalize(text);
  if (!s) {
    return null;
  }
  if (STOP_RE.test(s)) {
    return { type: 'stop' };
  }

  if (GREETING_RE.test(s)) {
    return { type: 'greeting' };
  }

  // language
  const langHit = LANGS.find(([re]) => re.test(s));
  if (langHit && (has(s, LANG_WORD_RE) || has(s, SPEAK_IN_RE))) {
    return { type: 'language', lang: langHit[1] };
  }

  // privacy mode
  if (has(s, PRIVACY_RE)) {
    if (has(s, OFF_RE)) {
      return { type: 'privacy', on: false };
    }
    if (has(s, ON_RE) || /^(hide (my )?amounts?)$/.test(s)) {
      return { type: 'privacy', on: true };
    }
  }

  // review
  if (
    has(s, WALK_RE) &&
    (!has(s, LIST_RE) ||
      /(one by one|okkokkati|ek ek karke|ek-ek|ఒక్కొక్కటి|एक एक करके|एक-एक|walk me through)/.test(
        s,
      ))
  ) {
    return { type: 'reviewWalkthrough' };
  }
  if (has(s, REVIEW_RE) && !has(s, OPEN_RE)) {
    return { type: 'needsReview' };
  }

  // record money (needs an amount)
  const money = moneyIntent(s, !!opts?.withPeople);
  if (money) {
    return money;
  }

  // spend today / yesterday / this month (questions only, no amount)
  if (
    has(s, SPEND_RE) &&
    !has(s, COMPLEX_RE) &&
    !has(s, CATEGORY_RE) &&
    !has(s, LIST_RE) &&
    !/\bon\b|\bpe\b|\bfor\b|\bmeeda\b|\bpai\b|\bse\b|\bki\b|\blo\b/.test(s)
  ) {
    if (has(s, TODAY_RE)) {
      return { type: 'spend', period: 'today' };
    }
    if (has(s, YESTERDAY_RE)) {
      return { type: 'spend', period: 'yesterday' };
    }
    if (has(s, MONTH_RE)) {
      return { type: 'spend', period: 'month' };
    }
  }

  // open a screen
  // report generate / download / open all just open the Reports screen (the app does the rest)
  if (has(s, REPORT_RE) && (has(s, REPORT_ACT_RE) || has(s, OPEN_RE))) {
    return { type: 'navigate', screen: 'Reports' };
  }
  const tokens = s
    .split(' ')
    .filter(
      w => !/^(my|the|mera|meri|mere|naa|నా|मेरे|मेरा|मेरी)$/.test(w),
    ).length;
  const explicit =
    /^(open|go to|goto|take me to)\b/.test(s) ||
    /\b(kholo|khol do|teruvu|tiruvu|le chalo)\b|తెరువు|తెరవండి|खोलो|खोलें|ले चलो/.test(
      s,
    ) ||
    /\b(screen|page)\b/.test(s);
  const simpleNav = explicit
    ? !has(s, COMPLEX_RE) || /^(open|go to|take me to)\b/.test(s)
    : has(s, OPEN_RE) && tokens <= 2;
  if (simpleNav) {
    const hit = SCREEN_WORDS.find(([re]) => re.test(s));
    if (hit) {
      return { type: 'navigate', screen: hit[1] };
    }
  }
  return null;
}
