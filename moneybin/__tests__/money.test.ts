import {
  formatCompact,
  formatPaise,
  groupIndian,
  parseRupeesToPaise,
} from '../src/utils/money';

describe('Indian money formatting', () => {
  test('groups digits the Indian way', () => {
    expect(groupIndian('0')).toBe('0');
    expect(groupIndian('999')).toBe('999');
    expect(groupIndian('1000')).toBe('1,000');
    expect(groupIndian('100000')).toBe('1,00,000');
    expect(groupIndian('12345678')).toBe('1,23,45,678');
    expect(groupIndian('1234567890')).toBe('1,23,45,67,890');
  });

  test('formats paise as rupees', () => {
    expect(formatPaise(12345678)).toBe('₹1,23,456.78');
    expect(formatPaise(500000)).toBe('₹5,000');
    expect(formatPaise(500000, { decimals: 'always' })).toBe('₹5,000.00');
    expect(formatPaise(5)).toBe('₹0.05');
    expect(formatPaise(0)).toBe('₹0');
    expect(formatPaise(-250000)).toBe('-₹2,500');
    expect(formatPaise(250000, { showPlus: true })).toBe('+₹2,500');
    expect(formatPaise(12345678, { decimals: 'never' })).toBe('₹1,23,457');
    expect(formatPaise(1000000000)).toBe('₹1,00,00,000');
  });

  test('compact notation', () => {
    expect(formatCompact(95000)).toBe('₹950');
    expect(formatCompact(1250000)).toBe('₹12.5K');
    expect(formatCompact(12000000)).toBe('₹1.2L');
    expect(formatCompact(3400000000)).toBe('₹3.4Cr');
  });

  test('parses rupee input to integer paise', () => {
    expect(parseRupeesToPaise('1,234.5')).toBe(123450);
    expect(parseRupeesToPaise('₹ 500')).toBe(50000);
    expect(parseRupeesToPaise('0.05')).toBe(5);
    expect(parseRupeesToPaise('12.345')).toBeNull();
    expect(parseRupeesToPaise('abc')).toBeNull();
  });
});
