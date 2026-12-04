import {
  brokerageCashCents,
  MAX_BROKERAGE_CASH_CENTS,
  REINVEST_BUCKETS,
} from '@withinmeans/domain';
import { assertCanWrite, InvalidInput, type HouseholdContext } from '../context.js';
import type { Database } from '../db.js';
import { assertRealDate, inTransaction } from './shared.js';

export interface BrokerageCash {
  /** The household's brokerage account; null until cash is first entered. */
  accountId: string | null;
  cashCents: number;
  /** The date of the cash snapshot the figure starts from. */
  snapshotDate: string | null;
}

async function readCash(db: Database, ctx: HouseholdContext): Promise<BrokerageCash> {
  const account = await db
    .selectFrom('accounts')
    .select('id')
    .where('household_id', '=', ctx.householdId)
    .where('type', '=', 'brokerage')
    .where('archived_at', 'is', null)
    .orderBy('created_at')
    .orderBy('id')
    .executeTakeFirst();
  const snapshot =
    account === undefined
      ? undefined
      : await db
          .selectFrom('balance_snapshots')
          .select(['balance_cents', 'date', 'created_at'])
          .where('household_id', '=', ctx.householdId)
          .where('account_id', '=', account.id)
          .orderBy('date', 'desc')
          .orderBy('created_at', 'desc')
          .executeTakeFirst();
  let trades = db
    .selectFrom('share_trades')
    .select(['date', 'side', 'total_cents', 'created_at'])
    .where('household_id', '=', ctx.householdId);
  // Trades of the snapshot's own day are decided by when they were saved, below.
  if (snapshot !== undefined) trades = trades.where('date', '>=', snapshot.date);
  const rows = await trades.execute();
  const moves = await db
    .selectFrom('money_moves')
    .select(['moved_cents', 'created_at'])
    .where('household_id', '=', ctx.householdId)
    .where('bucket', 'in', REINVEST_BUCKETS)
    .execute();
  return {
    accountId: account?.id ?? null,
    cashCents: brokerageCashCents({
      snapshot:
        snapshot === undefined
          ? null
          : {
              balanceCents: Number(snapshot.balance_cents),
              date: snapshot.date,
              recordedAt: snapshot.created_at.toISOString(),
            },
      trades: rows.map((r) => ({
        date: r.date,
        side: r.side,
        totalCents: Number(r.total_cents),
        recordedAt: r.created_at.toISOString(),
      })),
      reinvestMoves: moves.map((m) => ({
        movedCents: Number(m.moved_cents),
        recordedAt: m.created_at.toISOString(),
      })),
    }),
    snapshotDate: snapshot?.date ?? null,
  };
}

export const brokerage = {
  /** Spec §5.8: the last cash snapshot and what has gone in or out since (see the domain rule). */
  async get(db: Database, ctx: HouseholdContext): Promise<BrokerageCash> {
    // One snapshot of the database: a trade or cash entry arriving between the reads cannot be
    // counted twice.
    return inTransaction(db, (trx) => readCash(trx, ctx), 'repeatable read');
  },

  /** Enters the brokerage cash as of `date`, making the brokerage account if there is none. */
  async setCash(
    db: Database,
    ctx: HouseholdContext,
    cashCents: number,
    date: string,
  ): Promise<{ accountId: string }> {
    assertCanWrite(ctx);
    if (!Number.isSafeInteger(cashCents) || cashCents < 0 || cashCents > MAX_BROKERAGE_CASH_CENTS) {
      throw new InvalidInput('the cash must be whole cents from $0 to $100,000,000');
    }
    assertRealDate(date);
    return inTransaction(db, async (trx) => {
      // Touch the household row so two entries at once conflict and retry (DSQL optimistic
      // concurrency); otherwise both could read "no brokerage account yet" and both make one.
      await trx
        .updateTable('households')
        .set({ id: ctx.householdId })
        .where('id', '=', ctx.householdId)
        .execute();
      const existing = await trx
        .selectFrom('accounts')
        .select('id')
        .where('household_id', '=', ctx.householdId)
        .where('type', '=', 'brokerage')
        .where('archived_at', 'is', null)
        .orderBy('created_at')
        .orderBy('id')
        .executeTakeFirst();
      const accountId =
        existing?.id ??
        (
          await trx
            .insertInto('accounts')
            .values({
              household_id: ctx.householdId,
              name: 'Brokerage',
              type: 'brokerage',
              archived_at: null,
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      await trx
        .insertInto('balance_snapshots')
        .values({
          household_id: ctx.householdId,
          account_id: accountId,
          date,
          balance_cents: cashCents,
          note: '',
        })
        .execute();
      return { accountId };
    });
  },
};
