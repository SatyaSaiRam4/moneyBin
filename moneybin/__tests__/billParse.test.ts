import { billToApplyBody, compareEstimate, parseShoppingBill } from '../src/utils/billParse';

const DMART = `RATNADEEP SUPERMARKET
Kukatpally, Hyderabad 500072
GSTIN 36AABCR1234A1Z5
Bill No: 4521  Date: 10/12/2026  Time 18:42
Item Qty MRP Rate Amount
SONA MASOORI RICE 5KG 1 560.00 480.00 480.00
AMUL TAAZA MILK 500ML 2 30.00 30.00 60.00
TOMATO LOOSE 0.750 40.00 30.00
Lays Classic 52g 3 20.00 60.00
Clinic Plus Shampoo
1 350.00 280.00 280.00
Discount 20.00
CGST 2.5% 6.25
SGST 2.5% 6.25
Total Items 5
Net Payable 890.00
You saved 160.00
Thank you visit again`;

describe('full bill scanner', () => {
  const b = parseShoppingBill(DMART);
  test('store, date, total, taxes, discount, savings', () => {
    expect(b.store).toBe('RATNADEEP SUPERMARKET');
    expect(b.date).toBe('2026-12-10');
    expect(b.total_paise).toBe(89000);
    expect(b.discount_paise).toBe(2000);
    expect(b.tax_paise).toBe(1250);
    expect(b.printed_savings_paise).toBe(16000);
  });
  test('lines with qty, unit price and MRP', () => {
    expect(b.lines.map(l => [l.name, l.unit, l.qty_milli, l.unit_price_paise, l.mrp_paise, l.amount_paise])).toEqual([
      ['SONA MASOORI RICE 5KG', 'pc', 1000, 48000, 56000, 48000],
      ['AMUL TAAZA MILK 500ML', 'pc', 2000, 3000, 3000, 6000],
      ['TOMATO LOOSE', 'kg', 750, 4000, null, 3000],
      ['Lays Classic 52g', 'pc', 3000, 2000, null, 6000],
      ['Clinic Plus Shampoo', 'pc', 1000, 28000, 35000, 28000],
    ]);
    expect(b.lines.every(l => !l.uncertain)).toBe(true);
  });
  test('the bill adds up: lines − discount = total', () => {
    expect(b.lines_sum_paise).toBe(91000);
    expect(b.mismatch_paise).toBe(0);
    expect(b.uncertain_count).toBe(0);
    expect(b.confidence.lines).toBeGreaterThanOrEqual(0.9);
  });
  test('lines that do not check out are flagged for review', () => {
    const r = parseShoppingBill('MY STORE\nItem Qty Rate Amount\nSugar 1kg 2 45.00 95.00\nOil 1L 140.00\nTotal 235.00');
    const sugar = r.lines.find(l => l.name.startsWith('Sugar'))!;
    expect(sugar.uncertain).toBe(true);
    expect(sugar.unit_price_paise).toBeNull();
    expect(sugar.amount_paise).toBe(9500);
    const oil = r.lines.find(l => l.name.startsWith('Oil'))!;
    expect(oil.reason).toBe('amount_only');
    expect(r.mismatch_paise).toBe(0);
  });
  test('total that does not match the lines is counted as uncertain', () => {
    const r = parseShoppingBill('SHOP\nItem Qty Rate Amount\nTea 1 100.00 100.00\nTotal 150.00');
    expect(r.mismatch_paise).toBe(5000);
    expect(r.uncertain_count).toBe(1);
  });
  test('empty / nonsense text', () => {
    const r = parseShoppingBill('');
    expect(r.lines).toEqual([]);
    expect(r.total_paise).toBeNull();
    expect(r.mismatch_paise).toBeNull();
    expect(parseShoppingBill('hello world').lines).toEqual([]);
  });
  test('apply body keeps the bill values and the user matches', () => {
    const body = billToApplyBody(b, [{ ...b.lines[0], cart_item_id: 'c1' }, { ...b.lines[4], id: 'n1' }], 89000, '2026-12-10T13:00:00Z', 'att1');
    expect(body.items[0]).toMatchObject({ cart_item_id: 'c1', amount_paise: 48000 });
    expect(body.items[1]).toMatchObject({ id: 'n1', mrp_paise: 35000 });
    expect(body).toMatchObject({ bill_total_paise: 89000, tax_paise: 1250, discount_paise: 2000, attachment_id: 'att1' });
  });
  test('planned vs actual: "saved" only when backed up', () => {
    expect(compareEstimate(10000, 9000, true).kind).toBe('saved');
    expect(compareEstimate(10000, 9000, false).kind).toBe('less');
    expect(compareEstimate(10000, 11000, true)).toEqual({ difference_paise: 1000, kind: 'more' });
    expect(compareEstimate(10000, 10000, false).kind).toBe('same');
  });
});
