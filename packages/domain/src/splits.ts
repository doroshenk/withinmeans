import { z } from 'zod';
import { addMonths, type YearMonth } from './dates';
import { monthName } from './firstMonth';
import { INCOME_TYPES, type IncomeType } from './investmentIncome';
import { addCents, proportionOf, subCents, sumCents, type Cents } from './money';

export const BUCKETS = [
  'savings',
  'checking',
  'reinvest_weekly',
  'reinvest_monthly',
  'reinvest_quarterly',
] as const;
export type Bucket = (typeof BUCKETS)[number];
export const BUCKET_LABELS: Record<Bucket, string> = {
  savings: 'Long-term savings',
  checking: 'Checking',
  reinvest_weekly: 'Reinvest · weekly payers',
  reinvest_monthly: 'Reinvest · monthly payers',
  reinvest_quarterly: 'Reinvest · quarterly payers',
};
export const SPLIT_TYPE_LABELS: Record<IncomeType, string> = {
  options: 'Options premiums',
  weekly: 'Weekly dividends',
  monthly: 'Monthly dividends',
  quarterly: 'Quarterly dividends',
};

/** Whole percents of one income type, by bucket. */
export type Split = Record<Bucket, number>;
export type SplitSet = Record<IncomeType, Split>;

export interface SplitSettingItem {
  /** The first month it applies to. */
  effectiveYm: YearMonth;
  incomeType: IncomeType;
  split: Split;
}

export const SPLIT_PRESET_IDS = ['balanced', 'build_savings', 'reinvest_more'] as const;
export type SplitPresetId = (typeof SPLIT_PRESET_IDS)[number];
export interface SplitPreset {
  id: SplitPresetId;
  label: string;
  description: string;
  splits: SplitSet;
}
const split = (
  savings: number,
  checking: number,
  reinvest_weekly: number,
  reinvest_monthly: number,
  reinvest_quarterly = 0,
): Split => ({ savings, checking, reinvest_weekly, reinvest_monthly, reinvest_quarterly });

/**
 * F-04: where quarterly dividends go until a household saves its own split: all of it back into
 * quarterly payers. It also covers every month saved before quarterly dividends existed.
 */
export const QUARTERLY_STARTING_SPLIT: Split = split(0, 0, 0, 0, 100);

/** Spec §3 step 8: the starting splits setup offers. */
export const SPLIT_PRESETS: readonly SplitPreset[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Some to savings and checking, the rest reinvested.',
    splits: {
      options: split(40, 20, 20, 20),
      weekly: split(0, 25, 75, 0),
      monthly: split(30, 20, 0, 50),
      quarterly: QUARTERLY_STARTING_SPLIT,
    },
  },
  {
    id: 'build_savings',
    label: 'Build savings',
    description: 'Sends more to long-term savings while you build a cushion.',
    splits: {
      options: split(60, 20, 10, 10),
      weekly: split(30, 30, 40, 0),
      monthly: split(50, 20, 0, 30),
      quarterly: QUARTERLY_STARTING_SPLIT,
    },
  },
  {
    id: 'reinvest_more',
    label: 'Reinvest more',
    description: 'Grows your dividend income fastest, so it covers more bills sooner.',
    splits: {
      options: split(20, 10, 35, 35),
      weekly: split(0, 10, 90, 0),
      monthly: split(10, 10, 0, 80),
      quarterly: QUARTERLY_STARTING_SPLIT,
    },
  },
];

export type ApplyFrom = 'this' | 'next';

export interface SplitHistoryRow {
  ym: YearMonth;
  upcoming: boolean;
  splits: SplitSet;
  note: string;
}

const WHOLE = 100;
const RANGE_MESSAGE = 'Enter whole percents from 0 to 100.';
const TOTAL_MESSAGE = 'The five percentages must total 100%.';

/** The split saved with the latest `effectiveYm` up to `ym`, if any. */
function savedSplit(
  settings: readonly SplitSettingItem[],
  ym: YearMonth,
  incomeType: IncomeType,
): Split | undefined {
  let latest: SplitSettingItem | undefined;
  for (const setting of settings) {
    if (setting.incomeType !== incomeType || setting.effectiveYm > ym) continue;
    if (latest === undefined || setting.effectiveYm > latest.effectiveYm) latest = setting;
  }
  return latest?.split;
}

/**
 * Spec §5.2: the split with the latest `effectiveYm` up to `ym`; undefined before the first.
 * Quarterly dividends have a starting split instead (F-04).
 */
export function splitsFor(
  settings: readonly SplitSettingItem[],
  ym: YearMonth,
  incomeType: IncomeType,
): Split | undefined {
  const saved = savedSplit(settings, ym, incomeType);
  return saved ?? (incomeType === 'quarterly' ? QUARTERLY_STARTING_SPLIT : undefined);
}

/** All the splits of month `ym`; undefined unless options, weekly and monthly have one. */
export function splitSetFor(
  settings: readonly SplitSettingItem[],
  ym: YearMonth,
): SplitSet | undefined {
  const options = savedSplit(settings, ym, 'options');
  const weekly = savedSplit(settings, ym, 'weekly');
  const monthly = savedSplit(settings, ym, 'monthly');
  if (options === undefined || weekly === undefined || monthly === undefined) return undefined;
  const quarterly = savedSplit(settings, ym, 'quarterly') ?? QUARTERLY_STARTING_SPLIT;
  return { options, weekly, monthly, quarterly };
}

export function splitTotal(value: Split): number {
  return BUCKETS.reduce((total, bucket) => total + value[bucket], 0);
}

/** "100% ✓", or how far from 100 the five percentages are. */
export function splitRemainderText(value: Split): string {
  const total = splitTotal(value);
  if (total === WHOLE) return '100% ✓';
  return total < WHOLE ? `${WHOLE - total}% left to assign` : `${total - WHOLE}% over`;
}

/** What is wrong with a split, if anything. */
export function splitError(value: Split): string | undefined {
  const whole = (pct: number) => Number.isInteger(pct) && pct >= 0 && pct <= WHOLE;
  if (!BUCKETS.every((bucket) => whole(value[bucket]))) return RANGE_MESSAGE;
  return splitTotal(value) === WHOLE ? undefined : TOTAL_MESSAGE;
}

/** "40 · 20 · 20 · 20 · 0": savings · checking · reinvest weekly, monthly and quarterly. */
export function splitNumbersText(value: Split): string {
  return BUCKETS.map((bucket) => value[bucket]).join(' · ');
}

/** Money by bucket. */
export type BucketAmounts = Record<Bucket, Cents>;

/**
 * Spec §5.4's rounding: each bucket's exact share, given in hundredths of a cent, to the cent. A
 * cent left over or short against `total` goes to the bucket with the largest share (the first,
 * when level). No bucket goes below $0: what the largest cannot give back, the next one does.
 */
export function roundShares(total: Cents, hundredths: Record<Bucket, number>): BucketAmounts {
  const amounts: BucketAmounts = {
    savings: 0,
    checking: 0,
    reinvest_weekly: 0,
    reinvest_monthly: 0,
    reinvest_quarterly: 0,
  };
  for (const bucket of BUCKETS) amounts[bucket] = proportionOf(hundredths[bucket], 1, WHOLE);
  let left = subCents(total, sumCents(BUCKETS.map((bucket) => amounts[bucket])));
  for (const bucket of [...BUCKETS].sort((a, b) => hundredths[b] - hundredths[a])) {
    const after = addCents(amounts[bucket], left);
    amounts[bucket] = after < 0 ? 0 : after;
    left = after < 0 ? after : 0;
  }
  return amounts;
}

/** One amount split by bucket. Nothing to split at $0 or less. */
export function splitAmounts(total: Cents, value: Split): BucketAmounts {
  const whole = total > 0 ? total : 0;
  return roundShares(whole, {
    savings: whole * value.savings,
    checking: whole * value.checking,
    reinvest_weekly: whole * value.reinvest_weekly,
    reinvest_monthly: whole * value.reinvest_monthly,
    reinvest_quarterly: whole * value.reinvest_quarterly,
  });
}

/** The first splits cover every tracked month so far, and this month at the latest. */
export function startingSplitsYm(firstYm: YearMonth, currentYm: YearMonth): YearMonth {
  return firstYm < currentYm ? firstYm : currentYm;
}

export function applyFromYm(currentYm: YearMonth, applyFrom: ApplyFrom): YearMonth {
  return applyFrom === 'this' ? currentYm : addMonths(currentYm, 1);
}

export function applyFromLabels(currentYm: YearMonth): Record<ApplyFrom, string> {
  return {
    this: `${monthName(currentYm)} too`,
    next: `${monthName(addMonths(currentYm, 1))} onward`,
  };
}

export function savedSplitsText(currentYm: YearMonth, applyFrom: ApplyFrom): string {
  const month = monthName(currentYm);
  if (applyFrom === 'this') return `Saved. Applies to ${month} and every month after.`;
  return `Saved. Applies from ${monthName(addMonths(currentYm, 1))}. ${month} keeps its splits.`;
}

const sameSplits = (a: SplitSet, b: SplitSet): boolean =>
  INCOME_TYPES.every((type) => splitNumbersText(a[type]) === splitNumbersText(b[type]));

function historyNote(upcoming: boolean, splits: SplitSet, previous: SplitSet | undefined): string {
  const changed = previous !== undefined && !sameSplits(splits, previous);
  if (!upcoming) return changed ? 'Splits changed' : '';
  return previous === undefined || changed
    ? 'Starts with your saved splits'
    : 'Upcoming · uses today’s splits';
}

/** Spec §6.7 "Splits by month": next month first, back to the first month that has splits. */
export function splitHistory(
  settings: readonly SplitSettingItem[],
  currentYm: YearMonth,
): SplitHistoryRow[] {
  const nextYm = addMonths(currentYm, 1);
  const history: SplitHistoryRow[] = [];
  let ym = nextYm;
  let splits = splitSetFor(settings, ym);
  while (splits !== undefined) {
    const before = addMonths(ym, -1);
    const previous = splitSetFor(settings, before);
    const upcoming = ym === nextYm;
    history.push({ ym, upcoming, splits, note: historyNote(upcoming, splits, previous) });
    ym = before;
    splits = previous;
  }
  return history;
}

const percentInput = z.number().int().min(0).max(WHOLE);
const splitInput = z
  .object({
    savings: percentInput,
    checking: percentInput,
    reinvest_weekly: percentInput,
    reinvest_monthly: percentInput,
    // A page loaded before F-04 sends four percentages: the fifth is then 0.
    reinvest_quarterly: percentInput.default(0),
  })
  .refine((value) => splitTotal(value) === WHOLE, { message: TOTAL_MESSAGE });

export const saveSplitsInput = z.object({
  applyFrom: z.enum(['this', 'next']),
  splits: z.object({
    options: splitInput,
    weekly: splitInput,
    monthly: splitInput,
    // Optional for a page loaded before F-04: the quarterly split in force is then kept.
    quarterly: splitInput.optional(),
  }),
});

export const saveStartingSplitsInput = z.object({ preset: z.enum(SPLIT_PRESET_IDS) });
