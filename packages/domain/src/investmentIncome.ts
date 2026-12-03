import type { Week, YearMonth } from './dates';
import type { DividendItem } from './dividends';
import type { Cents } from './money';
import type { OptionTradeItem } from './options';

export const INCOME_TYPES = ['options', 'weekly', 'monthly'] as const;
export type IncomeType = (typeof INCOME_TYPES)[number];

export type IncomeByType = Record<IncomeType, Cents>;

export interface WeekIncome {
  /** What came in, as shown: options are net of buy-backs and can be negative. */
  shown: IncomeByType;
  totalCents: Cents;
  /** What the week's new money moves are split from; never negative. */
  movable: IncomeByType;
}

export interface MonthIncome {
  weeks: Record<Week, WeekIncome>;
  /** The sum of the weeks as shown. */
  totals: IncomeByType;
  totalCents: Cents;
}

export function movableIncome(_shown: IncomeByType): IncomeByType {
  throw new Error('not implemented');
}

export function investmentIncome(
  _ym: YearMonth,
  _sources: {
    trades: readonly OptionTradeItem[];
    dividends: readonly Pick<DividendItem, 'date' | 'amountCents' | 'incomeType'>[];
  },
): MonthIncome {
  throw new Error('not implemented');
}
