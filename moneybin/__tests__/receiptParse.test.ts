/**
 * On-device receipt parser (A16): realistic synthetic OCR output of Indian receipts.
 */
import {
  amountsOnLine,
  confidenceLevel,
  datesOnLine,
  isEmptyReceipt,
  parseAmountToPaise,
  parseReceipt,
} from '../src/utils/receiptParse';

const RESTAURANT = `HOTEL PARADISE
Family Restaurant
12-2-823, Mehdipatnam Road, Hyderabad 500028
GSTIN: 36AABCP1234C1Z5
Ph: 040-23511234
Bill No: 4521    Table: 7
Date: 08/12/2026   Time: 21:14
Item            Qty   Rate    Amount
Chicken Biryani  2   320.00   640.00
Butter Naan      4    45.00   180.00
Coke 500ml       2    40.00    80.00
Sub Total                     900.00
CGST @2.5%                     22.50
SGST @2.5%                     22.50
Round Off                       0.00
Grand Total             Rs. 945.00
Thank you! Visit again`;

const PETROL = `INDIAN OIL
COCO - BANJARA HILLS
Welcome
Receipt No: 001245
Date: 10-12-26 Time: 08:42
Nozzle No: 3
Product: PETROL
Rate (Rs/L): 107.46
Volume (L): 4.65
Amount: Rs. 500.00
Vehicle No: TS09AB1234
Thank you visit again`;

const KIRANA = `SRI LAKSHMI KIRANA & GENERAL STORES
Shop No 4, Ameerpet X Road
Cash Memo
Dt: 05.12.2026
Toor Dal 1kg          165.00
Sunflower Oil 1L      142.00
Basmati Rice 5kg      560.00
Sugar 2kg              96.00
Total Items: 4
TOTAL                 963.00
Cash                 1000.00
Change                 37.00`;

const PHARMACY = `APOLLO PHARMACY
Store #1123, Kukatpally
GSTIN 36AAACA1234B1Z9
Invoice Date: 11 Dec 2026
Dolo 650 Tab 15s     1    33.60
Cetirizine 10mg       1    24.50
Vicks Vaporub 25ml    1   145.00
Total MRP                  220.00
You saved                   16.90
Net Payable          ₹ 203.10`;

const SWIGGY = `Swiggy
Tax Invoice
Order ID: 168734529912
Order Date: 09-Dec-2026 20:31
Restaurant Name: Paradise Biryani
Chicken Dum Biryani x 1   ₹ 389.00
Double Ka Meetha x 1      ₹ 129.00
Item Total                ₹ 518.00
Delivery partner fee      ₹ 39.00
Platform fee              ₹ 5.00
Taxes                     ₹ 25.90
Grand Total               ₹ 587.90`;

const SUPERMARKET_BIG = `D MART
Avenue Supermarts Ltd
Bill Date: 2026-11-30
Samsung Earbuds       1,299.00
Pressure Cooker 5L    2,450.00
Bedsheet Double       1,05,000.00
Sub Total             1,08,749.00
Net Amount            1,08,749.00`;

const HINDI = `शर्मा किराना स्टोर
दिनांक: 03/12/2026
आटा 10kg              420.00
चीनी 1kg               48.00
कुल राशि              468.00`;

const TELUGU = `శ్రీ వెంకటేశ్వర టిఫిన్ సెంటర్
తేదీ: 07-12-2026
ఇడ్లీ 2 ప్లేట్            80.00
దోశ                    60.00
మొత్తం                140.00`;

const NO_TOTAL = `CAFE COFFEE DAY
Cappuccino          180.00
Thank you`;

const TWO_COLUMN = `RELIANCE FRESH
Bill Date 01/12/2026
Bananas 1 doz
60.00
Grand Total
250.50`;

const AMBIGUOUS_TEXT = `Thank you for shopping
Please visit again`;

const RAILWAY = `IRCTC E-CATERING
Order No: 99887766
Dated: Dec 6, 2026
Veg Thali              150.00
Total Amount          150.00`;

describe('parseReceipt', () => {
  test('restaurant: grand total beats sub total, items, GSTIN, date, merchant', () => {
    const r = parseReceipt(RESTAURANT);
    expect(r.total_paise).toBe(94500);
    expect(r.confidence.total).toBeGreaterThanOrEqual(0.9);
    expect(r.date).toBe('2026-12-08');
    expect(r.merchant).toBe('HOTEL PARADISE');
    expect(r.gstin).toBe('36AABCP1234C1Z5');
    expect(r.items.map(i => [i.name, i.amount_paise])).toEqual([
      ['Chicken Biryani', 64000],
      ['Butter Naan', 18000],
      ['Coke 500ml', 8000],
    ]);
    expect(r.confidence.items).toBeGreaterThanOrEqual(0.8); // sums to sub total
  });

  test('petrol pump: "Amount" line, not rate or volume', () => {
    const r = parseReceipt(PETROL);
    expect(r.total_paise).toBe(50000);
    expect(r.date).toBe('2026-12-10');
    expect(r.merchant).toBe('INDIAN OIL');
    expect(r.items).toEqual([]);
  });

  test('kirana: TOTAL, not cash tendered or change; dd.mm.yyyy', () => {
    const r = parseReceipt(KIRANA);
    expect(r.total_paise).toBe(96300);
    expect(r.date).toBe('2026-12-05');
    expect(r.merchant).toBe('SRI LAKSHMI KIRANA & GENERAL STORES');
    expect(r.items).toHaveLength(4);
    expect(r.items.reduce((s, i) => s + i.amount_paise, 0)).toBe(96300);
    expect(r.confidence.items).toBeGreaterThanOrEqual(0.8);
  });

  test('pharmacy: net payable with ₹, "11 Dec 2026"', () => {
    const r = parseReceipt(PHARMACY);
    expect(r.total_paise).toBe(20310);
    expect(r.date).toBe('2026-12-11');
    expect(r.merchant).toBe('APOLLO PHARMACY');
    expect(r.items.map(i => i.amount_paise)).toEqual([3360, 2450, 14500]);
  });

  test('swiggy invoice: labelled restaurant, order date, fees are not items', () => {
    const r = parseReceipt(SWIGGY);
    expect(r.total_paise).toBe(58790);
    expect(r.date).toBe('2026-12-09');
    expect(r.merchant).toBe('Paradise Biryani');
    expect(r.confidence.merchant).toBeGreaterThanOrEqual(0.8);
    expect(r.items.map(i => i.name)).toEqual([
      'Chicken Dum Biryani',
      'Double Ka Meetha',
    ]);
  });

  test('Indian digit grouping (1,08,749.00) and ISO date', () => {
    const r = parseReceipt(SUPERMARKET_BIG);
    expect(r.total_paise).toBe(10874900);
    expect(r.date).toBe('2026-11-30');
    expect(r.items.map(i => i.amount_paise)).toEqual([129900, 245000, 10500000]);
  });

  test('Hindi keyword कुल and दिनांक', () => {
    const r = parseReceipt(HINDI);
    expect(r.total_paise).toBe(46800);
    expect(r.date).toBe('2026-12-03');
    expect(r.confidence.date).toBeGreaterThanOrEqual(0.9);
    expect(r.merchant).toBe('शर्मा किराना स्टोर');
  });

  test('Telugu keyword మొత్తం and తేదీ', () => {
    const r = parseReceipt(TELUGU);
    expect(r.total_paise).toBe(14000);
    expect(r.date).toBe('2026-12-07');
  });

  test('no total keyword → no total is invented', () => {
    const r = parseReceipt(NO_TOTAL);
    expect(r.total_paise).toBeNull();
    expect(r.confidence.total).toBe(0);
    expect(r.date).toBeNull();
    expect(r.merchant).toBe('CAFE COFFEE DAY');
  });

  test('two-column OCR: amount on the line after the keyword', () => {
    const r = parseReceipt(TWO_COLUMN);
    expect(r.total_paise).toBe(25050);
    expect(r.date).toBe('2026-12-01');
  });

  test('nothing useful → empty result', () => {
    const r = parseReceipt(AMBIGUOUS_TEXT);
    expect(isEmptyReceipt(r)).toBe(true);
    expect(parseReceipt('')).toMatchObject({ total_paise: null, items: [] });
  });

  test('"Dec 6, 2026" and Total Amount', () => {
    const r = parseReceipt(RAILWAY);
    expect(r.total_paise).toBe(15000);
    expect(r.date).toBe('2026-12-06');
    expect(r.merchant).toBe('IRCTC E-CATERING');
  });
});

describe('helpers', () => {
  test('amounts', () => {
    expect(parseAmountToPaise('1,23,456.78')).toBe(12345678);
    expect(parseAmountToPaise('₹ 99')).toBe(9900);
    expect(parseAmountToPaise('12.5')).toBe(1250);
    expect(parseAmountToPaise('abc')).toBeNull();
    // dates, times and phone numbers are not money
    expect(amountsOnLine('Date: 08/12/2026 Time: 21:14')).toEqual([]);
    expect(amountsOnLine('Ph 9876543210')).toEqual([]);
    expect(amountsOnLine('Total Rs.1,250.00').map(a => a.paise)).toEqual([125000]);
  });
  test('dates', () => {
    expect(datesOnLine('12-Dec-26')).toEqual(['2026-12-12']);
    expect(datesOnLine('31/02/2026')).toEqual([]); // impossible date
    expect(datesOnLine('1st Jan 2027')).toEqual(['2027-01-01']);
  });
  test('confidence levels', () => {
    expect(confidenceLevel(0.92)).toBe('high');
    expect(confidenceLevel(0.6)).toBe('medium');
    expect(confidenceLevel(0.3)).toBe('low');
  });
});
