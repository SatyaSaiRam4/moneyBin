/** MRP / shelf-price extraction from on-device OCR text. Null (not a guess) whenever it's unclear. */
import { MIN_CONFIDENCE, parseMrp } from '../src/utils/mrpParse';

describe('labelled prices', () => {
  test.each([
    ['MRP ₹ 45.00\n(Incl. of all taxes)', 4500],
    ['M.R.P. Rs. 120/-\nInclusive of all taxes', 12000],
    ['MRP: ₹99', 9900],
    ['Max. Retail Price Rs. 35.00', 3500],
    ['MRP Rs 1,250.50 Incl. of all taxes', 125050],
    ['M R P ₹ 2O.0O', 2000], // OCR reads 0 as O
    ['Maximum Retail Price\n₹ 310.00', 31000], // value on the next line
    ['मूल्य\nMRP ₹ 60.00 (सभी करों सहित)', 6000],
  ])('MRP from %j', (text, paise) => {
    const r = parseMrp(text);
    expect(r.mrp_paise).toBe(paise);
    expect(r.mrp_confidence).toBeGreaterThanOrEqual(MIN_CONFIDENCE);
  });

  test('shelf label: offer price and MRP are kept apart', () => {
    const r = parseMrp('TATA SALT 1kg\nMRP ₹ 28.00\nOur Price ₹ 26.00\nYou save ₹ 2');
    expect(r.mrp_paise).toBe(2800);
    expect(r.price_paise).toBe(2600);
    expect(r.net_qty).toBeNull();
  });

  test('net quantity and per-kg price', () => {
    const r = parseMrp('Basmati Rice\nNet Wt. 5 kg\nMRP ₹ 650.00\nUSP ₹ 130.00 per kg');
    expect(r.mrp_paise).toBe(65000);
    expect(r.net_qty).toEqual({ unit: 'kg', qty_milli: 5000, text: '5 kg' });
    expect(r.per_unit).toEqual({ unit: 'kg', price_paise: 13000 });
    expect(parseMrp('Net Qty: 500 g MRP Rs 45').net_qty).toEqual({
      unit: 'kg',
      qty_milli: 500,
      text: '500 g',
    });
    expect(parseMrp('Net Vol 200 ml').net_qty?.unit).toBe('l');
    expect(parseMrp('Tomato ₹ 4.50 / 100 g').per_unit).toEqual({ unit: 'kg', price_paise: 4500 });
  });
});

describe('never guesses', () => {
  test.each([
    ['empty', ''],
    ['no label, no currency', 'Parle-G Gold 1 kg 8901063010031'],
    ['batch / dates are not prices', 'Batch No. 1234\nMfg 03/2026\nBest before 12 months'],
    ['conflicting MRPs', 'MRP ₹ 45.00\nMRP ₹ 54.00'],
    ['USP only', 'USP ₹ 0.45 per g'],
    ['percent off is not a price', 'MRP 10% off today'],
    ['zero', 'MRP ₹ 0.00'],
  ])('%s → null', (_name, text) => {
    const r = parseMrp(text);
    expect(r.mrp_paise).toBeNull();
    expect(r.price_paise).toBeNull();
  });

  test('unlabelled ₹ amounts are only suggestions', () => {
    const r = parseMrp('Fresh Paneer 200g\n₹ 95.00\nCustomer care 1800 123 4567');
    expect(r.mrp_paise).toBeNull();
    expect(r.price_paise).toBeNull();
    expect(r.suggestions).toEqual([9500]);
  });

  test('a bare number after MRP is lower confidence but accepted; noise lines are not', () => {
    expect(parseMrp('MRP 45').mrp_paise).toBe(4500);
    expect(parseMrp('MRP 45').mrp_confidence).toBeLessThan(0.85);
    expect(parseMrp('Lic. No. MRP 10012345').mrp_paise).toBeNull();
  });
});
