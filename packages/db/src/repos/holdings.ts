import {
  HOLDING_PAY_FREQUENCIES,
  MAX_SHARE_PRICE_CENTS,
  MAX_SHARES_MICRO,
  normalizeTicker,
  tickerError,
} from '@withinmeans/domain';
import type { Selectable } from 'kysely';
import { assertCanWrite, InvalidInput, type HouseholdContext } from '../context.js';
import type { Database, HoldingsTable } from '../db.js';
import { assertRealDate, mustHaveChanged, orConflict } from './shared.js';

export type Holding = Selectable<HoldingsTable>;

export interface NewHolding {
  ticker: string;
  payFrequency: Holding['pay_frequency'];
  sharesMicro: number;
  priceCents: number;
  /** 'YYYY-MM-DD': the date a price entered now is dated. */
  today: string;
}

export interface HoldingChange {
  sharesMicro?: number;
  priceCents?: number;
}

/** Whole millionths of a share, within what is kept. */
export function assertShares(sharesMicro: number): void {
  if (!Number.isSafeInteger(sharesMicro) || sharesMicro < 0 || sharesMicro > MAX_SHARES_MICRO) {
    throw new InvalidInput('shares must be from 0 to 1,000,000, to 6 decimals');
  }
}

/** Whole cents a share, within what is kept. */
export function assertSharePrice(priceCents: number): void {
  if (!Number.isSafeInteger(priceCents) || priceCents < 0 || priceCents > MAX_SHARE_PRICE_CENTS) {
    throw new InvalidInput('the price must be from $0 to $1,000,000 a share');
  }
}

/** The ticker as stored: upper case, 1 to 6 letters. */
export function cleanTicker(ticker: string): string {
  const stored = normalizeTicker(ticker);
  if (stored === undefined) throw new InvalidInput(tickerError(ticker) ?? 'invalid ticker');
  return stored;
}

/** A price is dated the day it was typed in; a price of $0 means none was entered. */
const datedAt = (priceCents: number, today: string): string | null =>
  priceCents > 0 ? today : null;

export const holdings = {
  /** By ticker. */
  async list(db: Database, ctx: HouseholdContext): Promise<Holding[]> {
    return db
      .selectFrom('holdings')
      .selectAll()
      .where('household_id', '=', ctx.householdId)
      .orderBy('ticker')
      .execute();
  },

  async add(db: Database, ctx: HouseholdContext, input: NewHolding): Promise<Holding> {
    assertCanWrite(ctx);
    const ticker = cleanTicker(input.ticker);
    assertShares(input.sharesMicro);
    assertSharePrice(input.priceCents);
    assertRealDate(input.today);
    if (!HOLDING_PAY_FREQUENCIES.includes(input.payFrequency)) {
      throw new InvalidInput('pays must be daily, weekly, monthly, quarterly or none');
    }
    return orConflict(
      () =>
        db
          .insertInto('holdings')
          .values({
            household_id: ctx.householdId,
            ticker,
            pay_frequency: input.payFrequency,
            shares_micro: input.sharesMicro,
            price_cents: input.priceCents,
            price_updated_on: datedAt(input.priceCents, input.today),
          })
          .returningAll()
          .executeTakeFirstOrThrow(),
      `${ticker} is already in your holdings.`,
    );
  },

  /** Fixes a share count or a price directly. A new price is dated `today`. */
  async update(
    db: Database,
    ctx: HouseholdContext,
    id: string,
    change: HoldingChange,
    today: string,
  ): Promise<void> {
    assertCanWrite(ctx);
    const { sharesMicro, priceCents } = change;
    if (sharesMicro === undefined && priceCents === undefined) {
      throw new InvalidInput('change the shares or the price');
    }
    if (sharesMicro !== undefined) assertShares(sharesMicro);
    if (priceCents !== undefined) {
      assertSharePrice(priceCents);
      assertRealDate(today);
    }
    const result = await db
      .updateTable('holdings')
      .set({
        ...(sharesMicro !== undefined && { shares_micro: sharesMicro }),
        ...(priceCents !== undefined && {
          price_cents: priceCents,
          price_updated_on: datedAt(priceCents, today),
        }),
      })
      .where('id', '=', id)
      .where('household_id', '=', ctx.householdId)
      .executeTakeFirst();
    mustHaveChanged(result.numUpdatedRows, 'Holding');
  },

  /** Its past trades stay: they are what the brokerage cash was made of. */
  async remove(db: Database, ctx: HouseholdContext, id: string): Promise<void> {
    assertCanWrite(ctx);
    const result = await db
      .deleteFrom('holdings')
      .where('id', '=', id)
      .where('household_id', '=', ctx.householdId)
      .executeTakeFirst();
    mustHaveChanged(result.numDeletedRows, 'Holding');
  },
};
