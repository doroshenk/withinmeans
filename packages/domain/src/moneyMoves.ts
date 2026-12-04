import type { IncomeByType, MonthIncome } from './investmentIncome';
import type { Week } from './dates';
import type { Cents } from './money';
import type { Bucket, SplitSet } from './splits';

export type BucketAmounts = Record<Bucket, Cents>;

/** A move that has been checked off. A bucket and week without one is not done. */
export interface MoneyMoveItem {
  week: Week;
  bucket: Bucket;
  movedCents: Cents;
}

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
  /** Week 4's carry-out: what goes into the next month. */
  carryOut: BucketAmounts;
  carryOutCents: Cents;
  movedCents: Cents;
}

/** Spec §5.4: what one week's income adds to each bucket. */
export function newMoney(_income: IncomeByType, _splits: SplitSet): BucketAmounts {
  throw new Error('not implemented');
}

/** Spec §5.4: a month's money moves, week by week, with what is left carried forward. */
export function moneyMoves(_sources: {
  income: MonthIncome;
  splits: SplitSet;
  carryIn: BucketAmounts;
  moves: readonly MoneyMoveItem[];
}): MonthMoves {
  throw new Error('not implemented');
}

/** What checking off a move records when no other amount is given. */
export function defaultMoveCents(_availableCents: Cents): Cents {
  throw new Error('not implemented');
}

/** What is wrong with a moved amount, if anything. */
export function moveError(_movedCents: Cents, _availableCents: Cents): string | undefined {
  throw new Error('not implemented');
}
