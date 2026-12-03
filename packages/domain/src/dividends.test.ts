import { describe, expect, it } from 'vitest';
import {
  dividendDateError,
  dividendIncomeType,
  dividendWeekGrid,
  logDividendInput,
  MAX_DIVIDEND_CENTS,
  removeDividendInput,
  saveDividendWeekInput,
  weekdaysOf,
} from './dividends';

const ID = '11111111-1111-4111-8111-111111111111';

describe('P3-03 income type', () => {
  it('A daily payer’s payments count as weekly income', () => {
    expect(dividendIncomeType('daily')).toBe('weekly');
  });

  it('weekly payers count as weekly income, monthly payers as monthly', () => {
    expect(dividendIncomeType('weekly')).toBe('weekly');
    expect(dividendIncomeType('monthly')).toBe('monthly');
  });

  it('a holding that pays nothing has no income type', () => {
    expect(dividendIncomeType('none')).toBeUndefined();
  });
});

describe('P3-03 the Mon–Fri week', () => {
  it('is the five days from its Monday', () => {
    expect(weekdaysOf('2026-11-16')).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
    ]);
  });

  it('can run into the next month', () => {
    expect(weekdaysOf('2026-11-30')).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
    ]);
  });

  it.each(['2026-11-15', '2026-11-17', '2026-11-22'])('must start on a Monday, not %s', (date) => {
    expect(() => weekdaysOf(date)).toThrow(RangeError);
  });

  it('shows what is logged for the ticker on each day, adding up two payments in a day', () => {
    const payments = [
      { ticker: 'STRC', date: '2026-11-16', amountCents: 410 },
      { ticker: 'STRC', date: '2026-11-17', amountCents: 400 },
      { ticker: 'STRC', date: '2026-11-17', amountCents: 16 },
      // Another ticker, the week before and the weekend are not in this grid.
      { ticker: 'QDTE', date: '2026-11-18', amountCents: 999 },
      { ticker: 'STRC', date: '2026-11-13', amountCents: 412 },
      { ticker: 'STRC', date: '2026-11-21', amountCents: 500 },
    ];

    expect(dividendWeekGrid(payments, 'STRC', '2026-11-16')).toEqual([
      { date: '2026-11-16', amountCents: 410 },
      { date: '2026-11-17', amountCents: 416 },
      { date: '2026-11-18', amountCents: null },
      { date: '2026-11-19', amountCents: null },
      { date: '2026-11-20', amountCents: null },
    ]);
  });
});

describe('P3-03 payment dates', () => {
  it('a payment is logged on or after the day it arrives, never before', () => {
    expect(dividendDateError('2026-11-17', '2026-11-18')).toBeUndefined();
    expect(dividendDateError('2026-11-18', '2026-11-18')).toBeUndefined();
    expect(dividendDateError('2026-11-19', '2026-11-18')).toBe('That day hasn’t come yet.');
  });
});

describe('P3-03 dividend inputs', () => {
  const single = { ticker: ' strc ', date: '2026-11-18', amountCents: 409 };
  const grid = { ticker: 'strc', weekOf: '2026-11-16', amounts: [410, 416, 409, null, null] };

  it('stores the ticker upper case', () => {
    expect(logDividendInput.parse(single)).toEqual({ ...single, ticker: 'STRC' });
    expect(saveDividendWeekInput.parse(grid)).toEqual({ ...grid, ticker: 'STRC' });
  });

  it.each([
    { ticker: 'AB1' },
    { date: '2026-02-30' },
    { amountCents: 0 },
    { amountCents: 1.5 },
    { amountCents: MAX_DIVIDEND_CENTS + 1 },
  ])('refuses a payment with %o', (over) => {
    expect(logDividendInput.safeParse({ ...single, ...over }).success).toBe(false);
  });

  it.each([
    { weekOf: '2026-11-17' },
    { weekOf: '2026-11-31' },
    { weekOf: 'Monday' },
    { amounts: [410, 416, 409, null] },
    { amounts: [410, 416, 409, null, null, null] },
    { amounts: [0, null, null, null, null] },
    { amounts: [MAX_DIVIDEND_CENTS + 1, null, null, null, null] },
  ])('refuses a week with %o', (over) => {
    expect(saveDividendWeekInput.safeParse({ ...grid, ...over }).success).toBe(false);
  });

  it('says a week starts on a Monday', () => {
    const result = saveDividendWeekInput.safeParse({ ...grid, weekOf: '2026-11-17' });

    expect(result.error?.issues[0]?.message).toBe('A week starts on a Monday.');
  });

  it('removing takes the payment', () => {
    expect(removeDividendInput.parse({ id: ID })).toEqual({ id: ID });
  });
});
