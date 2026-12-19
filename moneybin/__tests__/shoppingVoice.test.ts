import {
  EMPTY_VOICE_CART,
  applyShoppingOps,
  isLowRisk,
  normaliseItemName,
  parseShoppingUtterance,
  voiceCartBreakdown,
  voiceCartTotal,
  type ShoppingOp,
  type VoiceCart,
} from '../src/utils/shoppingVoice';

const say = (cart: VoiceCart, text: string, lang: 'en' | 'te' | 'hi' = 'en') => {
  const p = parseShoppingUtterance(text, lang);
  return { ...applyShoppingOps(cart, p.ops), parse: p };
};

const strip = (ops: ShoppingOp[]) => ops.map(({ raw: _raw, ...o }) => o);

describe('the ₹620 → ₹600 → ₹880 conversation', () => {
  test('full sequence', () => {
    let r = say(EMPTY_VOICE_CART, 'add rice 500, two milk packets 30 each and three biscuits 20 each');
    expect(r.parse.unknown).toEqual([]);
    expect(strip(r.parse.ops)).toEqual([
      { op: 'add', name: 'rice', qty: 1, unit_price_paise: 50000 },
      { op: 'add', name: 'milk', qty: 2, unit_price_paise: 3000 },
      { op: 'add', name: 'biscuits', qty: 3, unit_price_paise: 2000 },
    ]);
    expect(r.parse.ops.map(o => o.raw)).toEqual([
      'add rice 500',
      'two milk packets 30 each',
      'three biscuits 20 each',
    ]);
    expect(voiceCartTotal(r.cart)).toBe(62000);
    expect(r.parse.ops.every(isLowRisk)).toBe(true);

    r = say(r.cart, 'remove one biscuit packet');
    expect(strip(r.parse.ops)).toEqual([{ op: 'remove', name: 'biscuit', qty: 1 }]);
    expect(voiceCartTotal(r.cart)).toBe(60000);
    expect(r.cart.lines.find(l => l.name === 'biscuits')?.qty).toBe(2);

    r = say(r.cart, 'add shampoo 280');
    expect(voiceCartTotal(r.cart)).toBe(88000);

    r = say(r.cart, 'apply 20% discount');
    expect(strip(r.parse.ops)).toEqual([{ op: 'discount', scope: 'bill', bps: 2000 }]);
    expect(r.cart.bill_discount_bps).toBe(2000);
    expect(voiceCartTotal(r.cart)).toBe(70400);

    r = say(r.cart, 'what is my total');
    expect(strip(r.parse.ops)).toEqual([{ op: 'total' }]);
    expect(r.messages).toEqual([{ kind: 'total', total_paise: 70400 }]);
  });

  test('a second discount replaces the first (never stacks)', () => {
    let r = say(EMPTY_VOICE_CART, 'rice 1000');
    r = say(r.cart, 'apply 20% discount');
    r = say(r.cart, 'discount 50 rupees');
    expect(r.cart.bill_discount_bps).toBeNull();
    expect(r.cart.bill_discount_paise).toBe(5000);
    expect(voiceCartTotal(r.cart)).toBe(95000);
    r = say(r.cart, '10 percent off');
    expect(voiceCartTotal(r.cart)).toBe(90000);
  });
});

test('Scenario 5: rice ₹500 and two milk packets ₹30 each = ₹560', () => {
  const r = say(EMPTY_VOICE_CART, 'rice ₹500 and two milk packets ₹30 each');
  expect(r.parse.unknown).toEqual([]);
  expect(voiceCartTotal(r.cart)).toBe(56000);
  expect(say(EMPTY_VOICE_CART, 'rice rs.500 and 2 milk rs 30 each').cart).toEqual(r.cart);
  expect(voiceCartTotal(say(EMPTY_VOICE_CART, 'rice 500 rupees, milk 30 x 2').cart)).toBe(56000);
});

describe('Telugu and Hindi', () => {
  test('rendu milk packets 30 each', () => {
    const p = parseShoppingUtterance('rendu milk packets 30 each', 'te');
    expect(strip(p.ops)).toEqual([{ op: 'add', name: 'milk', qty: 2, unit_price_paise: 3000 }]);
  });

  test('do doodh 30 wala', () => {
    const p = parseShoppingUtterance('do doodh 30 wala', 'hi');
    expect(strip(p.ops)).toEqual([{ op: 'add', name: 'doodh', qty: 2, unit_price_paise: 3000 }]);
  });

  test('native scripts and digits', () => {
    expect(strip(parseShoppingUtterance('दो दूध 30 वाला', 'hi').ops)).toEqual([
      { op: 'add', name: 'दूध', qty: 2, unit_price_paise: 3000 },
    ]);
    expect(strip(parseShoppingUtterance('रेंज ५०० रुपये', 'hi').ops)).toEqual([
      { op: 'add', name: 'रेंज', qty: 1, unit_price_paise: 50000 },
    ]);
    expect(strip(parseShoppingUtterance('రెండు పాలు ప్యాకెట్లు 30 ఒక్కొక్కటి', 'te').ops)).toEqual([
      { op: 'add', name: 'పాలు', qty: 2, unit_price_paise: 3000 },
    ]);
    expect(strip(parseShoppingUtterance('బియ్యం ౫౦౦ రూపాయలు', 'te').ops)).toEqual([
      { op: 'add', name: 'బియ్యం', qty: 1, unit_price_paise: 50000 },
    ]);
  });

  test('mixed phrases, verbs and totals', () => {
    const p = parseShoppingUtterance('rice 500 aur teen biscuit 20 har ek', 'hi');
    expect(strip(p.ops)).toEqual([
      { op: 'add', name: 'rice', qty: 1, unit_price_paise: 50000 },
      { op: 'add', name: 'biscuit', qty: 3, unit_price_paise: 2000 },
    ]);
    expect(strip(parseShoppingUtterance('oka biscuit teeseyi', 'te').ops)).toEqual([
      { op: 'remove', name: 'biscuit', qty: 1 },
    ]);
    expect(strip(parseShoppingUtterance('ek biscuit hata do', 'hi').ops)).toEqual([
      { op: 'remove', name: 'biscuit', qty: 1 },
    ]);
    for (const t of ['total kitna hua', 'total entha', 'how much', 'कितना हुआ', 'ఎంత అయింది']) {
      expect(strip(parseShoppingUtterance(t, 'hi').ops)).toEqual([{ op: 'total' }]);
    }
    expect(strip(parseShoppingUtterance('20 % chhoot', 'hi').ops)).toEqual([
      { op: 'discount', scope: 'bill', bps: 2000 },
    ]);
    expect(strip(parseShoppingUtterance('paanch soap 40 wale', 'hi').ops)).toEqual([
      { op: 'add', name: 'soap', qty: 5, unit_price_paise: 4000 },
    ]);
    expect(strip(parseShoppingUtterance('two hundred fifty rupees oil', 'en').ops)).toEqual([
      { op: 'add', name: 'oil', qty: 1, unit_price_paise: 25000 },
    ]);
  });
});

describe('never guesses', () => {
  test('two milk 60 → each or total?', () => {
    const p = parseShoppingUtterance('two milk 60');
    expect(strip(p.ops)).toEqual([
      { op: 'add', name: 'milk', qty: 2, unit_price_paise: null, line_total_paise: 6000, needs_confirm: 'each_or_total' },
    ]);
    const r = applyShoppingOps(EMPTY_VOICE_CART, p.ops);
    expect(r.cart.lines).toEqual([]);
    expect(r.needsConfirm).toHaveLength(1);
    expect(r.messages).toEqual([{ kind: 'needs_confirm', name: 'milk', reason: 'each_or_total' }]);
    expect(isLowRisk(p.ops[0])).toBe(false);
  });

  test('no price → price_missing', () => {
    expect(strip(parseShoppingUtterance('add sugar').ops)).toEqual([
      { op: 'add', name: 'sugar', qty: 1, unit_price_paise: null, needs_confirm: 'price_missing' },
    ]);
    expect(strip(parseShoppingUtterance('add two sugar').ops)).toEqual([
      { op: 'add', name: 'sugar', qty: 2, unit_price_paise: null, needs_confirm: 'price_missing' },
    ]);
  });

  test('garbage and huge numbers go to unknown', () => {
    expect(parseShoppingUtterance('blah blah').ops).toEqual([]);
    expect(parseShoppingUtterance('blah blah').unknown).toEqual(['blah blah']);
    expect(parseShoppingUtterance('rice 1e9').unknown).toEqual(['rice 1e9']);
    expect(parseShoppingUtterance('rice 99999999999').ops).toEqual([]);
    expect(parseShoppingUtterance('rice 1000001').ops).toEqual([]);
    expect(parseShoppingUtterance('5000 soap 10 each').ops).toEqual([]);
    expect(parseShoppingUtterance('apply 150% discount').ops).toEqual([]);
    expect(parseShoppingUtterance('').ops).toEqual([]);
    const mixed = parseShoppingUtterance('rice 500 and qwerty');
    expect(mixed.ops).toHaveLength(2); // "qwerty" inherits add → price needed, not applied
    expect((mixed.ops[1] as { needs_confirm?: string }).needs_confirm).toBe('price_missing');
  });

  test('weights stay in the name', () => {
    expect(strip(parseShoppingUtterance('rice 5 kg 300').ops)).toEqual([
      { op: 'add', name: 'rice 5 kg', qty: 1, unit_price_paise: 30000 },
    ]);
    expect(strip(parseShoppingUtterance('half kg sugar 25').ops)).toEqual([
      { op: 'add', name: 'half kg sugar', qty: 1, unit_price_paise: 2500 },
    ]);
  });
});

describe('applying', () => {
  test('add merges same item and price; different price → new line', () => {
    let r = say(EMPTY_VOICE_CART, 'milk 30');
    r = say(r.cart, 'two milk packets 30 each');
    expect(r.cart.lines).toEqual([{ name: 'milk', qty: 3, unit_price_paise: 3000 }]);
    r = say(r.cart, 'milk 32');
    expect(r.cart.lines).toHaveLength(2);
  });

  test('remove all, not found, set price, undo, clear', () => {
    let r = say(EMPTY_VOICE_CART, 'soap 40 x 3 and add sugar');
    expect(r.cart.lines).toHaveLength(1);
    r = say(r.cart, 'remove tomatoes');
    expect(r.messages).toEqual([{ kind: 'not_found', name: 'tomatoes' }]);
    const all = parseShoppingUtterance('remove all soaps').ops[0];
    expect(all).toMatchObject({ op: 'remove', qty: 'all' });
    expect(isLowRisk(all)).toBe(false);
    r = say(r.cart, 'remove all soaps');
    expect(r.cart.lines).toEqual([]);

    r = { ...applyShoppingOps({ ...EMPTY_VOICE_CART, lines: [{ name: 'milk', qty: 2, unit_price_paise: null }] }, parseShoppingUtterance('milk price 28').ops), parse: r.parse };
    expect(r.cart.lines[0].unit_price_paise).toBe(2800);
    expect(strip(parseShoppingUtterance('milk is 28').ops)).toEqual([{ op: 'set_price', name: 'milk', unit_price_paise: 2800 }]);
    expect(voiceCartBreakdown(r.cart)).toEqual({ subtotal_paise: 5600, discount_paise: 0, total_paise: 5600, unpriced_count: 0 });

    expect(strip(parseShoppingUtterance('undo').ops)).toEqual([{ op: 'undo' }]);
    expect(strip(parseShoppingUtterance('cancel last').ops)).toEqual([{ op: 'undo' }]);
    const clear = parseShoppingUtterance('clear all').ops[0];
    expect(clear.op).toBe('clear');
    expect(isLowRisk(clear)).toBe(false);
    expect(applyShoppingOps(r.cart, [clear]).cart.lines).toEqual([]);
    expect(isLowRisk({ op: 'discount', scope: 'bill', bps: 5000, raw: '' })).toBe(false);
  });

  test('flat bill discount never goes below zero', () => {
    const cart: VoiceCart = { lines: [{ name: 'x', qty: 1, unit_price_paise: 1000 }], bill_discount_bps: null, bill_discount_paise: 5000 };
    expect(voiceCartTotal(cart)).toBe(0);
  });

  test('normaliseItemName', () => {
    expect(normaliseItemName('Biscuit packet')).toBe(normaliseItemName('biscuits'));
    expect(normaliseItemName('cherries')).toBe('cherry');
    expect(normaliseItemName('glass')).toBe('glass');
  });
});
