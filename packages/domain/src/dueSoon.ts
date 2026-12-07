import type { BillKind } from './billsPage';
import type { YearMonth } from './dates';
import type { ForecastData } from './forecast';
import type { IncomeData } from './incomePage';
import type { Cents } from './money';

/** What "This week" works from (spec §5.13). */
export interface HouseholdWeek {
  /** Unpaid bills; `id` is null in the preview of a month not started. */
  bills: {
    id: string | null;
    name: string;
    dueDate: string;
    amountCents: Cents;
    kind: BillKind;
    autopay: boolean;
  }[];
  /** Card statements not paid yet. */
  cardPayments: {
    cardId: string;
    ym: YearMonth;
    name: string;
    dueDate: string;
    plannedCents: Cents;
    statementCents: Cents;
  }[];
  /** The cards in use, with the recent months that have a statement. */
  cards: { name: string; statementDay: number | null; enteredYms: YearMonth[] }[];
  /** Last month, while it is still open: a statement can be missing from it too. */
  openLastMonth: YearMonth | null;
  /** Paychecks not received; `id` is null in the preview of a month not started. */
  paychecks: { id: string | null; name: string; expectedDate: string; expectedCents: Cents }[];
  /** This month's investment income, for the money moves and the open option trades. */
  income: IncomeData;
  /** The bank accounts and the day each balance is as of. */
  balances: { name: string; type: 'checking' | 'savings' | 'cash'; balanceDate: string | null }[];
  /** Null when there is no forecast to warn from. */
  forecast: ForecastData | null;
}

export type DuePage = 'bills' | 'accounts' | 'investment-income';

export type DueAction =
  | { type: 'pay-bill'; id: string }
  | { type: 'pay-card'; cardId: string; ym: YearMonth; paidCents: Cents }
  | { type: 'receive'; id: string; expectedCents: Cents }
  | { type: 'open'; to: DuePage }
  | { type: 'enter-balance'; to: DuePage };

export interface DueItem {
  key: string;
  kind: 'bill' | 'card' | 'statement' | 'paycheck' | 'moves' | 'option' | 'cushion' | 'balances';
  /** The day it is about; null for something missing, which has none. */
  date: string | null;
  overdue: boolean;
  title: string;
  detail: string;
  amountCents: Cents | null;
  /** False for a heads-up, which asks nothing of the user. */
  needsYou: boolean;
  action: DueAction | null;
}

export function dueSoon(_household: HouseholdWeek, _today: string): DueItem[] {
  throw new Error('not implemented');
}

/** "Today", "Overdue", "Fri 20", or "" for something with no day. */
export function dueWhenText(_item: DueItem, _today: string): string {
  throw new Error('not implemented');
}

/** "Wed, Nov 18 – Wed, Nov 25 · 6 things need you" */
export function weekSummaryText(_items: readonly DueItem[], _today: string): string {
  throw new Error('not implemented');
}
