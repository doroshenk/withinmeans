import {
  dividendDateError,
  dividendIncomeType,
  MAX_DIVIDEND_CENTS,
  sumCents,
  weekdaysOf,
  type DividendIncomeType,
  monthOfDate,
} from '@withinmeans/domain';
import type { Selectable, Transaction } from 'kysely';
import { assertCanWrite, InvalidInput, NotFound, type HouseholdContext } from '../context.js';
import type { Database, DB, DividendPaymentsTable, HoldingsTable } from '../db.js';
import { cleanTicker } from './holdings.js';
import { assertMonthNotClosed, assertRealDate, inTransaction } from './shared.js';

export type DividendPayment = Selectable<DividendPaymentsTable>;

export interface NewDividend {
  ticker: string;
  /** 'YYYY-MM-DD' */
  date: string;
  amountCents: number;
  /** The household's today: money that has not arrived is not logged. */
  today: string;
}

export interface DividendWeek {
  ticker: string;
  /** The week's Monday, 'YYYY-MM-DD'. */
  weekOf: string;
  /** Monday to Friday; null for a day nothing was paid. */
  amounts: readonly (number | null)[];
  today: string;
}

function assertAmount(cents: number): void {
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > MAX_DIVIDEND_CENTS) {
    throw new InvalidInput('the amount must be from $0.01 to $10,000,000');
  }
}

function assertArrived(date: string, today: string): void {
  const refused = dividendDateError(date, today);
  if (refused !== undefined) throw new InvalidInput(refused);
}

function weekdays(weekOf: string): string[] {
  assertRealDate(weekOf);
  try {
    return weekdaysOf(weekOf);
  } catch (err) {
    if (err instanceof RangeError) throw new InvalidInput(err.message);
    throw err;
  }
}

/**
 * How the household's holding of `ticker` pays. The row is locked, so that two saves of the same
 * ticker take turns instead of both adding to a day.
 */
async function payer(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  ticker: string,
): Promise<{ pays: HoldingsTable['pay_frequency']; incomeType: DividendIncomeType }> {
  const holding = await trx
    .selectFrom('holdings')
    .select('pay_frequency')
    .where('household_id', '=', ctx.householdId)
    .where('ticker', '=', ticker)
    .forUpdate()
    .executeTakeFirst();
  if (holding === undefined) throw new NotFound(`${ticker} is not in your holdings.`);
  const incomeType = dividendIncomeType(holding.pay_frequency);
  if (incomeType === undefined) throw new InvalidInput(`${ticker} is set to pay no dividends.`);
  return { pays: holding.pay_frequency, incomeType };
}

export const dividendPayments = {
  /** Newest first. */
  async list(db: Database, ctx: HouseholdContext): Promise<DividendPayment[]> {
    return db
      .selectFrom('dividend_payments')
      .selectAll()
      .where('household_id', '=', ctx.householdId)
      .orderBy('date', 'desc')
      .orderBy('created_at', 'desc')
      .orderBy('id')
      .execute();
  },

  /** A single payment. */
  async add(db: Database, ctx: HouseholdContext, input: NewDividend): Promise<DividendPayment> {
    assertCanWrite(ctx);
    const ticker = cleanTicker(input.ticker);
    assertAmount(input.amountCents);
    assertRealDate(input.date);
    assertRealDate(input.today);
    assertArrived(input.date, input.today);
    return inTransaction(db, async (trx) => {
      const { incomeType } = await payer(trx, ctx, ticker);
      await assertMonthNotClosed(trx, ctx, monthOfDate(input.date));
      return trx
        .insertInto('dividend_payments')
        .values({
          household_id: ctx.householdId,
          date: input.date,
          ticker,
          amount_cents: input.amountCents,
          income_type: incomeType,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    });
  },

  /**
   * Spec §6.6: saves a daily payer's Mon–Fri week, replacing what that ticker has on those five
   * days. A day that already adds up to what is entered is left alone, so a week running into a
   * closed month can still be saved if its closed days are not changed.
   */
  async saveWeek(db: Database, ctx: HouseholdContext, week: DividendWeek): Promise<void> {
    assertCanWrite(ctx);
    const ticker = cleanTicker(week.ticker);
    assertRealDate(week.today);
    const days = weekdays(week.weekOf);
    if (week.amounts.length !== days.length) {
      throw new InvalidInput('a week has an amount or a blank for each day, Monday to Friday');
    }
    const wanted = days.map((date, i) => ({ date, cents: week.amounts[i] ?? null }));
    for (const { date, cents } of wanted) {
      if (cents === null) continue;
      assertAmount(cents);
      assertArrived(date, week.today);
    }
    await inTransaction(db, async (trx) => {
      const { pays, incomeType } = await payer(trx, ctx, ticker);
      if (pays !== 'daily') throw new InvalidInput(`${ticker} does not pay daily.`);
      const logged = await trx
        .selectFrom('dividend_payments')
        .select(['id', 'date', 'amount_cents'])
        .where('household_id', '=', ctx.householdId)
        .where('ticker', '=', ticker)
        .where('date', 'in', days)
        .execute();
      for (const { date, cents } of wanted) {
        const there = logged.filter((p) => p.date === date);
        const total = there.length > 0 ? sumCents(there.map((p) => Number(p.amount_cents))) : null;
        if (total === cents) continue;
        await assertMonthNotClosed(trx, ctx, monthOfDate(date));
        if (there.length > 0) {
          await trx
            .deleteFrom('dividend_payments')
            .where('household_id', '=', ctx.householdId)
            .where(
              'id',
              'in',
              there.map((p) => p.id),
            )
            .execute();
        }
        if (cents !== null) {
          await trx
            .insertInto('dividend_payments')
            .values({
              household_id: ctx.householdId,
              date,
              ticker,
              amount_cents: cents,
              income_type: incomeType,
            })
            .execute();
        }
      }
    });
  },

  async remove(db: Database, ctx: HouseholdContext, id: string): Promise<void> {
    assertCanWrite(ctx);
    await inTransaction(db, async (trx) => {
      const payment = await trx
        .selectFrom('dividend_payments')
        .select('date')
        .where('household_id', '=', ctx.householdId)
        .where('id', '=', id)
        .executeTakeFirst();
      if (payment === undefined) throw new NotFound('Payment not found');
      await assertMonthNotClosed(trx, ctx, monthOfDate(payment.date));
      await trx
        .deleteFrom('dividend_payments')
        .where('household_id', '=', ctx.householdId)
        .where('id', '=', id)
        .execute();
    });
  },
};
