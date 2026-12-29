import { describe, expect, it } from 'vitest';
import { billsCovered, billsCoveredTrend, plannedCheckingCents } from './billsCovered';
import { kept, moneyIn, moneyOut, spentPct, status, type MonthCashflow } from './cashflow';
import { investmentIncome, type IncomeByType, type MonthIncome } from './investmentIncome';
import { checkingMoved, type MoneyMoveItem } from './moneyMoves';
import { SPLIT_PRESETS, type SplitSet } from './splits';

const balanced = (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits;

const bill = (name: string, estimateCents: number, actualCents: number | null = null) => ({
  name,
  estimateCents,
  actualCents,
  kind: 'recurring' as const,
});

/** The spec §10 recurring bills, out of order: 12 bills, $2,750. */
const RECURRING = [
  bill('Mortgage', 185_000),
  bill('Electric', 16_400),
  bill('Car insurance', 14_200),
  bill('Pool service', 12_000),
  bill('HOA dues', 11_000),
  bill('Phone', 9_500),
  bill('Internet', 8_000),
  bill('Water & sewer', 6_800),
  bill('Lawn supplies', 4_500),
  bill('Streaming', 3_600),
  bill('CD contribution · 2', 2_000),
  bill('CD contribution · 1', 2_000),
];

/** A month whose weeks 1 holds all of its movable income. */
const monthIncome = (...weeks: IncomeByType[]): MonthIncome => {
  const none = { options: 0, weekly: 0, monthly: 0, quarterly: 0 };
  const week = (movable: IncomeByType) => ({ shown: movable, totalCents: 0, movable });
  return {
    weeks: {
      1: week(weeks[0] ?? none),
      2: week(weeks[1] ?? none),
      3: week(weeks[2] ?? none),
      4: week(weeks[3] ?? none),
      5: week(weeks[4] ?? none),
    },
    totals: none,
    totalCents: 0,
  };
};

const move = (
  week: MoneyMoveItem['week'],
  bucket: MoneyMoveItem['bucket'],
  movedCents: number,
): MoneyMoveItem => ({ week, bucket, movedCents });

describe('P3-10 money in includes what was moved to checking (spec §5.6)', () => {
  it('adds up only the checking moves, over every week', () => {
    const moves = [
      move(1, 'checking', 20_000),
      move(1, 'savings', 50_000),
      move(2, 'checking', 15_805),
      move(2, 'reinvest_weekly', 1_385),
      move(3, 'reinvest_monthly', 13_407),
    ];

    expect(checkingMoved(moves)).toBe(35_805);
    expect(checkingMoved([])).toBe(0);
  });

  it('T8: Nov checking moved $358.05 → in $7,389.43, out $5,639.57, kept $1,749.86, 76%', () => {
    const november: MonthCashflow = {
      paychecks: [
        { expectedCents: 322_500, receivedCents: 327_218 },
        { expectedCents: 322_500, receivedCents: null },
      ],
      otherIncome: [{ amountCents: 53_420 }],
      bills: [{ estimateCents: 318_700, actualCents: null }],
      cards: [{ cardId: 'c', name: 'Cards', plannedPaymentCents: 245_257 }],
      checkingMovedCents: checkingMoved([
        move(1, 'checking', 25_000),
        move(2, 'checking', 10_805),
        move(2, 'savings', 40_000),
      ]),
    };

    expect(moneyIn(november)).toBe(738_943);
    expect(moneyOut(november)).toBe(563_957);
    expect(kept(november)).toBe(174_986);
    expect(spentPct(november)).toBe(76);
    expect(status(november)).toBe('within');
  });

  it('T11: March 2026 moved to checking $357.00 → in $6,557, kept −$923, Over (114%)', () => {
    const march: MonthCashflow = {
      paychecks: [],
      otherIncome: [{ amountCents: 620_000 }],
      bills: [{ estimateCents: 748_000, actualCents: null }],
      cards: [],
      checkingMovedCents: checkingMoved([move(4, 'checking', 35_700)]),
    };

    expect(moneyIn(march)).toBe(655_700);
    expect(kept(march)).toBe(-92_300);
    expect(spentPct(march)).toBe(114);
    expect(status(march)).toBe('over');
  });
});

describe('P3-10 bills covered by investment income (spec §5.7)', () => {
  it('T9: $358.05 covers 6 of 12 bills, Phone $89.05 of $95, 13% of $2,750', () => {
    const covered = billsCovered(RECURRING, 35_805);

    expect(covered).toMatchObject({
      fullCount: 6,
      count: 12,
      totalCents: 275_000,
      coveredCents: 35_805,
      pct: 13,
      next: { name: 'Phone', neededCents: 595 },
      shortCents: 239_195,
    });
    expect(covered.rows.slice(0, 6).reduce((sum, row) => sum + row.amountCents, 0)).toBe(26_900);
    expect(covered.rows[6]).toEqual({
      name: 'Phone',
      amountCents: 9_500,
      coveredCents: 8_905,
      state: 'partial',
    });
    expect(covered.rows.map((row) => row.state)).toEqual([
      ...Array<string>(6).fill('full'),
      'partial',
      ...Array<string>(5).fill('not-yet'),
    ]);
  });

  it('lists the bills smallest first, equal amounts by name', () => {
    expect(billsCovered(RECURRING, 0).rows.map((row) => row.name)).toEqual([
      'CD contribution · 1',
      'CD contribution · 2',
      'Streaming',
      'Lawn supplies',
      'Water & sewer',
      'Internet',
      'Phone',
      'HOA dues',
      'Pool service',
      'Car insurance',
      'Electric',
      'Mortgage',
    ]);
  });

  it('counts only recurring bills, at the actual amount when there is one', () => {
    const covered = billsCovered(
      [bill('Water', 6_800, 7_000), { ...bill('Tires', 100), kind: 'one_time' }],
      7_000,
    );

    expect(covered.rows).toEqual([
      { name: 'Water', amountCents: 7_000, coveredCents: 7_000, state: 'full' },
    ]);
    expect(covered).toMatchObject({ pct: 100, next: null, shortCents: 0 });
  });

  it('leaves the bill after an exactly covered one as not yet, not partial', () => {
    const covered = billsCovered([bill('A', 1_000), bill('B', 2_000)], 1_000);

    expect(covered.rows.map((row) => [row.state, row.coveredCents])).toEqual([
      ['full', 1_000],
      ['not-yet', 0],
    ]);
    expect(covered.next).toEqual({ name: 'B', neededCents: 2_000 });
  });

  it('stops at 100% when more was moved than the bills come to', () => {
    expect(billsCovered([bill('A', 1_000)], 5_000)).toMatchObject({
      fullCount: 1,
      coveredCents: 5_000,
      pct: 100,
      next: null,
      shortCents: 0,
    });
  });

  it('has no percent without recurring bills', () => {
    expect(billsCovered([], 5_000)).toMatchObject({
      rows: [],
      count: 0,
      fullCount: 0,
      totalCents: 0,
      pct: null,
      next: null,
      shortCents: 0,
    });
  });

  it('counts a $0 bill as covered, and one paid for exactly', () => {
    expect(billsCovered([bill('Free', 0)], 0)).toMatchObject({ fullCount: 1, pct: null });
  });
});

describe('P3-10 the planned checking share (spec §5.7)', () => {
  it('T10: November planned checking share = $396.57', () => {
    const income = monthIncome(
      { options: 96_000, weekly: 0, monthly: 0, quarterly: 0 },
      { options: 0, weekly: 27_873, monthly: 0, quarterly: 0 },
      { options: 0, weekly: 0, monthly: 67_445, quarterly: 0 },
    );

    expect(plannedCheckingCents(income, balanced)).toBe(39_657);
  });

  it('rounds once over the month, halves up', () => {
    const half: SplitSet = {
      options: {
        savings: 50,
        checking: 50,
        reinvest_weekly: 0,
        reinvest_monthly: 0,
        reinvest_quarterly: 0,
      },
      weekly: {
        savings: 50,
        checking: 50,
        reinvest_weekly: 0,
        reinvest_monthly: 0,
        reinvest_quarterly: 0,
      },
      monthly: {
        savings: 50,
        checking: 50,
        reinvest_weekly: 0,
        reinvest_monthly: 0,
        reinvest_quarterly: 0,
      },
      quarterly: {
        savings: 50,
        checking: 50,
        reinvest_weekly: 0,
        reinvest_monthly: 0,
        reinvest_quarterly: 0,
      },
    };
    const one = { options: 1, weekly: 0, monthly: 0, quarterly: 0 };

    // Three halves of a cent: 1.5¢ rounds to 2¢, not three roundings to 3¢.
    expect(plannedCheckingCents(monthIncome(one, one, one), half)).toBe(2);
  });

  it('plans from what the weeks can move when buy-backs exceed premiums (spec §5.3)', () => {
    const income = investmentIncome('2026-11', {
      trades: [],
      dividends: [{ date: '2026-11-02', amountCents: 10_000, incomeType: 'weekly' }],
    });
    const shortWeek: MonthIncome = {
      ...income,
      weeks: {
        ...income.weeks,
        2: {
          shown: { options: -5_000, weekly: 0, monthly: 0, quarterly: 0 },
          totalCents: -5_000,
          movable: { options: 0, weekly: 0, monthly: 0, quarterly: 0 },
        },
      },
    };

    expect(plannedCheckingCents(shortWeek, balanced)).toBe(2_500);
  });

  it('is nothing before the first splits', () => {
    expect(plannedCheckingCents(monthIncome(), undefined)).toBe(0);
  });
});

describe('P3-10 the covered trend (spec §5.7)', () => {
  it('gives the percent covered for each month of the year, null without records', () => {
    const trend = billsCoveredTrend(2026, [
      { ym: '2026-11', bills: RECURRING, checkingMovedCents: 35_805 },
      { ym: '2026-01', bills: [bill('A', 1_000)], checkingMovedCents: 500 },
      { ym: '2025-02', bills: [bill('A', 1_000)], checkingMovedCents: 1_000 },
    ]);

    expect(trend.map((m) => m.ym)).toEqual(
      Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`),
    );
    expect(trend.map((m) => m.pct)).toEqual([50, ...Array<null>(9).fill(null), 13, null]);
  });
});
