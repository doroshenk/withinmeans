import {
  addMonths,
  applyMoveSuggestionInput,
  defaultMoveCents,
  investmentIncome,
  moneyMoves as movesOfMonth,
  moveKeyInput,
  moveRefusal,
  reinvestSuggestion,
  BUCKETS,
  SPLIT_PRESETS,
  splitSetFor,
  suggestionText,
  type Bucket,
  type BucketAmounts,
  type MonthMoves,
  type ReinvestBucket,
  type Week,
  monthStart,
  monthEnd,
  weeksIn,
} from '@withinmeans/domain';
import type { Selectable, Transaction } from 'kysely';
import {
  assertCanWrite,
  Conflict,
  InvalidInput,
  NotFound,
  type HouseholdContext,
} from '../context.js';
import type { Database, DB, MoneyMovesTable } from '../db.js';
import { optionTradeItem } from './optionTrades.js';
import { assertCents, inTransaction } from './shared.js';
import { splitSettingItem } from './splitSettings.js';

export type MoneyMove = Selectable<MoneyMovesTable>;

export interface MoveKey {
  /** 'YYYY-MM' */
  ym: string;
  week: Week;
  bucket: Bucket;
}

export interface CheckOff extends MoveKey {
  /** Less than what is available; everything available when left out. */
  movedCents?: number;
  /** When it was checked off. */
  at: Date;
}

export interface SuggestionMove extends MoveKey {
  bucket: ReinvestBucket;
  at: Date;
}

function assertKey(key: MoveKey): void {
  if (!moveKeyInput.safeParse(key).success || !weeksIn(key.ym).includes(key.week)) {
    throw new InvalidInput('pick a month, one of its weeks and a bucket');
  }
}

/**
 * The month must be started (its carry-in is written then) and not closed. Its row is locked, so
 * that two moves, or a move and a change to the month's income, take turns instead of both
 * spending the same money.
 */
async function lockOpenMonth(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  ym: string,
): Promise<void> {
  const month = await trx
    .selectFrom('months')
    .select('status')
    .where('household_id', '=', ctx.householdId)
    .where('ym', '=', ym)
    .forUpdate()
    .executeTakeFirst();
  if (month === undefined) throw new NotFound('Start that month first.');
  if (month.status === 'closed') throw new Conflict('That month is closed');
}

/** Spec §5.4: the month's money moves as they stand, worked out by the domain rules. */
async function readMonth(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  ym: string,
  /** 'carry': with no splits nothing can be moved, so the carry-in only passes through. */
  noSplits: 'refuse' | 'carry' = 'refuse',
): Promise<MonthMoves> {
  const h = ctx.householdId;
  // One at a time: a transaction has a single connection.
  const settings = await trx
    .selectFrom('split_settings')
    .selectAll()
    .where('household_id', '=', h)
    .execute();
  const splits = splitSetFor(settings.map(splitSettingItem), ym);
  if (splits === undefined && noSplits === 'refuse') throw new Conflict('Set your splits first.');
  // All of them: a trade counts in the month it was opened and the month it was bought back.
  const trades = await trx
    .selectFrom('option_trades')
    .selectAll()
    .where('household_id', '=', h)
    .execute();
  const dividends = await trx
    .selectFrom('dividend_payments')
    .select(['date', 'amount_cents', 'income_type'])
    .where('household_id', '=', h)
    .where('date', '>=', monthStart(ym))
    .where('date', '<=', monthEnd(ym))
    .execute();
  const carried = await trx
    .selectFrom('carry_ins')
    .select(['bucket', 'amount_cents'])
    .where('household_id', '=', h)
    .where('ym', '=', ym)
    .execute();
  const moves = await trx
    .selectFrom('money_moves')
    .select(['week', 'bucket', 'moved_cents'])
    .where('household_id', '=', h)
    .where('ym', '=', ym)
    .execute();
  const carriedInto = (bucket: Bucket) =>
    Number(carried.find((c) => c.bucket === bucket)?.amount_cents ?? 0);
  const carryIn: BucketAmounts = {
    savings: carriedInto('savings'),
    checking: carriedInto('checking'),
    reinvest_weekly: carriedInto('reinvest_weekly'),
    reinvest_monthly: carriedInto('reinvest_monthly'),
    reinvest_quarterly: carriedInto('reinvest_quarterly'),
  };
  return movesOfMonth({
    income: investmentIncome(ym, {
      trades: splits === undefined ? [] : trades.map(optionTradeItem),
      dividends:
        splits === undefined
          ? []
          : dividends.map((p) => ({
              date: p.date,
              amountCents: Number(p.amount_cents),
              incomeType: p.income_type,
            })),
    }),
    // Any set will do when there is no income to split.
    splits: splits ?? (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits,
    carryIn,
    moves: moves.map((m) => ({
      week: m.week as Week,
      bucket: m.bucket,
      movedCents: Number(m.moved_cents),
    })),
  });
}

/**
 * Spec §5.4, §5.11: writes what the month before `ym` carries out of its last week as `ym`'s
 * carry-ins, replacing any there. A household's first month has none. Runs inside the caller's
 * transaction.
 */
export async function writeCarryIns(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  ym: string,
): Promise<void> {
  assertCanWrite(ctx);
  const from = addMonths(ym, -1);
  const before = await trx
    .selectFrom('months')
    .select('ym')
    .where('household_id', '=', ctx.householdId)
    .where('ym', '=', from)
    .forUpdate()
    .executeTakeFirst();
  if (before === undefined) return;
  const { carryOut } = await readMonth(trx, ctx, from, 'carry');
  await trx
    .deleteFrom('carry_ins')
    .where('household_id', '=', ctx.householdId)
    .where('ym', '=', ym)
    .execute();
  await trx
    .insertInto('carry_ins')
    .values(
      BUCKETS.map((bucket) => ({
        household_id: ctx.householdId,
        ym,
        bucket,
        amount_cents: carryOut[bucket],
      })),
    )
    .execute();
}

/**
 * Checks off a move for the amount `amount` picks from the month as it stands, all in one
 * transaction. A move already checked off takes the new amount and keeps when it was done.
 */
async function record(
  db: Database,
  ctx: HouseholdContext,
  key: MoveKey,
  at: Date,
  amount: (trx: Transaction<DB>, month: MonthMoves) => Promise<number> | number,
): Promise<MoneyMove> {
  const { ym, week, bucket } = key;
  return inTransaction(db, async (trx) => {
    await lockOpenMonth(trx, ctx, ym);
    const month = await readMonth(trx, ctx, ym);
    const movedCents = await amount(trx, month);
    const refused = moveRefusal(month, week, bucket, movedCents);
    if (refused !== undefined) throw new InvalidInput(refused);
    return trx
      .insertInto('money_moves')
      .values({
        household_id: ctx.householdId,
        ym,
        week,
        bucket,
        moved_cents: movedCents,
        done_at: at,
      })
      .onConflict((oc) =>
        oc
          .columns(['household_id', 'ym', 'week', 'bucket'])
          .doUpdateSet({ moved_cents: movedCents }),
      )
      .returningAll()
      .executeTakeFirstOrThrow();
  });
}

export const moneyMoves = {
  /** The moves that are checked off, by month, week and bucket. */
  async list(db: Database, ctx: HouseholdContext): Promise<MoneyMove[]> {
    return db
      .selectFrom('money_moves')
      .selectAll()
      .where('household_id', '=', ctx.householdId)
      .orderBy('ym')
      .orderBy('week')
      .orderBy('bucket')
      .execute();
  },

  /** Spec §5.4: moves everything available, or the different (smaller) amount given. */
  async checkOff(db: Database, ctx: HouseholdContext, input: CheckOff): Promise<MoneyMove> {
    assertCanWrite(ctx);
    assertKey(input);
    const { week, bucket, movedCents } = input;
    if (movedCents !== undefined) assertCents(movedCents);
    return record(
      db,
      ctx,
      input,
      input.at,
      (_trx, month) =>
        movedCents ?? defaultMoveCents(month.weeks[week].buckets[bucket].availableCents),
    );
  },

  /**
   * Spec §5.5 "Use": moves what the suggestion would spend of the bucket's available cash, at
   * the prices now. Holdings are never changed; what is left carries over.
   */
  async applySuggestion(
    db: Database,
    ctx: HouseholdContext,
    input: SuggestionMove,
  ): Promise<MoneyMove> {
    assertCanWrite(ctx);
    const valid = applyMoveSuggestionInput.safeParse(input).success;
    if (!valid || !weeksIn(input.ym).includes(input.week)) {
      throw new InvalidInput('pick a month, one of its weeks and a reinvest bucket');
    }
    const { week, bucket } = input;
    return record(db, ctx, input, input.at, async (trx, month) => {
      const held = await trx
        .selectFrom('holdings')
        .select(['ticker', 'pay_frequency', 'price_cents'])
        .where('household_id', '=', ctx.householdId)
        .execute();
      const suggestion = reinvestSuggestion(
        bucket,
        held.map((h) => ({
          ticker: h.ticker,
          payFrequency: h.pay_frequency,
          priceCents: Number(h.price_cents),
        })),
        month.weeks[week].buckets[bucket].availableCents,
      );
      if (suggestion.buys.length === 0) throw new InvalidInput(suggestionText(suggestion));
      return suggestion.totalCents;
    });
  },

  /** Spec §5.4: unchecking deletes the moved amount. A move not checked off stays that way. */
  async uncheck(db: Database, ctx: HouseholdContext, key: MoveKey): Promise<void> {
    assertCanWrite(ctx);
    assertKey(key);
    await inTransaction(db, async (trx) => {
      await lockOpenMonth(trx, ctx, key.ym);
      await trx
        .deleteFrom('money_moves')
        .where('household_id', '=', ctx.householdId)
        .where('ym', '=', key.ym)
        .where('week', '=', key.week)
        .where('bucket', '=', key.bucket)
        .execute();
    });
  },
};
