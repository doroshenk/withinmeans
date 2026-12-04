import type { BillLine } from './billsPage';
import type { MonthIncome } from './investmentIncome';
import type { Cents } from './money';
import type { SplitSet } from './splits';
import type { YearMonth } from './dates';

export type CoveredState = 'full' | 'partial' | 'not-yet';

export type CoverableBill = Pick<BillLine, 'name' | 'estimateCents' | 'actualCents' | 'kind'>;

export interface CoveredBill {
  name: string;
  amountCents: Cents;
  /** How much of the bill the money pays. */
  coveredCents: Cents;
  state: CoveredState;
}

export interface BillsCovered {
  /** The recurring bills, smallest first. */
  rows: CoveredBill[];
  fullCount: number;
  count: number;
  totalCents: Cents;
  coveredCents: Cents;
  /** The covered money as a whole-number percent of the bills, at most 100; null with no bills. */
  pct: number | null;
  /** The first bill not fully covered, and what it still needs. */
  next: { name: string; neededCents: Cents } | null;
  /** What is still needed to cover every recurring bill. */
  shortCents: Cents;
}

export interface CoveredMonth {
  ym: YearMonth;
  bills: readonly CoverableBill[];
  checkingMovedCents: Cents;
}

export function billsCovered(
  _bills: readonly CoverableBill[],
  _checkingMovedCents: Cents,
): BillsCovered {
  throw new Error('not implemented');
}

export function plannedCheckingCents(_income: MonthIncome, _splits: SplitSet | undefined): Cents {
  throw new Error('not implemented');
}

export function billsCoveredTrend(
  _year: number,
  _months: readonly CoveredMonth[],
): { ym: YearMonth; pct: number | null }[] {
  throw new Error('not implemented');
}
