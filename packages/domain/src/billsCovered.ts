import { billAmountCents, type BillLine } from './billsPage';
import { INCOME_TYPES, type MonthIncome } from './investmentIncome';
import { percentOf, proportionOf, subCents, sumCents, type Cents } from './money';
import type { SplitSet } from './splits';
import { addMonths, type YearMonth } from './dates';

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

/**
 * Spec §5.7: how far the money moved to checking goes through the month's recurring bills, smallest
 * first (equal amounts by name). One-time bills don't count.
 */
export function billsCovered(
  bills: readonly CoverableBill[],
  checkingMovedCents: Cents,
): BillsCovered {
  const smallestFirst = bills
    .filter((bill) => bill.kind === 'recurring')
    .map((bill) => ({ name: bill.name, amountCents: billAmountCents(bill) }))
    .sort((a, b) => a.amountCents - b.amountCents || a.name.localeCompare(b.name));
  let runningCents = 0;
  const rows = smallestFirst.map(({ name, amountCents }): CoveredBill => {
    const leftCents = subCents(checkingMovedCents, runningCents);
    runningCents = sumCents([runningCents, amountCents]);
    if (runningCents <= checkingMovedCents) {
      return { name, amountCents, coveredCents: amountCents, state: 'full' };
    }
    return leftCents > 0
      ? { name, amountCents, coveredCents: leftCents, state: 'partial' }
      : { name, amountCents, coveredCents: 0, state: 'not-yet' };
  });
  const totalCents = runningCents;
  const first = rows.find((row) => row.state !== 'full');
  const share = totalCents > 0 ? percentOf(checkingMovedCents, totalCents) : null;
  return {
    rows,
    fullCount: rows.filter((row) => row.state === 'full').length,
    count: rows.length,
    totalCents,
    coveredCents: checkingMovedCents,
    pct: share !== null && share > 100 ? 100 : share,
    next:
      first === undefined
        ? null
        : { name: first.name, neededCents: subCents(first.amountCents, first.coveredCents) },
    shortCents: totalCents > checkingMovedCents ? subCents(totalCents, checkingMovedCents) : 0,
  };
}

/**
 * Spec §5.7: what the splits would send to checking from the month's investment income. A projection
 * only; it is never money in. It is worked out from what the weeks' moves are split from (§5.3) and
 * rounded once, halves up. Nothing before the first splits.
 */
export function plannedCheckingCents(income: MonthIncome, splits: SplitSet | undefined): Cents {
  if (splits === undefined) return 0;
  const hundredths = Object.values(income.weeks).flatMap((week) =>
    INCOME_TYPES.map((type) => week.movable[type] * splits[type].checking),
  );
  return proportionOf(sumCents(hundredths), 1, 100);
}

/**
 * Spec §5.7: the percent of the recurring bills covered in each month of a year; null for a month
 * with no recurring bills.
 */
export function billsCoveredTrend(
  year: number,
  months: readonly CoveredMonth[],
): { ym: YearMonth; pct: number | null }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const ym = addMonths(`${year}-01`, i);
    const month = months.find((m) => m.ym === ym);
    return {
      ym,
      pct: month === undefined ? null : billsCovered(month.bills, month.checkingMovedCents).pct,
    };
  });
}
