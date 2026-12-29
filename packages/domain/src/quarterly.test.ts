/** F-04: quarterly dividends, and a reinvest bucket for quarterly payers. */
import { describe, expect, it } from 'vitest';
import { dividendIncomeType } from './dividends';
import { HOLDING_PAY_FREQUENCIES } from './holdings';
import { newThisWeekText } from './incomePage';
import { INCOME_TYPES, investmentIncome, movableIncome } from './investmentIncome';
import { moneyMoves, newMoney } from './moneyMoves';
import { reinvestSuggestion, REINVEST_BUCKETS, type ReinvestHolding } from './reinvest';
import {
  BUCKET_LABELS,
  BUCKETS,
  roundShares,
  saveSplitsInput,
  SPLIT_PRESETS,
  SPLIT_TYPE_LABELS,
  splitError,
  splitSetFor,
  splitsFor,
  type Split,
  type SplitSettingItem,
} from './splits';
import { weeksNotMoved } from './startMonth';

const split = (
  savings: number,
  checking: number,
  reinvest_weekly: number,
  reinvest_monthly: number,
  reinvest_quarterly = 0,
): Split => ({ savings, checking, reinvest_weekly, reinvest_monthly, reinvest_quarterly });

const ALL_QUARTERLY = split(0, 0, 0, 0, 100);

/** A household's splits saved before F-04: options, weekly and monthly only. */
const saved: SplitSettingItem[] = [
  { effectiveYm: '2026-01', incomeType: 'options', split: split(40, 20, 20, 20) },
  { effectiveYm: '2026-01', incomeType: 'weekly', split: split(0, 25, 75, 0) },
  { effectiveYm: '2026-01', incomeType: 'monthly', split: split(30, 20, 0, 50) },
];

describe('F-04 the new income type and bucket', () => {
  it('quarterly is a fourth income type and a holding pay frequency', () => {
    expect(INCOME_TYPES).toEqual(['options', 'weekly', 'monthly', 'quarterly']);
    expect(HOLDING_PAY_FREQUENCIES).toContain('quarterly');
    expect(SPLIT_TYPE_LABELS.quarterly).toBe('Quarterly dividends');
  });

  it('reinvest quarterly is the fifth bucket, and a reinvest bucket', () => {
    expect(BUCKETS).toEqual([
      'savings',
      'checking',
      'reinvest_weekly',
      'reinvest_monthly',
      'reinvest_quarterly',
    ]);
    expect(REINVEST_BUCKETS).toContain('reinvest_quarterly');
    expect(BUCKET_LABELS.reinvest_quarterly).toBe('Reinvest · quarterly payers');
  });

  it('a quarterly payer’s payments count as quarterly income', () => {
    expect(dividendIncomeType('quarterly')).toBe('quarterly');
  });
});

describe('F-04 quarterly income (spec §5.3)', () => {
  it('a quarterly payment counts in its week; weekly and monthly are unchanged', () => {
    const income = investmentIncome('2026-11', {
      trades: [],
      dividends: [
        { date: '2026-11-17', amountCents: 1_000, incomeType: 'weekly' },
        { date: '2026-11-18', amountCents: 2_000, incomeType: 'monthly' },
        { date: '2026-11-18', amountCents: 12_345, incomeType: 'quarterly' },
      ],
    });

    expect(income.weeks[3].shown).toEqual({
      options: 0,
      weekly: 1_000,
      monthly: 2_000,
      quarterly: 12_345,
    });
    expect(income.weeks[3].totalCents).toBe(15_345);
    expect(income.totals.quarterly).toBe(12_345);
    expect(income.totalCents).toBe(15_345);
  });

  it.each([
    // shortfall $96 from $50 + $200 + $150: weekly $12, quarterly $36, monthly the rest $48
    [-9_600, 5_000, 20_000, 15_000, 3_800, 15_200, 11_400],
    // No quarterly: exactly as before F-04.
    [-9_600, 5_000, 20_000, 0, 3_080, 12_320, 0],
    [-100, 100, 200, 0, 67, 133, 0],
    // Only quarterly gives.
    [-9_600, 0, 0, 20_000, 0, 0, 10_400],
    // Weekly and quarterly both round half up, so monthly ($0) can't give: quarterly gives less.
    [-1, 1, 0, 1, 0, 0, 1],
  ])(
    'options %i takes from weekly %i, monthly %i and quarterly %i in proportion',
    (options, w, m, q, leftW, leftM, leftQ) => {
      expect(movableIncome({ options, weekly: w, monthly: m, quarterly: q })).toEqual({
        options: 0,
        weekly: leftW,
        monthly: leftM,
        quarterly: leftQ,
      });
    },
  );

  it('a shortfall at least the dividends leaves nothing, quarterly included', () => {
    expect(
      movableIncome({ options: -4_000, weekly: 1_000, monthly: 1_000, quarterly: 2_000 }),
    ).toEqual({
      options: 0,
      weekly: 0,
      monthly: 0,
      quarterly: 0,
    });
  });
});

describe('F-04 splits (spec §5.2)', () => {
  it('quarterly dividends go all to reinvest quarterly until a household saves its own', () => {
    expect(splitsFor(saved, '2026-11', 'quarterly')).toEqual(ALL_QUARTERLY);
  });

  it('a saved quarterly split wins from its month on', () => {
    const settings = [
      ...saved,
      { effectiveYm: '2026-12', incomeType: 'quarterly' as const, split: split(50, 0, 0, 0, 50) },
    ];

    expect(splitsFor(settings, '2026-11', 'quarterly')).toEqual(ALL_QUARTERLY);
    expect(splitsFor(settings, '2026-12', 'quarterly')).toEqual(split(50, 0, 0, 0, 50));
  });

  it('a month’s splits include quarterly, and still need the other three', () => {
    expect(splitSetFor(saved, '2026-11')).toEqual({
      options: split(40, 20, 20, 20),
      weekly: split(0, 25, 75, 0),
      monthly: split(30, 20, 0, 50),
      quarterly: ALL_QUARTERLY,
    });
    expect(splitSetFor(saved.slice(1), '2026-11')).toBeUndefined();
  });

  it('five percentages must total 100', () => {
    expect(splitError(split(0, 0, 0, 0, 100))).toBeUndefined();
    expect(splitError(split(40, 20, 20, 20, 10))).toBe('The five percentages must total 100%.');
  });

  it('every preset sends quarterly dividends to reinvest quarterly, and keeps its other figures', () => {
    for (const preset of SPLIT_PRESETS) {
      expect(preset.splits.quarterly).toEqual(ALL_QUARTERLY);
      for (const type of ['options', 'weekly', 'monthly'] as const) {
        expect(preset.splits[type].reinvest_quarterly).toBe(0);
      }
    }
    const balanced = SPLIT_PRESETS.find((p) => p.id === 'balanced');
    expect(balanced?.splits.options).toEqual(split(40, 20, 20, 20));
  });

  it('saving takes quarterly splits and the fifth percentage', () => {
    const parsed = saveSplitsInput.parse({
      applyFrom: 'this',
      splits: {
        options: split(40, 20, 20, 10, 10),
        weekly: split(0, 25, 75, 0),
        monthly: split(30, 20, 0, 50),
        quarterly: split(0, 0, 0, 0, 100),
      },
    });

    expect(parsed.splits.options.reinvest_quarterly).toBe(10);
    expect(parsed.splits.quarterly).toEqual(ALL_QUARTERLY);
  });

  it('an older page that sends four percentages and no quarterly splits still saves', () => {
    const four = { savings: 40, checking: 20, reinvest_weekly: 20, reinvest_monthly: 20 };
    const parsed = saveSplitsInput.parse({
      applyFrom: 'next',
      splits: { options: four, weekly: four, monthly: four },
    });

    expect(parsed.splits.options.reinvest_quarterly).toBe(0);
    expect(parsed.splits.quarterly).toBeUndefined();
  });
});

describe('F-04 a week’s new income in words', () => {
  it('names quarterly dividends only in a week they came in', () => {
    const shown = { options: 0, weekly: 1_000, monthly: 0, quarterly: 0 };

    expect(newThisWeekText(shown)).toBe(
      'New this week: Options $0.00 · Weekly $10.00 · Monthly $0.00',
    );
    expect(newThisWeekText({ ...shown, quarterly: 4_850 })).toBe(
      'New this week: Options $0.00 · Weekly $10.00 · Monthly $0.00 · Quarterly $48.50',
    );
  });
});

describe('F-04 money moves (spec §5.4)', () => {
  it('quarterly income splits into the five buckets', () => {
    const income = { options: 0, weekly: 0, monthly: 0, quarterly: 10_000 };
    const splits = {
      options: split(100, 0, 0, 0),
      weekly: split(100, 0, 0, 0),
      monthly: split(100, 0, 0, 0),
      quarterly: split(20, 0, 0, 0, 80),
    };

    expect(newMoney(income, splits)).toEqual({
      savings: 2_000,
      checking: 0,
      reinvest_weekly: 0,
      reinvest_monthly: 0,
      reinvest_quarterly: 8_000,
    });
  });

  it('a rounding cent goes first to reinvest monthly over reinvest quarterly when level', () => {
    expect(
      roundShares(1, {
        savings: 0,
        checking: 0,
        reinvest_weekly: 0,
        reinvest_monthly: 50,
        reinvest_quarterly: 50,
      }),
    ).toEqual({
      savings: 0,
      checking: 0,
      reinvest_weekly: 0,
      reinvest_monthly: 0,
      reinvest_quarterly: 1,
    });
  });

  const month = (moves: Parameters<typeof moneyMoves>[0]['moves']) =>
    moneyMoves({
      income: investmentIncome('2026-11', {
        trades: [],
        dividends: [{ date: '2026-11-17', amountCents: 5_000, incomeType: 'quarterly' }],
      }),
      splits: {
        options: split(100, 0, 0, 0),
        weekly: split(100, 0, 0, 0),
        monthly: split(100, 0, 0, 0),
        quarterly: ALL_QUARTERLY,
      },
      carryIn: {
        savings: 0,
        checking: 0,
        reinvest_weekly: 0,
        reinvest_monthly: 0,
        reinvest_quarterly: 0,
      },
      moves,
    });

  it('the fifth bucket has its own row, carries over and counts toward done', () => {
    const none = month([]);
    expect(none.weeks[3].buckets.reinvest_quarterly).toMatchObject({
      newCents: 5_000,
      availableCents: 5_000,
      done: false,
    });
    expect(none.carryOut.reinvest_quarterly).toBe(5_000);
    expect(weeksNotMoved(none, '2026-11')).toEqual([3, 4]);

    const moved = month([{ week: 3, bucket: 'reinvest_quarterly', movedCents: 4_000 }]);
    expect(moved.weeks[3].doneCount).toBe(1);
    expect(moved.weeks[4].buckets.reinvest_quarterly.carryInCents).toBe(1_000);
  });
});

describe('F-04 buy suggestions (spec §5.5)', () => {
  const holdings: ReinvestHolding[] = [
    { ticker: 'CONY', payFrequency: 'monthly', priceCents: 780 },
    { ticker: 'YMAX', payFrequency: 'weekly', priceCents: 1_385 },
    { ticker: 'KO', payFrequency: 'quarterly', priceCents: 6_000 },
    { ticker: 'T', payFrequency: 'quarterly', priceCents: 2_500 },
  ];

  it('reinvest quarterly buys only quarterly payers: variety, then volume', () => {
    const s = reinvestSuggestion('reinvest_quarterly', holdings, 11_000);

    expect(s.buys.map((b) => `${b.ticker}×${b.shares}`).sort()).toEqual(['KO×1', 'T×2']);
    expect(s.staysCents).toBe(0);
  });

  it('the other reinvest buckets never buy quarterly payers', () => {
    const tickers = (bucket: 'reinvest_weekly' | 'reinvest_monthly') =>
      reinvestSuggestion(bucket, holdings, 100_000).buys.map((b) => b.ticker);

    expect(tickers('reinvest_weekly')).toEqual(['YMAX']);
    expect(tickers('reinvest_monthly')).toEqual(['CONY']);
  });
});
