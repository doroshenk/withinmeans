import { z } from 'zod';
import type { Week } from './dates';
import { INCOME_TYPES, type IncomeByType, type MonthIncome } from './investmentIncome';
import { addCents, assertCents, formatMoney, subCents, sumCents, type Cents } from './money';
import { REINVEST_BUCKETS } from './reinvest';
import { BUCKETS, roundShares, type Bucket, type BucketAmounts, type SplitSet } from './splits';

/** A move that has been checked off. A bucket and week without one is not done. */
export interface MoneyMoveItem {
  week: Week;
  bucket: Bucket;
  movedCents: Cents;
}

const WEEKS = [1, 2, 3, 4, 5] as const;

export interface MoveAmounts {
  carryInCents: Cents;
  newCents: Cents;
  availableCents: Cents;
  movedCents: Cents;
  carryOutCents: Cents;
}

export interface BucketMove extends MoveAmounts {
  done: boolean;
}

export interface WeekMoves {
  buckets: Record<Bucket, BucketMove>;
  /** The week card's total row. */
  totals: MoveAmounts;
  doneCount: number;
}

export interface MonthMoves {
  weeks: Record<Week, WeekMoves>;
  carryIn: BucketAmounts;
  carryInCents: Cents;
  /** The last week's carry-out: what goes into the next month. */
  carryOut: BucketAmounts;
  carryOutCents: Cents;
  movedCents: Cents;
}

/**
 * Spec §5.4: what one week's income adds to each bucket. `income` is what the week's moves are
 * split from (§5.3), not the shown figure. Each bucket is rounded once, over all income types.
 */
export function newMoney(income: IncomeByType, splits: SplitSet): BucketAmounts {
  const hundredths = (bucket: Bucket) =>
    INCOME_TYPES.reduce((total, type) => total + income[type] * splits[type][bucket], 0);
  return roundShares(sumCents(INCOME_TYPES.map((type) => income[type])), {
    savings: hundredths('savings'),
    checking: hundredths('checking'),
    reinvest_weekly: hundredths('reinvest_weekly'),
    reinvest_monthly: hundredths('reinvest_monthly'),
    reinvest_quarterly: hundredths('reinvest_quarterly'),
  });
}

const byBucket = <T>(value: (bucket: Bucket) => T): Record<Bucket, T> => ({
  savings: value('savings'),
  checking: value('checking'),
  reinvest_weekly: value('reinvest_weekly'),
  reinvest_monthly: value('reinvest_monthly'),
  reinvest_quarterly: value('reinvest_quarterly'),
});

function weekMoves(
  carryIn: BucketAmounts,
  added: BucketAmounts,
  moves: readonly MoneyMoveItem[],
): WeekMoves {
  const buckets = byBucket((bucket): BucketMove => {
    const move = moves.find((m) => m.bucket === bucket);
    const availableCents = addCents(carryIn[bucket], added[bucket]);
    const movedCents = move?.movedCents ?? 0;
    return {
      carryInCents: carryIn[bucket],
      newCents: added[bucket],
      availableCents,
      movedCents,
      carryOutCents: subCents(availableCents, movedCents),
      done: move !== undefined,
    };
  });
  const rows = BUCKETS.map((bucket) => buckets[bucket]);
  const total = (key: keyof MoveAmounts) => sumCents(rows.map((row) => row[key]));
  return {
    buckets,
    totals: {
      carryInCents: total('carryInCents'),
      newCents: total('newCents'),
      availableCents: total('availableCents'),
      movedCents: total('movedCents'),
      carryOutCents: total('carryOutCents'),
    },
    doneCount: rows.filter((row) => row.done).length,
  };
}

/**
 * Spec §5.4: a month's money moves, week by week, with what is left carried forward. A move that
 * is now more than what is available (income removed after it was checked off) carries the
 * difference as a negative amount, which the next money makes up.
 */
export function moneyMoves(sources: {
  income: MonthIncome;
  splits: SplitSet;
  /** The month's carry-in, from last month's last week's carry-out. */
  carryIn: BucketAmounts;
  /** The month's checked-off moves, at most one for each week and bucket. */
  moves: readonly MoneyMoveItem[];
}): MonthMoves {
  const { income, splits, carryIn, moves } = sources;
  let carried = carryIn;
  const next = (n: Week): WeekMoves => {
    const result = weekMoves(
      carried,
      newMoney(income.weeks[n].movable, splits),
      moves.filter((move) => move.week === n),
    );
    carried = byBucket((bucket) => result.buckets[bucket].carryOutCents);
    return result;
  };
  // In order: each week starts from what the one before it left.
  // In a four-week month the fifth is empty, and only passes the money on.
  const weeks = { 1: next(1), 2: next(2), 3: next(3), 4: next(4), 5: next(5) };
  return {
    weeks,
    carryIn,
    carryInCents: weeks[1].totals.carryInCents,
    carryOut: carried,
    carryOutCents: weeks[5].totals.carryOutCents,
    movedCents: sumCents(Object.values(weeks).map((w) => w.totals.movedCents)),
  };
}

/** Spec §5.6: what was actually moved to checking, which is what counts as money in. */
export function checkingMoved(moves: readonly MoneyMoveItem[]): Cents {
  return sumCents(moves.filter((m) => m.bucket === 'checking').map((m) => m.movedCents));
}

/** Spec §5.4: checking off a move records everything available, unless another amount is given. */
export function defaultMoveCents(availableCents: Cents): Cents {
  assertCents(availableCents, 'available');
  return availableCents > 0 ? availableCents : 0;
}

/** What is wrong with a moved amount, if anything: less than available is fine, more is not. */
export function moveError(movedCents: Cents, availableCents: Cents): string | undefined {
  assertCents(movedCents, 'moved');
  const most = defaultMoveCents(availableCents);
  if (movedCents < 0) return 'Enter an amount of $0.00 or more.';
  if (movedCents > most) return `Only ${formatMoney(most)} is available to move.`;
  return undefined;
}

/**
 * Why a move can't be recorded for a week, if it can't. Beyond what is available there (spec
 * §5.4), what is moved comes out of every later week, so it can't take what a later checked-off
 * move already used. Keeping or lowering a recorded amount takes nothing from them.
 */
export function moveRefusal(
  month: MonthMoves,
  week: Week,
  bucket: Bucket,
  movedCents: Cents,
): string | undefined {
  const row = month.weeks[week].buckets[bucket];
  const error = moveError(movedCents, row.availableCents);
  if (error !== undefined) return error;
  // The later checked-off week with the least left over.
  const [tightest] = WEEKS.filter((n) => n > week)
    .map((n) => ({ week: n, ...month.weeks[n].buckets[bucket] }))
    .filter((later) => later.done)
    .sort((a, b) => a.carryOutCents - b.carryOutCents);
  if (tightest === undefined) return undefined;
  const mostCents = addCents(row.movedCents, defaultMoveCents(tightest.carryOutCents));
  if (movedCents <= mostCents) return undefined;
  return `Week ${tightest.week} already moved some of this money. Uncheck it first, or enter ${formatMoney(mostCents)} or less.`;
}

const week = z.literal(WEEKS);

/** One move: a month, a week of it and a bucket. */
export const moveKeyInput = z.object({
  ym: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  week,
  bucket: z.enum(BUCKETS),
});
/** Without an amount, everything available is moved. */
export const checkOffMoveInput = moveKeyInput.extend({
  movedCents: z.number().int().min(0).optional(),
});
export const applyMoveSuggestionInput = moveKeyInput.extend({
  bucket: z.enum(REINVEST_BUCKETS),
});
