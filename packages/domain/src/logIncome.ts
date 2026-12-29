import { Temporal } from 'temporal-polyfill';
import { formatShortDate, monthOfDate, shiftDays } from './dates';
import { dividendWeekGrid, weekdaysOf, type DividendItem } from './dividends';
import { defaultGridWeek, type IncomeData } from './incomePage';
import type { IncomeType } from './investmentIncome';
import { sumCents, type Cents } from './money';
import type { OptionTradeItem } from './options';
import { BUCKETS, splitAmounts, splitsFor, type Bucket, type SplitSettingItem } from './splits';

/** A day of the phone's Monday–Friday grid. */
export interface LogDay {
  /** "YYYY-MM-DD" */
  date: string;
  /** "Mon" */
  weekday: string;
  /** "Mon 16" */
  label: string;
  /** What is logged for the day; null when nothing is. */
  amountCents: Cents | null;
  /** Not arrived yet, so nothing can be logged on it. */
  future: boolean;
}

export interface SplitPreview {
  /** "How it splits · Weekly & daily split" */
  title: string;
  rows: { bucket: Bucket; label: string; amountCents: Cents }[];
}

const CHOICES = 2;
const TICKER_CHIPS = 4;

const SPLIT_TITLES: Record<IncomeType, string> = {
  options: 'Options split',
  weekly: 'Weekly & daily split',
  monthly: 'Monthly split',
  quarterly: 'Quarterly split',
};

const SHORT_BUCKETS: Record<Bucket, string> = {
  savings: 'Savings',
  checking: 'Checking',
  reinvest_weekly: 'Reinvest · weekly',
  reinvest_monthly: 'Reinvest · monthly',
  reinvest_quarterly: 'Reinvest · quarterly',
};

/** The Monday of the week the screen opens on: the page's, and never one still to come. */
export function logWeekStart(data: Pick<IncomeData, 'ym' | 'today'>): string {
  const asked = defaultGridWeek(data);
  if (asked <= data.today) return asked;
  const { dayOfWeek } = Temporal.PlainDate.from(data.today);
  return shiftDays(data.today, 1 - dayOfWeek);
}

/** Spec §6.15 (3): a daily payer's Monday–Friday, and what it has paid so far. */
export function logWeek(
  payments: readonly Pick<DividendItem, 'ticker' | 'date' | 'amountCents'>[],
  ticker: string,
  weekOf: string,
  today: string,
): { days: LogDay[]; soFarCents: Cents } {
  const days = dividendWeekGrid(payments, ticker, weekOf).map(({ date, amountCents }) => {
    const weekday = formatShortDate(date).slice(0, 3);
    const label = `${weekday} ${Temporal.PlainDate.from(date).day}`;
    return { date, weekday, label, amountCents, future: date > today };
  });
  return { days, soFarCents: sumCents(days.map((day) => day.amountCents ?? 0)) };
}

/** The latest day of the week that has arrived; the week must have started. */
export function defaultLogDay(weekOf: string, today: string): string {
  return weekdaysOf(weekOf).reduce((chosen, date) => (date <= today ? date : chosen), weekOf);
}

/** "Same as Tue": what the week's other days paid, latest first. */
export function sameAsChoices(
  days: readonly LogDay[],
  chosen: string,
): { weekday: string; amountCents: Cents }[] {
  return days
    .flatMap(({ date, weekday, amountCents }) =>
      date === chosen || amountCents === null ? [] : [{ weekday, amountCents }],
    )
    .reverse()
    .slice(0, CHOICES);
}

/** The ticker chips for an options premium: those traded lately, newest first. */
export function recentOptionTickers(trades: readonly OptionTradeItem[]): string[] {
  const newest = [...trades].sort((a, b) => b.openDate.localeCompare(a.openDate));
  return [...new Set(newest.map((trade) => trade.ticker))].slice(0, TICKER_CHIPS);
}

/**
 * Where one entry would go, by the splits of the month it counts in. A preview of this entry alone:
 * the week's moves round once over everything that came in (spec §5.4).
 */
export function logSplitPreview(entry: {
  settings: readonly SplitSettingItem[];
  /** "YYYY-MM-DD"; its month decides the split. */
  date: string;
  incomeType: IncomeType;
  amountCents: Cents;
}): SplitPreview | undefined {
  const { settings, date, incomeType, amountCents } = entry;
  const split = splitsFor(settings, monthOfDate(date), incomeType);
  if (split === undefined) return undefined;
  const amounts = splitAmounts(amountCents, split);
  return {
    title: `How it splits · ${SPLIT_TITLES[incomeType]}`,
    rows: BUCKETS.filter((bucket) => split[bucket] > 0).map((bucket) => ({
      bucket,
      label: `${SHORT_BUCKETS[bucket]} ${split[bucket]}%`,
      amountCents: amounts[bucket],
    })),
  };
}
