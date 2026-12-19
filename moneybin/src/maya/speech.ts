/**
 * Maya: what the voice SAYS, kept separate from what the screen SHOWS.
 *
 * `toSpeech(displayText, lang)` turns a reply into text a text-to-speech voice reads naturally, in English, Telugu or
 * Hindi. It never changes a value: every amount is converted from its exact digits (string arithmetic, no floats),
 * so ₹1,00,000 is "one lakh rupees", ₹125.50 is "one hundred twenty-five rupees and fifty paise", and
 * speech → digits gives back the same paise (tests round-trip this). Display text is never touched; this returns a
 * new string.
 *
 * Covers: ₹ / Rs / INR amounts (also negative and refunds), percentages, ISO and short dates, times, and spelled-out
 * abbreviations and bank / app names (UPI → "U P I", PhonePe → "Phone Pay", SBI → "S B I").
 */

export type SpeechLang = 'en' | 'te' | 'hi';

// ---------------- number words ----------------
const EN_ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const EN_TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];

const TE_ONES = [
  'సున్నా',
  'ఒకటి',
  'రెండు',
  'మూడు',
  'నాలుగు',
  'ఐదు',
  'ఆరు',
  'ఏడు',
  'ఎనిమిది',
  'తొమ్మిది',
  'పది',
  'పదకొండు',
  'పన్నెండు',
  'పదమూడు',
  'పద్నాలుగు',
  'పదిహేను',
  'పదహారు',
  'పదిహేడు',
  'పద్దెనిమిది',
  'పంతొమ్మిది',
];
const TE_TENS = [
  '',
  '',
  'ఇరవై',
  'ముప్పై',
  'నలభై',
  'యాభై',
  'అరవై',
  'డెబ్బై',
  'ఎనభై',
  'తొంభై',
];

const HI_0_99 = (
  'शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस ' +
  'इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस ' +
  'सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास ' +
  'इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ ' +
  'अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी ' +
  'बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पंचानवे ' +
  'छियानवे सत्तानवे अट्ठानवे निन्यानवे'
).split(' ');

export const HI_WORDS = HI_0_99;
export const TE_WORDS_ONES = TE_ONES;
export const TE_WORDS_TENS = TE_TENS;

function below100(n: number, lang: SpeechLang): string {
  if (lang === 'hi') {
    return HI_0_99[n];
  }
  if (lang === 'te') {
    if (n < 20) {
      return TE_ONES[n];
    }
    return n % 10
      ? `${TE_TENS[Math.floor(n / 10)]} ${TE_ONES[n % 10]}`
      : TE_TENS[n / 10];
  }
  if (n < 20) {
    return EN_ONES[n];
  }
  return n % 10
    ? `${EN_TENS[Math.floor(n / 10)]}-${EN_ONES[n % 10]}`
    : EN_TENS[n / 10];
}

type Units = {
  hundred: [string, string];
  thousand: [string, string];
  lakh: [string, string];
  crore: [string, string];
};
// [singular form used with "one"/1, plural/unit form used after a number]
const UNITS: Record<SpeechLang, Units> = {
  en: {
    hundred: ['one hundred', 'hundred'],
    thousand: ['one thousand', 'thousand'],
    lakh: ['one lakh', 'lakh'],
    crore: ['one crore', 'crore'],
  },
  te: {
    hundred: ['వంద', 'వందలు'],
    thousand: ['వెయ్యి', 'వేలు'],
    lakh: ['ఒక లక్ష', 'లక్షలు'],
    crore: ['ఒక కోటి', 'కోట్లు'],
  },
  hi: {
    hundred: ['एक सौ', 'सौ'],
    thousand: ['एक हज़ार', 'हज़ार'],
    lakh: ['एक लाख', 'लाख'],
    crore: ['एक करोड़', 'करोड़'],
  },
};

function part(
  n: number,
  unit: [string, string],
  lang: SpeechLang,
  big?: boolean,
): string {
  if (n === 1) {
    return unit[0];
  }
  return `${big ? numberToWords(n, lang) : below100(n, lang)} ${unit[1]}`;
}

/** Whole number in Indian grouping as words. 0 ≤ n ≤ 99,99,99,999. */
export function numberToWords(n: number, lang: SpeechLang = 'en'): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) {
    return below100(0, lang);
  }
  const u = UNITS[lang];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  const out: string[] = [];
  if (crore) {
    out.push(part(crore, u.crore, lang, true));
  }
  if (lakh) {
    out.push(part(lakh, u.lakh, lang));
  }
  if (thousand) {
    out.push(part(thousand, u.thousand, lang));
  }
  if (hundred) {
    out.push(part(hundred, u.hundred, lang));
  }
  if (rest) {
    out.push(below100(rest, lang));
  }
  return out.join(' ');
}

// ---------------- money ----------------
/** "1,500.5" -> paise as an integer, by string arithmetic (never a float). null when not a plain amount. */
export function digitsToPaise(raw: string): number | null {
  const s = raw.replace(/,/g, '').trim();
  const m = s.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) {
    return null;
  }
  const paise = Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, '0')) : 0);
  return Number.isSafeInteger(paise) ? paise : null;
}

const MONEY_WORDS = {
  en: {
    one: 'rupee',
    many: 'rupees',
    paise: 'paise',
    paisa: 'paisa',
    and: 'and',
    minus: 'minus',
  },
  te: {
    one: 'రూపాయి',
    many: 'రూపాయలు',
    paise: 'పైసలు',
    paisa: 'పైసా',
    and: '',
    minus: 'మైనస్',
  },
  hi: {
    one: 'रुपया',
    many: 'रुपये',
    paise: 'पैसे',
    paisa: 'पैसा',
    and: 'और',
    minus: 'माइनस',
  },
};

/** An amount in paise, spoken. ₹500 -> "five hundred rupees"; 12550 -> "... rupees and fifty paise"; 50 -> "fifty paise". */
export function speakRupees(paise: number, lang: SpeechLang = 'en'): string {
  const W = MONEY_WORDS[lang];
  const neg = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  const bits: string[] = [];
  if (rupees > 0 || p === 0) {
    const num = numberToWords(rupees, lang);
    const oneRupee = rupees === 1;
    bits.push(
      lang === 'en'
        ? `${num} ${oneRupee ? W.one : W.many}`
        : oneRupee
        ? `${lang === 'te' ? 'ఒక' : 'एक'} ${W.one}`
        : `${num} ${W.many}`,
    );
  }
  if (p > 0) {
    bits.push(`${numberToWords(p, lang)} ${p === 1 ? W.paisa : W.paise}`);
  }
  const body = bits.join(W.and ? ` ${W.and} ` : ' ');
  return neg ? `${W.minus} ${body}` : body;
}

// ---------------- other pieces ----------------
const POINT = { en: 'point', te: 'పాయింట్', hi: 'दशमलव' };
const PERCENT = { en: 'percent', te: 'శాతం', hi: 'प्रतिशत' };

function speakDecimalNumber(raw: string, lang: SpeechLang): string {
  const [i, f] = raw.replace(/,/g, '').split('.');
  const intWords = numberToWords(Number(i), lang);
  if (!f) {
    return intWords;
  }
  const digits = f
    .split('')
    .map(d => below100(Number(d), lang))
    .join(' ');
  return `${intWords} ${POINT[lang]} ${digits}`;
}

const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTHS_TE = [
  'జనవరి',
  'ఫిబ్రవరి',
  'మార్చి',
  'ఏప్రిల్',
  'మే',
  'జూన్',
  'జూలై',
  'ఆగస్టు',
  'సెప్టెంబర్',
  'అక్టోబర్',
  'నవంబర్',
  'డిసెంబర్',
];
const MONTHS_HI = [
  'जनवरी',
  'फ़रवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितंबर',
  'अक्टूबर',
  'नवंबर',
  'दिसंबर',
];
const MONTHS = { en: MONTHS_EN, te: MONTHS_TE, hi: MONTHS_HI };
const ORD_EN: Record<number, string> = {
  1: 'first',
  2: 'second',
  3: 'third',
  4: 'fourth',
  5: 'fifth',
  6: 'sixth',
  7: 'seventh',
  8: 'eighth',
  9: 'ninth',
  10: 'tenth',
  11: 'eleventh',
  12: 'twelfth',
  13: 'thirteenth',
  14: 'fourteenth',
  15: 'fifteenth',
  16: 'sixteenth',
  17: 'seventeenth',
  18: 'eighteenth',
  19: 'nineteenth',
  20: 'twentieth',
  30: 'thirtieth',
};

function ordinalEn(n: number): string {
  if (ORD_EN[n]) {
    return ORD_EN[n];
  }
  const t = Math.floor(n / 10) * 10;
  return `${EN_TENS[t / 10]}-${ORD_EN[n % 10]}`;
}

function speakYear(y: number, lang: SpeechLang): string {
  if (lang === 'en' && y >= 2010 && y <= 2099) {
    return `twenty ${below100(y - 2000, 'en')}`;
  }
  return numberToWords(y, lang);
}

function speakDate(
  day: number,
  month: number,
  year: number | null,
  lang: SpeechLang,
): string {
  const d = lang === 'en' ? ordinalEn(day) : numberToWords(day, lang);
  const m = MONTHS[lang][month - 1];
  const y = year ? ` ${speakYear(year, lang)}` : '';
  return `${d} ${m}${y}`;
}

function speakTime(
  h: number,
  min: number,
  ap: string | undefined,
  lang: SpeechLang,
): string {
  let hour = h;
  let period = (ap ?? '').toLowerCase();
  if (!period) {
    period = hour >= 12 ? 'pm' : 'am';
    hour = hour % 12 || 12;
  } else if (hour === 0) {
    hour = 12;
  }
  const hw = numberToWords(hour, lang);
  const mw =
    min === 0
      ? ''
      : min < 10
      ? lang === 'en'
        ? `oh ${numberToWords(min, 'en')}`
        : numberToWords(min, lang)
      : numberToWords(min, lang);
  const pm = period === 'pm';
  if (lang === 'en') {
    return `${hw}${mw ? ` ${mw}` : ''} ${pm ? 'p m' : 'a m'}`;
  }
  const dayPart =
    lang === 'te'
      ? pm
        ? hour >= 4 && hour < 12
          ? 'సాయంత్రం'
          : 'మధ్యాహ్నం'
        : 'ఉదయం'
      : pm
      ? hour >= 4 && hour < 8
        ? 'शाम'
        : hour >= 8 && hour < 12
        ? 'रात'
        : 'दोपहर'
      : 'सुबह';
  return `${dayPart} ${hw}${mw ? ` ${mw}` : ''}${
    lang === 'te' ? ' గంటలకు' : ' बजे'
  }`;
}

// Abbreviations / names read letter by letter or as people say them.
const SPELL: Record<string, Record<SpeechLang, string>> = {
  UPI: { en: 'U P I', te: 'యూపీఐ', hi: 'यूपीआई' },
  EMI: { en: 'E M I', te: 'ఈఎంఐ', hi: 'ईएमआई' },
  SMS: { en: 'S M S', te: 'ఎస్ఎంఎస్', hi: 'एसएमएस' },
  OTP: { en: 'O T P', te: 'ఓటీపీ', hi: 'ओटीपी' },
  PIN: { en: 'P I N', te: 'పిన్', hi: 'पिन' },
  ATM: { en: 'A T M', te: 'ఏటీఎం', hi: 'एटीएम' },
  KYC: { en: 'K Y C', te: 'కేవైసీ', hi: 'केवाईसी' },
  GST: { en: 'G S T', te: 'జీఎస్టీ', hi: 'जीएसटी' },
  PDF: { en: 'P D F', te: 'పీడీఎఫ్', hi: 'पीडीएफ' },
  AI: { en: 'A I', te: 'ఏఐ', hi: 'एआई' },
  NEFT: { en: 'N E F T', te: 'ఎన్ఈఎఫ్టీ', hi: 'एनईएफटी' },
  IMPS: { en: 'I M P S', te: 'ఐఎంపీఎస్', hi: 'आईएमपीएस' },
  RTGS: { en: 'R T G S', te: 'ఆర్టీజీఎస్', hi: 'आरटीजीएस' },
  SBI: { en: 'S B I', te: 'ఎస్బీఐ', hi: 'एसबीआई' },
  HDFC: { en: 'H D F C', te: 'హెచ్డీఎఫ్సీ', hi: 'एचडीएफसी' },
  ICICI: { en: 'I C I C I', te: 'ఐసీఐసీఐ', hi: 'आईसीआईसीआई' },
  PNB: { en: 'P N B', te: 'పీఎన్బీ', hi: 'पीएनबी' },
  BOB: { en: 'B O B', te: 'బీఓబీ', hi: 'बीओबी' },
  IDFC: { en: 'I D F C', te: 'ఐడీఎఫ్సీ', hi: 'आईडीएफसी' },
  GPay: { en: 'G Pay', te: 'జీ పే', hi: 'जी पे' },
  PhonePe: { en: 'Phone Pay', te: 'ఫోన్ పే', hi: 'फ़ोन पे' },
  Paytm: { en: 'Pay T M', te: 'పేటీఎం', hi: 'पेटीएम' },
  'a/c': { en: 'account', te: 'అకౌంట్', hi: 'खाता' },
  'A/c': { en: 'account', te: 'అకౌంట్', hi: 'खाता' },
  txn: { en: 'transaction', te: 'లావాదేవీ', hi: 'लेनदेन' },
  vs: { en: 'versus', te: 'వర్సెస్', hi: 'बनाम' },
};
const SPELL_RE = new RegExp(
  `(?<![A-Za-z0-9/])(${Object.keys(SPELL)
    .map(k => k.replace('/', '\\/'))
    .join('|')})(?![A-Za-z0-9])`,
  'g',
);
const TITLES: [RegExp, Record<SpeechLang, string>][] = [
  [/\bDr\.?(?=\s)/g, { en: 'Doctor', te: 'డాక్టర్', hi: 'डॉक्टर' }],
  [/\bMr\.?(?=\s)/g, { en: 'Mister', te: 'మిస్టర్', hi: 'मिस्टर' }],
  [/\bMrs\.?(?=\s)/g, { en: 'Missus', te: 'మిసెస్', hi: 'मिसेज़' }],
];

const NEG = '[-−–]';
const CURRENCY = '(?:₹|Rs\\.?|INR|rs\\.?|inr)';
const AMOUNT = '(\\d[\\d,]*(?:\\.\\d{1,2})?)';
const MONTH_RE =
  'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';

function monthIndex(name: string): number {
  const k = name.slice(0, 3).toLowerCase();
  return (
    [
      'jan',
      'feb',
      'mar',
      'apr',
      'may',
      'jun',
      'jul',
      'aug',
      'sep',
      'oct',
      'nov',
      'dec',
    ].indexOf(k) + 1
  );
}

/**
 * Display text → speech text. Pure: the input is never modified and no amount ever changes value.
 */
export function toSpeech(text: string, lang: SpeechLang = 'en'): string {
  let s = text;
  // money: "-₹500", "₹-500", "−₹ 1,500.50", "Rs. 2,500", "INR 100"
  s = s.replace(
    new RegExp(
      `(?:(?<!\\w)(${NEG}))?${CURRENCY}\\s?(${NEG})?\\s?${AMOUNT}`,
      'g',
    ),
    (
      m: string,
      n1: string | undefined,
      n2: string | undefined,
      num: string,
    ) => {
      const paise = digitsToPaise(num);
      if (paise === null) {
        return m;
      }
      return ` ${speakRupees(n1 || n2 ? -paise : paise, lang)} `;
    },
  );
  // "500 rupees", "1,500 रुपये", "500 రూపాయలు": speak the number, keep the unit word that is already there
  s = s.replace(
    new RegExp(
      `(${NEG})?${AMOUNT}(?=\\s?(?:rupees?|रुपये|रुपए|रुपया|రూపాయలు|రూపాయి)(?![A-Za-z]))`,
      'gi',
    ),
    (m: string, neg: string | undefined, num: string) => {
      if (num.includes('.')) {
        return m;
      }
      const v = Number(num.replace(/,/g, ''));
      return `${neg ? `${MONEY_WORDS[lang].minus} ` : ''}${numberToWords(
        v,
        lang,
      )}`;
    },
  );
  // percent: 12.5% -> twelve point five percent
  s = s.replace(
    new RegExp(`(${NEG})?(\\d+(?:\\.\\d+)?)\\s?%`, 'g'),
    (_m: string, neg: string | undefined, num: string) =>
      ` ${neg ? `${MONEY_WORDS[lang].minus} ` : ''}${speakDecimalNumber(
        num,
        lang,
      )} ${PERCENT[lang]} `,
  );
  // ISO dates
  s = s.replace(
    /\b(\d{4})-(\d{2})-(\d{2})\b/g,
    (m: string, y: string, mo: string, d: string) => {
      const mi = Number(mo);
      const di = Number(d);
      return mi >= 1 && mi <= 12 && di >= 1 && di <= 31
        ? speakDate(di, mi, Number(y), lang)
        : m;
    },
  );
  // "Dec 12", "12 Dec", "December 12, 2026"
  s = s.replace(
    new RegExp(
      `\\b(${MONTH_RE})\\.?\\s(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s(\\d{4}))?\\b`,
      'g',
    ),
    (_m: string, mon: string, d: string, y?: string) =>
      speakDate(Number(d), monthIndex(mon), y ? Number(y) : null, lang),
  );
  s = s.replace(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s(${MONTH_RE})\\b\\.?(?:,?\\s(\\d{4}))?`,
      'g',
    ),
    (_m: string, d: string, mon: string, y?: string) =>
      speakDate(Number(d), monthIndex(mon), y ? Number(y) : null, lang),
  );
  // times
  s = s.replace(
    /\b(\d{1,2}):(\d{2})\s?(am|pm|AM|PM)?\b/g,
    (m: string, h: string, mi: string, ap?: string) => {
      const hh = Number(h);
      const mm = Number(mi);
      return hh <= 23 && mm <= 59 ? speakTime(hh, mm, ap, lang) : m;
    },
  );
  // abbreviations, banks, apps, titles
  s = s.replace(SPELL_RE, (_m: string, k: string) => SPELL[k][lang]);
  for (const [re, w] of TITLES) {
    s = s.replace(re, w[lang]);
  }
  return s
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}✓✕⚠•▤◉→]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.!?।])/g, '$1')
    .trim();
}
