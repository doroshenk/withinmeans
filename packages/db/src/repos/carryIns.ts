import type { Selectable } from 'kysely';
import type { HouseholdContext } from '../context.js';
import type { CarryInsTable, Database } from '../db.js';

export type CarryIn = Selectable<CarryInsTable>;

export const carryIns = {
  async list(_db: Database, _ctx: HouseholdContext, _ym: string): Promise<CarryIn[]> {
    throw new Error('not implemented');
  },
};
