import {
  MAX_SHARE_PRICE_CENTS,
  MAX_SHARES_MICRO,
  shareValueCents,
  sharesText,
} from '@withinmeans/domain';
import type { Selectable } from 'kysely';
import { assertCanWrite, InvalidInput, NotFound, type HouseholdContext } from '../context.js';
import type { Database, ShareTradesTable } from '../db.js';
import { cleanTicker } from './holdings.js';
import { assertRealDate, inTransaction } from './shared.js';

export type ShareTrade = Selectable<ShareTradesTable>;

export interface NewShareTrade {
  ticker: string;
  side: 'buy' | 'sell';
  /** 'YYYY-MM-DD' */
  date: string;
  sharesMicro: number;
  priceCents: number;
  /** Also makes this the holding's current price, dated `today`. */
  updatePrice?: boolean;
  today: string;
}

export const shareTrades = {
  /** Newest first. */
  async list(db: Database, ctx: HouseholdContext): Promise<ShareTrade[]> {
    return db
      .selectFrom('share_trades')
      .selectAll()
      .where('household_id', '=', ctx.householdId)
      .orderBy('date', 'desc')
      .orderBy('created_at', 'desc')
      .orderBy('id')
      .execute();
  },

  /**
   * Spec §5.8: a buy or sell of a holding. The holding's shares (and, if asked, its price) and the
   * trade change in one transaction, so a failure leaves neither. A buy above the cash is allowed.
   */
  async record(db: Database, ctx: HouseholdContext, input: NewShareTrade): Promise<ShareTrade> {
    assertCanWrite(ctx);
    const ticker = cleanTicker(input.ticker);
    assertRealDate(input.date);
    assertRealDate(input.today);
    if (
      !Number.isSafeInteger(input.sharesMicro) ||
      input.sharesMicro < 1 ||
      input.sharesMicro > MAX_SHARES_MICRO
    ) {
      throw new InvalidInput('shares must be more than 0 and no more than 1,000,000');
    }
    if (
      !Number.isSafeInteger(input.priceCents) ||
      input.priceCents < 1 ||
      input.priceCents > MAX_SHARE_PRICE_CENTS
    ) {
      throw new InvalidInput('the price must be from $0.01 to $1,000,000 a share');
    }
    const buying = input.side === 'buy';
    return inTransaction(db, async (trx) => {
      // Locked, so two trades at once cannot both start from the same share count.
      const holding = await trx
        .selectFrom('holdings')
        .select(['id', 'shares_micro'])
        .where('household_id', '=', ctx.householdId)
        .where('ticker', '=', ticker)
        .forUpdate()
        .executeTakeFirst();
      if (holding === undefined) throw new NotFound(`${ticker} is not in your holdings.`);
      const owned = Number(holding.shares_micro);
      if (!buying && input.sharesMicro > owned) {
        throw new InvalidInput(`You only own ${sharesText(owned)} shares of ${ticker}.`);
      }
      const after = buying ? owned + input.sharesMicro : owned - input.sharesMicro;
      if (after > MAX_SHARES_MICRO) throw new InvalidInput('that is more shares than can be kept');
      await trx
        .updateTable('holdings')
        .set({
          shares_micro: after,
          ...(input.updatePrice === true && {
            price_cents: input.priceCents,
            price_updated_on: input.today,
          }),
        })
        .where('id', '=', holding.id)
        .where('household_id', '=', ctx.householdId)
        .execute();
      return trx
        .insertInto('share_trades')
        .values({
          household_id: ctx.householdId,
          date: input.date,
          ticker,
          side: input.side,
          shares_micro: input.sharesMicro,
          price_cents: input.priceCents,
          total_cents: shareValueCents(input.sharesMicro, input.priceCents),
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    });
  },
};
