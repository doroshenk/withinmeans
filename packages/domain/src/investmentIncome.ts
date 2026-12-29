import { Temporal } from 'temporal-polyfill';
import { monthOf, week, type Week, type YearMonth } from './dates';
import type { DividendItem } from './dividends';
import { proportionOf, subCents, sumCents, type Cents } from './money';
import { optionsIncomeByWeek, type OptionTradeItem } from './options';

export const INCOME_TYPES = ['options', 'weekly', 'monthly', 'quarterly'] as const;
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

/**
 * Spec §5.3: what a week's new moves are split from. Options never go below $0 there. What was
 * paid out beyond the week's premiums comes out of its weekly, monthly and quarterly dividends,
 * each giving up its share; anything the dividends cannot cover is dropped. Weekly and quarterly
 * round halves up and monthly gives the rest, so a week with no quarterly income is as before
 * F-04. Quarterly never takes more than weekly left, so monthly never gives below $0.
 */
export function movableIncome(shown: IncomeByType): IncomeByType {
  const { options, weekly, monthly, quarterly } = shown;
  if (options >= 0) return { options, weekly, monthly, quarterly };
  const shortfall = subCents(0, options);
  const dividends = sumCents([weekly, monthly, quarterly]);
  if (shortfall >= dividends) return { options: 0, weekly: 0, monthly: 0, quarterly: 0 };
  const fromWeekly = proportionOf(shortfall, weekly, dividends);
  const afterWeekly = subCents(shortfall, fromWeekly);
  const quarterlyShare = proportionOf(shortfall, quarterly, dividends);
  const fromQuarterly = quarterlyShare < afterWeekly ? quarterlyShare : afterWeekly;
  return {
    options: 0,
    weekly: subCents(weekly, fromWeekly),
    monthly: subCents(monthly, subCents(afterWeekly, fromQuarterly)),
    quarterly: subCents(quarterly, fromQuarterly),
  };
}

const total = (income: IncomeByType): Cents => sumCents(INCOME_TYPES.map((type) => income[type]));

/** Spec §5.3: the investment income of month `ym`, by week and type. */
export function investmentIncome(
  ym: YearMonth,
  sources: {
    trades: readonly OptionTradeItem[];
    dividends: readonly Pick<DividendItem, 'date' | 'amountCents' | 'incomeType'>[];
  },
): MonthIncome {
  const options = optionsIncomeByWeek(sources.trades, ym);
  const dividends = sources.dividends.map((payment) => {
    const day = Temporal.PlainDate.from(payment.date);
    return { ...payment, ym: monthOf(day), week: week(day) };
  });
  const weekIncome = (n: Week): WeekIncome => {
    const paid = (type: DividendItem['incomeType']) =>
      sumCents(
        dividends
          .filter((p) => p.ym === ym && p.week === n && p.incomeType === type)
          .map((p) => p.amountCents),
      );
    const shown = {
      options: options[n],
      weekly: paid('weekly'),
      monthly: paid('monthly'),
      quarterly: paid('quarterly'),
    };
    return { shown, totalCents: total(shown), movable: movableIncome(shown) };
  };
  // A month with four weeks has nothing in its fifth.
  const weeks = {
    1: weekIncome(1),
    2: weekIncome(2),
    3: weekIncome(3),
    4: weekIncome(4),
    5: weekIncome(5),
  };
  const monthTotal = (type: IncomeType) => sumCents(Object.values(weeks).map((w) => w.shown[type]));
  const totals = {
    options: monthTotal('options'),
    weekly: monthTotal('weekly'),
    monthly: monthTotal('monthly'),
    quarterly: monthTotal('quarterly'),
  };
  return { weeks, totals, totalCents: total(totals) };
}
