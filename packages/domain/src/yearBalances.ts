import type { YearMonth } from './dates';
import type { Cents } from './money';
import type { ReviewBalanceInput, YearReviewData } from './yearReview';

/** A balance as entered: for a bank account its balance, for the brokerage its cash. */
export interface BalanceEntry {
  /** "YYYY-MM-DD" */
  date: string;
  balanceCents: Cents;
  recordedAt: string;
}

export interface YearBalancesInput {
  year: number;
  /** The household's first started month; null before any. */
  firstYm: YearMonth | null;
  accounts: readonly { name: string; entries: readonly BalanceEntry[] }[];
  /** Null with no brokerage. */
  brokerage: {
    holdings: readonly { ticker: string; sharesMicro: number; priceCents: Cents }[];
    trades: readonly {
      ticker: string;
      side: 'buy' | 'sell';
      sharesMicro: number;
      totalCents: Cents;
      date: string;
      recordedAt: string;
    }[];
    cash: readonly BalanceEntry[];
    reinvestMoves: readonly { ym: YearMonth; movedCents: Cents; recordedAt: string }[];
  } | null;
  statements: readonly {
    cardId: string;
    ym: YearMonth;
    statementCents: Cents;
    paidCents: Cents | null;
  }[];
}

export function yearBalances(input: YearBalancesInput): {
  balances: ReviewBalanceInput[];
  cardsOwed: YearReviewData['cardsOwed'];
} {
  throw new Error(`not implemented ${input.year}`);
}
