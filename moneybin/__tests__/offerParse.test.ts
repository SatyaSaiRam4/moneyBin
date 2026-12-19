import { describeOffer, parseOffer } from '../src/utils/offerParse';

const offer = (t: string) => parseOffer(t)?.offer ?? null;

describe('parseOffer: item offers', () => {
  test('Buy One Get One', () => {
    for (const t of ['Buy 1 Get 1 Free', 'BOGO', 'buy one get one', '1+1 FREE', 'Special 1 + 1 offer']) {
      expect([t, offer(t)]).toEqual([t, { kind: 'buy_get', buy: 1, get: 1, confirmed: false }]);
    }
    expect(parseOffer('Buy 1 Get 1 Free')!.confidence).toBeGreaterThanOrEqual(0.85);
  });

  test('Buy 3 Get 1 and 2+1', () => {
    expect(offer('BUY 3 GET 1 FREE')).toEqual({ kind: 'buy_get', buy: 3, get: 1, confirmed: false });
    expect(offer('Buy two get one')).toEqual({ kind: 'buy_get', buy: 2, get: 1, confirmed: false });
    expect(offer('2+1')).toEqual({ kind: 'buy_get', buy: 2, get: 1, confirmed: false });
  });

  test('Buy 2 for ₹X', () => {
    for (const t of ['Buy 2 for ₹99', '2 for 99', 'Any 2 @ 99', 'ANY 2 FOR Rs. 99']) {
      expect([t, offer(t)]).toEqual([t, { kind: 'multi_price', count: 2, price_paise: 9900, confirmed: false }]);
    }
    expect(offer('3 for ₹100.50')).toEqual({ kind: 'multi_price', count: 3, price_paise: 10050, confirmed: false });
    expect(parseOffer('2 for 99')!.confidence).toBeLessThan(parseOffer('Buy 2 for ₹99')!.confidence);
  });

  test('percent and flat', () => {
    expect(offer('20% OFF')).toEqual({ kind: 'percent', bps: 2000, confirmed: false });
    expect(offer('Flat 20% off')).toEqual({ kind: 'percent', bps: 2000, confirmed: false });
    expect(offer('12.5 % discount')).toEqual({ kind: 'percent', bps: 1250, confirmed: false });
    expect(offer('Flat ₹50 off')).toEqual({ kind: 'flat', paise: 5000, confirmed: false });
    expect(offer('Rs 50 off')).toEqual({ kind: 'flat', paise: 5000, confirmed: false });
    expect(offer('Save ₹25')).toEqual({ kind: 'flat', paise: 2500, confirmed: false });
  });

  test('quantity price', () => {
    expect(offer('Buy 5 or more at ₹40 each')).toEqual({
      kind: 'qty_price',
      min_qty_milli: 5000,
      unit_price_paise: 4000,
      confirmed: false,
    });
    expect(offer('6+ @ 35 per piece')).toEqual({
      kind: 'qty_price',
      min_qty_milli: 6000,
      unit_price_paise: 3500,
      confirmed: false,
    });
  });
});

describe('parseOffer: bill offers', () => {
  test('flat off above a minimum bill', () => {
    expect(offer('₹100 off on bill above ₹999')).toEqual({
      kind: 'bill_flat',
      paise: 10000,
      min_bill_paise: 99900,
      confirmed: false,
    });
    expect(offer('Get Rs.150 off on orders above Rs 1,499')).toEqual({
      kind: 'bill_flat',
      paise: 15000,
      min_bill_paise: 149900,
      confirmed: false,
    });
  });

  test('percent on the bill, with max', () => {
    expect(offer('10% off on bill')).toEqual({ kind: 'bill_percent', bps: 1000, confirmed: false });
    expect(offer('5% off on your total bill up to ₹200')).toEqual({
      kind: 'bill_percent',
      bps: 500,
      max_paise: 20000,
      confirmed: false,
    });
  });

  test('coupon needs an amount', () => {
    expect(offer('Use code SAVE10 for 10% off')).toEqual({ kind: 'coupon', code: 'SAVE10', bps: 1000, confirmed: false });
    expect(offer('Coupon: FEST50 - Flat ₹50 off on bill above ₹500')).toEqual({
      kind: 'coupon',
      code: 'FEST50',
      paise: 5000,
      min_bill_paise: 50000,
      confirmed: false,
    });
    expect(parseOffer('coupon CODE10')).toBeNull();
  });

  test('membership', () => {
    expect(offer('Members get 5% off')).toEqual({ kind: 'membership', bps: 500, confirmed: false });
  });
});

describe('parseOffer: safety', () => {
  test('OCR noise: O for 0', () => {
    expect(offer('2O% OFF')).toEqual({ kind: 'percent', bps: 2000, confirmed: false });
    expect(offer('Buy 2 for ₹9O')).toEqual({ kind: 'multi_price', count: 2, price_paise: 9000, confirmed: false });
    expect(offer('FLAT Rs 5O OFF')).toEqual({ kind: 'flat', paise: 5000, confirmed: false });
  });

  test('nonsense and plain prices → null', () => {
    for (const t of ['', '   ', null, undefined, 'Amul Butter 500 g', 'MRP ₹45 incl. of all taxes', 'Best before 6 months', 'Batch 2+', '100%  natural']) {
      expect([t, parseOffer(t)]).toEqual([t, null]);
    }
  });

  test('competing offers lower the confidence; always unconfirmed', () => {
    const r = parseOffer('Buy 1 Get 1 Free\nFlat 20% off')!;
    expect(r.confidence).toBeLessThanOrEqual(0.6);
    expect(r.offer.confirmed).toBe(false);
    expect(r.text).toBe('Buy 1 Get 1 Free\nFlat 20% off');
  });

  test('amount caps', () => {
    expect(offer('Flat ₹99999999 off')).toBeNull();
    expect(offer('150% off')).toBeNull();
  });
});

test('describeOffer keys', () => {
  expect(describeOffer({ kind: 'buy_get', buy: 1, get: 1 })).toEqual({ key: 'shop.offer.bogo', vars: {} });
  expect(describeOffer({ kind: 'buy_get', buy: 3, get: 1 })).toEqual({ key: 'shop.offer.buyGet', vars: { buy: 3, get: 1 } });
  expect(describeOffer({ kind: 'multi_price', count: 2, price_paise: 9950 })).toEqual({
    key: 'shop.offer.multiPrice',
    vars: { count: 2, amount: '₹99.50' },
  });
  expect(describeOffer({ kind: 'percent', bps: 1250 })).toEqual({ key: 'shop.offer.percent', vars: { pct: '12.5' } });
  expect(describeOffer({ kind: 'flat', paise: 5000 }).key).toBe('shop.offer.flat');
  expect(describeOffer({ kind: 'qty_price', min_qty_milli: 5000, unit_price_paise: 4000 })).toEqual({
    key: 'shop.offer.qtyPrice',
    vars: { qty: 5, amount: '₹40' },
  });
  expect(describeOffer({ kind: 'bill_percent', bps: 1000 }).key).toBe('shop.offer.billPercent');
  expect(describeOffer({ kind: 'bill_percent', bps: 1000, min_bill_paise: 50000 }).key).toBe('shop.offer.billPercentMin');
  expect(describeOffer({ kind: 'bill_flat', paise: 10000, min_bill_paise: 99900 })).toEqual({
    key: 'shop.offer.billFlatMin',
    vars: { amount: '₹100', min: '₹999' },
  });
  expect(describeOffer({ kind: 'bill_flat', paise: 10000 }).key).toBe('shop.offer.billFlat');
  expect(describeOffer({ kind: 'coupon', code: 'SAVE10', bps: 1000 })).toEqual({
    key: 'shop.offer.coupon',
    vars: { code: 'SAVE10', value: '10%' },
  });
  expect(describeOffer({ kind: 'membership', paise: 2000, confirmed: true })).toEqual({
    key: 'shop.offer.membership',
    vars: { value: '₹20' },
  });
});
