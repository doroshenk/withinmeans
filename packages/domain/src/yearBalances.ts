import { carriedCents } from './creditCards';
import type { YearMonth } from './dates';
import { brokerageCashCents } from './holdings';
import { sumCents, type Cents } from './money';
import { brokerageValueBefore, type ReviewBalanceInput, type YearReviewData } from './yearReview';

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

/** The entry that stood at the end of `date`: the latest dated, then the latest saved. */
function standing(entries: readonly BalanceEntry[], date: string): BalanceEntry | null {
  const [found] = entries
    .filter((e) => e.date <= date)
    .sort((a, b) => b.date.localeCompare(a.date) || b.recordedAt.localeCompare(a.recordedAt));
  return found ?? null;
}

/**
 * The brokerage at the start or end of the year: the shares held before `before` at today's prices,
 * and the cash from the snapshot, trades and reinvest moves up to then.
 */
function brokerageAt(
  brokerage: NonNullable<YearBalancesInput['brokerage']>,
  before: string,
  snapshotBy: string,
): Cents {
  const trades = brokerage.trades.filter((t) => t.date < before);
  return brokerageValueBefore({
    holdings: brokerage.holdings,
    trades: brokerage.trades,
    date: before,
    cashCents: brokerageCashCents({
      snapshot: standing(brokerage.cash, snapshotBy),
      trades,
      // A move has a month rather than a day.
      reinvestMoves: brokerage.reinvestMoves.filter((m) => m.ym < before.slice(0, 7)),
    }),
  });
}

/**
 * Spec §5.12: card debt is what was left unpaid, at both ends: on last December's statements for
 * January 1, and on each card's latest one for the end.
 */
function owedOf(input: YearBalancesInput): YearReviewData['cardsOwed'] {
  const before = `${input.year - 1}-12`;
  const known = input.statements
    .filter((s) => s.ym >= before && s.ym <= `${input.year}-12`)
    .sort((a, b) => a.ym.localeCompare(b.ym));
  if (known.length === 0) return null;
  const december = known.filter((s) => s.ym === before);
  const latest = new Map(known.map((s) => [s.cardId, s]));
  return {
    startCents: december.length === 0 ? null : sumCents(december.map(carriedCents)),
    endCents: sumCents([...latest.values()].map(carriedCents)),
  };
}

/**
 * Spec §5.12 "Your balances": each account on January 1 and December 31 (for the year still
 * running, as it stands), the brokerage, and the card debt.
 */
export function yearBalances(input: YearBalancesInput): {
  balances: ReviewBalanceInput[];
  cardsOwed: YearReviewData['cardsOwed'];
} {
  const { year, firstYm, brokerage } = input;
  const january = `${year}-01-01`;
  const december = `${year}-12-31`;
  const banks = input.accounts.map(({ name, entries }) => ({
    name,
    startCents: standing(entries, january)?.balanceCents ?? null,
    endCents: standing(entries, december)?.balanceCents ?? null,
  }));
  // Holdings alone don't say when they were first held, so the household's months do.
  const heldBy = (ym: YearMonth) => firstYm !== null && firstYm <= ym;
  const invested =
    brokerage === null
      ? []
      : [
          {
            name: 'Brokerage',
            startCents: heldBy(`${year}-01`) ? brokerageAt(brokerage, january, january) : null,
            endCents: heldBy(`${year}-12`)
              ? brokerageAt(brokerage, `${year + 1}-01-01`, december)
              : null,
          },
        ];
  return { balances: [...banks, ...invested], cardsOwed: owedOf(input) };
}
