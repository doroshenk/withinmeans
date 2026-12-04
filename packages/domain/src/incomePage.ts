import { z } from 'zod';
import type { Week, YearMonth } from './dates';
import type { DividendItem } from './dividends';
import type { HoldingItem } from './holdings';
import type { IncomeByType, MonthIncome } from './investmentIncome';
import type { Cents } from './money';
import type { MoneyMoveItem, MonthMoves, WeekMoves } from './moneyMoves';
import type { OptionTradeItem } from './options';
import type { ReinvestHolding } from './reinvest';
import type { Bucket, BucketAmounts, Split, SplitSet, SplitSettingItem } from './splits';

export type IncomeMonthStatus = 'open' | 'closed' | 'not-started';

/** What the Investment income page and the sidebar card work from. */
export interface IncomeData {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  /** The month shown. */
  ym: YearMonth;
  status: IncomeMonthStatus;
  /** Every trade and payment: the month before is compared against too. */
  trades: OptionTradeItem[];
  payments: DividendItem[];
  holdings: HoldingItem[];
  settings: SplitSettingItem[];
  carryIn: BucketAmounts;
  /** The month's checked-off moves. */
  moves: MoneyMoveItem[];
}

export interface IncomeMonth {
  income: MonthIncome;
  /** Undefined before the household's first splits; there are no moves without them. */
  splits: SplitSet | undefined;
  moves: MonthMoves | undefined;
  /** The week it is now, when the month shown is this month. */
  currentWeek: Week | null;
}

export type MoveWeekState = 'nothing' | 'to-do' | 'done' | 'upcoming';

export interface MoveWeekCard {
  week: Week;
  /** "Nov 15 – 21" */
  range: string;
  isCurrent: boolean;
  startsOpen: boolean;
  state: MoveWeekState;
  /** The week's investment income as shown. */
  shown: IncomeByType;
  incomeCents: Cents;
  /** "3 weekly/daily payments · CONY paid" */
  activity: string;
  moves: WeekMoves;
}

export interface MoveSuggestion {
  text: string;
  /** Whether "Use" has anything to record. */
  canUse: boolean;
}

export type MovesCard =
  | {
      kind: 'ready';
      week: Week;
      range: string;
      doneCount: number;
      /** What is still to move this week. */
      readyCents: Cents;
    }
  | { kind: 'no-splits' }
  | { kind: 'not-started'; month: string }
  | { kind: 'nothing' };

export interface OptionTradeRow {
  trade: OptionTradeItem;
  statusLabel: string;
  /** What was kept: the premium, less any buy-back. */
  keptCents: Cents;
  caption: string;
  closedOut: boolean;
}

export interface OptionsMonth {
  collectedCents: Cents;
  paidCents: Cents;
  netCents: Cents;
  openCount: number;
  rows: OptionTradeRow[];
}

export interface TickerPayments {
  holding: HoldingItem;
  totalCents: Cents;
  /** The month's payments, newest first. */
  payments: DividendItem[];
}

const todo = (): never => {
  throw new Error('not implemented');
};

export const weekRangeText: (ym: YearMonth, week: Week) => string = todo;
export const incomeMonth: (data: IncomeData) => IncomeMonth = todo;
export const moveWeekCards: (data: IncomeData) => MoveWeekCard[] = todo;
export const weeksDoneText: (cards: readonly MoveWeekCard[]) => string = todo;
export const moveSuggestion: (
  bucket: Bucket,
  availableCents: Cents,
  holdings: readonly ReinvestHolding[],
) => MoveSuggestion = todo;
export const movesCard: (data: IncomeData) => MovesCard = todo;
export const splitCaption: (split: Split) => string = todo;
export const monthChangeText: (data: IncomeData) => string | null = todo;
export const optionsMonth: (data: IncomeData) => OptionsMonth = todo;
export const buyBackPreviewText: (input: {
  premiumCents: Cents;
  costCents: Cents;
  date: string;
  today: string;
}) => string = todo;
export const tickerPayments: (data: IncomeData, type: 'weekly' | 'monthly') => TickerPayments[] =
  todo;
export const paidThisMonthText: (tickers: readonly TickerPayments[]) => string = todo;
export const defaultGridWeek: (data: Pick<IncomeData, 'ym' | 'today'>) => string = todo;

export const incomePageInput = z.object({
  ym: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
});
