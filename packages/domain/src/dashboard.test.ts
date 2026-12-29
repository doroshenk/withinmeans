import { describe, expect, it } from 'vitest';
import {
  dashboardMonth,
  dashboardPageInput,
  dashboardYear,
  type DashboardData,
  type DashboardMonth,
} from './dashboard';
import { SPLIT_PRESETS } from './splits';

const balanced = (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits;

const at = <T>(list: readonly T[], index: number): T => {
  const item = list[index];
  if (item === undefined) throw new Error(`no item ${index}`);
  return item;
};

const lump = (
  ym: string,
  otherCents: number,
  movedCents: number,
  outCents: number,
): DashboardMonth => ({
  ym,
  status: 'closed',
  bills: [{ name: 'Everything', estimateCents: outCents, actualCents: null, kind: 'one_time' }],
  paychecks: [],
  otherIncome: [{ amountCents: otherCents }],
  cards: [],
  checkingMovedCents: movedCents,
});

// Jan–Oct 2026 from the design's month-by-month table: [paychecks & other, moved, money out].
const TABLE: [number, number, number][] = [
  [620_000, 31_000, 548_000],
  [620_000, 33_200, 512_000],
  [620_000, 35_700, 748_000],
  [645_000, 32_000, 531_000],
  [645_000, 38_500, 564_000],
  [645_000, 36_800, 612_000],
  [645_000, 41_000, 542_000],
  [645_000, 43_300, 558_000],
  [645_000, 40_900, 526_000],
  [645_000, 46_400, 571_000],
];

const RECURRING: [string, number][] = [
  ['CD contribution · 1', 2_000],
  ['CD contribution · 2', 2_000],
  ['Streaming', 3_600],
  ['Lawn supplies', 4_500],
  ['Water & sewer', 6_800],
  ['Internet', 8_000],
  ['Phone', 9_500],
  ['HOA dues', 11_000],
  ['Pool service', 12_000],
  ['Car insurance', 14_200],
  ['Electric', 16_400],
  ['Mortgage', 185_000],
];

/** November 2026 as the seed has it (spec §10, T8 and T9): money out $5,639.57. */
const november: DashboardMonth = {
  ym: '2026-11',
  status: 'open',
  bills: [
    ...RECURRING.map(([name, estimateCents]) => ({
      name,
      estimateCents,
      actualCents: null,
      kind: 'recurring' as const,
    })),
    { name: 'Roof repair', estimateCents: 160_540, actualCents: null, kind: 'one_time' as const },
  ],
  paychecks: [
    { expectedCents: 322_500, receivedCents: 327_218 },
    { expectedCents: 322_500, receivedCents: null },
  ],
  otherIncome: [{ amountCents: 53_420 }],
  cards: [{ cardId: 'c1', name: 'Cash-back', plannedPaymentCents: 128_417 }],
  checkingMovedCents: 35_805,
};

const notStarted = (ym: string): DashboardMonth => ({
  ym,
  status: 'not-started',
  bills: [],
  paychecks: [],
  otherIncome: [],
  cards: [],
  checkingMovedCents: 0,
});

const data = (over: Partial<DashboardData> = {}): DashboardData => ({
  today: '2026-11-18',
  year: 2026,
  toStart: null,
  months: [
    ...TABLE.map(([other, moved, out], i) =>
      lump(`2026-${String(i + 1).padStart(2, '0')}`, other, moved, out),
    ),
    november,
    notStarted('2026-12'),
  ],
  trades: [
    {
      id: 'a',
      ticker: 'AMD',
      kind: 'put',
      strikeCents: 22_000,
      expiration: '2026-11-28',
      contracts: 1,
      openDate: '2026-11-03',
      premiumCents: 96_000,
      status: 'open',
      closeDate: null,
      closeCostCents: null,
      rolledFromId: null,
    },
  ],
  payments: [
    { id: 'p1', ticker: 'QDTE', date: '2026-11-05', amountCents: 27_873, incomeType: 'weekly' },
    { id: 'p2', ticker: 'JEPQ', date: '2026-11-03', amountCents: 67_445, incomeType: 'monthly' },
  ],
  settings: (['options', 'weekly', 'monthly'] as const).map((incomeType) => ({
    effectiveYm: '2026-01',
    incomeType,
    split: balanced[incomeType],
  })),
  ...over,
});

const next = (): DashboardData => ({
  ...data(),
  year: 2027,
  months: Array.from({ length: 12 }, (_, i) =>
    notStarted(`2027-${String(i + 1).padStart(2, '0')}`),
  ),
});

describe('P4-02 the year (spec §6.1)', () => {
  it('adds up the started months, with the verdict from P4-01', () => {
    const { totals } = dashboardYear(data());
    expect(totals.rows).toHaveLength(12);
    expect(totals.overMonths).toEqual(['March']);
    expect(totals.tightMonths).toEqual(['June']);
    expect(totals.verdict).toMatch(
      /^You've spent 8\d% of what came in\. March went over\. 1 month \(June\) ran tight\.$/,
    );
  });

  it('has a headline for how the year is going, by the §5.6 thresholds (T12)', () => {
    const year = dashboardYear(data());
    expect(year.status).toBe('within');
    expect(year.headline).toBe('You’re living within your means this year.');
    const tight = (out: number) => {
      const months = [lump('2026-01', 100_000, 0, out)];
      return dashboardYear({ ...data(), months, trades: [], payments: [] });
    };
    expect(tight(86_000)).toMatchObject({
      status: 'tight',
      headline: 'This year is running tight.',
    });
    expect(tight(101_000)).toMatchObject({
      status: 'over',
      headline: 'You’re spending more than comes in this year.',
    });
    expect(dashboardYear(next())).toMatchObject({ status: null, headline: null });
  });

  it('opens on this month in this year, and on the last started month in another', () => {
    expect(dashboardYear(data()).defaultYm).toBe('2026-11');
    const past = data({ year: 2026, today: '2027-02-10' });
    expect(dashboardYear(past).defaultYm).toBe('2026-11');
  });

  it('Next year shows its empty state: nothing started, no month to open on', () => {
    const year = dashboardYear(next());
    expect(year.empty).toBe(true);
    expect(year.defaultYm).toBeNull();
    expect(dashboardYear(data()).empty).toBe(false);
  });

  it('has twelve month chips: net in $k, tight and over months tinted, unstarted disabled', () => {
    const { chips } = dashboardYear(data());
    expect(chips).toHaveLength(12);
    expect(at(chips, 0)).toMatchObject({
      label: 'Jan',
      caption: '+$1.0k',
      tint: null,
      disabled: false,
    });
    expect(at(chips, 2)).toMatchObject({ label: 'Mar', caption: '−$0.9k', tint: 'over' });
    expect(at(chips, 5)).toMatchObject({ label: 'Jun', caption: '+$0.7k', tint: 'tight' });
    expect(at(chips, 11)).toMatchObject({
      label: 'Dec',
      caption: 'Upcoming',
      disabled: true,
      tint: null,
    });
  });

  it('charts money in against money out, with a text equivalent for each month', () => {
    const { bars, chartText } = dashboardYear(data());
    expect(bars).toHaveLength(12);
    expect(at(bars, 10)).toMatchObject({
      ym: '2026-11',
      label: 'Nov',
      started: true,
      moneyInCents: 738_943,
      moneyOutCents: 563_957,
      text: 'Nov: money in $7,389.43, money out $5,639.57',
    });
    expect(at(bars, 11)).toMatchObject({ started: false, text: 'Dec: not started' });
    expect(chartText.split('\n')).toHaveLength(12);
  });

  it('splits investment income by type for each month and for the year', () => {
    const { typeMonths, typeTotals } = dashboardYear(data());
    expect(at(typeMonths, 10).income).toEqual({
      options: 96_000,
      weekly: 27_873,
      monthly: 67_445,
      quarterly: 0,
    });
    expect(at(typeMonths, 0).income).toEqual({ options: 0, weekly: 0, monthly: 0, quarterly: 0 });
    expect(typeTotals).toEqual({ options: 96_000, weekly: 27_873, monthly: 67_445, quarterly: 0 });
  });

  it('says where the year’s investment income went, by bucket, with shares that name every bucket', () => {
    const { buckets } = dashboardYear(data());
    expect(buckets.map((b) => b.bucket)).toEqual([
      'savings',
      'checking',
      'reinvest_weekly',
      'reinvest_monthly',
      'reinvest_quarterly', // F-04
    ]);
    expect(buckets.reduce((total, b) => total + b.cents, 0)).toBe(191_318);
    expect(buckets.find((b) => b.bucket === 'checking')?.cents).toBe(39_657);
  });

  it('shows no shares when there is no investment income', () => {
    const { buckets } = dashboardYear({ ...next(), trades: [], payments: [] });
    expect(buckets.every((b) => b.cents === 0 && b.pct === null)).toBe(true);
  });

  it('trends the share of recurring bills covered, a month at a time', () => {
    const { coverageTrend } = dashboardYear(data());
    expect(coverageTrend).toHaveLength(12);
    expect(at(coverageTrend, 10)).toMatchObject({ ym: '2026-11', label: 'N', pct: 13 });
    expect(at(coverageTrend, 0).pct).toBeNull();
  });
});

describe('P4-02 the month (spec §6.1)', () => {
  it('T8: November money in $7,389.43, out $5,639.57, net $1,749.86, 76%, Within means', () => {
    const view = dashboardMonth(data(), '2026-11');
    expect(view).toMatchObject({
      paychecksAndOtherCents: 703_138,
      movedCents: 35_805,
      moneyInCents: 738_943,
      moneyOutCents: 563_957,
      netCents: 174_986,
      spentPct: 76,
      statusLabel: 'Within means',
      investmentCents: 191_318,
    });
  });

  it('T9: 6 of 12 bills fully covered, 13% of $2,750', () => {
    const covered = dashboardMonth(data(), '2026-11').covered;
    expect(covered?.fullCount).toBe(6);
    expect(covered?.count).toBe(12);
    expect(covered?.pct).toBe(13);
  });

  it('T10: the planned checking share is a projection from the splits', () => {
    expect(dashboardMonth(data(), '2026-11').plannedCheckingCents).toBe(39_657);
  });

  it('has a savings rate: the share of money in kept, negative when the month went over (T11)', () => {
    expect(dashboardMonth(data(), '2026-11').savingsRatePct).toBe(24);
    expect(dashboardMonth(data(), '2026-03').savingsRatePct).toBe(-14);
    expect(dashboardMonth(data(), '2026-12').savingsRatePct).toBeNull();
  });

  it('shows the changes vs the previous month', () => {
    const view = dashboardMonth(data(), '2026-11');
    expect(view.changes?.moneyInCents).toBe(738_943 - 691_400);
    expect(view.moneyInChangeText).toBe('↑ $475.43 vs Oct');
    expect(view.moneyOutChangeText).toBe('↓ $70.43 vs Oct');
    expect(view.netChangeText).toBe('↑ $545.86 vs Oct');
  });

  it('has no change text for January, and a flat month says so', () => {
    expect(dashboardMonth(data(), '2026-01').moneyInChangeText).toBeNull();
    const flat = data();
    flat.months = flat.months.map((m) =>
      m.ym === '2026-02' ? { ...m, ...lump('2026-02', 620_000, 31_000, 548_000) } : m,
    );
    expect(dashboardMonth(flat, '2026-02').moneyInChangeText).toBe('Same as Jan');
  });

  it('a month not started has empty figures and no coverage', () => {
    const view = dashboardMonth(data(), '2026-12');
    expect(view).toMatchObject({
      status: 'not-started',
      moneyInCents: 0,
      spentPct: null,
      statusLabel: null,
    });
    expect(view.covered).toBeNull();
    expect(view.changes).toBeNull();
  });

  it('knows nothing of a month outside the year', () => {
    expect(() => dashboardMonth(data(), '2027-01')).toThrow(RangeError);
  });
});

describe('P4-02 details that are easy to get wrong', () => {
  it('asks for a whole year from 2000 to 2100, or none', () => {
    const ok = (year: unknown) => dashboardPageInput.safeParse({ year }).success;
    expect(dashboardPageInput.safeParse({}).success).toBe(true);
    expect([2000, 2026, 2100].map(ok)).toEqual([true, true, true]);
    expect([1999, 2101, 2026.5, '2026'].map(ok)).toEqual([false, false, false, false]);
  });

  it('opens on the last month started when this month has not started', () => {
    expect(dashboardYear(data({ today: '2026-12-05' })).defaultYm).toBe('2026-11');
  });

  it('writes each month of the charts out in full', () => {
    const year = dashboardYear(data());
    expect(at(year.typeMonths, 10).text).toBe(
      'Nov: options $960.00, weekly $278.73, monthly $674.45, quarterly $0.00', // F-04
    );
    expect(at(year.typeMonths, 11).text).toBe('Dec: not started');
    expect(year.chartText.split('\n')[10]).toBe('Nov: money in $7,389.43, money out $5,639.57');
    expect(at(year.buckets, 1).pct).toBe(21);
  });

  it('sends nothing to the buckets before there are splits', () => {
    const none = data({ settings: [] });
    expect(dashboardMonth(none, '2026-11').byBucket).toEqual({
      savings: 0,
      checking: 0,
      reinvest_weekly: 0,
      reinvest_monthly: 0,
      reinvest_quarterly: 0, // F-04
    });
    expect(dashboardYear(none).buckets.every((b) => b.cents === 0)).toBe(true);
    expect(dashboardMonth(none, '2026-11').plannedCheckingCents).toBe(0);
  });

  it('counts no investment income in a month not started', () => {
    const view = dashboardMonth(data(), '2026-12');
    expect(view.investmentCents).toBe(0);
    expect(view.byType).toEqual({ options: 0, weekly: 0, monthly: 0, quarterly: 0 });
    expect(view.plannedCheckingCents).toBe(0);
  });

  it('says a month went down with ↓ and up with ↑ (March against February)', () => {
    const view = dashboardMonth(data(), '2026-03');
    expect(view.moneyInChangeText).toBe('↑ $25.00 vs Feb');
    expect(view.moneyOutChangeText).toBe('↑ $2,360.00 vs Feb');
    expect(view.netChangeText).toBe('↓ $2,335.00 vs Feb');
  });

  it('refuses a month outside the year, naming it', () => {
    expect(() => dashboardMonth(data(), '2027-01')).toThrow('2027-01 is not in the year');
  });

  it('has no savings rate with nothing in, and a plain 0 when in equals out', () => {
    const months = (inCents: number, outCents: number) =>
      data({ months: [lump('2026-01', inCents, 0, outCents)] });
    expect(dashboardMonth(months(0, 0), '2026-01').savingsRatePct).toBeNull();
    expect(dashboardMonth(months(100_000, 100_000), '2026-01').savingsRatePct).toBe(0);
  });
});
