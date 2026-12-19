import { batchToRows } from '../src/utils/batchItems';
import type { BatchEntry } from '../src/native/smartScan';
import { parseMrp } from '../src/utils/mrpParse';

const code = (value: string, count = 1): BatchEntry => ({ kind: 'barcode', value, format: 'ean_13', checksumValid: true, count });
const label = (text: string, offer: Extract<BatchEntry, { kind: 'label' }>['offer'] = null): BatchEntry => ({ kind: 'label', text, mrp: parseMrp(text), offer });

describe('continuous scan → rows to review', () => {
  test('a barcode never carries a price; a remembered price is marked as last price', () => {
    const rows = batchToRows([code('8901262150019', 2), code('8904725001330')], c =>
      c === '8901262150019' ? { name: 'Amul Butter', unit: 'pc', last_price_paise: 5600 } : null,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ name: 'Amul Butter', count: 2, unit_price_paise: 5600, price_source: 'last_price' });
    expect(rows[1]).toMatchObject({ name: null, unit_price_paise: null, price_source: null });
  });
  test('a label after a barcode gives that item its MRP and shop price', () => {
    const rows = batchToRows([code('8901262150019'), label('MRP Rs 350.00\nOur Price Rs 280.00')]);
    expect(rows[0]).toMatchObject({ mrp_paise: 35000, unit_price_paise: 28000, price_source: 'shelf_scan', labelUnclear: false });
  });
  test('an offer from a label stays unconfirmed', () => {
    const rows = batchToRows([
      code('8901262150019'),
      label('Buy 1 Get 1 Free', { offer: { kind: 'buy_get', buy: 1, get: 1, confirmed: false }, confidence: 0.9, text: 'Buy 1 Get 1 Free' }),
    ]);
    expect(rows[0].offer).toEqual({ kind: 'buy_get', buy: 1, get: 1, confirmed: false });
  });
  test('a bill-level offer on a shelf label is not put on an item', () => {
    const rows = batchToRows([
      code('1'),
      label('Rs 100 off on bill above 999', { offer: { kind: 'bill_flat', paise: 10000, min_bill_paise: 99900, confirmed: false }, confidence: 0.8, text: '' }),
    ]);
    expect(rows[0].offer).toBeNull();
    expect(rows[0].labelUnclear).toBe(true);
  });
  test('a label before any barcode becomes its own row; an unclear label is flagged', () => {
    const rows = batchToRows([label('hello'), code('8904725001330')]);
    expect(rows[0]).toMatchObject({ barcode: null, labelUnclear: true });
    expect(rows).toHaveLength(2);
  });
});
