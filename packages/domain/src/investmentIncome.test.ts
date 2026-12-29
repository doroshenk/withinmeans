import { describe, expect, it } from 'vitest';
import type { DividendIncomeType } from './dividends';
import { investmentIncome, movableIncome } from './investmentIncome';
import type { OptionTradeItem } from './options';

const trade = (
  openDate: string,
  premiumCents: number,
  over: Partial<OptionTradeItem> = {},
): OptionTradeItem => ({
  id: `${openDate}-${premiumCents}`,
  ticker: 'AMD',
  kind: 'put',
  strikeCents: 22_000,
  expiration: '2026-11-28',
  contracts: 1,
  openDate,
  premiumCents,
  status: 'open',
  closeDate: null,
  closeCostCents: null,
  rolledFromId: null,
  ...over,
});

const boughtBack = (openDate: string, premiumCents: number, closeDate: string, cost: number) =>
  trade(openDate, premiumCents, { status: 'closed', closeDate, closeCostCents: cost });

const paid =
  (incomeType: DividendIncomeType) =>
  (
    date: string,
    amountCents: number,
  ): { date: string; amountCents: number; incomeType: DividendIncomeType } => ({
    date,
    amountCents,
    incomeType,
  });
const weekly = paid('weekly');
const monthly = paid('monthly');

const NONE = { options: 0, weekly: 0, monthly: 0, quarterly: 0 };

/** The design's November (spec §10): its options trades and dividend payments. */
const trades = [
  trade('2026-11-03', 21_200),
  trade('2026-11-06', 31_800),
  trade('2026-11-10', 24_600),
  trade('2026-11-14', 18_400),
];
const dividends = [
  // STRC, daily
  ...[
    ['02', 412],
    ['03', 408],
    ['04', 415],
    ['05', 410],
    ['06', 409],
    ['09', 411],
    ['10', 414],
    ['11', 413],
    ['12', 407],
    ['13', 412],
    ['16', 410],
    ['17', 416],
    ['18', 409],
  ].map(([day, cents]) => weekly(`2026-11-${day}`, Number(cents))),
  // QDTE, YMAX, XDTE, weekly
  weekly('2026-11-05', 5_440),
  weekly('2026-11-12', 5_120),
  weekly('2026-11-05', 2_940),
  weekly('2026-11-12', 3_192),
  weekly('2026-11-05', 3_000),
  weekly('2026-11-12', 2_835),
  // BTCI, EGGY, JEPQ, CONY
  monthly('2026-11-03', 10_060),
  monthly('2026-11-03', 14_900),
  monthly('2026-11-04', 18_565),
  monthly('2026-11-17', 23_920),
];

describe('P3-04 investment income by week and type', () => {
  it('November seed totals: options $960.00, weekly/daily $278.73, monthly $674.45 (total $1,913.18)', () => {
    const month = investmentIncome('2026-11', { trades, dividends });

    expect(month.totals).toEqual({
      options: 96_000,
      weekly: 27_873,
      monthly: 67_445,
      quarterly: 0,
    });
    expect(month.totalCents).toBe(191_318);
  });

  it('splits November into its weeks, as the design shows them', () => {
    const { weeks } = investmentIncome('2026-11', { trades, dividends });

    expect([1, 2, 3, 4].map((w) => weeks[w as 1].totalCents)).toEqual([109_959, 56_204, 25_155, 0]);
    expect(weeks[3].shown).toEqual({ options: 0, weekly: 1_235, monthly: 23_920, quarterly: 0 });
    expect(weeks[3].movable).toEqual(weeks[3].shown);
    expect(weeks[4]).toEqual({ shown: NONE, totalCents: 0, movable: NONE });
  });

  it('counts only what is dated in the month', () => {
    const month = investmentIncome('2026-12', {
      trades: [boughtBack('2026-11-10', 24_600, '2026-12-02', 600)],
      dividends: [weekly('2026-11-29', 100), weekly('2026-12-01', 7), monthly('2027-12-01', 9)],
    });

    expect(month.totals).toEqual({ options: -600, weekly: 7, monthly: 0, quarterly: 0 });
  });

  it('When buy-backs exceed premiums in a week, options show negative and that week’s new move amounts are $0', () => {
    // T14: $246 collected in week 2, $96 paid to buy it back in week 3.
    const { weeks } = investmentIncome('2026-11', {
      trades: [boughtBack('2026-11-10', 24_600, '2026-11-18', 9_600)],
      dividends: [],
    });

    expect(weeks[3].shown.options).toBe(-9_600);
    expect(weeks[3].totalCents).toBe(-9_600);
    expect(weeks[3].movable).toEqual(NONE);
    expect(weeks[2].movable.options).toBe(24_600);
  });

  it('the month is net of a week that went negative', () => {
    const month = investmentIncome('2026-11', {
      trades: [boughtBack('2026-11-10', 24_600, '2026-11-18', 9_600)],
      dividends: [],
    });

    expect(month.totals.options).toBe(15_000);
    expect(month.totalCents).toBe(15_000);
  });

  it('an options shortfall comes out of that week’s dividends, and shows are unchanged', () => {
    const { weeks } = investmentIncome('2026-11', {
      trades: [boughtBack('2026-11-10', 24_600, '2026-11-18', 9_600)],
      dividends: [weekly('2026-11-16', 5_000), monthly('2026-11-17', 20_000)],
    });

    expect(weeks[3].shown).toEqual({
      options: -9_600,
      weekly: 5_000,
      monthly: 20_000,
      quarterly: 0,
    });
    expect(weeks[3].totalCents).toBe(15_400);
    expect(weeks[3].movable).toEqual({ options: 0, weekly: 3_080, monthly: 12_320, quarterly: 0 });
  });
});

describe('P3-04 what a week’s moves are split from', () => {
  it('is what came in, when options did not lose', () => {
    const shown = { options: 1, weekly: 2, monthly: 3, quarterly: 0 };

    expect(movableIncome(shown)).toEqual(shown);
    expect(movableIncome(NONE)).toEqual(NONE);
  });

  it.each([
    // shortfall $96 from $50 + $200: $19.20 and $76.80
    [-9_600, 5_000, 20_000, 3_080, 12_320],
    // Only one kind of dividend gives it all.
    [-9_600, 0, 20_000, 0, 10_400],
    [-9_600, 20_000, 0, 10_400, 0],
    // The shortfall's cents always add up: 100 × 1/3 is 33, the rest is 67.
    [-100, 100, 200, 67, 133],
    // Halves round up on the weekly side: 1 × 1/2.
    [-1, 1, 1, 0, 1],
  ])('options %i takes from weekly %i and monthly %i', (options, w, m, leftW, leftM) => {
    expect(movableIncome({ options, weekly: w, monthly: m, quarterly: 0 })).toEqual({
      options: 0,
      weekly: leftW,
      monthly: leftM,
      quarterly: 0,
    });
  });

  it.each([
    [-9_600, 1_000, 3_000],
    [-4_000, 1_000, 3_000],
    [-9_600, 0, 0],
  ])('a shortfall of %i at least the dividends leaves nothing to move', (options, w, m) => {
    expect(movableIncome({ options, weekly: w, monthly: m, quarterly: 0 })).toEqual(NONE);
  });
});
