import { z } from 'zod';
import type { MonthToStart } from './startMonth';
import {
  billsCovered,
  billsCoveredTrend,
  plannedCheckingCents,
  type BillsCovered,
  type CoverableBill,
} from './billsCovered';
import {
  CASHFLOW_STATUS_LABELS,
  statusOfPct,
  type CardMonth,
  type CashflowStatus,
} from './cashflow';
import { addMonths, type YearMonth, monthOfDate } from './dates';
import type { DividendItem } from './dividends';
import { monthName } from './firstMonth';
import { investmentIncome, type IncomeByType, type MonthIncome } from './investmentIncome';
import { formatMoney, percentOf, subCents, sumCents, type Cents } from './money';
import { newMoney } from './moneyMoves';
import type { OptionTradeItem } from './options';
import type { PaycheckAmounts } from './paychecks';
import {
  BUCKETS,
  splitSetFor,
  type Bucket,
  type BucketAmounts,
  type SplitSettingItem,
} from './splits';
import {
  monthChanges,
  netChipText,
  yearTotals,
  type MonthChanges,
  type YearTotals,
} from './yearTotals';

/** Spec §6.1: the year to show; this year when none is given. */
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
  /** The month ready to be wrapped up, for the banner; null when there is none to offer. */
  toStart: MonthToStart | null;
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
  /** False for a month not started: it is drawn empty and cannot be selected. */
  started: boolean;
  moneyInCents: Cents;
  moneyOutCents: Cents;
  /** The text equivalent: "Nov: money in $7,389.43, money out $5,639.57". */
  text: string;
}

export interface TypeMonth {
  ym: YearMonth;
  label: string;
  income: IncomeByType;
  /** The text equivalent: "Nov: options $960.00, weekly $278.73, monthly $674.45". */
  text: string;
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
  /** The verdict banner's title; null in an empty year. */
  headline: string | null;
  /** How the year as a whole is going; null in an empty year or with nothing in. */
  status: CashflowStatus | null;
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

const NO_TYPES: IncomeByType = { options: 0, weekly: 0, monthly: 0, quarterly: 0 };
const NO_BUCKETS: BucketAmounts = {
  savings: 0,
  checking: 0,
  reinvest_weekly: 0,
  reinvest_monthly: 0,
  reinvest_quarterly: 0,
};

const shortName = (ym: YearMonth): string => monthName(ym).slice(0, 3);

const isStarted = (month: DashboardMonth): boolean => month.status !== 'not-started';

function incomeOf(data: DashboardData, month: DashboardMonth): MonthIncome {
  return investmentIncome(month.ym, { trades: data.trades, dividends: data.payments });
}

/** Spec §5.4: what a month's investment income sent to each bucket, by the splits saved for it. */
function bucketsOf(data: DashboardData, month: DashboardMonth, income: MonthIncome): BucketAmounts {
  const splits = splitSetFor(data.settings, month.ym);
  if (!isStarted(month) || splits === undefined) return NO_BUCKETS;
  const weeks = Object.values(income.weeks).map((week) => newMoney(week.movable, splits));
  const total = (bucket: Bucket) => sumCents(weeks.map((added) => added[bucket]));
  return {
    savings: total('savings'),
    checking: total('checking'),
    reinvest_weekly: total('reinvest_weekly'),
    reinvest_monthly: total('reinvest_monthly'),
    reinvest_quarterly: total('reinvest_quarterly'),
  };
}

function totalsOf(data: DashboardData): YearTotals {
  return yearTotals(
    data.months.map((month) => ({
      ym: month.ym,
      started: isStarted(month),
      cashflow: {
        paychecks: month.paychecks,
        otherIncome: month.otherIncome,
        bills: month.bills,
        cards: month.cards,
        checkingMovedCents: month.checkingMovedCents,
      },
      investmentCents: isStarted(month) ? incomeOf(data, month).totalCents : 0,
    })),
  );
}

/** The month the view opens on: this month in this year, else the last month started. */
function openingMonth(data: DashboardData, totals: YearTotals): YearMonth | null {
  const started = totals.rows.filter((row) => row.started).map((row) => row.ym);
  const thisMonth = monthOfDate(data.today);
  if (started.includes(thisMonth)) return thisMonth;
  return started[started.length - 1] ?? null;
}

function typeText(label: string, income: IncomeByType): string {
  const { options, weekly, monthly, quarterly } = income;
  return `${label}: options ${formatMoney(options)}, weekly ${formatMoney(weekly)}, monthly ${formatMoney(monthly)}, quarterly ${formatMoney(quarterly)}`;
}

/** Spec §6.1: the year's tiles, chips, charts and table. */
const HEADLINES: Record<CashflowStatus, string> = {
  within: 'You’re living within your means this year.',
  tight: 'This year is running tight.',
  over: 'You’re spending more than comes in this year.',
};

export function dashboardYear(data: DashboardData): DashboardYear {
  const totals = totalsOf(data);
  const yearStatus = totals.spentPct === null ? null : statusOfPct(totals.spentPct);
  const bars = totals.rows.map((row): ChartBar => ({
    ym: row.ym,
    label: shortName(row.ym),
    started: row.started,
    moneyInCents: row.moneyInCents,
    moneyOutCents: row.moneyOutCents,
    text: row.started
      ? `${shortName(row.ym)}: money in ${formatMoney(row.moneyInCents)}, money out ${formatMoney(row.moneyOutCents)}`
      : `${shortName(row.ym)}: not started`,
  }));
  const incomes = data.months.map((month) => ({ month, income: incomeOf(data, month) }));
  const typeMonths = incomes.map(({ month, income }): TypeMonth => {
    const label = shortName(month.ym);
    const shown = isStarted(month) ? income.totals : NO_TYPES;
    return {
      ym: month.ym,
      label,
      income: shown,
      text: isStarted(month) ? typeText(label, shown) : `${label}: not started`,
    };
  });
  const bucketMonths = incomes.map(({ month, income }) => bucketsOf(data, month, income));
  const bucketCents = (bucket: Bucket) => sumCents(bucketMonths.map((added) => added[bucket]));
  const allCents = sumCents(BUCKETS.map(bucketCents));
  const started = data.months.filter(isStarted);
  return {
    empty: started.length === 0,
    headline: yearStatus === null ? null : HEADLINES[yearStatus],
    status: yearStatus,
    totals,
    chips: totals.rows.map((row): MonthChip => ({
      ym: row.ym,
      label: shortName(row.ym),
      caption: row.started ? netChipText(row.netCents) : 'Upcoming',
      tint: row.status === 'tight' || row.status === 'over' ? row.status : null,
      disabled: !row.started,
    })),
    bars,
    chartText: bars.map((bar) => bar.text).join('\n'),
    defaultYm: openingMonth(data, totals),
    typeMonths,
    typeTotals: {
      options: sumCents(typeMonths.map((m) => m.income.options)),
      weekly: sumCents(typeMonths.map((m) => m.income.weekly)),
      monthly: sumCents(typeMonths.map((m) => m.income.monthly)),
      quarterly: sumCents(typeMonths.map((m) => m.income.quarterly)),
    },
    buckets: BUCKETS.map((bucket): BucketShare => ({
      bucket,
      cents: bucketCents(bucket),
      pct: allCents > 0 ? percentOf(bucketCents(bucket), allCents) : null,
    })),
    coverageTrend: billsCoveredTrend(
      data.year,
      started.map((month) => ({
        ym: month.ym,
        bills: month.bills,
        checkingMovedCents: month.checkingMovedCents,
      })),
    ).map(({ ym, pct }) => ({ ym, label: monthName(ym).charAt(0), pct })),
  };
}

/** "↑ $475.43 vs Oct", "↓ $70.43 vs Oct", or "Same as Oct". */
function changeText(changeCents: Cents, before: YearMonth): string {
  if (changeCents === 0) return `Same as ${shortName(before)}`;
  const size = formatMoney(changeCents < 0 ? subCents(0, changeCents) : changeCents);
  return `${changeCents > 0 ? '↑' : '↓'} ${size} vs ${shortName(before)}`;
}

/** Spec §6.1: one month's cards: money in, money out, net, investments and the changes. */
export function dashboardMonth(data: DashboardData, ym: YearMonth): DashboardMonthView {
  const rows = totalsOf(data).rows;
  const index = rows.findIndex((r) => r.ym === ym);
  const row = rows[index];
  const month = data.months[index];
  if (row === undefined || month === undefined) throw new RangeError(`${ym} is not in the year`);
  const live = isStarted(month);
  const income = incomeOf(data, month);
  const earlier = rows[index - 1];
  const changes = earlier === undefined ? null : monthChanges(earlier, row);
  const beforeYm = addMonths(ym, -1);
  const net = row.netCents;
  const rate =
    row.moneyInCents > 0 ? percentOf(net < 0 ? subCents(0, net) : net, row.moneyInCents) : null;
  return {
    ym,
    name: row.name,
    status: month.status,
    paychecksAndOtherCents: row.paychecksAndOtherCents,
    movedCents: row.movedCents,
    investmentCents: live ? income.totalCents : 0,
    moneyInCents: row.moneyInCents,
    moneyOutCents: row.moneyOutCents,
    netCents: net,
    spentPct: row.spentPct,
    savingsRatePct: rate === null ? null : net < 0 ? -rate : rate,
    statusLabel: row.status === null ? null : CASHFLOW_STATUS_LABELS[row.status],
    changes,
    moneyInChangeText: changes === null ? null : changeText(changes.moneyInCents, beforeYm),
    moneyOutChangeText: changes === null ? null : changeText(changes.moneyOutCents, beforeYm),
    netChangeText: changes === null ? null : changeText(changes.netCents, beforeYm),
    covered: live ? billsCovered(month.bills, month.checkingMovedCents) : null,
    byType: live ? income.totals : NO_TYPES,
    byBucket: bucketsOf(data, month, income),
    plannedCheckingCents: live ? plannedCheckingCents(income, splitSetFor(data.settings, ym)) : 0,
  };
}

/** Spec §6.15: the phone Home's card on one month. */
export interface PhoneVerdict {
  /** "November so far" */
  label: string;
  headline: string;
  /** How full the spent bar is, 0 to 100; null for a month not started, which shows no figures. */
  barPct: number | null;
}

const PHONE_STATUS_WORDS: Record<CashflowStatus, string> = {
  within: 'On track',
  tight: 'Tight',
  over: 'Over',
};

export function phoneVerdict(month: DashboardMonthView): PhoneVerdict {
  const { name, spentPct } = month;
  if (month.status === 'not-started') {
    return { label: name, headline: `${name} isn’t started yet`, barPct: null };
  }
  const label = `${name} so far`;
  if (spentPct === null) {
    return month.moneyOutCents > 0
      ? { label, headline: 'Over — money is going out and none has come in', barPct: 100 }
      : { label, headline: 'Nothing has come in yet', barPct: 0 };
  }
  const words = PHONE_STATUS_WORDS[statusOfPct(spentPct)];
  return {
    label,
    headline: `${words} — ${spentPct}% of your spending money is spent`,
    barPct: Math.min(spentPct, 100),
  };
}
