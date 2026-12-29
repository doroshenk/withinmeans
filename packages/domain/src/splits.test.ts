import { describe, expect, it } from 'vitest';
import type { IncomeType } from './investmentIncome';
import {
  applyFromLabels,
  applyFromYm,
  savedSplitsText,
  saveSplitsInput,
  saveStartingSplitsInput,
  SPLIT_PRESETS,
  splitAmounts,
  splitError,
  splitHistory,
  splitNumbersText,
  splitRemainderText,
  splitSetFor,
  splitsFor,
  splitTotal,
  startingSplitsYm,
  type Split,
  type SplitSet,
  type SplitSettingItem,
} from './splits';

const split = (
  savings: number,
  checking: number,
  reinvest_weekly: number,
  reinvest_monthly: number,
  reinvest_quarterly = 0,
): Split => ({ savings, checking, reinvest_weekly, reinvest_monthly, reinvest_quarterly });

/** F-04: quarterly dividends are split as households start with them unless a test says not. */
const set = (
  options: Split,
  weekly: Split,
  monthly: Split,
  quarterly: Split = split(0, 0, 0, 0, 100),
): SplitSet => ({ options, weekly, monthly, quarterly });

const balanced = set(split(40, 20, 20, 20), split(0, 25, 75, 0), split(30, 20, 0, 50));
const before = set(split(40, 20, 20, 20), split(0, 30, 70, 0), split(30, 20, 0, 50));

const rows = (effectiveYm: string, splits: SplitSet): SplitSettingItem[] =>
  (['options', 'weekly', 'monthly'] as IncomeType[]).map((incomeType) => ({
    effectiveYm,
    incomeType,
    split: splits[incomeType],
  }));

/** T13: weekly checking 30% from January 2025, changed to 25% in a save made for July 2025. */
const t13 = [...rows('2025-07', balanced), ...rows('2025-01', before)];

describe('P3-05 splits by month', () => {
  it('T13: splits saved in 2025-07 changing weekly checking 30% → 25% → Jan–Jun 2025 use 30%, Jul onward 25%', () => {
    for (const ym of ['2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06']) {
      expect(splitsFor(t13, ym, 'weekly')?.checking, ym).toBe(30);
    }
    for (const ym of ['2025-07', '2025-08', '2025-12', '2026-11']) {
      expect(splitsFor(t13, ym, 'weekly')?.checking, ym).toBe(25);
    }
  });

  it('there are none before the first save', () => {
    expect(splitsFor(t13, '2024-12', 'weekly')).toBeUndefined();
    expect(splitsFor([], '2026-11', 'options')).toBeUndefined();
    expect(splitSetFor(t13, '2024-12')).toBeUndefined();
  });

  it.each(['options', 'weekly', 'monthly'])('is not a full set without %s', (missing) => {
    const two = rows('2025-01', before).filter((s) => s.incomeType !== missing);

    expect(splitSetFor(two, '2025-04')).toBeUndefined();
  });

  it('gives all three types for a month, each from its own latest row', () => {
    const onlyWeekly = [
      ...rows('2025-01', before),
      { effectiveYm: '2025-03', incomeType: 'weekly' as const, split: balanced.weekly },
    ];

    expect(splitSetFor(onlyWeekly, '2025-04')).toEqual({ ...before, weekly: balanced.weekly });
    expect(splitSetFor(onlyWeekly.slice(0, 1), '2025-04')).toBeUndefined();
  });
});

describe('P3-05 four percentages total 100', () => {
  it('Each type’s five percentages must total 100; the remainder shows live', () => {
    expect(splitRemainderText(split(40, 20, 20, 20))).toBe('100% ✓');
    expect(splitRemainderText(split(40, 20, 20, 0))).toBe('20% left to assign');
    expect(splitRemainderText(split(40, 30, 20, 20))).toBe('10% over');
    expect(splitTotal(split(1, 2, 3, 4))).toBe(10);
    expect(splitError(split(40, 20, 20, 20))).toBeUndefined();
    expect(splitError(split(40, 20, 20, 19))).toBe('The five percentages must total 100%.');
    expect(splitError(split(40, 20, 20, 21))).toBe('The five percentages must total 100%.');
  });

  it.each([split(101, -1, 0, 0), split(99.5, 0.5, 0, 0), split(Number.NaN, 0, 0, 100)])(
    'each is a whole percent from 0 to 100: %o',
    (bad) => {
      expect(splitError(bad)).toBe('Enter whole percents from 0 to 100.');
    },
  );
});

describe('P3-05 setup presets', () => {
  it('Presets Balanced / Build savings / Reinvest more match §3', () => {
    expect(SPLIT_PRESETS.map((p) => [p.id, p.label, p.splits])).toEqual([
      ['balanced', 'Balanced', balanced],
      [
        'build_savings',
        'Build savings',
        set(split(60, 20, 10, 10), split(30, 30, 40, 0), split(50, 20, 0, 30)),
      ],
      [
        'reinvest_more',
        'Reinvest more',
        set(split(20, 10, 35, 35), split(0, 10, 90, 0), split(10, 10, 0, 80)),
      ],
    ]);
    expect(SPLIT_PRESETS.every((p) => p.description.length > 0)).toBe(true);
  });

  it('writes a split as savings · checking · reinvest weekly, monthly and quarterly', () => {
    expect(splitNumbersText(split(40, 20, 15, 25))).toBe('40 · 20 · 15 · 25 · 0'); // F-04
  });

  it('starting splits apply from the first tracked month, or from now if that is later', () => {
    expect(startingSplitsYm('2026-09', '2026-11')).toBe('2026-09');
    expect(startingSplitsYm('2026-12', '2026-11')).toBe('2026-11');
    expect(startingSplitsYm('2026-11', '2026-11')).toBe('2026-11');
  });
});

describe('P3-05 a month’s income by bucket', () => {
  it('rounds each bucket to cents', () => {
    expect(splitAmounts(96_000, balanced.options)).toEqual({
      savings: 38_400,
      checking: 19_200,
      reinvest_weekly: 19_200,
      reinvest_monthly: 19_200,
      reinvest_quarterly: 0,
    });
  });

  it('a cent over or short goes to the bucket with the largest share, so the total holds', () => {
    // 30/20/0/50 of $674.45 rounds to a cent more than there is.
    expect(splitAmounts(67_445, balanced.monthly)).toEqual({
      savings: 20_234,
      checking: 13_489,
      reinvest_weekly: 0,
      reinvest_monthly: 33_722,
      reinvest_quarterly: 0,
    });
    // Three thirds of a cent round away: the first of the largest takes it.
    expect(splitAmounts(1, split(34, 33, 33, 0))).toEqual({
      savings: 1,
      checking: 0,
      reinvest_weekly: 0,
      reinvest_monthly: 0,
      reinvest_quarterly: 0,
    });
  });

  it.each([0, -9_600])('an income of %i splits into nothing', (total) => {
    expect(splitAmounts(total, balanced.options)).toEqual({
      savings: 0,
      checking: 0,
      reinvest_weekly: 0,
      reinvest_monthly: 0,
      reinvest_quarterly: 0,
    });
  });
});

describe('P3-05 apply from', () => {
  it('is this month or the next', () => {
    expect(applyFromYm('2026-12', 'this')).toBe('2026-12');
    expect(applyFromYm('2026-12', 'next')).toBe('2027-01');
    expect(applyFromLabels('2026-11')).toEqual({ this: 'November too', next: 'December onward' });
    expect(savedSplitsText('2026-11', 'next')).toBe(
      'Saved. Applies from December. November keeps its splits.',
    );
    expect(savedSplitsText('2026-11', 'this')).toBe(
      'Saved. Applies to November and every month after.',
    );
  });
});

describe('P3-05 splits by month history', () => {
  const old = set(split(50, 20, 15, 15), split(0, 25, 75, 0), split(30, 30, 0, 40));
  const settings = [...rows('2026-08', old), ...rows('2026-10', balanced)];

  it('lists next month first, back to the first splits, marking where they changed', () => {
    expect(splitHistory(settings, '2026-11').map((r) => [r.ym, r.upcoming, r.note])).toEqual([
      ['2026-12', true, 'Upcoming · uses today’s splits'],
      ['2026-11', false, ''],
      ['2026-10', false, 'Splits changed'],
      ['2026-09', false, ''],
      ['2026-08', false, ''],
    ]);
    expect(splitHistory(settings, '2026-11')[3]?.splits).toEqual(old);
  });

  it('says when next month starts with splits of its own', () => {
    const saved = [...settings, ...rows('2026-12', old)];

    expect(splitHistory(saved, '2026-11')[0]).toEqual({
      ym: '2026-12',
      upcoming: true,
      splits: old,
      note: 'Starts with your saved splits',
    });
  });

  it('is empty with no splits, and has only next month when they start then', () => {
    expect(splitHistory([], '2026-11')).toEqual([]);
    expect(splitHistory(rows('2026-12', balanced), '2026-11').map((r) => r.note)).toEqual([
      'Starts with your saved splits',
    ]);
  });
});

describe('P3-05 split inputs', () => {
  it('saving takes when to apply from and all three splits', () => {
    const input = { applyFrom: 'next', splits: balanced };

    expect(saveSplitsInput.parse(input)).toEqual(input);
    expect(saveSplitsInput.safeParse({ ...input, applyFrom: 'last' }).success).toBe(false);
    expect(
      saveSplitsInput.safeParse({ ...input, splits: { options: balanced.options } }).success,
    ).toBe(false);
  });

  it.each([split(40, 20, 20, 19), split(101, -1, 0, 0), split(99.5, 0.5, 0, 0)])(
    'refuses a split of %o',
    (bad) => {
      expect(
        saveSplitsInput.safeParse({ applyFrom: 'this', splits: { ...balanced, weekly: bad } })
          .success,
      ).toBe(false);
    },
  );

  it('starting splits take a preset', () => {
    expect(saveStartingSplitsInput.parse({ preset: 'build_savings' })).toEqual({
      preset: 'build_savings',
    });
    expect(saveStartingSplitsInput.safeParse({ preset: 'mine' }).success).toBe(false);
  });
});
