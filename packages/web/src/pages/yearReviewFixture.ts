import { SPLIT_PRESETS, type ReviewMonthInput, type YearReviewPageData } from '@withinmeans/domain';

const pad = (n: number) => String(n).padStart(2, '0');
const balanced = (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits;

const yearOf = (year: number, of: (ym: string, i: number) => ReviewMonthInput | null) =>
  Array.from({ length: 12 }, (_, i): ReviewMonthInput => {
    const ym = `${year}-${pad(i + 1)}`;
    return (
      of(ym, i) ?? {
        ym,
        status: 'not-started',
        bills: [],
        paychecks: [],
        otherIncome: [],
        cards: [],
        checkingMovedCents: 0,
      }
    );
  });

/** A started month: $6,000 in, $300 moved, and bills; March has a roof repair and goes over. */
function started(ym: string, i: number): ReviewMonthInput {
  const roof = ym.endsWith('-03');
  return {
    ym,
    status: 'closed',
    bills: [
      {
        name: 'Mortgage',
        categoryId: 'home',
        estimateCents: 500_000,
        actualCents: null,
        kind: 'recurring',
      },
      {
        name: 'Electric',
        categoryId: 'util',
        estimateCents: 10_000,
        actualCents: 12_000,
        kind: 'recurring',
      },
      ...(roof
        ? [
            {
              name: 'Roof repair',
              categoryId: 'home',
              estimateCents: 185_000,
              actualCents: null,
              kind: 'one_time' as const,
            },
          ]
        : []),
    ],
    paychecks: [{ expectedCents: 600_000, receivedCents: 600_000 }],
    otherIncome: [],
    cards: [],
    // October's extra makes it the best month.
    checkingMovedCents: i === 9 ? 60_000 : 30_000,
  };
}

/** 2026 as of Nov 18: January–October started, so November on is projected. */
export const yearReview2026: YearReviewPageData = {
  today: '2026-11-18',
  year: 2026,
  toStart: null,
  months: yearOf(2026, (ym, i) => (i < 10 ? started(ym, i) : null)),
  previousMonths: yearOf(2025, () => null),
  trades: [],
  payments: Array.from({ length: 10 }, (_, i) => ({
    id: `p-${i}`,
    ticker: 'QDTE',
    date: `2026-${pad(i + 1)}-10`,
    amountCents: 100_000,
    incomeType: 'weekly' as const,
  })),
  settings: (['options', 'weekly', 'monthly'] as const).map((incomeType) => ({
    effectiveYm: '2025-01',
    incomeType,
    split: balanced[incomeType],
  })),
  categories: [
    { id: 'home', name: 'Housing', colorIndex: 0 },
    { id: 'util', name: 'Utilities', colorIndex: 1 },
  ],
  recurring: [
    {
      id: 'r1',
      name: 'Mortgage',
      estimateCents: 500_000,
      dueDay: 1,
      categoryId: 'home',
      startYm: '2026-01',
      endYm: null,
    },
  ],
  schedules: [
    {
      id: 's1',
      frequency: 'monthly',
      anchorDate: '2026-01-02',
      semimonthlyDays: null,
      usualCents: 600_000,
      endedOn: null,
    },
  ],
  balances: [
    { name: 'Checking', startCents: 105_000, endCents: 115_000 },
    { name: 'Brokerage', startCents: null, endCents: 2_145_000 },
  ],
  cardsOwed: { startCents: 131_000, endCents: 128_400 },
};

/** A year with nothing started. */
export const yearReview2025: YearReviewPageData = {
  ...yearReview2026,
  year: 2025,
  months: yearOf(2025, () => null),
  previousMonths: yearOf(2024, () => null),
  payments: [],
  balances: [],
  cardsOwed: null,
};
