/** Smart Cart barcode + QR recognition logic (mirrors backend barcodes.py and Android ScanLogic.kt). */
import {
  checkDigitOk,
  classifyScan,
  expandUpcE,
  normalizeGtin,
  ScanGate,
} from '../src/utils/barcode';

describe('retail barcodes', () => {
  test('check digits', () => {
    expect(checkDigitOk('4006381333931')).toBe(true); // EAN-13
    expect(checkDigitOk('8901063010031')).toBe(true); // Indian 890 prefix
    expect(checkDigitOk('4006381333932')).toBe(false);
    expect(checkDigitOk('96385074')).toBe(true); // EAN-8
    expect(checkDigitOk('036000291452')).toBe(true); // UPC-A
    expect(checkDigitOk('00012345600012')).toBe(true); // GTIN-14
    expect(checkDigitOk('12345')).toBe(false);
    expect(checkDigitOk('40063813339a1')).toBe(false);
  });
  test('UPC-E expansion rules', () => {
    expect(expandUpcE('04252614')).toBe('042100005264'); // last digit 0-2
    expect(expandUpcE('01234565')).toBe('012345000065'); // 5-9
    expect(expandUpcE('01234531')).toBe('012300000451'); // 3
    expect(expandUpcE('01234446')).toBe('012340000046'); // 4
    expect(expandUpcE('01234532')).toBeNull(); // bad check digit
    expect(expandUpcE('21234565')).toBeNull(); // number system must be 0/1
  });
  test('normalise to the product key', () => {
    expect(normalizeGtin('036000291452')).toBe('0036000291452');
    expect(normalizeGtin('01234565', 'upc_e')).toBe('0012345000065');
    expect(normalizeGtin('96385074', 'ean_8')).toBe('96385074');
    expect(normalizeGtin('00012345600012')).toBe('0012345600012');
    expect(normalizeGtin(' 8901063010031 ')).toBe('8901063010031');
    for (const bad of ['', 'abc', '4006381333932', '12345', '1'.repeat(20)]) {
      expect(normalizeGtin(bad)).toBeNull();
    }
  });
});

describe('scan classification (QR is shown, never opened or paid)', () => {
  test('products', () => {
    expect(classifyScan('8901063010031', 'ean_13')).toEqual({
      kind: 'product',
      gtin: '8901063010031',
      raw: '8901063010031',
      format: 'ean_13',
    });
    expect(classifyScan('8901063010032', 'ean_13')).toMatchObject({
      kind: 'invalid',
      reason: 'checksum',
    });
    expect(classifyScan('   ')).toMatchObject({ kind: 'invalid', reason: 'empty' });
  });
  test('UPI payment QR is recognised but not executed', () => {
    const r = classifyScan(
      'upi://pay?pa=ratnadeep@okhdfcbank&pn=Ratnadeep%20Super%20Market&am=500&cu=INR',
      'qr',
    );
    expect(r).toEqual({
      kind: 'upi',
      raw: 'upi://pay?pa=ratnadeep@okhdfcbank&pn=Ratnadeep%20Super%20Market&am=500&cu=INR',
      payeeName: 'Ratnadeep Super Market',
      payeeVpa: 'ratnadeep@okhdfcbank',
    });
    expect(classifyScan('UPI://pay?pn=%E0%A4%', 'qr')).toMatchObject({
      kind: 'upi',
      payeeName: '%E0%A4%',
    });
  });
  test('links, text and Code 128', () => {
    expect(classifyScan('https://evil.example/pay?x=1', 'qr')).toEqual({
      kind: 'url',
      raw: 'https://evil.example/pay?x=1',
      host: 'evil.example',
    });
    expect(classifyScan('WIFI:S:shop;T:WPA;P:secret;;', 'qr')).toMatchObject({ kind: 'text' });
    expect(classifyScan('SKU-ABC-123', 'code_128')).toEqual({
      kind: 'code',
      raw: 'SKU-ABC-123',
      format: 'code_128',
    });
    // a Code 128 that is really a GTIN still identifies the product
    expect(classifyScan('8901063010031', 'code_128')).toMatchObject({ kind: 'product' });
    // digits inside a QR are just text
    expect(classifyScan('8901063010031', 'qr')).toMatchObject({ kind: 'text' });
  });
});

describe('duplicate scan prevention', () => {
  test('same code within 3 s is ignored, later rescans are accepted', () => {
    let now = 0;
    const gate = new ScanGate(3000, () => now);
    expect(gate.check('A')).toBe('accept');
    now = 1000;
    expect(gate.check('A')).toBe('ignore');
    now = 2500;
    expect(gate.check('B')).toBe('accept'); // different code is fine
    now = 3900;
    expect(gate.check('A')).toBe('ignore'); // still being seen: window slides
    now = 7000;
    expect(gate.check('A')).toBe('accept'); // deliberate rescan
    gate.reset();
    expect(gate.check('A')).toBe('accept');
  });
});
