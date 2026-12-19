import {
  EMPTY_KEYPAD,
  addLine,
  calcKeypad,
  calcToCartItems,
  calcTotals,
  formatCalc,
  keypadTotal,
  lineTotal,
  parseCalc,
  pushUndo,
  removeLine,
  tokenize,
  undo,
  updateLine,
  type KeypadKey,
  type KeypadState,
} from '../src/utils/calcParse';

const total = (expr: string) => calcTotals(parseCalc(expr).state).total_paise;
const ok = (expr: string) => {
  const r = parseCalc(expr);
  expect(r.errors).toEqual([]);
  return r.state;
};

describe('parseCalc', () => {
  test('120 + 250 + 45 × 3 + 80 = ₹585 with 4 lines', () => {
    const s = ok('120 + 250 + 45 × 3 + 80');
    expect(s.lines).toHaveLength(4);
    expect(s.lines[2]).toMatchObject({ unit_paise: 4500, qty_milli: 3000, name: null });
    expect(calcTotals(s)).toEqual({
      gross_paise: 58500,
      line_discount_paise: 0,
      bill_discount_paise: 0,
      total_paise: 58500,
      line_count: 4,
    });
  });

  test('x, X and * are all "times"; 30x2 without spaces', () => {
    expect(total('45 x 3')).toBe(13500);
    expect(total('45 X 3')).toBe(13500);
    expect(total('45*3')).toBe(13500);
    expect(total('30x2')).toBe(6000);
  });

  test('names are optional words before the price', () => {
    const s = ok('rice 500 + milk 30 x 2');
    expect(s.lines.map(l => l.name)).toEqual(['rice', 'milk']);
    expect(calcTotals(s).total_paise).toBe(56000);
    const t = ok('basmati rice 500 + పాలు 30 x 2');
    expect(t.lines.map(l => l.name)).toEqual(['basmati rice', 'పాలు']);
  });

  test('decimals, ₹, Rs and commas', () => {
    expect(total('45.50 × 3')).toBe(13650);
    expect(total('₹1,200 + Rs 50 + rs.25.5')).toBe(127550);
    expect(total('Rs500')).toBe(50000);
  });

  test('item discounts: percent and flat, capped at the line', () => {
    const s = ok('500 - 10%');
    expect(s.lines[0].discount).toEqual({ bps: 1000 });
    expect(total('500 - 10%')).toBe(45000);
    expect(total('200 - 50')).toBe(15000);
    expect(total('200 − 50')).toBe(15000);
    expect(total('100 - 500')).toBe(0);
    expect(total('45 × 3 - 10% + 100')).toBe(12150 + 10000);
  });

  test('bill discounts apply in order on the running total', () => {
    const s = ok('100 + 100 bill -10%');
    expect(s.bill).toEqual([{ bps: 1000 }]);
    expect(calcTotals(s)).toMatchObject({ total_paise: 18000, bill_discount_paise: 2000 });
    expect(total('100 + 100 total -50')).toBe(15000);
    expect(total('100 + 100 bill -10% -20')).toBe(16000);
    expect(total('100 off -500')).toBe(0);
  });

  test('rounding is half-up to the paisa', () => {
    // 0.05 × 0.5 = 2.5 paise → 3
    expect(total('0.05 × 0.5')).toBe(3);
    // 123.45 − 10% = 12345 − 1234.5→1235
    expect(total('123.45 - 10%')).toBe(11110);
    // 0.333 kg at ₹99.99
    expect(total('99.99 x 0.333')).toBe(3330);
  });

  test('errors are reported, never evaluated', () => {
    for (const bad of ['120 ++', 'abc', '1e5', '2**3', '(1+2)', '120 +', '× 3', '5 - ', '10 / 2']) {
      expect(parseCalc(bad).errors.length).toBeGreaterThan(0);
    }
    expect(parseCalc('120 ++').errors.join()).toMatch(/dangling_operator/);
    expect(parseCalc('1e5').errors.join()).toMatch(/bad_number/);
    expect(parseCalc('(1+2)').errors.join()).toMatch(/bad_char/);
    expect(parseCalc('abc').errors.join()).toMatch(/missing_amount/);
    expect(parseCalc('10.123').errors.join()).toMatch(/bad_number/);
    expect(parseCalc('500 - 10% - 5').errors.join()).toMatch(/double_discount/);
    expect(parseCalc('').errors).toEqual([]);
  });

  test('caps: ₹10 lakh per unit, 1000 qty', () => {
    expect(parseCalc('1000000').errors).toEqual([]);
    expect(parseCalc('1000001').errors.join()).toMatch(/too_large/);
    expect(parseCalc('99999999999999').errors.length).toBeGreaterThan(0);
    expect(parseCalc('10 x 1000').errors).toEqual([]);
    expect(parseCalc('10 x 1001').errors.join()).toMatch(/too_large/);
    expect(parseCalc('10 x 0').errors.join()).toMatch(/bad_qty/);
    expect(parseCalc('10 - 101%').errors.join()).toMatch(/bad_percent/);
    // the biggest valid line is exact
    expect(total('1000000 x 1000')).toBe(100_000_000_000);
  });

  test('tokenize keeps positions', () => {
    const { tokens } = tokenize('12 + 3');
    expect(tokens.map(t => [t.kind, t.pos])).toEqual([
      ['num', 0],
      ['plus', 3],
      ['num', 5],
    ]);
  });
});

describe('editing and formatting', () => {
  test('formatCalc round-trips', () => {
    for (const e of [
      '120 + 250 + 45 × 3 + 80',
      'rice 500 + milk 30 × 2 - 10% + 45.50 × 1.5 - 5',
      '100 + 100 bill - 10% - 20',
    ]) {
      const s = ok(e);
      expect(parseCalc(formatCalc(s)).state).toEqual(s);
    }
    expect(formatCalc(ok('45.5 x 3 - 10%'))).toBe('45.50 × 3 - 10%');
  });

  test('add, update and remove a line (immutable)', () => {
    const s0 = ok('100 + 200');
    const s1 = addLine(s0, { name: 'tea', unit_paise: 5000, qty_milli: 2000, discount: null });
    expect(s1.lines[2].id).toBe('l3');
    expect(s0.lines).toHaveLength(2);
    const s2 = updateLine(s1, 'l1', { qty_milli: 3000 });
    expect(calcTotals(s2).total_paise).toBe(30000 + 20000 + 10000);
    const s3 = removeLine(s2, 'l2');
    expect(s3.lines.map(l => l.id)).toEqual(['l1', 'l3']);
    expect(addLine(s3, { name: null, unit_paise: 1, qty_milli: 1000, discount: null }).lines[2].id).toBe('l4');
    expect(lineTotal(s3.lines[1])).toBe(10000);
  });

  test('calcToCartItems', () => {
    const items = calcToCartItems(ok('rice 500 + 30 x 2 - 10% + 40 x 0.75 - 100'));
    expect(items).toEqual([
      { name: 'rice', unit: 'pc', qty_milli: 1000, unit_price_paise: 50000, discount_paise: null, discount_bps: null, price_source: 'manual' },
      { name: '', unit: 'pc', qty_milli: 2000, unit_price_paise: 3000, discount_paise: null, discount_bps: 1000, price_source: 'manual' },
      { name: '', unit: 'kg', qty_milli: 750, unit_price_paise: 4000, discount_paise: 3000, discount_bps: null, price_source: 'manual' },
    ]);
  });
});

describe('keypad', () => {
  const press = (keys: KeypadKey[], start: KeypadState = EMPTY_KEYPAD) =>
    keys.reduce(calcKeypad, start);

  test('120 + 250 + 45 × 3 + 80 typed on the keypad', () => {
    const ks = press(['1', '2', '0', '+', '2', '5', '0', '+', '4', '5', '×', '3', '+', '8', '0']);
    expect(ks.calc.lines).toHaveLength(3);
    expect(keypadTotal(ks).total_paise).toBe(58500); // the draft "80" counts live
    const done = calcKeypad(ks, 'enter');
    expect(done.calc.lines).toHaveLength(4);
    expect(calcTotals(done.calc).total_paise).toBe(58500);
  });

  test('discounts, decimals, back and clear', () => {
    let ks = press(['5', '0', '0', '−', '1', '0', '%']);
    expect(ks.calc.lines[0].discount).toEqual({ bps: 1000 });
    ks = press(['2', '0', '0', '−', '5', '0', 'enter'], ks);
    expect(calcTotals(ks.calc).total_paise).toBe(45000 + 15000);
    ks = press(['4', '5', '.', '5', '0', '.', 'enter'], ks);
    expect(ks.calc.lines[2].unit_paise).toBe(4550);
    ks = press(['9', '9', 'back', 'back', 'back'], ks);
    expect(ks.buffer).toBe('');
    ks = press(['1', '×', '2', 'back', 'back'], ks);
    expect(ks.field).toBe('amount');
    expect(ks.buffer).toBe('1');
    ks = calcKeypad(ks, 'clear');
    expect(ks.buffer).toBe('');
    expect(ks.calc.lines).toHaveLength(3);
  });

  test('bad keys set an error and change nothing', () => {
    expect(calcKeypad(EMPTY_KEYPAD, '%').error).toBe('percent_needs_minus');
    expect(calcKeypad(EMPTY_KEYPAD, '×').error).toBe('need_amount');
    expect(press(['1', '.', '2', '3', '4']).error).toBe('too_long');
    expect(press(['1', '×', '0', 'enter']).error).toBe('bad_number');
    expect(press(['+']).calc.lines).toHaveLength(0);
  });
});

describe('undo history', () => {
  test('push and undo', () => {
    let h: number[] = [];
    h = pushUndo(h, 1);
    h = pushUndo(h, 2);
    const u = undo(h);
    expect(u.state).toBe(2);
    expect(u.history).toEqual([1]);
    expect(undo([]).state).toBeUndefined();
    let big: number[] = [];
    for (let i = 0; i < 60; i++) {
      big = pushUndo(big, i, 50);
    }
    expect(big).toHaveLength(50);
    expect(big[0]).toBe(10);
  });
});
