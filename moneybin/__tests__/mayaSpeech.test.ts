/** Speech text for Maya: natural words, and the value NEVER changes (round-trip the digits through the words). */
import {
  digitsToPaise,
  HI_WORDS,
  numberToWords,
  speakRupees,
  TE_WORDS_ONES,
  TE_WORDS_TENS,
  toSpeech,
  type SpeechLang,
} from '../src/maya/speech';

// ---- inverse parsers (test only): words -> number, proving nothing was lost
const EN: Record<string, number> = {};
[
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
].forEach((w, i) => (EN[w] = i));
[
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
].forEach((w, i) => w && (EN[w] = i * 10));
const TE: Record<string, number> = {};
TE_WORDS_ONES.forEach((w, i) => (TE[w] = i));
TE_WORDS_TENS.forEach((w, i) => w && (TE[w] = i * 10));
const HI: Record<string, number> = {};
HI_WORDS.forEach((w, i) => (HI[w] = i));

const MULT: Record<SpeechLang, Record<string, number>> = {
  en: { hundred: 100, thousand: 1000, lakh: 1e5, crore: 1e7 },
  te: {
    వంద: 100,
    వందలు: 100,
    వెయ్యి: 1000,
    వేలు: 1000,
    లక్ష: 1e5,
    లక్షలు: 1e5,
    కోటి: 1e7,
    కోట్లు: 1e7,
  },
  hi: { सौ: 100, हज़ार: 1000, लाख: 1e5, करोड़: 1e7 },
};
const ONE_WORD: Record<SpeechLang, string[]> = { en: [], te: ['ఒక'], hi: [] };

function wordsToNumber(words: string, lang: SpeechLang): number {
  const table = lang === 'en' ? EN : lang === 'te' ? TE : HI;
  const toks = words.split(/[\s-]+/).filter(Boolean);
  let total = 0;
  let chunk = 0;
  for (const t of toks) {
    if (ONE_WORD[lang].includes(t)) {
      chunk += 1;
    } else if (t in MULT[lang]) {
      const m = MULT[lang][t];
      if (m === 100) {
        chunk = (chunk || 1) * 100;
      } else {
        total += (chunk || 1) * m;
        chunk = 0;
      }
    } else if (t in table) {
      chunk += table[t];
    } else {
      throw new Error(`unknown number word "${t}" in "${words}" (${lang})`);
    }
  }
  return total + chunk;
}

/** Spoken amount -> paise, by reading the words back. */
function spokenToPaise(spoken: string, lang: SpeechLang): number {
  const neg = /^(minus|మైనస్|माइनस)\s/.test(spoken);
  const body = spoken.replace(/^(minus|మైనస్|माइनस)\s/, '');
  const rupeeRe = {
    en: /rupees?|\band\b/g,
    te: /రూపాయలు|రూపాయి/g,
    hi: /रुपये|रुपया|और/g,
  }[lang];
  const paiseRe = { en: /paise|paisa/, te: /పైసలు|పైసా/, hi: /पैसे|पैसा/ }[
    lang
  ];
  const rupeeWord = {
    en: /\brupees?\b/,
    te: /రూపాయలు|రూపాయి/,
    hi: /रुपये|रुपया/,
  }[lang];
  let rupees = 0;
  let paise = 0;
  const hasRupee = rupeeWord.test(body);
  const pm = body.match(paiseRe);
  let rupeePart = body;
  let paisePart = '';
  if (pm && pm.index !== undefined) {
    rupeePart = body.slice(0, pm.index);
    paisePart = rupeePart.length ? '' : '';
  }
  if (pm && pm.index !== undefined) {
    // "<rupee words> rupees and <paise words> paise" | "<paise words> paise"
    const upToPaise = body.slice(0, pm.index);
    const rm = upToPaise.match(rupeeWord);
    if (rm && rm.index !== undefined) {
      rupeePart = upToPaise.slice(0, rm.index);
      paisePart = upToPaise.slice(rm.index + rm[0].length);
    } else {
      rupeePart = '';
      paisePart = upToPaise;
    }
  } else if (hasRupee) {
    rupeePart = body;
  }
  rupeePart = rupeePart.replace(rupeeRe, ' ').trim();
  paisePart = paisePart.replace(rupeeRe, ' ').trim();
  rupees = rupeePart ? wordsToNumber(rupeePart, lang) : 0;
  paise = paisePart ? wordsToNumber(paisePart, lang) : 0;
  const v = rupees * 100 + paise;
  return neg ? -v : v;
}

// small deterministic RNG so the "random" samples are the same on every run
function lcg(seed: number) {
  let x = seed;
  return () => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

describe('amounts in speech (the examples from the spec)', () => {
  test.each<[string, string]>([
    ['₹500', 'five hundred rupees'],
    ['₹1,500', 'one thousand five hundred rupees'],
    ['₹1,00,000', 'one lakh rupees'],
    ['₹10,00,000', 'ten lakh rupees'],
    ['₹1,00,00,000', 'one crore rupees'],
    ['₹125.50', 'one hundred twenty-five rupees and fifty paise'],
    ['₹0.50', 'fifty paise'],
    ['₹1', 'one rupee'],
    ['₹0', 'zero rupees'],
    ['₹0.01', 'one paisa'],
    ['₹2,50,000', 'two lakh fifty thousand rupees'],
    [
      '₹99,99,999',
      'ninety-nine lakh ninety-nine thousand nine hundred ninety-nine rupees',
    ],
    ['12.5%', 'twelve point five percent'],
    ['UPI', 'U P I'],
    ['EMI', 'E M I'],
    ['Rs. 2,500', 'two thousand five hundred rupees'],
    ['INR 100', 'one hundred rupees'],
    ['₹ 700', 'seven hundred rupees'],
    ['-₹500', 'minus five hundred rupees'],
    [
      '−₹1,250.75',
      'minus one thousand two hundred fifty rupees and seventy-five paise',
    ],
    ['₹-300', 'minus three hundred rupees'],
  ])('%s -> %s', (input, spoken) => {
    expect(toSpeech(input, 'en')).toBe(spoken);
  });

  test('inside sentences', () => {
    expect(toSpeech('Your total spending today is ₹850.', 'en')).toBe(
      'Your total spending today is eight hundred fifty rupees.',
    );
    expect(toSpeech('Refund of ₹499 from Amazon.', 'en')).toBe(
      'Refund of four hundred ninety-nine rupees from Amazon.',
    );
    expect(toSpeech('Sagar - ₹500', 'en')).toBe('Sagar - five hundred rupees'); // a dash with a space is not "minus"
    expect(toSpeech('3 payments need review', 'en')).toBe(
      '3 payments need review',
    ); // not money: untouched
    expect(toSpeech('You paid 500 rupees', 'en')).toBe(
      'You paid five hundred rupees',
    );
  });

  test('telugu and hindi are natural words', () => {
    expect(toSpeech('₹500', 'te')).toBe('ఐదు వందలు రూపాయలు');
    expect(toSpeech('₹1,500', 'te')).toBe('వెయ్యి ఐదు వందలు రూపాయలు');
    expect(toSpeech('₹1,00,000', 'te')).toBe('ఒక లక్ష రూపాయలు');
    expect(toSpeech('₹125.50', 'te')).toBe('వంద ఇరవై ఐదు రూపాయలు యాభై పైసలు');
    expect(toSpeech('₹0.50', 'te')).toBe('యాభై పైసలు');
    expect(toSpeech('₹500', 'hi')).toBe('पाँच सौ रुपये');
    expect(toSpeech('₹1,500', 'hi')).toBe('एक हज़ार पाँच सौ रुपये');
    expect(toSpeech('₹10,00,000', 'hi')).toBe('दस लाख रुपये');
    expect(toSpeech('₹1,00,00,000', 'hi')).toBe('एक करोड़ रुपये');
    expect(toSpeech('₹125.50', 'hi')).toBe('एक सौ पच्चीस रुपये और पचास पैसे');
    expect(toSpeech('₹0.50', 'hi')).toBe('पचास पैसे');
    expect(toSpeech('12.5%', 'hi')).toBe('बारह दशमलव पाँच प्रतिशत');
    expect(toSpeech('12.5%', 'te')).toBe('పన్నెండు పాయింట్ ఐదు శాతం');
    expect(toSpeech('UPI', 'hi')).toBe('यूपीआई');
    expect(toSpeech('-₹500', 'hi')).toBe('माइनस पाँच सौ रुपये');
    expect(toSpeech('ఈ నెల ఖర్చు ₹2,000', 'te')).toBe(
      'ఈ నెల ఖర్చు రెండు వేలు రూపాయలు',
    );
  });

  test('percentages, dates, times, names', () => {
    expect(toSpeech('Up 8% from last month', 'en')).toBe(
      'Up eight percent from last month',
    );
    expect(toSpeech('Due on 2026-12-19', 'en')).toBe(
      'Due on nineteenth December twenty twenty-six',
    );
    expect(toSpeech('on Dec 12', 'en')).toBe('on twelfth December');
    expect(toSpeech('on 3 March 2026', 'en')).toBe(
      'on third March twenty twenty-six',
    );
    expect(toSpeech('at 5:30 pm', 'en')).toBe('at five thirty p m');
    expect(toSpeech('at 9:05 AM', 'en')).toBe('at nine oh five a m');
    expect(toSpeech('at 17:00', 'en')).toBe('at five p m');
    expect(toSpeech('SBI and HDFC via PhonePe or GPay', 'en')).toBe(
      'S B I and H D F C via Phone Pay or G Pay',
    );
    expect(toSpeech('Paid Dr. Rao', 'en')).toBe('Paid Doctor Rao');
    expect(toSpeech('the a/c ending 1234', 'en')).toBe(
      'the account ending 1234',
    );
    expect(toSpeech('Ramesh Kumar, Lakshmi and Sagar Reddy', 'en')).toBe(
      'Ramesh Kumar, Lakshmi and Sagar Reddy',
    );
    expect(toSpeech('పేమెంట్ 2026-12-19 న', 'te')).toBe(
      'పేమెంట్ పంతొమ్మిది డిసెంబర్ రెండు వేలు ఇరవై ఆరు న',
    );
    expect(toSpeech('आज 5:30 pm', 'hi')).toBe('आज शाम पाँच तीस बजे');
  });

  test('emoji and symbols are dropped; display text is never touched', () => {
    const shown = 'You spent ₹1,500 today. 🎉';
    const spoken = toSpeech(shown, 'en');
    expect(spoken).toBe('You spent one thousand five hundred rupees today.');
    expect(shown).toBe('You spent ₹1,500 today. 🎉');
  });
});

describe('the value never changes (digits -> words -> digits)', () => {
  test('digitsToPaise is exact, never floating point', () => {
    expect(digitsToPaise('1,23,456.78')).toBe(12345678);
    expect(digitsToPaise('0.1')).toBe(10);
    expect(digitsToPaise('0.07')).toBe(7);
    expect(digitsToPaise('125.50')).toBe(12550);
    expect(digitsToPaise('19.99')).toBe(1999);
    expect(digitsToPaise('abc')).toBeNull();
    expect(digitsToPaise('1.234')).toBeNull();
  });

  test.each<SpeechLang>(['en', 'te', 'hi'])(
    '%s: every whole number 0..20,000 round-trips',
    lang => {
      for (let n = 0; n <= 20000; n++) {
        const spoken = speakRupees(n * 100, lang);
        expect(spokenToPaise(spoken, lang)).toBe(n * 100);
      }
    },
  );

  test.each<SpeechLang>(['en', 'te', 'hi'])(
    '%s: every paise 0..99 and many rupee values round-trip',
    lang => {
      const rupees = [
        0, 1, 2, 5, 9, 10, 19, 20, 21, 99, 100, 101, 999, 1000, 1001, 99999,
        100000, 100001, 123456, 999999, 1000000, 9999999, 10000000, 12345678,
        99999999, 999999999,
      ];
      for (const r of rupees) {
        for (let p = 0; p < 100; p++) {
          const paise = r * 100 + p;
          expect(spokenToPaise(speakRupees(paise, lang), lang)).toBe(paise);
        }
      }
    },
  );

  test.each<SpeechLang>(['en', 'te', 'hi'])(
    '%s: 20,000 random amounts up to ₹99,99,99,999.99, through the full text path',
    lang => {
      const rnd = lcg(12345 + lang.length);
      for (let i = 0; i < 20000; i++) {
        const paise = Math.floor(rnd() * 999999999999) % 999999999999;
        const rupees = Math.floor(paise / 100);
        const p = paise % 100;
        // display text as the backend writes it: Indian grouping, ₹, decimals only when non-zero
        const s = String(rupees);
        const grouped =
          s.length > 3
            ? `${s
                .slice(0, -3)
                .replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${s.slice(-3)}`
            : s;
        const shown = `₹${grouped}${p ? `.${String(p).padStart(2, '0')}` : ''}`;
        const spoken = toSpeech(shown, lang);
        expect(spokenToPaise(spoken, lang)).toBe(paise);
        expect(digitsToPaise(shown.slice(1))).toBe(paise);
      }
    },
  );

  test('negative amounts and refunds keep their sign and size', () => {
    for (const lang of ['en', 'te', 'hi'] as SpeechLang[]) {
      expect(spokenToPaise(toSpeech('-₹1,234.50', lang), lang)).toBe(-123450);
      expect(spokenToPaise(speakRupees(-5, lang), lang)).toBe(-5);
    }
  });

  test('numberToWords handles the edges', () => {
    expect(numberToWords(0, 'en')).toBe('zero');
    expect(numberToWords(100, 'en')).toBe('one hundred');
    expect(numberToWords(100000, 'en')).toBe('one lakh');
    expect(numberToWords(99, 'hi')).toBe('निन्यानवे');
    expect(numberToWords(1000, 'te')).toBe('వెయ్యి');
  });
});
