/**
 * Continuous (batch) scanning bridge: folding duplicate codes, label text → MRP / offer readings,
 * and the native scanBatch round trip with the Kotlin module mocked.
 */
jest.mock(
  '../src/utils/offerParse',
  () => ({
    parseOffer: (text: string) =>
      /buy\s*1\s*get\s*1/i.test(text)
        ? {
            offer: { kind: 'buy_get', buy: 1, get: 1, confirmed: false },
            confidence: 0.9,
            text,
          }
        : null,
  }),
  { virtual: true },
);

import {
  mergeBatch,
  parseBatchJson,
  readLabel,
  type BatchScanLabels,
} from '../src/native/smartScan';

const LABELS: BatchScanLabels = {
  titleBatch: 'Scan products',
  hintBatch: 'Keep scanning',
  cancel: 'Cancel',
  done: 'Done ({n})',
  readLabel: 'Read price / offer label',
  readingLabel: 'Reading…',
  labelAdded: 'Label read',
  labelFailed: 'Could not read',
  remove: 'Remove',
  oneMore: 'One more',
  emptyTray: 'Nothing yet',
  added: 'Added {code}',
  torch: 'Light',
  permissionDenied: 'Camera needed',
};

describe('mergeBatch', () => {
  test('folds the same code (value + format) and sums counts, keeping first position', () => {
    const out = mergeBatch([
      { kind: 'barcode', value: '8901030865275', format: 'ean_13', checksumValid: true, count: 2 },
      { kind: 'barcode', value: '96385074', format: 'ean_8', checksumValid: true },
      { kind: 'barcode', value: '8901030865275', format: 'ean_13', checksumValid: true, count: 1 },
    ]);
    expect(out).toEqual([
      { kind: 'barcode', value: '8901030865275', format: 'ean_13', checksumValid: true, count: 3 },
      { kind: 'barcode', value: '96385074', format: 'ean_8', checksumValid: true, count: 1 },
    ]);
  });

  test('drops malformed rows and empty labels; bad counts become 1', () => {
    const out = mergeBatch([
      { kind: 'barcode', value: '', format: 'ean_13', checksumValid: true },
      { kind: 'label', text: '   ' },
      null as never,
      { kind: 'barcode', value: 'ABC-1', format: 'code_128', checksumValid: true, count: -4 },
    ]);
    expect(out).toEqual([
      { kind: 'barcode', value: 'ABC-1', format: 'code_128', checksumValid: true, count: 1 },
    ]);
  });

  test('a barcode never carries a price', () => {
    const [e] = mergeBatch([
      { kind: 'barcode', value: '8901030865275', format: 'ean_13', checksumValid: true },
    ]);
    expect(Object.keys(e).sort()).toEqual(['checksumValid', 'count', 'format', 'kind', 'value']);
  });
});

describe('label reads', () => {
  test('MRP label → MRP reading, no offer', () => {
    const r = readLabel('Tasty Chips\nMRP Rs. 45.00\nNet Wt 52 g');
    expect(r.kind).toBe('label');
    expect(r.mrp.mrp_paise).toBe(4500);
    expect(r.offer).toBeNull();
  });

  test('offer label → offer reading (unconfirmed)', () => {
    const r = readLabel('BUY 1 GET 1 FREE\nMRP ₹ 20');
    expect(r.offer?.offer).toMatchObject({ kind: 'buy_get', buy: 1, get: 1 });
    expect(r.offer?.offer.confirmed).toBe(false);
  });

  test('parseBatchJson handles the native JSON and garbage', () => {
    const json = JSON.stringify([
      { kind: 'barcode', value: '96385074', format: 'ean_8', checksumValid: true, count: 2 },
      { kind: 'label', text: 'MRP ₹ 99' },
    ]);
    const out = parseBatchJson(json);
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ kind: 'label', text: 'MRP ₹ 99' });
    expect(parseBatchJson('not json')).toEqual([]);
    expect(parseBatchJson('{"a":1}')).toEqual([]);
    expect(parseBatchJson(null)).toEqual([]);
  });
});

describe('scanBatch with the native module', () => {
  function load(native: Record<string, jest.Mock>) {
    let mod: typeof import('../src/native/smartScan') | undefined;
    jest.isolateModules(() => {
      jest.doMock('react-native', () => ({
        NativeModules: { SmartScanModule: native },
        Platform: { OS: 'android' },
        PermissionsAndroid: {},
      }));
      jest.doMock('../src/native/externalActivity', () => ({
        externalActivity: { run: (fn: () => unknown) => fn() },
      }));
      jest.doMock('../src/native/mediaCapture', () => ({ mediaCapture: {} }));
      jest.doMock('../src/native/receiptOcr', () => ({ receiptOcr: {} }));
      mod = require('../src/native/smartScan');
    });
    return mod!;
  }

  test('passes labels and returns the merged batch', async () => {
    const scanBatch = jest.fn().mockResolvedValue({
      kind: 'batch',
      json: JSON.stringify([
        { kind: 'barcode', value: '96385074', format: 'ean_8', checksumValid: true, count: 1 },
        { kind: 'barcode', value: '96385074', format: 'ean_8', checksumValid: true, count: 1 },
        { kind: 'label', text: 'Buy 1 Get 1\nMRP 30' },
      ]),
    });
    const { smartScan } = load({ scanBatch, scan: jest.fn(), isAvailable: jest.fn() });
    const out = await smartScan.scanBatch(LABELS);
    expect(scanBatch).toHaveBeenCalledWith({ labels: LABELS });
    expect(out).toHaveLength(2);
    expect(out![0]).toMatchObject({ kind: 'barcode', count: 2 });
    expect(out![1]).toMatchObject({ kind: 'label', offer: { offer: { kind: 'buy_get' } } });
  });

  test('cancel → null; other errors are ScanErrors', async () => {
    const cancelled = load({
      scanBatch: jest.fn().mockRejectedValue({ code: 'CANCELLED', message: 'x' }),
    });
    expect(await cancelled.smartScan.scanBatch(LABELS)).toBeNull();
    const denied = load({
      scanBatch: jest.fn().mockRejectedValue({ code: 'PERMISSION_DENIED', message: 'no' }),
    });
    await expect(denied.smartScan.scanBatch(LABELS)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
  });

  test('single-scan API is unchanged', async () => {
    const scan = jest.fn().mockResolvedValue({
      kind: 'barcode',
      value: '96385074',
      format: 'ean_8',
      checksumValid: true,
    });
    const { smartScan } = load({ scan, scanBatch: jest.fn() });
    const r = await smartScan.scan('barcode', {
      title: 'Scan',
      barcode: 'Barcode',
      mrp: 'MRP',
      hintBarcode: '',
      hintMrp: '',
      capture: '',
      torch: '',
      close: '',
      permissionDenied: '',
    });
    expect(r).toMatchObject({ kind: 'barcode', value: '96385074' });
    expect(scan).toHaveBeenCalledWith(expect.objectContaining({ mode: 'barcode' }));
  });
});
