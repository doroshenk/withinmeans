import { z } from 'zod';
import type { YearMonth } from './dates';
import type { BillsCovered, CoverableBill } from './billsCovered';
import type { CardMonth } from './cashflow';
import type { DividendItem } from './dividends';
import type { IncomeByType } from './investmentIncome';
import type { Cents } from './money';
import type { MonthChanges, YearTotals } from './yearTotals';
import type { OptionTradeItem } from './options';
import type { PaycheckAmounts } from './paychecks';
import type { Bucket, BucketAmounts, SplitSettingItem } from './splits';

/** Spec �6.1: the year to show; this year when none is given. */
export const dashboardPageInput = z.object({
  year: z.number().int().min(2000).max(2100).optional(),
});

export type DashboardMonthStatus = 'open' | 'closed' | 'not-started';

/** One month of the year, as the dashboard works from it. */
export interface DashboardMonth {
  ym: YearMonth;
  status: DashboardMonthStatus;
  bills: CoverableBill[];
  paychecks: PaycheckAmounts[];
  otherIncome: { amountCents: Cents }[];
  cards: CardMonth[];
  /** Investment income actually moved to checking. */
  checkingMovedCents: Cents;
}

/** Spec §6.1: everything the Dashboard works from, for one year. */
export interface DashboardData {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  year: number;
  /** The year's twelve months, January first. */
  months: DashboardMonth[];
  /** Every trade and payment: investment income is worked out per month. */
  trades: OptionTradeItem[];
  payments: DividendItem[];
  settings: SplitSettingItem[];
}

export interface MonthChip {
  ym: YearMonth;
  /** "Jan" */
  label: string;
  /** "+$1.0k", "−$0.9k", or "Upcoming" for a month not started. */
  caption: string;
  tint: 'tight' | 'over' | null;
  disabled: boolean;
}

export interface ChartBar {
  ym: YearMonth;
  label: string;
  moneyInCents: Cents;
  moneyOutCents: Cents;
  /** The text equivalent: "Nov: money in $7,389.43, money out $5,639.57". */
  text: string;
}

export interface TypeMonth {
  ym: YearMonth;
  label: string;
  income: IncomeByType;
}

export interface BucketShare {
  bucket: Bucket;
  cents: Cents;
  /** Whole-number percent of the year's total; null when there is none. */
  pct: number | null;
}

export interface DashboardYear {
  /** True when no month of the year has started. */
  empty: boolean;
  totals: YearTotals;
  chips: MonthChip[];
  bars: ChartBar[];
  /** The chart's text equivalent, one line per started month. */
  chartText: string;
  /** The month the view opens on; null in an empty year. */
  defaultYm: YearMonth | null;
  typeMonths: TypeMonth[];
  typeTotals: IncomeByType;
  buckets: BucketShare[];
  coverageTrend: { ym: YearMonth; label: string; pct: number | null }[];
}

export interface DashboardMonthView {
  ym: YearMonth;
  name: string;
  status: DashboardMonthStatus;
  paychecksAndOtherCents: Cents;
  movedCents: Cents;
  investmentCents: Cents;
  moneyInCents: Cents;
  moneyOutCents: Cents;
  netCents: Cents;
  spentPct: number | null;
  savingsRatePct: number | null;
  statusLabel: string | null;
  changes: MonthChanges | null;
  /** "↑ $475.43 vs Oct" */
  moneyInChangeText: string | null;
  moneyOutChangeText: string | null;
  netChangeText: string | null;
  covered: BillsCovered | null;
  byType: IncomeByType;
  byBucket: BucketAmounts;
  /** The checking share of the month's investment income, as a projection. */
  plannedCheckingCents: Cents;
}

export function dashboardYear(_data: DashboardData): DashboardYear {
  throw new Error('not implemented');
}

export function dashboardMonth(_data: DashboardData, _ym: YearMonth): DashboardMonthView {
  throw new Error('not implemented');
}
