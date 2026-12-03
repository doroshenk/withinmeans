import { describe, expect, it } from 'vitest';
import {
  addCents,
  assertCents,
  formatMoney,
  percentOf,
  permilleOf,
  proportionOf,
  subCents,
  sumCents,
  wholeTimes,
} from './money';

const MINUS = '−';

describe('formatMoney', () => {
  it('formats cents as US dollars: formatMoney(123456) → $1,234.56', () => {
    expect(formatMoney(123456)).toBe('$1,234.56');
  });

  it('uses a true minus sign: formatMoney(-92300, {whole:true}) → −$923', () => {
    const out = formatMoney(-92300, { whole: true });
    expect(out).toBe(`${MINUS}$923`);
    expect(out.codePointAt(0)).toBe(0x2212);
    expect(out).not.toContain('-');
  });

  it('shows cents for negatives by default', () => {
    expect(formatMoney(-92300)).toBe(`${MINUS}$923.00`);
    expect(formatMoney(-5)).toBe(`${MINUS}$0.05`);
  });

  it('handles zero, sub-dollar and million-dollar amounts', () => {
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney(99)).toBe('$0.99');
    expect(formatMoney(100000000)).toBe('$1,000,000.00');
  });

  it('never prints a minus for zero, including -0', () => {
    expect(formatMoney(-0)).toBe('$0.00');
    expect(formatMoney(-0, { whole: true })).toBe('$0');
  });

  it('whole rounds half away from zero', () => {
    expect(formatMoney(92350, { whole: true })).toBe('$924');
    expect(formatMoney(-92350, { whole: true })).toBe(`${MINUS}$924`);
    expect(formatMoney(92349, { whole: true })).toBe('$923');
    expect(formatMoney(123456, { whole: true })).toBe('$1,235');
  });

  it('whole never prints a minus when the amount rounds to $0', () => {
    expect(formatMoney(-49, { whole: true })).toBe('$0');
    expect(formatMoney(49, { whole: true })).toBe('$0');
  });

  it('rejects non-integer cents', () => {
    expect(() => formatMoney(1.5)).toThrow(RangeError);
  });
});

describe('money helpers reject non-integer cents', () => {
  it.each([1.5, -0.1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'assertCents(%s) throws',
    (bad) => {
      expect(() => assertCents(bad)).toThrow(RangeError);
    },
  );

  it('assertCents accepts integers, including negative and zero', () => {
    expect(() => assertCents(0)).not.toThrow();
    expect(() => assertCents(-92300)).not.toThrow();
  });

  it('assertCents names the offending value in its message', () => {
    expect(() => assertCents(1.5, 'rent_cents')).toThrow(/rent_cents/);
  });

  it('addCents, subCents and sumCents reject non-integer input', () => {
    expect(() => addCents(1, 0.5)).toThrow(RangeError);
    expect(() => addCents(0.5, 1)).toThrow(RangeError);
    expect(() => subCents(1, 0.5)).toThrow(RangeError);
    expect(() => subCents(0.5, 1)).toThrow(RangeError);
    expect(() => sumCents([1, 2.5])).toThrow(RangeError);
  });

  it('addCents, subCents and sumCents do integer arithmetic', () => {
    expect(addCents(100, 250)).toBe(350);
    expect(subCents(100, 250)).toBe(-150);
    expect(sumCents([100, 250, -50])).toBe(300);
    expect(sumCents([])).toBe(0);
  });
});

describe('error messages name the offending argument (mutation-killing)', () => {
  it('assertCents defaults its label to "value"', () => {
    expect(() => assertCents(1.5)).toThrow('value must be an integer number of cents, got 1.5');
  });

  it('addCents, subCents and sumCents name which operand is bad', () => {
    expect(() => addCents(0.5, 1)).toThrow(/^a must be/);
    expect(() => addCents(1, 0.5)).toThrow(/^b must be/);
    expect(() => subCents(0.5, 1)).toThrow(/^a must be/);
    expect(() => subCents(1, 0.5)).toThrow(/^b must be/);
  });
});

describe('P1-12 percentOf', () => {
  it('rounds to the nearest whole percent, halves up', () => {
    expect(percentOf(1, 200)).toBe(1);
    expect(percentOf(1, 201)).toBe(0);
    expect(percentOf(275_000, 600_000)).toBe(46);
  });

  it('needs integer cents and a positive whole', () => {
    expect(() => percentOf(1.5, 100)).toThrow(/part must be an integer/);
    expect(() => percentOf(1, 100.5)).toThrow(/whole must be an integer/);
    expect(() => percentOf(1, 0)).toThrow(/whole must be greater than zero/);
    expect(() => percentOf(1, -5)).toThrow(/whole must be greater than zero/);
  });
});

describe('P3-01 permilleOf (tenths of a percent, halves rounded up)', () => {
  it.each([
    [1, 3, 333],
    [2, 3, 667],
    [1, 2000, 1],
    [1, 2001, 0],
    [0, 5, 0],
    [5, 5, 1000],
    [1_574_400, 6_617_124, 238],
  ])('%d of %d is %d tenths of a percent', (part, whole, tenths) => {
    expect(permilleOf(part, whole)).toBe(tenths);
  });

  it('needs a positive whole, in whole cents', () => {
    expect(() => permilleOf(1, 0)).toThrow(RangeError);
    expect(() => permilleOf(1, -5)).toThrow(RangeError);
    expect(() => permilleOf(1.5, 5)).toThrow(RangeError);
    expect(() => permilleOf(1, 5.5)).toThrow(RangeError);
  });
});

describe('P3-07 wholeTimes', () => {
  it('counts how many whole units fit', () => {
    expect(wholeTimes(2_958, 780)).toBe(3);
    expect(wholeTimes(780, 780)).toBe(1);
    expect(wholeTimes(779, 780)).toBe(0);
    expect(wholeTimes(0, 780)).toBe(0);
  });

  it('needs integer cents, an amount of zero or more and a positive unit', () => {
    expect(() => wholeTimes(1.5, 1)).toThrow(/amount must be an integer/);
    expect(() => wholeTimes(1, 1.5)).toThrow(/unit must be an integer/);
    expect(() => wholeTimes(-1, 1)).toThrow('amount must not be negative');
    expect(() => wholeTimes(1, 0)).toThrow('unit must be greater than zero');
    expect(() => wholeTimes(1, -1)).toThrow('unit must be greater than zero');
  });
});

describe('P3-04 proportionOf', () => {
  it('is the part’s share of the amount, to the cent, halves up', () => {
    expect(proportionOf(9_600, 5_000, 25_000)).toBe(1_920);
    expect(proportionOf(100, 1, 3)).toBe(33);
    expect(proportionOf(100, 2, 3)).toBe(67);
    expect(proportionOf(1, 1, 2)).toBe(1);
    expect(proportionOf(0, 1, 2)).toBe(0);
  });

  it('stays exact for amounts whose product a float would lose', () => {
    expect(proportionOf(1_000_000_000, 999_999_999, 1_000_000_000)).toBe(999_999_999);
    // Float math would answer 499,999,968.
    expect(proportionOf(999_999_937, 999_999_999, 1_999_999_998)).toBe(499_999_969);
  });

  it('needs whole cents, nothing negative and a whole above zero', () => {
    expect(() => proportionOf(1.5, 1, 2)).toThrow(RangeError);
    expect(() => proportionOf(1, 1.5, 2)).toThrow(RangeError);
    expect(() => proportionOf(1, 1, 2.5)).toThrow(RangeError);
    expect(() => proportionOf(-1, 1, 2)).toThrow('amount and part must not be negative');
    expect(() => proportionOf(1, -1, 2)).toThrow('amount and part must not be negative');
    expect(() => proportionOf(1, 1, 0)).toThrow('whole must be greater than zero');
  });
});
