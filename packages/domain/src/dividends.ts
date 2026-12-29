import { Temporal } from 'temporal-polyfill';
import { z } from 'zod';
import { tickerInput, type HoldingPayFrequency } from './holdings';
import { sumCents, type Cents } from './money';

export const DIVIDEND_INCOME_TYPES = ['weekly', 'monthly', 'quarterly'] as const;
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

const MONDAY = 1;
const WEEK_DAYS = 5;
const MONDAY_MESSAGE = 'A week starts on a Monday.';

const INCOME_TYPE_OF: Record<HoldingPayFrequency, DividendIncomeType | undefined> = {
  daily: 'weekly',
  weekly: 'weekly',
  monthly: 'monthly',
  quarterly: 'quarterly',
  none: undefined,
};

/** Spec §5.3: how a holding pays decides how its payments count; daily payers count as weekly. */
export function dividendIncomeType(pays: HoldingPayFrequency): DividendIncomeType | undefined {
  return INCOME_TYPE_OF[pays];
}

/** Spec §6.6: the days of the grid, Monday to Friday, of the week starting `weekOf`. */
export function weekdaysOf(weekOf: string): string[] {
  const monday = Temporal.PlainDate.from(weekOf);
  if (monday.dayOfWeek !== MONDAY) throw new RangeError(MONDAY_MESSAGE);
  return Array.from({ length: WEEK_DAYS }, (_, days) => monday.add({ days }).toString());
}

/** Spec §5.3: only money that has arrived is logged. Dates are "YYYY-MM-DD". */
export function dividendDateError(date: string, today: string): string | undefined {
  return date > today ? 'That day hasn’t come yet.' : undefined;
}

/** What the grid shows for a ticker: what is logged on each day of the week. */
export function dividendWeekGrid(
  payments: readonly Pick<DividendItem, 'ticker' | 'date' | 'amountCents'>[],
  ticker: string,
  weekOf: string,
): WeekGridDay[] {
  return weekdaysOf(weekOf).map((date) => {
    const paid = payments.filter((p) => p.ticker === ticker && p.date === date);
    return { date, amountCents: paid.length > 0 ? sumCents(paid.map((p) => p.amountCents)) : null };
  });
}

const amountInput = z.number().int().min(1).max(MAX_DIVIDEND_CENTS);

const isMonday = (date: string) =>
  z.iso.date().safeParse(date).success && Temporal.PlainDate.from(date).dayOfWeek === MONDAY;

export const logDividendInput = z.object({
  ticker: tickerInput,
  date: z.iso.date(),
  amountCents: amountInput,
});

/** Monday to Friday; null for a day left blank. */
export const saveDividendWeekInput = z.object({
  ticker: tickerInput,
  weekOf: z.string().refine(isMonday, { message: MONDAY_MESSAGE }),
  amounts: z.array(amountInput.nullable()).length(WEEK_DAYS),
});

export const removeDividendInput = z.object({ id: z.uuid() });
