/**
 * Maya: numbers in speech. Parses amounts the recognizer hands us ("500", "₹2,500", "2k", "five hundred",
 * "paanch sau", "aidu vandalu", "ఐదు వందలు", "पांच सौ") and turns ₹ amounts into words for text-to-speech.
 * Pure functions, no network.
 */

const DIGIT_MAP: Record<string, string> = {};
'०१२३४५६७८९'.split('').forEach((d, i) => (DIGIT_MAP[d] = String(i)));
'౦౧౨౩౪౫౬౭౮౯'.split('').forEach((d, i) => (DIGIT_MAP[d] = String(i)));

/** Devanagari / Telugu digits -> ASCII digits. */
export function asciiDigits(s: string): string {
  return s.replace(/[०-९౦-౯]/g, d => DIGIT_MAP[d] ?? d);
}

const SMALL: Record<string, number> = {
  // English
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  // Hindi (romanised + Devanagari). Words that are also English (do, char, das) are left out on purpose.
  ek: 1,
  teen: 3,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  dus: 10,
  bees: 20,
  pachas: 50,
  pachaas: 50,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  छह: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
  बीस: 20,
  पचास: 50,
  // Telugu (romanised + script)
  okati: 1,
  rendu: 2,
  moodu: 3,
  mudu: 3,
  naalugu: 4,
  nalugu: 4,
  aidu: 5,
  anidu: 5,
  aaru: 6,
  edu: 7,
  enimidi: 8,
  tommidi: 9,
  padi: 10,
  iravai: 20,
  yabhai: 50,
  yaabhai: 50,
  ఒకటి: 1,
  ఒక: 1,
  రెండు: 2,
  మూడు: 3,
  నాలుగు: 4,
  ఐదు: 5,
  ఆరు: 6,
  ఏడు: 7,
  ఎనిమిది: 8,
  తొమ్మిది: 9,
  పది: 10,
  ఇరవై: 20,
  యాభై: 50,
};

const HUNDRED = new Set([
  'hundred',
  'sau',
  'सौ',
  'vanda',
  'vandalu',
  'vandala',
  'వంద',
  'వందలు',
  'వందల',
]);
const THOUSAND = new Set([
  'thousand',
  'k',
  'hazar',
  'hazaar',
  'hajar',
  'हज़ार',
  'हजार',
  'veyyi',
  'velu',
  'వెయ్యి',
  'వేలు',
  'వేల',
]);
const LAKH = new Set([
  'lakh',
  'lakhs',
  'lac',
  'laakh',
  'लाख',
  'laksha',
  'లక్ష',
  'లక్షలు',
  'లక్షల',
]);

/** Number words in a token list -> value (null when there are no number words). */
export function wordsToNumber(tokens: string[]): number | null {
  let total = 0;
  let current = 0;
  let seen = false;
  for (const raw of tokens) {
    const t = raw.toLowerCase();
    if (/^\d+(\.\d+)?$/.test(t)) {
      current += parseFloat(t);
      seen = true;
    } else if (t in SMALL) {
      current += SMALL[t];
      seen = true;
    } else if (HUNDRED.has(t)) {
      current = (current || 1) * 100;
      seen = true;
    } else if (THOUSAND.has(t)) {
      total += (current || 1) * 1000;
      current = 0;
      seen = true;
    } else if (LAKH.has(t)) {
      total += (current || 1) * 100000;
      current = 0;
      seen = true;
    } else if (seen && (t === 'and' || t === 'aur')) {
      continue;
    } else if (seen) {
      break;
    }
  }
  return seen ? total + current : null;
}

const CURRENCY_WORDS =
  /(₹|rs\.?|inr|rupees?|rupaye|rupaiye|rupay|rupayalu|roopayalu|రూపాయలు|రూపాయి|रुपये|रुपए|रुपया)/gi;

/**
 * The first money amount in a sentence, in paise (or null). Digits win over number words.
 * "Sagar naku 500 pampinchadu" -> 50000, "₹2,500" -> 250000, "2k" -> 200000, "paanch sau" -> 50000.
 */
export function parseAmountPaise(text: string): number | null {
  const s = asciiDigits(text).replace(CURRENCY_WORDS, ' ');
  const m = s.match(
    /(\d[\d,]*(?:\.\d{1,2})?)\s*(k|thousand|hazar|hazaar|हज़ार|हजार|veyyi|వేలు|వెయ్యి|lakh|lakhs|लाख|లక్ష)?\b/i,
  );
  if (m) {
    const n = parseFloat(m[1].replace(/,/g, ''));
    if (!isFinite(n) || n <= 0) {
      return null;
    }
    const unit = (m[2] ?? '').toLowerCase();
    const mult = LAKH.has(unit) ? 100000 : THOUSAND.has(unit) ? 1000 : 1;
    return Math.round(n * mult * 100);
  }
  const tokens = s.split(/[\s,.!?]+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const v = wordsToNumber(tokens.slice(i));
    if (v !== null && v > 0) {
      return Math.round(v * 100);
    }
  }
  return null;
}

// ---------------- speaking amounts ----------------
const ONES = [
  '',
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
const TENS = [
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

function below100(n: number): string {
  if (n < 20) {
    return ONES[n];
  }
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} hundred` : '', r ? below100(r) : '']
    .filter(Boolean)
    .join(' ');
}

/** Indian-system English words: 123456 -> "one lakh twenty three thousand four hundred fifty six". */
export function numberToWordsEn(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) {
    return 'zero';
  }
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  return [
    crore ? `${numberToWordsEn(crore)} crore` : '',
    lakh ? `${below100(lakh)} lakh` : '',
    thousand ? `${below100(thousand)} thousand` : '',
    rest ? below1000(rest) : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** "₹1,500.50" spoken naturally. English: words; Telugu/Hindi: the TTS voice reads the digits in its language. */
export function speakRupees(paise: number, lang: 'en' | 'te' | 'hi'): string {
  const neg = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  let out: string;
  if (lang === 'te') {
    out = `${rupees} రూపాయలు${p ? ` ${p} పైసలు` : ''}`;
  } else if (lang === 'hi') {
    out = `${rupees} रुपये${p ? ` ${p} पैसे` : ''}`;
  } else {
    out = `${numberToWordsEn(rupees)} ${rupees === 1 ? 'rupee' : 'rupees'}${
      p ? ` and ${numberToWordsEn(p)} paise` : ''
    }`;
  }
  return neg ? `minus ${out}` : out;
}

/** Make a reply sound natural: ₹ amounts as words, no emoji or symbols the voice would spell out. */
export function toSpeakable(text: string, lang: 'en' | 'te' | 'hi'): string {
  return text
    .replace(
      /(-?)₹\s?(\d[\d,]*(?:\.\d{1,2})?)/g,
      (_m, sign: string, num: string) =>
        speakRupees(
          Math.round(parseFloat(num.replace(/,/g, '')) * 100) * (sign ? -1 : 1),
          lang,
        ),
    )
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}✓✕⚠•▤◉]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
