import {
  MAX_OPTION_CENTS,
  MAX_OPTION_CONTRACTS,
  MAX_SHARE_PRICE_CENTS,
  OPTION_KINDS,
  optionActionError,
  optionTermsError,
  type OptionAction,
  type OptionTradeItem,
  monthOfDate,
} from '@withinmeans/domain';
import type { Selectable, Transaction } from 'kysely';
import {
  assertCanWrite,
  Conflict,
  InvalidInput,
  NotFound,
  type HouseholdContext,
} from '../context.js';
import type { Database, DB, OptionTradesTable } from '../db.js';
import { cleanTicker } from './holdings.js';
import { assertMonthNotClosed, assertRealDate, inTransaction } from './shared.js';

export type OptionTrade = Selectable<OptionTradesTable>;

/** A row as the domain's rules read it. */
export const optionTradeItem = (row: OptionTrade): OptionTradeItem => ({
  id: row.id,
  ticker: row.ticker,
  kind: row.kind,
  strikeCents: Number(row.strike_cents),
  expiration: row.expiration,
  contracts: row.contracts,
  openDate: row.open_date,
  premiumCents: Number(row.premium_cents),
  status: row.status,
  closeDate: row.close_date,
  closeCostCents: row.close_cost_cents === null ? null : Number(row.close_cost_cents),
  rolledFromId: row.rolled_from_id,
});

export interface NewOptionTrade {
  ticker: string;
  kind: OptionTrade['kind'];
  strikeCents: number;
  /** 'YYYY-MM-DD' */
  expiration: string;
  contracts: number;
  /** 'YYYY-MM-DD' */
  openDate: string;
  premiumCents: number;
}

export interface OptionClose {
  /** 'YYYY-MM-DD' */
  date: string;
  costCents: number;
}

/** Buying one trade back and opening the next, on one day. */
export interface OptionRoll extends OptionClose {
  strikeCents: number;
  expiration: string;
  contracts: number;
  premiumCents: number;
}

/** Whole cents from `min` up to the most a trade keeps. */
function assertAmount(cents: number, min: 0 | 1, what: string): void {
  if (!Number.isSafeInteger(cents) || cents < min || cents > MAX_OPTION_CENTS) {
    throw new InvalidInput(`the ${what} must be from $0.0${min} to $10,000,000`);
  }
}

/** The values of a new open trade, checked. */
function newTrade(ctx: HouseholdContext, input: NewOptionTrade) {
  const ticker = cleanTicker(input.ticker);
  if (!OPTION_KINDS.includes(input.kind)) throw new InvalidInput('pick put or call');
  const { strikeCents, contracts, openDate, expiration } = input;
  if (
    !Number.isSafeInteger(strikeCents) ||
    strikeCents < 1 ||
    strikeCents > MAX_SHARE_PRICE_CENTS
  ) {
    throw new InvalidInput('the strike must be from $0.01 to $1,000,000');
  }
  if (!Number.isSafeInteger(contracts) || contracts < 1 || contracts > MAX_OPTION_CONTRACTS) {
    throw new InvalidInput('contracts must be a whole number from 1 to 10,000');
  }
  assertAmount(input.premiumCents, 1, 'premium');
  assertRealDate(openDate);
  assertRealDate(expiration);
  const terms = optionTermsError({ openDate, expiration });
  if (terms !== undefined) throw new InvalidInput(terms);
  return {
    household_id: ctx.householdId,
    ticker,
    kind: input.kind,
    strike_cents: strikeCents,
    expiration,
    contracts,
    open_date: openDate,
    premium_cents: input.premiumCents,
  };
}

/** The trade, locked, so that two changes at once cannot both start from the same state. */
async function lockTrade(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  id: string,
): Promise<OptionTrade> {
  const trade = await trx
    .selectFrom('option_trades')
    .selectAll()
    .where('household_id', '=', ctx.householdId)
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (trade === undefined) throw new NotFound('Trade not found');
  return trade;
}

interface Outcome {
  status: 'expired' | 'closed' | 'rolled' | 'assigned';
  /** The day it happened; an expiry is dated the trade's expiration. */
  date: (trade: OptionTrade) => string;
  costCents?: number;
  action: OptionAction;
}

/** Closes an open trade out, inside the caller's transaction. */
async function closeOut(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  id: string,
  outcome: Outcome,
): Promise<OptionTrade> {
  const trade = await lockTrade(trx, ctx, id);
  const refused = optionActionError(
    { status: trade.status, openDate: trade.open_date, expiration: trade.expiration },
    outcome.action,
  );
  if (refused !== undefined) throw new InvalidInput(refused);
  const date = outcome.date(trade);
  await assertMonthNotClosed(trx, ctx, monthOfDate(date));
  return trx
    .updateTable('option_trades')
    .set({ status: outcome.status, close_date: date, close_cost_cents: outcome.costCents ?? null })
    .where('household_id', '=', ctx.householdId)
    .where('id', '=', id)
    .returningAll()
    .executeTakeFirstOrThrow();
}

const closedOn = (status: 'closed' | 'rolled', { date, costCents }: OptionClose): Outcome => {
  assertRealDate(date);
  assertAmount(costCents, 0, 'cost to close');
  return { status, date: () => date, costCents, action: { action: status, date } };
};

export const optionTrades = {
  /** Newest open date first. */
  async list(db: Database, ctx: HouseholdContext): Promise<OptionTrade[]> {
    return db
      .selectFrom('option_trades')
      .selectAll()
      .where('household_id', '=', ctx.householdId)
      .orderBy('open_date', 'desc')
      .orderBy('created_at', 'desc')
      .orderBy('id')
      .execute();
  },

  async create(db: Database, ctx: HouseholdContext, input: NewOptionTrade): Promise<OptionTrade> {
    assertCanWrite(ctx);
    const values = newTrade(ctx, input);
    return inTransaction(db, async (trx) => {
      await assertMonthNotClosed(trx, ctx, monthOfDate(values.open_date));
      return trx
        .insertInto('option_trades')
        .values(values)
        .returningAll()
        .executeTakeFirstOrThrow();
    });
  },

  /** Spec §5.3: it expired, so nothing was paid. Allowed from the expiration day (`today`). */
  async expire(db: Database, ctx: HouseholdContext, id: string, today: string): Promise<void> {
    assertCanWrite(ctx);
    assertRealDate(today);
    await inTransaction(db, (trx) =>
      closeOut(trx, ctx, id, {
        status: 'expired',
        date: (trade) => trade.expiration,
        action: { action: 'expired', today },
      }),
    );
  },

  /** Bought back: the cost comes off the options income of its date's week. */
  async close(db: Database, ctx: HouseholdContext, id: string, close: OptionClose): Promise<void> {
    assertCanWrite(ctx);
    const outcome = closedOn('closed', close);
    await inTransaction(db, (trx) => closeOut(trx, ctx, id, outcome));
  },

  /** Buys the trade back and opens the one that replaces it, together. Returns the new trade. */
  async roll(
    db: Database,
    ctx: HouseholdContext,
    id: string,
    roll: OptionRoll,
  ): Promise<OptionTrade> {
    assertCanWrite(ctx);
    const outcome = closedOn('rolled', roll);
    return inTransaction(db, async (trx) => {
      const old = await closeOut(trx, ctx, id, outcome);
      const values = newTrade(ctx, {
        ticker: old.ticker,
        kind: old.kind,
        strikeCents: roll.strikeCents,
        expiration: roll.expiration,
        contracts: roll.contracts,
        openDate: roll.date,
        premiumCents: roll.premiumCents,
      });
      return trx
        .insertInto('option_trades')
        .values({ ...values, rolled_from_id: id })
        .returningAll()
        .executeTakeFirstOrThrow();
    });
  },

  /** Spec §5.3: records the date only. Holdings and brokerage cash are the user's to record. */
  async assign(
    db: Database,
    ctx: HouseholdContext,
    id: string,
    { date }: { date: string },
  ): Promise<OptionTrade> {
    assertCanWrite(ctx);
    assertRealDate(date);
    return inTransaction(db, (trx) =>
      closeOut(trx, ctx, id, {
        status: 'assigned',
        date: () => date,
        action: { action: 'assigned', date },
      }),
    );
  },

  /**
   * Deletes a trade entered by mistake. Removing the new trade of a roll undoes the roll: the old
   * one is open again. A rolled trade can only go after the trade that replaced it.
   */
  async remove(db: Database, ctx: HouseholdContext, id: string): Promise<void> {
    assertCanWrite(ctx);
    await inTransaction(db, async (trx) => {
      const trade = await lockTrade(trx, ctx, id);
      const replacement = await trx
        .selectFrom('option_trades')
        .select('id')
        .where('household_id', '=', ctx.householdId)
        .where('rolled_from_id', '=', id)
        .executeTakeFirst();
      if (replacement !== undefined) {
        throw new Conflict('Remove the trade it was rolled into first.');
      }
      await assertMonthNotClosed(trx, ctx, monthOfDate(trade.open_date));
      if (trade.close_date !== null) {
        await assertMonthNotClosed(trx, ctx, monthOfDate(trade.close_date));
      }
      if (trade.rolled_from_id !== null) {
        // Its roll was dated the day this trade opened, so that month was checked just above.
        await trx
          .updateTable('option_trades')
          .set({ status: 'open', close_date: null, close_cost_cents: null })
          .where('household_id', '=', ctx.householdId)
          .where('id', '=', trade.rolled_from_id)
          .execute();
      }
      await trx
        .deleteFrom('option_trades')
        .where('household_id', '=', ctx.householdId)
        .where('id', '=', id)
        .execute();
    });
  },
};
