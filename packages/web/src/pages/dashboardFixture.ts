import { SPLIT_PRESETS, type DashboardData, type DashboardMonth } from '@withinmeans/domain';

const balanced = (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits;

const pad = (n: number) => String(n).padStart(2, '0');

/** A closed month with one lump of money in and one of money out. */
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

/** Jan–Oct 2026 from the design's month-by-month table: [paychecks & other, moved, money out]. */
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

/** Test data: 2026 as the design shows it on Wed Nov 18 (spec §10), December not started. */
export const dashboard2026: DashboardData = {
  toStart: null,
  today: '2026-11-18',
  year: 2026,
  months: [
    ...TABLE.map(([other, moved, out], i) => lump(`2026-${pad(i + 1)}`, other, moved, out)),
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
};

/** Test data: next year, nothing started. */
export const dashboard2027: DashboardData = {
  ...dashboard2026,
  year: 2027,
  months: Array.from({ length: 12 }, (_, i) => notStarted(`2027-${pad(i + 1)}`)),
};
