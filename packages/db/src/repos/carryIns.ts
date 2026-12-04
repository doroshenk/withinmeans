import type { Selectable } from 'kysely';
import type { HouseholdContext } from '../context.js';
import type { CarryInsTable, Database } from '../db.js';

export type CarryIn = Selectable<CarryInsTable>;

export const carryIns = {
  /** What each bucket carried into month `ym`; a bucket with no row carried $0. */
  async list(db: Database, ctx: HouseholdContext, ym: string): Promise<CarryIn[]> {
    return db
      .selectFrom('carry_ins')
      .selectAll()
      .where('household_id', '=', ctx.householdId)
      .where('ym', '=', ym)
      .orderBy('bucket')
      .execute();
  },
};
