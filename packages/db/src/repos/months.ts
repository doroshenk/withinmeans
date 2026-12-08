import { addMonths } from '@withinmeans/domain';
import type { Selectable, Transaction, Updateable } from 'kysely';
import { assertCanWrite, Conflict, NotFound, type HouseholdContext } from '../context.js';
import type { Database, DB, MonthsTable } from '../db.js';
import { lockHouseholdMonths } from './monthBills.js';
import { writeCarryIns } from './moneyMoves.js';
import { assertYm, inTransaction, orConflict } from './shared.js';

export type Month = Selectable<MonthsTable>;

/** Closed once and opened again with "Unlock". */
export const isUnlocked = (month: Pick<Month, 'status' | 'closed_at'>): boolean =>
  month.status === 'open' && month.closed_at !== null;

/** The household's month, locked, after the lock that month changes take turns on. */
async function locked(trx: Transaction<DB>, ctx: HouseholdContext, ym: string): Promise<Month> {
  await lockHouseholdMonths(trx, ctx);
  const month = await trx
    .selectFrom('months')
    .selectAll()
    .where('household_id', '=', ctx.householdId)
    .where('ym', '=', ym)
    .forUpdate()
    .executeTakeFirst();
  if (month === undefined) throw new NotFound('Month not found');
  return month;
}

async function setStatus(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  ym: string,
  values: Updateable<MonthsTable>,
): Promise<void> {
  await trx
    .updateTable('months')
    .set(values)
    .where('household_id', '=', ctx.householdId)
    .where('ym', '=', ym)
    .execute();
}

export const months = {
  async get(db: Database, ctx: HouseholdContext, ym: string): Promise<Month | undefined> {
    return db
      .selectFrom('months')
      .selectAll()
      .where('household_id', '=', ctx.householdId)
      .where('ym', '=', ym)
      .executeTakeFirst();
  },

  async list(db: Database, ctx: HouseholdContext): Promise<Month[]> {
    return db
      .selectFrom('months')
      .selectAll()
      .where('household_id', '=', ctx.householdId)
      .orderBy('ym')
      .execute();
  },

  /** Spec §5.11 "Unlock": opens one closed month for edits. It keeps the day it was closed. */
  async unlock(db: Database, ctx: HouseholdContext, ym: string): Promise<void> {
    assertCanWrite(ctx);
    assertYm(ym);
    await inTransaction(db, async (trx) => {
      const month = await locked(trx, ctx, ym);
      if (month.status !== 'closed') throw new Conflict('That month is not closed.');
      await setStatus(trx, ctx, ym, { status: 'open' });
    });
  },

  /**
   * Spec §5.11: closes an unlocked month again and carries what changed forward: into the next
   * month, and on through every later one that was closed in its turn.
   */
  async lock(db: Database, ctx: HouseholdContext, ym: string, at: Date): Promise<void> {
    assertCanWrite(ctx);
    assertYm(ym);
    await inTransaction(db, async (trx) => {
      const month = await locked(trx, ctx, ym);
      if (!isUnlocked(month)) throw new Conflict('That month is not unlocked.');
      await setStatus(trx, ctx, ym, { status: 'closed', closed_at: at });
      const started = await trx
        .selectFrom('months')
        .selectAll()
        .where('household_id', '=', ctx.householdId)
        .where('ym', '>', ym)
        .orderBy('ym')
        .execute();
      let next = addMonths(ym, 1);
      for (const later of started) {
        if (later.ym !== next) break;
        // Its row too: a money move there reads the carry-in this rewrites, so they take turns.
        await trx
          .selectFrom('months')
          .select('ym')
          .where('household_id', '=', ctx.householdId)
          .where('ym', '=', later.ym)
          .forUpdate()
          .execute();
        await writeCarryIns(trx, ctx, later.ym);
        // A month never closed has carried nothing on yet: "Start" does that.
        if (later.closed_at === null) break;
        next = addMonths(next, 1);
      }
    });
  },

  /** Low-level row insert (status open). Only `openMonth(ym)` may call it, from the user's flow. */
  async insert(db: Database, ctx: HouseholdContext, ym: string, startedAt: Date): Promise<Month> {
    assertCanWrite(ctx);
    assertYm(ym);
    return orConflict(
      () =>
        db
          .insertInto('months')
          .values({
            household_id: ctx.householdId,
            ym,
            started_at: startedAt,
            closed_at: null,
          })
          .returningAll()
          .executeTakeFirstOrThrow(),
      `Month ${ym} is already open`,
    );
  },
};
