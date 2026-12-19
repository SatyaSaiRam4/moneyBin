/**
 * Smart Cart money rules. Driven by the SAME vectors as the backend (Backend/tests/test_cart_math.py),
 * so the phone's estimate and the server's agree to the paisa.
 */
import {
  budgetState,
  CartMathError,
  divHalfUp,
  formatQty,
  line,
  normalizeQty,
  safeTotals,
  stepQty,
  totals,
  type PriceableItem,
  type BillOffer,
  validateBillOffer,
  shouldReplacePrice,
} from '../src/utils/cartMath';

const VECTORS = require('../../Backend/tests/fixtures/cart_vectors.json') as {
  lines: { name: string; in: PriceableItem; out: Record<string, unknown> }[];
  invalid: { name: string; in: PriceableItem }[];
  carts: {
    name: string;
    items: PriceableItem[];
    budget_paise: number | null;
    warn_percent: number;
    bill_offers?: BillOffer[];
    out: Record<string, unknown>;
  }[];
  bill_invalid: { name: string; offer: unknown }[];
};

describe('bill offers and price priority', () => {
  test.each(VECTORS.bill_invalid.map(v => [v.name, v] as const))('bill invalid: %s', (_n, v) => {
    expect(() => validateBillOffer(v.offer)).toThrow(CartMathError);
  });
  test('a weaker source never replaces a stronger one automatically', () => {
    expect(shouldReplacePrice('mrp_scan', 'store')).toBe(true);
    expect(shouldReplacePrice('store', 'receipt')).toBe(true);
    expect(shouldReplacePrice('receipt', 'store')).toBe(false);
    expect(shouldReplacePrice('store', 'manual')).toBe(false);
    expect(shouldReplacePrice('manual', 'mrp')).toBe(false);
    expect(shouldReplacePrice(null, 'mrp')).toBe(true);
  });
});

describe('shared vectors (same file as the backend)', () => {
  test('there are vectors for every area', () => {
    expect(VECTORS.lines.length).toBeGreaterThan(15);
    expect(VECTORS.invalid.length).toBeGreaterThan(10);
    expect(VECTORS.carts.length).toBeGreaterThan(5);
  });
  test.each(VECTORS.lines.map(v => [v.name, v] as const))('line: %s', (_n, v) => {
    expect(line(v.in)).toEqual(v.out);
  });
  test.each(VECTORS.invalid.map(v => [v.name, v] as const))('invalid: %s', (_n, v) => {
    expect(() => line(v.in)).toThrow(CartMathError);
  });
  test.each(VECTORS.carts.map(v => [v.name, v] as const))('cart: %s', (_n, v) => {
    expect(totals(v.items, v.budget_paise, v.warn_percent, v.bill_offers ?? null)).toEqual(v.out);
  });
});

describe('exact money', () => {
  test('half-up integer division, no float drift', () => {
    expect([1, 3, 5, -1, -3].map(n => divHalfUp(n, 2))).toEqual([1, 2, 3, -1, -2]);
    expect(divHalfUp(4, 1000)).toBe(0);
    expect(divHalfUp(500, 1000)).toBe(1);
    // large values stay exact (no 0.1 + 0.2 style errors)
    expect(divHalfUp(99_999_999 * 999_999, 1000)).toBe(99_999_899_000);
    expect(() => divHalfUp(1, 0)).toThrow();
    // 1000 lines of ₹0.10 + ₹0.20 is exactly ₹300
    const items: PriceableItem[] = [];
    for (let i = 0; i < 1000; i++) {
      items.push({ unit: 'pc', qty_milli: 1000, unit_price_paise: i % 2 ? 10 : 20 });
    }
    expect(totals(items).total_paise).toBe(15000);
  });
  test('safeTotals skips invalid lines being edited', () => {
    const t = safeTotals([
      { unit: 'pc', qty_milli: 1000, unit_price_paise: 500 },
      { unit: 'pc', qty_milli: 1500, unit_price_paise: 500 },
    ]);
    expect(t.total_paise).toBe(500);
  });
});

describe('budget warnings', () => {
  test.each([
    [0, 1000, 80, 'ok'],
    [799, 1000, 80, 'ok'],
    [800, 1000, 80, 'warning'],
    [899, 1000, 90, 'ok'],
    [900, 1000, 90, 'warning'],
    [999, 1000, 100, 'ok'],
    [1000, 1000, 80, 'reached'],
    [1001, 1000, 80, 'over'],
    [500, null, 80, 'none'],
  ] as const)('%d of %s at %d%% → %s', (total, budget, warn, want) => {
    expect(budgetState(total, budget, warn)).toBe(want);
  });
  test('huge totals do not overflow', () => {
    expect(budgetState(9e13, 1e14, 90)).toBe('warning');
    expect(totals([{ unit: 'kg', qty_milli: 1_000_000, unit_price_paise: 100_000_000 }], 1e12).budget_used_bps).toBe(1000);
  });
});

describe('weighted quantities', () => {
  test('normalise typed quantities', () => {
    expect(normalizeQty('750', 'g')).toEqual({ unit: 'kg', qty_milli: 750 });
    expect(normalizeQty('1.5', 'kg')).toEqual({ unit: 'kg', qty_milli: 1500 });
    expect(normalizeQty('1,25', 'l')).toEqual({ unit: 'l', qty_milli: 1250 });
    expect(normalizeQty('500', 'ml')).toEqual({ unit: 'l', qty_milli: 500 });
    expect(normalizeQty('3', 'pc')).toEqual({ unit: 'pc', qty_milli: 3000 });
    for (const [v, u] of [
      ['1.5', 'pc'],
      ['0', 'kg'],
      ['-1', 'kg'],
      ['abc', 'g'],
      ['2.5', 'g'],
      ['1.0005', 'kg'],
      ['1001', 'kg'],
    ] as const) {
      expect(normalizeQty(v, u)).toBeNull();
    }
  });
  test('format and step', () => {
    expect(formatQty(2000, 'pc')).toBe('2');
    expect(formatQty(750, 'kg')).toBe('750 g');
    expect(formatQty(1500, 'kg')).toBe('1.5 kg');
    expect(formatQty(250, 'l')).toBe('250 ml');
    expect(formatQty(2000, 'l')).toBe('2 L');
    expect(stepQty(1000, 'pc', 1)).toBe(2000);
    expect(stepQty(1000, 'pc', -1)).toBe(1000);
    expect(stepQty(500, 'kg', -1)).toBe(450);
    expect(stepQty(50, 'kg', -1)).toBe(50);
  });
});
