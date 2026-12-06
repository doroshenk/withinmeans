import type { YearMonth } from './dates';
import type { CashflowStatus, MonthCashflow } from './cashflow';
import type { Cents } from './money';

/** One month of the year: its records and its investment income. */
export interface YearMonthInput {
  ym: YearMonth;
  /** False for a month that has not been opened; it stays out of every total. */
  started: boolean;
  cashflow: MonthCashflow;
  /** The month's whole investment income, moved or not. */
  investmentCents: Cents;
}

export interface YearRow {
  ym: YearMonth;
  name: string;
  started: boolean;
  /** Paychecks and one-time income. */
  paychecksAndOtherCents: Cents;
  movedCents: Cents;
  moneyInCents: Cents;
  moneyOutCents: Cents;
  netCents: Cents;
  spentPct: number | null;
  status: CashflowStatus | null;
}

export interface YearTotals {
  rows: YearRow[];
  moneyInCents: Cents;
  moneyOutCents: Cents;
  keptCents: Cents;
  spentPct: number | null;
  savingsRatePct: number | null;
  investmentCents: Cents;
  investmentMovedCents: Cents;
  investmentMovedPct: number | null;
  /** Percent change from the first started month's investment income to the latest; null if none. */
  investmentGrowthPct: number | null;
  overMonths: string[];
  tightMonths: string[];
  verdict: string;
}

export interface MonthChanges {
  moneyInCents: Cents;
  moneyOutCents: Cents;
  netCents: Cents;
}

export function yearTotals(_months: readonly YearMonthInput[]): YearTotals {
  throw new Error('not implemented');
}

export function monthChanges(_previous: YearRow, _current: YearRow): MonthChanges | null {
  throw new Error('not implemented');
}

export function netChipText(_netCents: Cents): string {
  throw new Error('not implemented');
}
