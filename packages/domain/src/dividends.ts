import { z } from 'zod';
import type { HoldingPayFrequency } from './holdings';
import type { Cents } from './money';

export const DIVIDEND_INCOME_TYPES = ['weekly', 'monthly'] as const;
export type DividendIncomeType = (typeof DIVIDEND_INCOME_TYPES)[number];

/** $10,000,000 in one payment. */
export const MAX_DIVIDEND_CENTS = 1_000_000_000;

export interface DividendItem {
  id: string;
  ticker: string;
  /** "YYYY-MM-DD" */
  date: string;
  amountCents: Cents;
  incomeType: DividendIncomeType;
}

export interface WeekGridDay {
  /** "YYYY-MM-DD" */
  date: string;
  /** What is logged for the day; null when nothing is. */
  amountCents: Cents | null;
}

export function dividendIncomeType(_pays: HoldingPayFrequency): DividendIncomeType | undefined {
  throw new Error('not implemented');
}

export function weekdaysOf(_weekOf: string): string[] {
  throw new Error('not implemented');
}

export function dividendWeekGrid(
  _payments: readonly Pick<DividendItem, 'ticker' | 'date' | 'amountCents'>[],
  _ticker: string,
  _weekOf: string,
): WeekGridDay[] {
  throw new Error('not implemented');
}

export const logDividendInput = z.never();
export const saveDividendWeekInput = z.never();
export const removeDividendInput = z.never();
