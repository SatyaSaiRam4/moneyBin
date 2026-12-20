/** Bank-SMS catch-up: JS wrapper parsing and the "catch up, then upload" trigger. */
import { parseCatchUp, smsInbox } from '../src/native/smsInbox';
import { catchUpThenSync } from '../src/services/captureSync';

describe('parseCatchUp', () => {
  test('reads the native JSON', () => {
    expect(
      parseCatchUp(
        '{"permission":true,"firstRun":true,"bank":5,"found":4,"queued":3,"scanned":90}',
      ),
    ).toEqual({
      permission: true,
      started: false,
      firstRun: true,
      bank: 5,
      found: 4,
      queued: 3,
      scanned: 90,
      skipped: 0,
      more: false,
    });
  });
  test('tolerates junk', () => {
    expect(parseCatchUp('nope')).toBeNull();
    expect(parseCatchUp(null)).toBeNull();
    expect(parseCatchUp('[]')).toBeNull();
    expect(parseCatchUp('{"found":"x"}')?.found).toBe(0);
  });
});

describe('smsInbox without the native module', () => {
  test('catchUp resolves null and never throws', async () => {
    expect(smsInbox.isSupported()).toBe(false);
    await expect(smsInbox.catchUp()).resolves.toBeNull();
  });
});

describe('catchUpThenSync', () => {
  test('reads the inbox before uploading in real mode only', async () => {
    const order: string[] = [];
    const spy = jest.spyOn(smsInbox, 'catchUp').mockImplementation(async () => {
      order.push('catchUp');
      return null;
    });
    await catchUpThenSync({ mode: 'demo' } as never);
    expect(order).toEqual([]);
    await catchUpThenSync({ mode: 'real' } as never);
    expect(order).toEqual(['catchUp']);
    spy.mockRestore();
  });
});
