import type { CoverableBill } from './billsCovered';
import type { CardMonth, CashflowStatus } from './cashflow';
import type { YearMonth } from './dates';
import type { DividendItem } from './dividends';
import type { IncomeByType, IncomeType } from './investmentIncome';
import type { RecurringBillTemplate } from './monthBills';
import type { Cents } from './money';
import type { OptionTradeItem } from './options';
import type { PayScheduleTemplate, PaycheckAmounts } from './paychecks';
import type { Bucket, SplitSettingItem } from './splits';

/** Spec §5.12 and §11: a future month is projected from the averages of this many months. */
export const PROJECTION_MONTHS = 3;

export type ReviewBill = CoverableBill & { categoryId: string };

/** One month of a year as stored. */
export interface ReviewMonthInput {
  ym: YearMonth;
  status: 'open' | 'closed' | 'not-started';
  bills: ReviewBill[];
  paychecks: PaycheckAmounts[];
  otherIncome: { amountCents: Cents }[];
  cards: CardMonth[];
  /** Investment income actually moved to checking. */
  checkingMovedCents: Cents;
}

/** One account at the start and end of the year; null where no balance is known. */
export interface ReviewBalanceInput {
  name: string;
  startCents: Cents | null;
  endCents: Cents | null;
}

export interface YearReviewData {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  year: number;
  /** The year's twelve months, January first. */
  months: ReviewMonthInput[];
  /** The year before's, to compare with; none started when there is no prior year. */
  previousMonths: ReviewMonthInput[];
  trades: OptionTradeItem[];
  payments: DividendItem[];
  settings: SplitSettingItem[];
  categories: { id: string; name: string; colorIndex: number }[];
  recurring: RecurringBillTemplate[];
  schedules: PayScheduleTemplate[];
  balances: ReviewBalanceInput[];
  /** Unpaid card balances at the start and end of the year; null with no cards. */
  cardsOwed: { startCents: Cents; endCents: Cents } | null;
}

/** A difference from the year before. */
export interface Change {
  cents: Cents;
  /** Whole-number percent of the earlier figure; null when it was not above zero. */
  pct: number | null;
}

export interface Compared {
  cents: Cents;
  /** Null with no prior year. */
  change: Change | null;
}

export interface ReviewMonthRow {
  ym: YearMonth;
  name: string;
  projected: boolean;
  moneyInCents: Cents;
  moneyOutCents: Cents;
  keptCents: Cents;
  spentPct: number | null;
  status: CashflowStatus;
  note: string | null;
}

export interface CoveredAt {
  ym: YearMonth;
  name: string;
  pct: number | null;
  fullCount: number;
  count: number;
}

export interface CategoryLine {
  /** A category id, "one-time" or "cards". */
  key: string;
  name: string;
  /** Null for the one-time and card lines. */
  colorIndex: number | null;
  cents: Cents;
  sharePct: number | null;
  /** This line against the largest, for its bar. */
  barPct: number;
  change: Change | null;
}

export interface YearReview {
  year: number;
  /** True for the year still running. */
  preview: boolean;
  previewText: string | null;
  /** True when no month of the year has started. */
  empty: boolean;
  /** The months that count: started ones, then projected ones. */
  months: ReviewMonthRow[];
  verdict: {
    /** Months that were not "Over". */
    withinCount: number;
    monthCount: number;
    headline: string;
    text: string;
    keptCents: Cents;
    keptPct: number | null;
  };
  totals: {
    moneyIn: Compared;
    moneyOut: Compared;
    investment: Compared;
    kept: Compared;
    paychecksAndOtherCents: Cents;
    movedCents: Cents;
    movedPct: number | null;
    monthlyOutCents: Cents;
    monthlyKeptCents: Cents;
  };
  highlights: {
    best: { ym: YearMonth; name: string; keptCents: Cents } | null;
    toughest: {
      label: 'Toughest month' | 'Tightest month';
      ym: YearMonth;
      name: string;
      keptCents: Cents;
      note: string | null;
    } | null;
    investment: {
      growthPct: number | null;
      cents: Cents;
      previousCents: Cents | null;
      coversPct: number | null;
    };
    category: { name: string; increaseCents: Cents } | null;
  };
  investment: {
    totalCents: Cents;
    byType: { type: IncomeType; cents: Cents; change: Change | null }[];
    byBucket: { bucket: Bucket; cents: Cents; pct: number | null }[];
  };
  covered: {
    movedCents: Cents;
    first: CoveredAt | null;
    latest: CoveredAt | null;
    trend: { ym: YearMonth; pct: number | null; projected: boolean }[];
  };
  spending: { totalCents: Cents; rows: CategoryLine[] };
  balances: {
    rows: (ReviewBalanceInput & { changeCents: Cents | null })[];
    owed: { startCents: Cents; endCents: Cents; lessCents: Cents } | null;
    /** Over the accounts with both balances, less what is owed. */
    overall: { startCents: Cents; endCents: Cents; changeCents: Cents };
  };
  nextYear: {
    nextBill: { name: string; neededCents: Cents } | null;
    overEstimate: string[];
    oneTime: { totalCents: Cents; monthlyCents: Cents };
  };
}

export function yearReview(_data: YearReviewData): YearReview {
  throw new Error('not implemented');
}

/**
 * Spec §5.12 "Your balances": what the brokerage held before `date`, valued at today's prices: the
 * shares owned now with the trades from that date on undone, plus the cash then.
 */
export function brokerageValueBefore(_input: {
  holdings: readonly { ticker: string; sharesMicro: number; priceCents: Cents }[];
  trades: readonly {
    ticker: string;
    side: 'buy' | 'sell';
    sharesMicro: number;
    date: string;
  }[];
  date: string;
  cashCents: Cents;
}): Cents {
  throw new Error('not implemented');
}
