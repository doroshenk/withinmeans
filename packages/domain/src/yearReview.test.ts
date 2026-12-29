import { describe, expect, it } from 'vitest';
import { formatMoney, type Cents } from './money';
import type { DividendItem } from './dividends';
import type { OptionTradeItem } from './options';
import { SPLIT_PRESETS } from './splits';
import {
  brokerageValueBefore,
  PROJECTION_MONTHS,
  yearReview,
  type ReviewBill,
  type ReviewMonthInput,
  type YearReviewData,
} from './yearReview';

const balanced = (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits;
const whole = (cents: Cents) => formatMoney(cents, { whole: true });
const pad = (n: number) => String(n).padStart(2, '0');
const at = <T>(list: readonly T[], index: number): T => {
  const item = list[index];
  if (item === undefined) throw new Error(`no item ${index}`);
  return item;
};

const bill = (name: string, cents: Cents, over: Partial<ReviewBill> = {}): ReviewBill => ({
  name,
  estimateCents: cents,
  actualCents: null,
  kind: 'recurring',
  categoryId: 'home',
  ...over,
});

const month = (ym: string, over: Partial<ReviewMonthInput> = {}): ReviewMonthInput => ({
  ym,
  status: 'closed',
  bills: [],
  paychecks: [],
  otherIncome: [],
  cards: [],
  checkingMovedCents: 0,
  ...over,
});

const notStarted = (ym: string) => month(ym, { status: 'not-started' });
const yearOf = (year: number, of: (ym: string, i: number) => ReviewMonthInput) =>
  Array.from({ length: 12 }, (_, i) => of(`${year}-${pad(i + 1)}`, i));

/** A month with one lump of money in and one of money out. */
const lump = (ym: string, otherCents: Cents, movedCents: Cents, outCents: Cents) =>
  month(ym, {
    otherIncome: [{ amountCents: otherCents }],
    checkingMovedCents: movedCents,
    bills: [bill('Everything', outCents)],
  });

/** A month's investment income as one option trade and two dividend payments. */
function incomeIn(ym: string, options: Cents, weekly: Cents, monthly: Cents) {
  const day = `${ym}-10`;
  const trade: OptionTradeItem = {
    id: `t-${ym}`,
    ticker: 'AMD',
    kind: 'put',
    strikeCents: 100,
    expiration: day,
    contracts: 1,
    openDate: day,
    premiumCents: options,
    status: 'open',
    closeDate: null,
    closeCostCents: null,
    rolledFromId: null,
  };
  const payments: DividendItem[] = [
    { id: `w-${ym}`, ticker: 'QDTE', date: day, amountCents: weekly, incomeType: 'weekly' },
    { id: `m-${ym}`, ticker: 'JEPQ', date: day, amountCents: monthly, incomeType: 'monthly' },
  ];
  return { trades: [trade], payments };
}

type Income = [Cents, Cents, Cents];

const settings = (['options', 'weekly', 'monthly'] as const).map((incomeType) => ({
  effectiveYm: '2025-01',
  incomeType,
  split: balanced[incomeType],
}));

const data = (over: Partial<YearReviewData> = {}): YearReviewData => ({
  today: '2026-11-18',
  year: 2026,
  months: yearOf(2026, notStarted),
  previousMonths: yearOf(2025, notStarted),
  trades: [],
  payments: [],
  settings,
  categories: [
    { id: 'home', name: 'Housing', colorIndex: 0 },
    { id: 'util', name: 'Utilities', colorIndex: 1 },
  ],
  recurring: [],
  schedules: [],
  balances: [],
  cardsOwed: null,
  ...over,
});

// 2026, from the design's month-by-month table: [paychecks & other, moved, money out].
const TABLE_2026: [Cents, Cents, Cents][] = [
  [620_000, 31_000, 548_000],
  [620_000, 33_200, 512_000],
  [620_000, 35_700, 748_000],
  [645_000, 32_000, 531_000],
  [645_000, 38_500, 564_000],
  [645_000, 36_800, 612_000],
  [645_000, 41_000, 542_000],
  [645_000, 43_300, 558_000],
  [645_000, 40_900, 526_000],
  [645_000, 46_273, 571_000],
  [703_138, 35_805, 563_957], // November, T8
  [645_000, 39_700, 598_000], // December, as the design projects it
];

// Options, weekly & daily, monthly. They add up to the design's 10,220 / 4,334 / 7,264.
const INCOME_2026: Income[] = [
  [80_000, 38_000, 59_000],
  [80_000, 38_000, 59_000],
  [81_000, 34_000, 55_000], // March, T11
  [80_000, 38_000, 59_000],
  [80_000, 38_000, 59_000],
  [80_000, 38_000, 59_000],
  [80_000, 38_000, 59_000],
  [80_000, 38_000, 59_000],
  [80_000, 38_000, 59_000],
  [113_000, 37_527, 62_955],
  [96_000, 27_873, 67_445],
  [92_000, 30_000, 69_000],
];

const investments = (year: number, rows: Income[]) => {
  const all = rows.map((row, i) => incomeIn(`${year}-${pad(i + 1)}`, ...row));
  return { trades: all.flatMap((a) => a.trades), payments: all.flatMap((a) => a.payments) };
};

const months2026 = () =>
  yearOf(2026, (ym, i) => {
    const [other, moved, out] = at(TABLE_2026, i);
    const base = lump(ym, other, moved, out);
    // March's roof repair is a one-time bill inside its money out.
    return ym === '2026-03'
      ? {
          ...base,
          bills: [
            bill('Everything', out - 185_000),
            bill('Roof repair', 185_000, { kind: 'one_time' }),
          ],
        }
      : base;
  });

// 2025: money in $75,483, out $66,190, investment income $13,570, August over by $200.
const months2025 = () =>
  yearOf(2025, (ym, i) => {
    const moved = i === 11 ? 23_603 : 23_602;
    const other = i === 11 ? 665_075 : 600_000;
    if (ym === '2025-08') return lump(ym, other, moved, other + moved + 20_000);
    return lump(ym, other, moved, i === 0 ? 545_398 : 543_000);
  });

const income2025 = (): Income[] =>
  Array.from({ length: 12 }, (_, i): Income => [51_000, i === 11 ? 19_712 : 19_708, 42_375]);

const review2026 = () => {
  const now = investments(2026, INCOME_2026);
  const before = investments(2025, income2025());
  return yearReview(
    data({
      months: months2026(),
      previousMonths: months2025(),
      trades: [...before.trades, ...now.trades],
      payments: [...before.payments, ...now.payments],
    }),
  );
};

describe('P5-01 Year in review (spec §5.12)', () => {
  it('T22: 2026 with December projected has 11 of 12 within means and the design totals', () => {
    const review = review2026();

    expect([review.verdict.withinCount, review.verdict.monthCount]).toEqual([11, 12]);
    expect(whole(review.totals.kept.cents)).toBe('$13,034');
    expect(whole(review.totals.moneyIn.cents)).toBe('$81,773');
    expect(whole(review.totals.moneyOut.cents)).toBe('$68,740');
    expect(whole(review.totals.investment.cents)).toBe('$21,818');
    expect(whole(review.totals.paychecksAndOtherCents)).toBe('$77,231');
    expect(review.verdict.headline).toBe('You lived within your means 11 of 12 months.');
  });

  it('T23: 2025 has August over by $200, 11 of 12 within means and $9,293 kept', () => {
    const before = investments(2025, income2025());
    const review = yearReview(
      data({
        year: 2025,
        months: months2025(),
        previousMonths: yearOf(2024, notStarted),
        ...before,
      }),
    );

    const august = review.months.find((m) => m.ym === '2025-08');
    expect([august?.status, august?.keptCents]).toEqual(['over', -20_000]);
    expect(review.verdict.withinCount).toBe(11);
    expect(whole(review.totals.kept.cents)).toBe('$9,293');
    expect(review.preview).toBe(false);
    expect(review.previewText).toBeNull();
    // No year before it: nothing to compare with.
    expect(review.totals.kept.change).toBeNull();
  });

  it('compares each total with the year before', () => {
    const { totals, verdict, investment } = review2026();

    expect([whole(totals.moneyIn.change?.cents ?? 0), totals.moneyIn.change?.pct]).toEqual([
      '$6,290',
      8,
    ]);
    expect([whole(totals.moneyOut.change?.cents ?? 0), totals.moneyOut.change?.pct]).toEqual([
      '$2,550',
      4,
    ]);
    expect(totals.investment.change?.pct).toBe(61);
    expect(totals.kept.change?.pct).toBe(40);
    expect(verdict.text).toBe(
      'You spent 84% of your spending money, and the one month over was March — Roof repair ($1,850 one-time bill). You kept $3,741 more than in 2025. Investments also added $6,267 to savings and $10,971 to reinvesting.',
    );
    expect(verdict.keptPct).toBe(16);
    expect(investment.byType.map((t) => [t.type, whole(t.cents), t.change?.pct])).toEqual([
      ['options', '$10,220', 67],
      ['weekly', '$4,334', 83],
      ['monthly', '$7,264', 43],
      ['quarterly', '$0', null], // F-04: no quarterly payers in this data
    ]);
    expect(investment.byBucket.map((b) => [b.bucket, whole(b.cents)])).toEqual([
      ['savings', '$6,267'],
      ['checking', '$4,580'],
      ['reinvest_weekly', '$5,295'],
      ['reinvest_monthly', '$5,676'],
      ['reinvest_quarterly', '$0'], // F-04
    ]);
  });

  it('says it is a preview while the year is running', () => {
    const review = review2026();

    expect(review.preview).toBe(true);
    // December is given as records here, so nothing is projected.
    expect(review.previewText).toBe('Preview · January–December actual · final on January 1, 2027');
  });
});

describe('P5-01 highlights', () => {
  it('Highlights pick the best and toughest months correctly', () => {
    const { highlights } = review2026();

    expect(highlights.best).toEqual({ ym: '2026-11', name: 'November', keptCents: 174_986 });
    expect(highlights.toughest).toEqual({
      label: 'Toughest month',
      ym: '2026-03',
      name: 'March',
      keptCents: -92_300,
      note: 'Roof repair ($1,850 one-time bill) — the only month you spent more than came in.',
      bill: 'Roof repair ($1,850 one-time bill)',
    });
    expect([highlights.investment.growthPct, highlights.investment.previousCents]).toEqual([
      61, 1_357_000,
    ]);
  });

  it('with no month over, names the tightest one instead, and the earliest of a tie', () => {
    const { highlights } = yearReview(
      data({
        months: yearOf(2026, (ym, i) =>
          i < 3 ? lump(ym, 100_000, 0, at([90_000, 50_000, 50_000], i)) : notStarted(ym),
        ),
        today: '2026-03-20',
      }),
    );

    expect(highlights.best?.name).toBe('February');
    expect(highlights.toughest).toMatchObject({ label: 'Tightest month', name: 'January' });
  });

  it('gives each month a note', () => {
    const { months } = yearReview(
      data({
        today: '2026-04-20',
        months: yearOf(2026, (ym, i) => {
          if (i > 3) return notStarted(ym);
          const base = lump(ym, 100_000, 0, at([120_000, 130_000, 90_000, 40_000], i));
          return i === 3
            ? { ...base, bills: [...base.bills, bill('Tires', 6_000, { kind: 'one_time' })] }
            : base;
        }),
      }),
    );

    expect(months.slice(0, 4).map((m) => m.note)).toEqual([
      'You spent more than came in.',
      'You spent more than came in.',
      'Ran tight: you spent 90% of what came in.',
      'Your best month of the year.',
    ]);
  });
});

describe('P5-01 projected months', () => {
  const job = {
    id: 'job',
    frequency: 'monthly' as const,
    anchorDate: '2026-01-05',
    semimonthlyDays: null,
    usualCents: 300_000,
    endedOn: null,
  };
  const water = {
    id: 'water',
    name: 'Water',
    estimateCents: 10_000,
    dueDay: 3,
    categoryId: 'util',
    startYm: '2026-01',
    endYm: null,
  };
  /** August to October started, with moves, one-time bills and card payments to average. */
  const running = () => {
    const rows: [Cents, Cents, Cents][] = [
      [30_000, 6_000, 20_000],
      [40_000, 0, 30_000],
      [50_000, 3_000, 40_000],
    ];
    const months = yearOf(2026, (ym, i) => {
      const row = rows[i - 7];
      if (row === undefined) return notStarted(ym);
      const [moved, oneTime, card] = row;
      return month(ym, {
        paychecks: [{ expectedCents: 300_000, receivedCents: 300_000 }],
        checkingMovedCents: moved,
        bills: [
          bill('Water', 10_000, { categoryId: 'util' }),
          ...(oneTime > 0 ? [bill('Repair', oneTime, { kind: 'one_time' })] : []),
        ],
        cards: [{ cardId: 'c', name: 'Card', plannedPaymentCents: card }],
      });
    });
    const income = investments(2026, [
      ...Array.from({ length: 7 }, (): Income => [0, 0, 0]),
      [30_000, 10_000, 20_000],
      [40_000, 20_000, 20_000],
      [50_000, 30_000, 20_000],
    ]);
    return yearReview(
      data({ today: '2026-11-01', months, schedules: [job], recurring: [water], ...income }),
    );
  };

  it('uses a constant window of three months', () => {
    expect(PROJECTION_MONTHS).toBe(3);
  });

  it('projects months to come from paychecks, recurring bills and the recent averages', () => {
    const review = running();
    const november = review.months.find((m) => m.ym === '2026-11');

    // In: $3,000 expected + $400 average moved. Out: $100 water + $30 one-time + $300 cards.
    expect(november).toMatchObject({
      projected: true,
      moneyInCents: 340_000,
      moneyOutCents: 43_000,
      keptCents: 297_000,
      note: 'Projected from your expected paychecks, recurring bills and last 3 months.',
    });
    // August to October as stored, then November and December; earlier months were never started.
    expect(review.months.map((m) => [m.ym.slice(5), m.projected])).toEqual([
      ['08', false],
      ['09', false],
      ['10', false],
      ['11', true],
      ['12', true],
    ]);
    expect(review.previewText).toBe(
      'Preview · August–October actual, November–December projected · final on January 1, 2027',
    );
  });

  it('counts the average investment income of the window in projected months', () => {
    const review = running();

    // Actual 2,400 in all; each projected month adds 400 + 200 + 200.
    expect(review.investment.totalCents).toBe(240_000 + 2 * 80_000);
    // F-04: and no quarterly dividends.
    expect(review.investment.byType.map((t) => t.cents)).toEqual([200_000, 100_000, 100_000, 0]);
  });

  it('leaves projections out of the highlights', () => {
    expect(running().highlights.best?.ym).not.toBe('2026-11');
  });

  it('projects from the year before when this year has no month yet', () => {
    const review = yearReview(
      data({
        year: 2027,
        today: '2026-12-30',
        months: yearOf(2027, notStarted),
        previousMonths: yearOf(2026, (ym, i) =>
          i === 11 ? lump(ym, 300_000, 20_000, 100_000) : notStarted(ym),
        ),
      }),
    );

    expect(review.empty).toBe(true);
    expect(at(review.months, 0)).toMatchObject({ projected: true, moneyInCents: 20_000 });
  });

  it('is empty, with nothing projected, for a household with no month started', () => {
    const review = yearReview(data());

    expect(review.empty).toBe(true);
    expect(review.months).toEqual([]);
    expect(review.highlights.best).toBeNull();
    expect(review.highlights.toughest).toBeNull();
    expect(review.covered.latest).toBeNull();
    expect(review.verdict.keptPct).toBeNull();
  });
});

describe('P5-01 spending by category', () => {
  const spend = (ym: string, home: Cents, util: Cents) =>
    month(ym, {
      bills: [
        bill('Mortgage', home),
        bill('Water', util, { categoryId: 'util', actualCents: util + 500 }),
        bill('Repair', 5_000, { kind: 'one_time' }),
      ],
      cards: [{ cardId: 'c', name: 'Card', plannedPaymentCents: 20_000 }],
    });
  // Looked at after the year ended, so that nothing in it is projected.
  const review = () =>
    yearReview(
      data({
        today: '2027-02-01',
        months: yearOf(2026, (ym, i) => (i === 0 ? spend(ym, 100_000, 10_000) : notStarted(ym))),
        previousMonths: yearOf(2025, (ym, i) =>
          i === 0 ? spend(ym, 80_000, 12_000) : notStarted(ym),
        ),
      }),
    );

  it('totals recurring bills by category, with one-time bills and cards on their own lines', () => {
    const { spending } = review();

    expect(spending.rows.map((r) => [r.name, r.colorIndex === null])).toEqual([
      ['Housing', false],
      ['Credit cards', true],
      ['Utilities', false],
      ['One-time bills', true],
    ]);
    expect(spending.totalCents).toBe(spending.rows.reduce((sum, r) => sum + r.cents, 0));
    expect(at(spending.rows, 0).barPct).toBe(100);
  });

  it('names the category that grew the most', () => {
    const { highlights, spending } = review();

    expect(highlights.category?.name).toBe('Housing');
    expect(highlights.category?.increaseCents).toBe(at(spending.rows, 0).change?.cents);
  });

  it('names a deleted category "Other", and no category when none grew', () => {
    const one = (cents: Cents) =>
      month('2026-01', { bills: [bill('Gym', cents, { categoryId: 'gone' })] });
    const result = yearReview(
      data({
        today: '2027-02-01',
        months: yearOf(2026, (ym, i) => (i === 0 ? one(1_000) : notStarted(ym))),
        previousMonths: yearOf(2025, (ym, i) => (i === 0 ? { ...one(2_000), ym } : notStarted(ym))),
      }),
    );

    expect(at(result.spending.rows, 0).name).toBe('Other');
    expect(result.highlights.category).toBeNull();
  });
});

describe('P5-01 bills covered, balances and next year', () => {
  const bills = (electric: Cents | null) => [
    bill('Phone', 9_500),
    bill('Water', 6_800, { actualCents: 7_000 }),
    bill('Electric', 16_400, { actualCents: electric }),
    bill('Repair', 120_000, { kind: 'one_time' }),
  ];
  const review = () =>
    yearReview(
      data({
        today: '2026-02-20',
        months: yearOf(2026, (ym, i) =>
          i < 2
            ? month(ym, {
                otherIncome: [{ amountCents: 500_000 }],
                bills: bills(i === 0 ? 17_000 : null),
                checkingMovedCents: at([7_000, 15_905], i),
              })
            : notStarted(ym),
        ),
        balances: [
          { name: 'Checking', startCents: 105_000, endCents: 115_000 },
          { name: 'New account', startCents: null, endCents: 5_000 },
        ],
        cardsOwed: { startCents: 131_000, endCents: 128_400 },
      }),
    );

  it('compares the first month’s coverage with the latest, with a trend', () => {
    const { covered } = review();

    expect(covered.first).toMatchObject({ name: 'January', fullCount: 1, count: 3 });
    expect(covered.latest).toMatchObject({ name: 'February', fullCount: 1, count: 3 });
    expect(covered.movedCents).toBeGreaterThanOrEqual(22_905);
    expect(covered.trend.slice(0, 3).map((t) => t.projected)).toEqual([false, false, true]);
  });

  it('gets ready for next year: the next bill, estimates that run low and one-time bills', () => {
    const { nextYear } = review();

    expect(nextYear.nextBill).toEqual({ name: 'Phone', neededCents: 595 });
    // Water ran over both months; Electric only one of two.
    expect(nextYear.overEstimate).toEqual(['Water']);
    // Two months of $1,200 and ten projected at that average.
    expect(nextYear.oneTime).toEqual({ totalCents: 1_440_000, monthlyCents: 120_000 });
  });

  it('shows balances start to finish, with card debt as less owed', () => {
    const { balances } = review();

    expect(balances.rows.map((r) => r.changeCents)).toEqual([10_000, null]);
    expect(balances.owed).toEqual({ startCents: 131_000, endCents: 128_400, lessCents: 2_600 });
    expect(balances.overall).toEqual({
      startCents: 105_000 - 131_000,
      endCents: 115_000 - 128_400,
      changeCents: 12_600,
    });
  });
});

describe('P5-01 the brokerage before a date, at today’s prices', () => {
  const holdings = [{ ticker: 'QDTE', sharesMicro: 15_000_000, priceCents: 3_000 }];
  const trade = (date: string, side: 'buy' | 'sell', shares: number, ticker = 'QDTE') => ({
    ticker,
    side,
    sharesMicro: shares * 1_000_000,
    date,
  });

  it('undoes the buys and sells made since, and adds the cash', () => {
    const value = brokerageValueBefore({
      holdings,
      trades: [
        trade('2025-12-30', 'buy', 100),
        trade('2026-01-01', 'buy', 6),
        trade('2026-05-02', 'sell', 1),
      ],
      date: '2026-01-01',
      cashCents: 500,
    });

    // 15 now − 6 bought + 1 sold = 10 shares at $30.00, plus $5.00.
    expect(value).toBe(30_500);
  });

  it('never counts less than no shares', () => {
    expect(
      brokerageValueBefore({
        holdings,
        trades: [trade('2026-02-02', 'buy', 40)],
        date: '2026-01-01',
        cashCents: 0,
      }),
    ).toBe(0);
  });
});

describe('P5-01 the edges', () => {
  const past = (months: ReviewMonthInput[], over: Partial<YearReviewData> = {}) =>
    yearReview(
      data({
        today: '2027-02-01',
        months: yearOf(2026, (ym, i) => months[i] ?? notStarted(ym)),
        ...over,
      }),
    );

  it('orders ties by name: one-time bills, categories and estimates that run low', () => {
    const low = (name: string) => bill(name, 1_000, { actualCents: 1_100, categoryId: name });
    const result = past(
      [
        month('2026-01', {
          bills: [
            low('Water'),
            low('Gas'),
            bill('Roof', 500_000, { kind: 'one_time' }),
            bill('Fence', 500_000, { kind: 'one_time' }),
          ],
        }),
      ],
      {
        categories: [
          { id: 'Water', name: 'Water', colorIndex: 1 },
          { id: 'Gas', name: 'Gas', colorIndex: 2 },
        ],
      },
    );

    expect(at(result.months, 0).note).toBe(
      'Fence ($5,000 one-time bill) — the only month you spent more than came in.',
    );
    expect(result.spending.rows.map((r) => r.name)).toEqual(['One-time bills', 'Gas', 'Water']);
    expect(result.nextYear.overEstimate).toEqual(['Gas', 'Water']);
  });

  it('picks the larger of two categories that grew, and the one that ran over more often', () => {
    const spend = (ym: string, home: Cents, util: Cents) =>
      month(ym, {
        bills: [
          bill('Rent', 1_000, { actualCents: home }),
          bill('Power', 1_000, { actualCents: util, categoryId: 'util' }),
        ],
      });
    const result = past([spend('2026-01', 2_000, 5_000), spend('2026-02', 1_000, 5_000)], {
      previousMonths: yearOf(2025, (ym, i) => (i === 0 ? spend(ym, 100, 100) : notStarted(ym))),
    });

    expect(result.highlights.category?.name).toBe('Utilities');
    expect(result.nextYear.overEstimate).toEqual(['Power']);
  });

  it('names several months over', () => {
    const result = past([
      lump('2026-01', 100, 0, 200),
      lump('2026-02', 100, 0, 200),
      lump('2026-03', 500, 0, 100),
    ]);

    expect(result.verdict.text).toContain('2 months went over: January and February.');
  });

  it('copes with a month with no money at all, a card with no statement and a $0 bill', () => {
    const result = past([
      month('2026-01', {
        bills: [bill('Free', 0)],
        cards: [{ cardId: 'c', name: 'Card', plannedPaymentCents: null }],
      }),
      month('2026-02'),
    ]);

    expect(result.verdict.text).toBe('');
    expect(result.highlights.toughest).toMatchObject({ label: 'Tightest month', name: 'January' });
    expect(result.spending.rows).toEqual([
      expect.objectContaining({ name: 'Housing', cents: 0, barPct: 0, sharePct: null }),
    ]);
    expect(result.totals.monthlyKeptCents).toBe(0);
  });

  it('puts nothing in a bucket before there are splits, and says "no month went over"', () => {
    const result = past([lump('2026-01', 1_000, 0, 500)], {
      settings: [],
      ...investments(2026, [[100, 100, 100]]),
    });

    expect(result.investment.byBucket.map((b) => [b.cents, b.pct])).toEqual([
      [0, null],
      [0, null],
      [0, null],
      [0, null],
      [0, null], // F-04: reinvest quarterly
    ]);
    expect(result.verdict.text).toBe(
      'You spent 50% of your spending money, and no month went over.',
    );
    // With no year before, growth runs from the first month to the latest.
    expect(result.highlights.investment.growthPct).toBe(0);
  });

  it('says a loss as a negative monthly average, and less than the year before', () => {
    const result = past([lump('2026-01', 1_000, 0, 3_000)], {
      previousMonths: yearOf(2025, (ym, i) =>
        i === 0 ? lump(ym, 5_000, 0, 1_000) : notStarted(ym),
      ),
    });

    expect(result.totals.monthlyKeptCents).toBe(-2_000);
    expect(result.verdict.text).toContain('You kept $60 less than in 2025.');
  });

  it('names a single actual month and a single projected one in the preview line', () => {
    const result = yearReview(
      data({
        today: '2026-12-05',
        months: yearOf(2026, (ym, i) => (i === 10 ? lump(ym, 100, 0, 50) : notStarted(ym))),
      }),
    );

    expect(result.previewText).toBe(
      'Preview · November actual, December projected · final on January 1, 2027',
    );
  });
});

describe('P5-01 review findings', () => {
  const past = (months: ReviewMonthInput[], over: Partial<YearReviewData> = {}) =>
    yearReview(
      data({
        today: '2027-02-01',
        months: yearOf(2026, (ym, i) => months[i] ?? notStarted(ym)),
        ...over,
      }),
    );

  it('splits only what a week can move, even when buy-backs beat the premiums', () => {
    const buyBack: OptionTradeItem = {
      ...at(incomeIn('2025-12', 10_000, 0, 0).trades, 0),
      status: 'closed',
      closeDate: '2026-01-10',
      closeCostCents: 9_600,
    };
    const result = past([lump('2026-01', 1_000, 0, 500)], {
      trades: [buyBack],
      payments: incomeIn('2026-01', 1, 2_000, 1_000).payments,
    });

    // $96.00 comes out of the week's $30.00 of dividends, so nothing is left to split.
    expect(result.investment.totalCents).toBe(-6_600);
    expect(result.investment.byBucket.map((b) => b.cents)).toEqual([0, 0, 0, 0, 0]); // F-04: five
  });

  it('says when a projected month is to go over', () => {
    const result = yearReview(
      data({
        today: '2026-12-05',
        months: yearOf(2026, (ym, i) => (i === 10 ? lump(ym, 100_000, 0, 50_000) : notStarted(ym))),
        recurring: [
          {
            id: 'tax',
            name: 'Property tax',
            estimateCents: 900_000,
            dueDay: 5,
            categoryId: 'home',
            startYm: '2026-12',
            endYm: null,
          },
        ],
      }),
    );

    expect(result.verdict.withinCount).toBe(1);
    expect(result.verdict.text).toBe(
      'You spent 950% of your spending money, and no month has gone over yet. December is projected to go over.',
    );
  });

  it('projects from finished months, not the one still running', () => {
    const months = yearOf(2026, (ym, i) => {
      if (i === 8 || i === 9) return lump(ym, 100_000, 40_000, 10_000);
      // November has barely begun.
      return i === 10 ? lump(ym, 0, 0, 0) : notStarted(ym);
    });
    const result = yearReview(data({ today: '2026-11-02', months }));

    expect(result.months.find((m) => m.ym === '2026-12')?.moneyInCents).toBe(40_000);
  });

  it('measures growth between finished months when there is no year before', () => {
    const months = yearOf(2026, (ym, i) =>
      i >= 8 && i <= 10 ? lump(ym, 100_000, 0, 0) : notStarted(ym),
    );
    const result = yearReview(
      data({
        today: '2026-11-02',
        months,
        ...investments(2026, [
          ...Array.from({ length: 8 }, (): Income => [0, 0, 0]),
          [100, 0, 0],
          [150, 0, 0],
        ]),
      }),
    );

    expect(result.highlights.investment.growthPct).toBe(50);
  });

  it('compares only the months the year before has too, and says which', () => {
    const result = past(
      Array.from({ length: 12 }, (_, i) => lump(`2026-${pad(i + 1)}`, 100_000, 0, 40_000)),
      {
        previousMonths: yearOf(2025, (ym, i) =>
          i >= 10 ? lump(ym, 90_000, 0, 50_000) : notStarted(ym),
        ),
      },
    );

    expect(result.comparedWith).toBe('November–December 2025');
    expect(result.totals.kept.cents).toBe(720_000);
    // Two months against two: $1,200 against $800.
    expect(result.totals.kept.change).toEqual({ cents: 40_000, pct: 50 });
    expect(result.verdict.text).toContain('You kept $400 more than in November–December 2025.');
    expect(result.spending.rows[0]?.change).toEqual({ cents: -20_000, pct: -20 });
  });

  it('names the whole year when every month has one to compare with, or none', () => {
    expect(review2026().comparedWith).toBe('2025');
    expect(past([lump('2026-01', 1, 0, 0)]).comparedWith).toBeNull();
  });

  it('keeps a line that was spent last year and not this one', () => {
    const result = past([lump('2026-01', 100, 0, 50)], {
      previousMonths: yearOf(2025, (ym, i) =>
        i === 0
          ? month(ym, { bills: [bill('Water', 900, { categoryId: 'util' })] })
          : notStarted(ym),
      ),
    });

    expect(result.spending.rows.find((r) => r.name === 'Utilities')).toMatchObject({
      cents: 0,
      change: { cents: -900, pct: -100 },
    });
  });

  it('shows no overall change without an account known at both ends', () => {
    const result = past([lump('2026-01', 100, 0, 50)], {
      balances: [{ name: 'Checking', startCents: null, endCents: 5_000 }],
      cardsOwed: { startCents: null, endCents: 128_400 },
    });

    expect(result.balances.overall).toBeNull();
    expect(result.balances.owed).toEqual({
      startCents: null,
      endCents: 128_400,
      lessCents: null,
    });
  });

  it('leaves card debt out of the overall change when January’s is not known', () => {
    const result = past([lump('2026-01', 100, 0, 50)], {
      balances: [{ name: 'Checking', startCents: 1_000, endCents: 5_000 }],
      cardsOwed: { startCents: null, endCents: 128_400 },
    });

    expect(result.balances.overall).toEqual({
      startCents: 1_000,
      endCents: 5_000,
      changeCents: 4_000,
    });
  });

  it('spreads the one-time bills over the months counted, and says "1 month"', () => {
    const result = past([
      month('2026-01', { bills: [bill('Roof', 120_000, { kind: 'one_time' })] }),
    ]);

    expect(result.nextYear.oneTime.monthlyCents).toBe(120_000);
    expect(result.verdict.headline).toBe('You lived within your means 0 of 1 month.');
  });

  it('gives the toughest month’s one-time bill on its own', () => {
    expect(review2026().highlights.toughest?.bill).toBe('Roof repair ($1,850 one-time bill)');
  });
});
